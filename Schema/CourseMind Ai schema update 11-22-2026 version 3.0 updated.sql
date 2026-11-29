-- ============================================================================
-- COURSEMIND AI - FULL MVP DATABASE SCHEMA + AI LAYER (v2 + PHASE 4 CONSOLIDATED)
-- Supabase PostgreSQL | Migration from the supplied Week 01 schema
--
-- CHANGES IN v2 (everything else is unchanged from the supplied file):
--  A. FIX: added the 4 unique keys that composite foreign keys need
--     (documents, chat_sessions, chat_messages, practice_sessions).
--     The original file failed with "no unique constraint matching given keys".
--  B. courses.exam_date (goal-based agent deadline).
--  C. topic_progress        - memory of the Model-Based Reflex Agent.
--  D. topic_prerequisites   - edges for Breadth-First Search.
--  E. study_plans / study_plan_items - output of the Goal-Based Agent.
--  F. topic_ai_stats view   - ONE stats layer every agent/search reads.
--  G. Phase 4: chat answer metadata, multi-type questions, written attempts,
--     past-paper practice sessions, written-answer grading, chat history indexes,
--     and mistake follow-up tasks.
--  I. Phase 4 Task 15: profile fields, source-document question cascade,
--     and atomic daily AI usage quota enforcement.
--  H. Functions: refresh_topic_progress(), get_topic_subtree()  (DFS rollup),
--     plus a cycle guard on syllabus_topics.parent_topic_id.
--  Rule kept: counts/frequencies/scores come from SQL; AI only ranks/suggests.
--
-- IMPORTANT:
-- 1. This script PRESERVES existing profiles and courses data.
-- 2. Run it in Supabase SQL Editor using the project database owner.
-- 3. Embedding dimension is set to 768. It MUST match the Gemini embedding
--    model configured by the backend. Change vector(768) before running if
--    your selected model returns a different dimension.
-- 4. Files are stored in the private Supabase Storage bucket
--    "course-documents"; the database stores metadata and object paths only.
-- 5. Background workers and trusted backend services should use the service
--    role only after explicit ownership/authorization checks.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. EXTENSIONS
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- ---------------------------------------------------------------------------
-- 1. WEEK 01 CORE TABLES (create only if this is a fresh database)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name VARCHAR(150) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user'
        CHECK (role IN ('admin', 'user')),
    avatar_url TEXT,
    program VARCHAR(150),
    semester VARCHAR(50),
    preferred_language VARCHAR(30) NOT NULL DEFAULT 'English',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Phase 4 Task 15.2: additional profile fields (safe for existing databases).
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS program VARCHAR(150);
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS semester VARCHAR(50);
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(30)
    NOT NULL DEFAULT 'English';

CREATE TABLE IF NOT EXISTS public.courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    course_code VARCHAR(50),
    description TEXT,
    semester VARCHAR(50),
    exam_date DATE,
    hours_per_day NUMERIC(4,2) NOT NULL DEFAULT 2.00
        CHECK (hours_per_day >= 0.5 AND hours_per_day <= 12),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- For databases where courses already existed without exam_date.
ALTER TABLE public.courses ADD COLUMN IF NOT EXISTS exam_date DATE;
ALTER TABLE public.courses
ADD COLUMN IF NOT EXISTS hours_per_day NUMERIC(4,2)
NOT NULL DEFAULT 2.00
CHECK (hours_per_day >= 0.5 AND hours_per_day <= 12);


-- ---------------------------------------------------------------------------
-- PHASE 3.1. COURSE AI PRIORITY WEIGHTS
-- Defaults are also defined in the FastAPI configuration.
-- ---------------------------------------------------------------------------
ALTER TABLE public.courses
ADD COLUMN IF NOT EXISTS ai_priority_weights JSONB
NOT NULL DEFAULT '{
    "frequency": 0.35,
    "marks": 0.25,
    "syllabus_weight": 0.20,
    "mastery": 0.20
}'::JSONB;

-- ---------------------------------------------------------------------------
-- 1B. AI REQUEST IDEMPOTENCY
-- Prevents duplicate AI work when the same request is retried.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_idempotency_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    course_id UUID NOT NULL
        REFERENCES public.courses(id) ON DELETE CASCADE,

    idempotency_key UUID NOT NULL,

    request_hash TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'processing'
        CHECK (status IN ('processing', 'completed', 'failed')),

    response JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT unique_ai_idempotency_request
        UNIQUE (user_id, course_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_idempotency_user_course
ON public.ai_idempotency_requests(user_id, course_id);

CREATE INDEX IF NOT EXISTS idx_courses_user_id ON public.courses(user_id);
CREATE INDEX IF NOT EXISTS idx_courses_created_at ON public.courses(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- Required by the documents composite foreign key (course_id, user_id).
CREATE UNIQUE INDEX IF NOT EXISTS uq_courses_id_user_id
    ON public.courses(id, user_id);

-- ---------------------------------------------------------------------------
-- 2. COMMON UPDATED_AT TRIGGER
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_ai_idempotency_requests_updated_at
    ON public.ai_idempotency_requests;
CREATE TRIGGER set_ai_idempotency_requests_updated_at
BEFORE UPDATE ON public.ai_idempotency_requests
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS set_profiles_updated_at ON public.profiles;
CREATE TRIGGER set_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS set_courses_updated_at ON public.courses;
CREATE TRIGGER set_courses_updated_at
BEFORE UPDATE ON public.courses
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ---------------------------------------------------------------------------
-- 3. SUPABASE AUTH -> PROFILE CREATION
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name, role)
    VALUES (
        NEW.id,
        COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''), 'New User'),
        'user'
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 4. ADMIN HELPER (SECURITY DEFINER avoids profiles RLS recursion)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = (SELECT auth.uid())
          AND role = 'admin'
    );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. DOCUMENTS
-- One row per uploaded PDF. Original files remain in private Storage.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    original_filename VARCHAR(255) NOT NULL,
    document_type VARCHAR(30) NOT NULL
        CHECK (document_type IN ('syllabus', 'lecture_material', 'past_paper')),
    storage_bucket TEXT NOT NULL DEFAULT 'course-documents',
    storage_path TEXT NOT NULL UNIQUE,
    mime_type VARCHAR(100) NOT NULL DEFAULT 'application/pdf'
        CHECK (mime_type = 'application/pdf'),
    file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
    file_hash TEXT,
    academic_year SMALLINT CHECK (academic_year IS NULL OR academic_year BETWEEN 1900 AND 2200),
    page_count INTEGER CHECK (page_count IS NULL OR page_count >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'processing', 'ready', 'failed')),
    processing_error TEXT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT documents_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id)
        ON DELETE CASCADE
        DEFERRABLE INITIALLY IMMEDIATE,
    -- FIX A: required by processing_jobs, document_chunks, past_paper_questions
    CONSTRAINT uq_documents_id_user UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_documents_course_created
    ON public.documents(course_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_user_status
    ON public.documents(user_id, status);
CREATE INDEX IF NOT EXISTS idx_documents_type
    ON public.documents(course_id, document_type);

DROP TRIGGER IF EXISTS set_documents_updated_at ON public.documents;
CREATE TRIGGER set_documents_updated_at
BEFORE UPDATE ON public.documents
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ---------------------------------------------------------------------------
-- 6. PROCESSING JOB QUEUE
-- Worker claims jobs with FOR UPDATE SKIP LOCKED.
-- A retry reuses the same job row; attempts are counted.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.processing_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    job_type VARCHAR(40) NOT NULL DEFAULT 'process_document'
        CHECK (job_type IN (
            'process_document',
            'extract_syllabus_topics',
            'extract_past_paper_questions',
            'generate_embeddings'
        )),
    status VARCHAR(20) NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'processing', 'completed', 'failed', 'cancelled')),
    priority SMALLINT NOT NULL DEFAULT 100,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts > 0),
    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    locked_at TIMESTAMPTZ,
    locked_by TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    last_error TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    idempotency_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT processing_jobs_document_user_fk
        FOREIGN KEY (document_id, user_id)
        REFERENCES public.documents(id, user_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_jobs_claim
    ON public.processing_jobs(status, priority, available_at, created_at)
    WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS idx_jobs_document
    ON public.processing_jobs(document_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jobs_idempotency
    ON public.processing_jobs(idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_jobs_one_active_document_job
    ON public.processing_jobs(document_id, job_type)
    WHERE status IN ('queued', 'processing');

DROP TRIGGER IF EXISTS set_processing_jobs_updated_at ON public.processing_jobs;
CREATE TRIGGER set_processing_jobs_updated_at
BEFORE UPDATE ON public.processing_jobs
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- Atomically claim one available job. Multiple workers can call this safely.
CREATE OR REPLACE FUNCTION public.claim_processing_job(p_worker_id TEXT)
RETURNS SETOF public.processing_jobs
LANGUAGE SQL
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH candidate AS (
        SELECT id
        FROM public.processing_jobs
        WHERE status = 'queued'
          AND available_at <= NOW()
          AND attempts < max_attempts
        ORDER BY priority ASC, created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
    )
    UPDATE public.processing_jobs AS j
    SET status = 'processing',
        attempts = j.attempts + 1,
        locked_at = NOW(),
        locked_by = p_worker_id,
        started_at = COALESCE(j.started_at, NOW()),
        updated_at = NOW()
    FROM candidate
    WHERE j.id = candidate.id
    RETURNING j.*;
$$;

REVOKE ALL ON FUNCTION public.claim_processing_job(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_processing_job(TEXT) TO service_role;

-- ---------------------------------------------------------------------------
-- 7. DOCUMENT TEXT CHUNKS + VECTOR EMBEDDINGS
-- vector(768) must match the exact embedding model output dimensions.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
    content TEXT NOT NULL,
    page_start INTEGER CHECK (page_start IS NULL OR page_start > 0),
    page_end INTEGER CHECK (page_end IS NULL OR page_end > 0),
    token_count INTEGER CHECK (token_count IS NULL OR token_count >= 0),
    embedding extensions.vector(768),
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT document_chunks_document_user_fk
        FOREIGN KEY (document_id, user_id)
        REFERENCES public.documents(id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT uq_document_chunk_index UNIQUE (document_id, chunk_index),
    CONSTRAINT document_chunks_page_range_check
        CHECK (page_start IS NULL OR page_end IS NULL OR page_end >= page_start)
);

CREATE INDEX IF NOT EXISTS idx_chunks_course_document
    ON public.document_chunks(course_id, document_id, chunk_index);
CREATE INDEX IF NOT EXISTS idx_chunks_user
    ON public.document_chunks(user_id);
-- HNSW accelerates cosine similarity retrieval. Build after enabling pgvector.
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_hnsw
    ON public.document_chunks
    USING hnsw (embedding extensions.vector_cosine_ops)
    WHERE embedding IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 7B. DOCUMENT CHUNK VECTOR SEARCH
-- Returns the most relevant chunks for a user's course, restricted to the
-- supplied user_id and course_id. Embedding dimension must match vector(768).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.match_document_chunks(
    p_query_embedding extensions.vector(768),
    p_user_id UUID,
    p_course_id UUID,
    p_match_count INTEGER DEFAULT 6,
    p_min_similarity DOUBLE PRECISION DEFAULT 0.35
)
RETURNS TABLE (
    chunk_id UUID,
    document_id UUID,
    document_title TEXT,
    content TEXT,
    page_start INTEGER,
    page_end INTEGER,
    similarity DOUBLE PRECISION
)
LANGUAGE SQL
STABLE
SET search_path = public, extensions
AS $$
    SELECT
        dc.id AS chunk_id,
        dc.document_id,
        d.title::TEXT AS document_title,
        dc.content,
        dc.page_start,
        dc.page_end,
        (1 - (dc.embedding <=> p_query_embedding))::DOUBLE PRECISION
            AS similarity
    FROM public.document_chunks dc
    INNER JOIN public.documents d
        ON d.id = dc.document_id
       AND d.user_id = dc.user_id
       AND d.course_id = dc.course_id
    WHERE dc.user_id = p_user_id
      AND dc.course_id = p_course_id
      AND dc.embedding IS NOT NULL
      AND (1 - (dc.embedding <=> p_query_embedding)) >= p_min_similarity
    ORDER BY dc.embedding <=> p_query_embedding
    LIMIT LEAST(GREATEST(p_match_count, 1), 20);
$$;

REVOKE ALL ON FUNCTION public.match_document_chunks(
    extensions.vector, UUID, UUID, INTEGER, DOUBLE PRECISION
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.match_document_chunks(
    extensions.vector, UUID, UUID, INTEGER, DOUBLE PRECISION
) TO service_role;

-- ---------------------------------------------------------------------------
-- 8. SYLLABUS TOPICS
-- Supports extracted topics, manual topics and nested topic trees.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.syllabus_topics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    source_document_id UUID REFERENCES public.documents(id) ON DELETE CASCADE,
    parent_topic_id UUID REFERENCES public.syllabus_topics(id) ON DELETE SET NULL,
    title VARCHAR(250) NOT NULL,
    description TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    source_page_start INTEGER CHECK (source_page_start IS NULL OR source_page_start > 0),
    source_page_end INTEGER CHECK (source_page_end IS NULL OR source_page_end > 0),
    origin VARCHAR(20) NOT NULL DEFAULT 'manual'
        CHECK (origin IN ('ai_extracted', 'manual')),
    reviewed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT syllabus_topics_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT uq_syllabus_topics_id_user UNIQUE (id, user_id),
    -- Added: lets prerequisite edges force both topics into the same course.
    CONSTRAINT uq_syllabus_topics_id_course UNIQUE (id, course_id),
    CONSTRAINT syllabus_topics_not_own_parent CHECK (parent_topic_id IS NULL OR parent_topic_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_topics_course_position
    ON public.syllabus_topics(course_id, position, created_at);
CREATE INDEX IF NOT EXISTS idx_topics_parent
    ON public.syllabus_topics(parent_topic_id);


-- ---------------------------------------------------------------------------
-- PHASE 3.2. TOPIC-TO-CHUNK LINKS
-- Connect syllabus topics to relevant lecture/document text chunks.
-- Enforce that each linked chunk, document, course, and owner belong together.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS
    uq_document_chunks_id_document_course_user
ON public.document_chunks(
    id,
    document_id,
    course_id,
    user_id
);

CREATE TABLE IF NOT EXISTS public.topic_chunk_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    topic_id UUID NOT NULL,
    chunk_id UUID NOT NULL,
    document_id UUID NOT NULL
        REFERENCES public.documents(id) ON DELETE CASCADE,

    course_id UUID NOT NULL,
    user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    similarity NUMERIC(6,5)
        CHECK (similarity IS NULL OR similarity BETWEEN 0 AND 1),

    method VARCHAR(10) NOT NULL DEFAULT 'manual'
        CHECK (method IN ('manual', 'ai')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT topic_chunk_links_topic_course_fk
        FOREIGN KEY (topic_id, course_id)
        REFERENCES public.syllabus_topics(id, course_id)
        ON DELETE CASCADE,

    CONSTRAINT topic_chunk_links_chunk_owner_fk
        FOREIGN KEY (chunk_id, document_id, course_id, user_id)
        REFERENCES public.document_chunks(
            id,
            document_id,
            course_id,
            user_id
        )
        ON DELETE CASCADE,

    CONSTRAINT topic_chunk_links_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id)
        ON DELETE CASCADE,

    CONSTRAINT uq_topic_chunk_link
        UNIQUE (topic_id, chunk_id)
);

-- Upgrade an already-created Phase 3 table as well as supporting fresh installs.
-- Remove the previous chunk-only/three-column constraints before replacing them.
ALTER TABLE public.topic_chunk_links
    DROP CONSTRAINT IF EXISTS topic_chunk_links_chunk_owner_fk,
    DROP CONSTRAINT IF EXISTS topic_chunk_links_chunk_id_fkey,
    ADD CONSTRAINT topic_chunk_links_chunk_owner_fk
        FOREIGN KEY (chunk_id, document_id, course_id, user_id)
        REFERENCES public.document_chunks(
            id,
            document_id,
            course_id,
            user_id
        )
        ON DELETE CASCADE;

-- The previous three-column index is no longer needed by the new foreign key.
DROP INDEX IF EXISTS public.uq_document_chunks_id_course_user;

CREATE INDEX IF NOT EXISTS idx_topic_chunk_links_course_topic
    ON public.topic_chunk_links(course_id, topic_id);

CREATE INDEX IF NOT EXISTS idx_topic_chunk_links_document
    ON public.topic_chunk_links(document_id);

CREATE INDEX IF NOT EXISTS idx_topic_chunk_links_user
    ON public.topic_chunk_links(user_id);

DROP TRIGGER IF EXISTS set_syllabus_topics_updated_at ON public.syllabus_topics;
CREATE TRIGGER set_syllabus_topics_updated_at
BEFORE UPDATE ON public.syllabus_topics
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ---------------------------------------------------------------------------
-- 9. PAST-PAPER QUESTIONS
-- Extracted questions are reviewed/corrected by the student before analytics.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.past_paper_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
    question_number VARCHAR(40),
    question_text TEXT NOT NULL,
    question_type VARCHAR(30) NOT NULL DEFAULT 'unknown'
        CHECK (question_type IN ('short', 'long', 'mcq', 'numerical', 'unknown')),
    marks NUMERIC(7,2) CHECK (marks IS NULL OR marks >= 0),
    paper_year SMALLINT CHECK (paper_year IS NULL OR paper_year BETWEEN 1900 AND 2200),
    page_number INTEGER CHECK (page_number IS NULL OR page_number > 0),
    review_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (review_status IN ('pending', 'reviewed', 'rejected')),
    extraction_confidence NUMERIC(5,4)
        CHECK (extraction_confidence IS NULL OR extraction_confidence BETWEEN 0 AND 1),
    source_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT past_questions_document_user_fk
        FOREIGN KEY (document_id, user_id)
        REFERENCES public.documents(id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT past_questions_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT uq_past_questions_id_user UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_past_questions_course_year
    ON public.past_paper_questions(course_id, paper_year DESC);
CREATE INDEX IF NOT EXISTS idx_past_questions_document_page
    ON public.past_paper_questions(document_id, page_number);
CREATE INDEX IF NOT EXISTS idx_past_questions_review
    ON public.past_paper_questions(course_id, review_status);

DROP TRIGGER IF EXISTS set_past_paper_questions_updated_at ON public.past_paper_questions;
CREATE TRIGGER set_past_paper_questions_updated_at
BEFORE UPDATE ON public.past_paper_questions
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- Many-to-many: a reviewed paper question can be mapped to one or more topics.
CREATE TABLE IF NOT EXISTS public.question_topic_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    past_paper_question_id UUID NOT NULL
        REFERENCES public.past_paper_questions(id) ON DELETE CASCADE,
    topic_id UUID NOT NULL REFERENCES public.syllabus_topics(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    mapping_method VARCHAR(20) NOT NULL DEFAULT 'manual'
        CHECK (mapping_method IN ('manual', 'ai_suggested')),
    confidence NUMERIC(5,4)
        CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_question_topic_mapping UNIQUE (past_paper_question_id, topic_id),
    CONSTRAINT question_topic_mapping_question_owner_fk
        FOREIGN KEY (past_paper_question_id, user_id)
        REFERENCES public.past_paper_questions(id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT question_topic_mapping_topic_owner_fk
        FOREIGN KEY (topic_id, user_id)
        REFERENCES public.syllabus_topics(id, user_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_question_topic_topic
    ON public.question_topic_mappings(topic_id);

-- ---------------------------------------------------------------------------
-- 10. AI STUDY ASSISTANT: CHAT SESSIONS, MESSAGES AND SOURCES
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL DEFAULT 'New conversation',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chat_sessions_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id)
        ON DELETE CASCADE,
    -- FIX A: required by chat_messages
    CONSTRAINT uq_chat_sessions_id_user UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_sessions_user_course
    ON public.chat_sessions(user_id, course_id, updated_at DESC);

DROP TRIGGER IF EXISTS set_chat_sessions_updated_at ON public.chat_sessions;
CREATE TRIGGER set_chat_sessions_updated_at
BEFORE UPDATE ON public.chat_sessions
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TABLE IF NOT EXISTS public.chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    model_name TEXT,
    prompt_tokens INTEGER CHECK (prompt_tokens IS NULL OR prompt_tokens >= 0),
    completion_tokens INTEGER CHECK (completion_tokens IS NULL OR completion_tokens >= 0),
    insufficient_evidence BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chat_messages_session_user_fk
        FOREIGN KEY (session_id, user_id)
        REFERENCES public.chat_sessions(id, user_id)
        ON DELETE CASCADE,
    -- FIX A: required by chat_message_sources
    CONSTRAINT uq_chat_messages_id_user UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_session_time
    ON public.chat_messages(session_id, created_at);

CREATE TABLE IF NOT EXISTS public.chat_message_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id UUID NOT NULL REFERENCES public.chat_messages(id) ON DELETE CASCADE,
    chunk_id UUID REFERENCES public.document_chunks(id) ON DELETE SET NULL,
    document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    page_number INTEGER CHECK (page_number IS NULL OR page_number > 0),
    source_rank SMALLINT NOT NULL DEFAULT 1 CHECK (source_rank > 0),
    excerpt TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chat_sources_message_user_fk
        FOREIGN KEY (message_id, user_id)
        REFERENCES public.chat_messages(id, user_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chat_sources_message
    ON public.chat_message_sources(message_id, source_rank);

-- Phase 4: answer style and evidence metadata for chat responses.
ALTER TABLE public.chat_messages
    ADD COLUMN IF NOT EXISTS depth_mode VARCHAR(20)
        CHECK (depth_mode IS NULL OR depth_mode IN (
            'short', 'detailed', 'step_by_step'
        ));

ALTER TABLE public.chat_messages
    ADD COLUMN IF NOT EXISTS evidence_strength VARCHAR(20)
        CHECK (evidence_strength IS NULL OR evidence_strength IN (
            'strong', 'partial', 'insufficient'
        ));


-- ---------------------------------------------------------------------------
-- 11. GENERATED MCQ QUESTION BANK
-- Correctness is stored server-side. Do not expose is_correct to the browser
-- before an attempt is submitted.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.generated_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    topic_id UUID REFERENCES public.syllabus_topics(id) ON DELETE SET NULL,
    source_document_id UUID REFERENCES public.documents(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    explanation TEXT NOT NULL,
    difficulty VARCHAR(20) NOT NULL DEFAULT 'medium'
        CHECK (difficulty IN ('easy', 'medium', 'hard')),
    generation_model TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT generated_questions_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id)
        ON DELETE CASCADE
);

-- Phase 4 Task 15.4: remove generated questions with their source document.
-- Existing question options and practice attempts continue to cascade through
-- their own foreign keys to generated_questions.
ALTER TABLE public.generated_questions
    DROP CONSTRAINT IF EXISTS generated_questions_source_document_id_fkey;
ALTER TABLE public.generated_questions
    ADD CONSTRAINT generated_questions_source_document_id_fkey
    FOREIGN KEY (source_document_id)
    REFERENCES public.documents(id)
    ON DELETE CASCADE;

-- Phase 4: support MCQ, true/false, short-answer and long-answer questions.
ALTER TABLE public.generated_questions
    ADD COLUMN IF NOT EXISTS question_type VARCHAR(20)
        NOT NULL DEFAULT 'mcq';

ALTER TABLE public.generated_questions
    ADD COLUMN IF NOT EXISTS expected_answer TEXT;

ALTER TABLE public.generated_questions
    ADD COLUMN IF NOT EXISTS answer_rubric TEXT;

ALTER TABLE public.generated_questions
    ADD COLUMN IF NOT EXISTS max_marks NUMERIC(7,2)
        NOT NULL DEFAULT 1;

ALTER TABLE public.generated_questions
    ADD COLUMN IF NOT EXISTS source_page_start INTEGER;

ALTER TABLE public.generated_questions
    ADD COLUMN IF NOT EXISTS source_page_end INTEGER;

ALTER TABLE public.generated_questions
    DROP CONSTRAINT IF EXISTS generated_questions_question_type_check;

ALTER TABLE public.generated_questions
    ADD CONSTRAINT generated_questions_question_type_check
    CHECK (question_type IN (
        'mcq', 'true_false', 'short_answer', 'long_answer'
    ));

ALTER TABLE public.generated_questions
    DROP CONSTRAINT IF EXISTS generated_questions_marks_check;

ALTER TABLE public.generated_questions
    ADD CONSTRAINT generated_questions_marks_check
    CHECK (max_marks >= 0);

CREATE INDEX IF NOT EXISTS idx_generated_questions_course_topic
    ON public.generated_questions(course_id, topic_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generated_questions_user_status
    ON public.generated_questions(user_id, status);

DROP TRIGGER IF EXISTS set_generated_questions_updated_at ON public.generated_questions;
CREATE TRIGGER set_generated_questions_updated_at
BEFORE UPDATE ON public.generated_questions
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TABLE IF NOT EXISTS public.question_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES public.generated_questions(id) ON DELETE CASCADE,
    option_text TEXT NOT NULL,
    option_order SMALLINT NOT NULL CHECK (option_order BETWEEN 1 AND 4),
    is_correct BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT uq_question_option_order UNIQUE (question_id, option_order),
    CONSTRAINT uq_question_option_id_question UNIQUE (id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_question_options_question
    ON public.question_options(question_id, option_order);

-- ---------------------------------------------------------------------------
-- 12. PRACTICE SESSIONS AND ATTEMPTS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.practice_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    topic_id UUID REFERENCES public.syllabus_topics(id) ON DELETE SET NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'in_progress'
        CHECK (status IN ('in_progress', 'completed', 'abandoned')),
    total_questions INTEGER NOT NULL DEFAULT 0 CHECK (total_questions >= 0),
    correct_answers INTEGER NOT NULL DEFAULT 0 CHECK (correct_answers >= 0),
    accuracy_percentage NUMERIC(5,2)
        CHECK (accuracy_percentage IS NULL OR accuracy_percentage BETWEEN 0 AND 100),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT practice_sessions_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id)
        ON DELETE CASCADE,
    -- FIX A: required by practice_attempts
    CONSTRAINT uq_practice_sessions_id_user UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_practice_sessions_user_course
    ON public.practice_sessions(user_id, course_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_practice_sessions_topic
    ON public.practice_sessions(topic_id, status);

-- Questions assigned to an individual practice session, in display order.
CREATE TABLE IF NOT EXISTS public.practice_session_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL
        REFERENCES public.practice_sessions(id) ON DELETE CASCADE,
    question_id UUID
        REFERENCES public.generated_questions(id) ON DELETE CASCADE,
    past_paper_question_id UUID
        REFERENCES public.past_paper_questions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,
    question_order INTEGER NOT NULL CHECK (question_order > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT practice_session_question_one_source
        CHECK (
            (question_id IS NOT NULL AND past_paper_question_id IS NULL)
            OR
            (question_id IS NULL AND past_paper_question_id IS NOT NULL)
        )
);

-- Upgrade an existing session-question table without losing its generated-question column.
ALTER TABLE public.practice_session_questions
    ADD COLUMN IF NOT EXISTS past_paper_question_id UUID
        REFERENCES public.past_paper_questions(id) ON DELETE CASCADE;

ALTER TABLE public.practice_session_questions
    ALTER COLUMN question_id DROP NOT NULL;

ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_question_one_source;

ALTER TABLE public.practice_session_questions
    ADD CONSTRAINT practice_session_question_one_source
    CHECK (
        (question_id IS NOT NULL AND past_paper_question_id IS NULL)
        OR
        (question_id IS NULL AND past_paper_question_id IS NOT NULL)
    );

CREATE UNIQUE INDEX IF NOT EXISTS uq_session_generated_question
    ON public.practice_session_questions(session_id, question_id)
    WHERE question_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_session_past_paper_question
    ON public.practice_session_questions(session_id, past_paper_question_id)
    WHERE past_paper_question_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_session_question_order_phase4
    ON public.practice_session_questions(session_id, question_order);

CREATE INDEX IF NOT EXISTS idx_session_questions_user
    ON public.practice_session_questions(user_id, session_id);

ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS session_question_paper_owner_fk;

ALTER TABLE public.practice_session_questions
    ADD CONSTRAINT session_question_paper_owner_fk
    FOREIGN KEY (past_paper_question_id, user_id)
    REFERENCES public.past_paper_questions(id, user_id)
    ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_session_questions_session
    ON public.practice_session_questions(session_id, question_order);

ALTER TABLE public.practice_session_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own session questions"
    ON public.practice_session_questions;

CREATE POLICY "Users can read their own session questions"
ON public.practice_session_questions
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

GRANT SELECT ON public.practice_session_questions TO authenticated;
GRANT ALL ON public.practice_session_questions TO service_role;

CREATE TABLE IF NOT EXISTS public.practice_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.practice_sessions(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES public.generated_questions(id) ON DELETE CASCADE,
    selected_option_id UUID REFERENCES public.question_options(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    is_correct BOOLEAN NOT NULL,
    response_time_seconds INTEGER CHECK (response_time_seconds IS NULL OR response_time_seconds >= 0),
    answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT practice_attempts_session_user_fk
        FOREIGN KEY (session_id, user_id)
        REFERENCES public.practice_sessions(id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT practice_attempts_selected_option_question_fk
        FOREIGN KEY (selected_option_id, question_id)
        REFERENCES public.question_options(id, question_id)
        ON DELETE RESTRICT,
    CONSTRAINT uq_practice_attempt_per_question UNIQUE (session_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_practice_attempts_user_answered
    ON public.practice_attempts(user_id, answered_at DESC);
CREATE INDEX IF NOT EXISTS idx_practice_attempts_question
    ON public.practice_attempts(question_id);

-- Phase 4: support written answers and reviewed past-paper questions.
ALTER TABLE public.practice_attempts
    ADD COLUMN IF NOT EXISTS past_paper_question_id UUID
        REFERENCES public.past_paper_questions(id) ON DELETE CASCADE;

ALTER TABLE public.practice_attempts
    ADD COLUMN IF NOT EXISTS text_answer TEXT;

ALTER TABLE public.practice_attempts
    ADD COLUMN IF NOT EXISTS evaluation_feedback TEXT;

ALTER TABLE public.practice_attempts
    ADD COLUMN IF NOT EXISTS awarded_marks NUMERIC(7,2);

ALTER TABLE public.practice_attempts
    ADD COLUMN IF NOT EXISTS max_marks NUMERIC(7,2);

ALTER TABLE public.practice_attempts
    ALTER COLUMN question_id DROP NOT NULL;

ALTER TABLE public.practice_attempts
    ALTER COLUMN is_correct DROP NOT NULL;

ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS practice_attempt_one_source_check;

ALTER TABLE public.practice_attempts
    ADD CONSTRAINT practice_attempt_one_source_check
    CHECK (
        (question_id IS NOT NULL AND past_paper_question_id IS NULL)
        OR
        (question_id IS NULL AND past_paper_question_id IS NOT NULL)
    );

ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS uq_practice_attempt_per_question;

CREATE UNIQUE INDEX IF NOT EXISTS uq_attempt_generated_question
    ON public.practice_attempts(session_id, question_id)
    WHERE question_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_attempt_past_paper_question
    ON public.practice_attempts(session_id, past_paper_question_id)
    WHERE past_paper_question_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_attempts_past_paper
    ON public.practice_attempts(past_paper_question_id)
    WHERE past_paper_question_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_session_created
    ON public.chat_messages(session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_practice_sessions_course_started
    ON public.practice_sessions(user_id, course_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_practice_attempts_session
    ON public.practice_attempts(session_id, answered_at);


-- Enforce that a past-paper attempt and its question have the same owner.
ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS practice_attempt_paper_owner_fk;

ALTER TABLE public.practice_attempts
    ADD CONSTRAINT practice_attempt_paper_owner_fk
    FOREIGN KEY (past_paper_question_id, user_id)
    REFERENCES public.past_paper_questions(id, user_id)
    ON DELETE CASCADE;


-- ---------------------------------------------------------------------------
-- 12A. PRACTICE FOLLOW-UP REVISION TASKS FROM MISTAKES
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.practice_follow_up_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    topic_id UUID REFERENCES public.syllabus_topics(id) ON DELETE SET NULL,
    practice_session_id UUID
        REFERENCES public.practice_sessions(id) ON DELETE CASCADE,
    attempt_id UUID
        REFERENCES public.practice_attempts(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    task_type VARCHAR(30) NOT NULL DEFAULT 'revisit_mistake'
        CHECK (task_type IN (
            'revisit_mistake', 'review_source', 'answer_follow_up'
        )),
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'completed', 'skipped')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,

    CONSTRAINT practice_follow_up_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_follow_up_user_course
    ON public.practice_follow_up_tasks(user_id, course_id, status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 12B. QUIZ DUEL (TIC-TAC-TOE)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quiz_duel_games (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    topic_id UUID REFERENCES public.syllabus_topics(id) ON DELETE SET NULL,
    board JSONB NOT NULL DEFAULT '["","","","","","","","",""]'::JSONB,
    current_question_id UUID
        REFERENCES public.generated_questions(id) ON DELETE SET NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'in_progress'
        CHECK (status IN ('in_progress', 'completed')),
    winner VARCHAR(10)
        CHECK (winner IS NULL OR winner IN ('student', 'ai', 'draw')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT quiz_duel_board_length
        CHECK (jsonb_array_length(board) = 9)
);

CREATE TABLE IF NOT EXISTS public.quiz_duel_moves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game_id UUID NOT NULL
        REFERENCES public.quiz_duel_games(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 8),
    player VARCHAR(10) NOT NULL CHECK (player IN ('student', 'ai')),
    question_id UUID
        REFERENCES public.generated_questions(id) ON DELETE SET NULL,
    is_correct BOOLEAN,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_quiz_duel_position UNIQUE (game_id, position)
);

CREATE INDEX IF NOT EXISTS idx_quiz_duel_user_course
    ON public.quiz_duel_games(user_id, course_id, created_at DESC);

ALTER TABLE public.quiz_duel_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_duel_moves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS quiz_duel_games_select_own
    ON public.quiz_duel_games;

CREATE POLICY quiz_duel_games_select_own
ON public.quiz_duel_games
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS quiz_duel_moves_select_own
    ON public.quiz_duel_moves;

CREATE POLICY quiz_duel_moves_select_own
ON public.quiz_duel_moves
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.quiz_duel_games, public.quiz_duel_moves
FROM anon, authenticated;

GRANT SELECT ON public.quiz_duel_games, public.quiz_duel_moves
TO authenticated;

GRANT ALL ON public.quiz_duel_games, public.quiz_duel_moves
TO service_role;

-- ---------------------------------------------------------------------------
-- 13. TOPIC FREQUENCY VIEW
-- Counts distinct reviewed past papers containing a mapped question.
-- This is historical frequency, not a prediction.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.topic_frequency
WITH (security_invoker = true)
AS
WITH ready_paper_totals AS (
    SELECT course_id, user_id, COUNT(*)::INTEGER AS total_ready_papers
    FROM public.documents
    WHERE document_type = 'past_paper' AND status = 'ready'
    GROUP BY course_id, user_id
),
topic_paper_counts AS (
    SELECT
        qtm.topic_id,
        COUNT(DISTINCT ppq.document_id)::INTEGER AS papers_with_topic
    FROM public.question_topic_mappings qtm
    JOIN public.past_paper_questions ppq
      ON ppq.id = qtm.past_paper_question_id
     AND ppq.review_status = 'reviewed'
    JOIN public.documents d
      ON d.id = ppq.document_id
     AND d.document_type = 'past_paper'
     AND d.status = 'ready'
    GROUP BY qtm.topic_id
)
SELECT
    t.id AS topic_id,
    t.course_id,
    t.user_id,
    t.title AS topic_title,
    COALESCE(tpc.papers_with_topic, 0) AS papers_with_topic,
    COALESCE(rpt.total_ready_papers, 0) AS total_ready_papers,
    CASE
        WHEN COALESCE(rpt.total_ready_papers, 0) = 0 THEN 0::NUMERIC
        ELSE ROUND(
            100.0 * COALESCE(tpc.papers_with_topic, 0) / rpt.total_ready_papers,
            2
        )
    END AS paper_frequency_percentage
FROM public.syllabus_topics t
LEFT JOIN topic_paper_counts tpc ON tpc.topic_id = t.id
LEFT JOIN ready_paper_totals rpt
  ON rpt.course_id = t.course_id AND rpt.user_id = t.user_id;

-- ---------------------------------------------------------------------------
-- 14. TOPIC PERFORMANCE VIEW
-- Uses saved practice attempts; no AI-generated statistics.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.topic_performance
WITH (security_invoker = true)
AS
SELECT
    t.id AS topic_id,
    t.course_id,
    t.user_id,
    t.title AS topic_title,
    COUNT(pa.id)::INTEGER AS attempted_questions,
    COUNT(pa.id) FILTER (WHERE pa.is_correct)::INTEGER AS correct_answers,
    CASE
        WHEN COUNT(pa.id) = 0 THEN NULL
        ELSE ROUND(
            100.0 * COUNT(pa.id) FILTER (WHERE pa.is_correct) / COUNT(pa.id),
            2
        )
    END AS accuracy_percentage,
    CASE
        WHEN COUNT(pa.id) = 0 THEN 'Not Yet Assessed'
        WHEN 100.0 * COUNT(pa.id) FILTER (WHERE pa.is_correct) / COUNT(pa.id) >= 80
            THEN 'Strong'
        WHEN 100.0 * COUNT(pa.id) FILTER (WHERE pa.is_correct) / COUNT(pa.id) >= 50
            THEN 'Developing'
        ELSE 'Weak'
    END AS performance_label
FROM public.syllabus_topics t
LEFT JOIN public.generated_questions gq ON gq.topic_id = t.id
LEFT JOIN public.practice_attempts pa ON pa.question_id = gq.id
GROUP BY t.id, t.course_id, t.user_id, t.title;

-- ===========================================================================
-- 14B. AI LAYER (added in v2)
-- Facts (counts, accuracy, frequency) stay in SQL. The Python agents and search
-- algorithms READ these objects and only rank / recommend.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 14B.1 Topic hierarchy guard (protects DFS from cycles / cross-course parents)
-- parent_topic_id uses ON DELETE SET NULL, so children of a deleted topic
-- become root topics instead of disappearing.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_topic_parent()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_parent_course UUID;
    v_cycle BOOLEAN;
BEGIN
    IF NEW.parent_topic_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT course_id INTO v_parent_course
    FROM public.syllabus_topics WHERE id = NEW.parent_topic_id;

    IF v_parent_course IS DISTINCT FROM NEW.course_id THEN
        RAISE EXCEPTION 'Parent topic must belong to the same course';
    END IF;

    WITH RECURSIVE ancestors AS (
        SELECT t.id, t.parent_topic_id, ARRAY[t.id] AS path
        FROM public.syllabus_topics t
        WHERE t.id = NEW.parent_topic_id
        UNION ALL
        SELECT t.id, t.parent_topic_id, a.path || t.id
        FROM public.syllabus_topics t
        JOIN ancestors a ON t.id = a.parent_topic_id
        WHERE NOT t.id = ANY (a.path)
    )
    SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = NEW.id) INTO v_cycle;

    IF v_cycle THEN
        RAISE EXCEPTION 'Topic hierarchy cannot contain a cycle';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_syllabus_topic_parent ON public.syllabus_topics;
CREATE TRIGGER guard_syllabus_topic_parent
BEFORE INSERT OR UPDATE OF parent_topic_id, course_id ON public.syllabus_topics
FOR EACH ROW EXECUTE FUNCTION public.guard_topic_parent();

-- ---------------------------------------------------------------------------
-- 14B.2 TOPIC PROGRESS  (memory of the Model-Based Reflex Agent)
-- One row per topic: attempts, correct answers, last practised time, status.
-- Updated after every attempt by refresh_topic_progress(). It is derived data,
-- so it can always be rebuilt from practice_attempts.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.topic_progress (
    topic_id UUID PRIMARY KEY,
    course_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    correct_answers INTEGER NOT NULL DEFAULT 0 CHECK (correct_answers >= 0),
    accuracy_percentage NUMERIC(5,2)
        CHECK (accuracy_percentage IS NULL OR accuracy_percentage BETWEEN 0 AND 100),
    last_practised_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'Not Yet Assessed'
        CHECK (status IN ('Strong', 'Developing', 'Weak', 'Not Yet Assessed')),
    previous_status VARCHAR(20)
        CHECK (previous_status IS NULL
               OR previous_status IN ('Strong', 'Developing', 'Weak', 'Not Yet Assessed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT topic_progress_correct_le_attempts CHECK (correct_answers <= attempts),
    CONSTRAINT topic_progress_topic_course_fk
        FOREIGN KEY (topic_id, course_id)
        REFERENCES public.syllabus_topics(id, course_id) ON DELETE CASCADE,
    CONSTRAINT topic_progress_topic_user_fk
        FOREIGN KEY (topic_id, user_id)
        REFERENCES public.syllabus_topics(id, user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_topic_progress_course_status
    ON public.topic_progress(course_id, status);
CREATE INDEX IF NOT EXISTS idx_topic_progress_user_last
    ON public.topic_progress(user_id, last_practised_at);

DROP TRIGGER IF EXISTS set_topic_progress_updated_at ON public.topic_progress;
CREATE TRIGGER set_topic_progress_updated_at
BEFORE UPDATE ON public.topic_progress
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- Rebuilds topic_progress from practice_attempts for one course (or one topic).
-- Same thresholds as the topic_performance view: >=80 Strong, >=50 Developing.
-- Call it from FastAPI after each saved attempt.
CREATE OR REPLACE FUNCTION public.refresh_topic_progress(
    p_user_id UUID,
    p_course_id UUID,
    p_topic_id UUID DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_rows INTEGER;
BEGIN
    WITH agg AS (
        SELECT
            t.id AS topic_id,
            t.course_id,
            t.user_id,

            COUNT(pa.id) FILTER (
                WHERE pa.is_correct IS NOT NULL
            )::INTEGER AS attempts,

            COUNT(pa.id) FILTER (
                WHERE pa.is_correct IS TRUE
            )::INTEGER AS correct_answers,

            MAX(pa.answered_at) AS last_practised_at

        FROM public.syllabus_topics t

        LEFT JOIN public.generated_questions gq
            ON gq.topic_id = t.id

        LEFT JOIN public.practice_attempts pa
            ON pa.question_id = gq.id
           AND pa.user_id = t.user_id

        WHERE t.user_id = p_user_id
          AND t.course_id = p_course_id
          AND (
              p_topic_id IS NULL
              OR t.id = p_topic_id
          )

        GROUP BY t.id, t.course_id, t.user_id
    ),

    calc AS (
        SELECT
            agg.*,

            CASE
                WHEN agg.attempts = 0 THEN NULL
                ELSE ROUND(
                    100.0 * agg.correct_answers / agg.attempts,
                    2
                )
            END AS accuracy_percentage,

            CASE
                WHEN agg.attempts = 0 THEN 'Not Yet Assessed'
                WHEN 100.0 * agg.correct_answers / agg.attempts >= 80
                    THEN 'Strong'
                WHEN 100.0 * agg.correct_answers / agg.attempts >= 50
                    THEN 'Developing'
                ELSE 'Weak'
            END AS status

        FROM agg
    )

    INSERT INTO public.topic_progress AS tp (
        topic_id,
        course_id,
        user_id,
        attempts,
        correct_answers,
        accuracy_percentage,
        last_practised_at,
        status
    )

    SELECT
        topic_id,
        course_id,
        user_id,
        attempts,
        correct_answers,
        accuracy_percentage,
        last_practised_at,
        status
    FROM calc

    ON CONFLICT (topic_id)
    DO UPDATE SET
        attempts = EXCLUDED.attempts,
        correct_answers = EXCLUDED.correct_answers,
        accuracy_percentage = EXCLUDED.accuracy_percentage,
        last_practised_at = EXCLUDED.last_practised_at,

        previous_status = CASE
            WHEN tp.status IS DISTINCT FROM EXCLUDED.status
                THEN tp.status
            ELSE tp.previous_status
        END,

        status = EXCLUDED.status;

    GET DIAGNOSTICS v_rows = ROW_COUNT;

    RETURN v_rows;
END;
$$;

-- ---------------------------------------------------------------------------
-- 14B.3 TOPIC PREREQUISITES  (graph edges for Breadth-First Search)
-- Row means: "topic_id requires prerequisite_topic_id first".
-- Both topics are forced to be in the same course. Cycles are allowed in the
-- table; the Python BFS uses a visited set, so they cannot loop forever.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.topic_prerequisites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    topic_id UUID NOT NULL,
    prerequisite_topic_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT topic_prerequisites_not_self CHECK (topic_id <> prerequisite_topic_id),
    CONSTRAINT uq_topic_prerequisite_pair UNIQUE (topic_id, prerequisite_topic_id),
    CONSTRAINT topic_prerequisites_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id) ON DELETE CASCADE,
    CONSTRAINT topic_prerequisites_topic_fk
        FOREIGN KEY (topic_id, course_id)
        REFERENCES public.syllabus_topics(id, course_id) ON DELETE CASCADE,
    CONSTRAINT topic_prerequisites_prereq_fk
        FOREIGN KEY (prerequisite_topic_id, course_id)
        REFERENCES public.syllabus_topics(id, course_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_topic_prereq_course ON public.topic_prerequisites(course_id);
CREATE INDEX IF NOT EXISTS idx_topic_prereq_prereq ON public.topic_prerequisites(prerequisite_topic_id);

-- ---------------------------------------------------------------------------
-- 14B.4 STUDY PLANS  (output of the Goal-Based Agent)
-- Goal: cover all high-frequency topics before courses.exam_date.
-- At most one active plan per course; older plans are archived.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.study_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    exam_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'archived')),
    summary JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT study_plans_course_user_fk
        FOREIGN KEY (course_id, user_id)
        REFERENCES public.courses(id, user_id) ON DELETE CASCADE,
    CONSTRAINT uq_study_plans_id_user_course UNIQUE (id, user_id, course_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_study_plans_one_active
    ON public.study_plans(course_id) WHERE status = 'active';

DROP TRIGGER IF EXISTS set_study_plans_updated_at ON public.study_plans;
CREATE TRIGGER set_study_plans_updated_at
BEFORE UPDATE ON public.study_plans
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TABLE IF NOT EXISTS public.study_plan_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id UUID NOT NULL,
    course_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    topic_id UUID NOT NULL,
    planned_date DATE NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    utility_score NUMERIC(8,4),
    reason TEXT NOT NULL,
    is_done BOOLEAN NOT NULL DEFAULT FALSE,
    done_at TIMESTAMPTZ,
    task_type VARCHAR(30) NOT NULL DEFAULT 'review'
        CHECK (task_type IN ('review', 'solve', 'revisit_mistakes')),
    estimated_minutes INTEGER NOT NULL DEFAULT 20
        CHECK (estimated_minutes > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'done', 'skipped', 'rescheduled')),
    skipped_at TIMESTAMPTZ,
    rescheduled_from DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT study_plan_items_done_consistent CHECK (is_done OR done_at IS NULL),
    CONSTRAINT uq_study_plan_item UNIQUE (plan_id, topic_id, planned_date, task_type),
    CONSTRAINT study_plan_items_plan_fk
        FOREIGN KEY (plan_id, user_id, course_id)
        REFERENCES public.study_plans(id, user_id, course_id) ON DELETE CASCADE,
    CONSTRAINT study_plan_items_topic_fk
        FOREIGN KEY (topic_id, course_id)
        REFERENCES public.syllabus_topics(id, course_id) ON DELETE CASCADE
);

-- Upgrade existing installations while keeping the legacy completion columns.
ALTER TABLE public.study_plan_items
ADD COLUMN IF NOT EXISTS task_type VARCHAR(30)
NOT NULL DEFAULT 'review'
CHECK (task_type IN ('review', 'solve', 'revisit_mistakes'));

ALTER TABLE public.study_plan_items
ADD COLUMN IF NOT EXISTS estimated_minutes INTEGER
NOT NULL DEFAULT 20 CHECK (estimated_minutes > 0);

ALTER TABLE public.study_plan_items
ADD COLUMN IF NOT EXISTS status VARCHAR(20)
NOT NULL DEFAULT 'pending'
CHECK (status IN ('pending', 'done', 'skipped', 'rescheduled'));

ALTER TABLE public.study_plan_items
ADD COLUMN IF NOT EXISTS skipped_at TIMESTAMPTZ;

ALTER TABLE public.study_plan_items
ADD COLUMN IF NOT EXISTS rescheduled_from DATE;

UPDATE public.study_plan_items
SET status = CASE WHEN is_done = TRUE THEN 'done' ELSE 'pending' END;

ALTER TABLE public.study_plan_items
DROP CONSTRAINT IF EXISTS uq_study_plan_item;

ALTER TABLE public.study_plan_items
ADD CONSTRAINT uq_study_plan_item
UNIQUE (plan_id, topic_id, planned_date, task_type);


CREATE INDEX IF NOT EXISTS idx_study_plan_items_plan_date
    ON public.study_plan_items(plan_id, planned_date, position);

CREATE INDEX IF NOT EXISTS idx_study_plan_items_status
    ON public.study_plan_items(plan_id, status, planned_date);

-- ---------------------------------------------------------------------------
-- 14B.5 DFS ROLLUP HELPER
-- Returns a topic and every descendant (unit -> topic -> subtopic) with depth.
-- Cycle-safe. Use it to aggregate stats or collect subtopics for practice.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_topic_subtree(
    p_user_id UUID,
    p_course_id UUID,
    p_root_topic_id UUID
)
RETURNS TABLE (topic_id UUID, parent_topic_id UUID, depth INTEGER, path UUID[])
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH RECURSIVE subtree AS (
        SELECT t.id, t.parent_topic_id, 0 AS depth, ARRAY[t.id] AS path
        FROM public.syllabus_topics t
        WHERE t.id = p_root_topic_id
          AND t.user_id = p_user_id
          AND t.course_id = p_course_id
        UNION ALL
        SELECT c.id, c.parent_topic_id, s.depth + 1, s.path || c.id
        FROM public.syllabus_topics c
        JOIN subtree s ON c.parent_topic_id = s.id
        WHERE c.user_id = p_user_id
          AND c.course_id = p_course_id
          AND NOT c.id = ANY (s.path)
    )
    SELECT id, parent_topic_id, depth, path FROM subtree ORDER BY path;
$$;

-- ---------------------------------------------------------------------------
-- 14B.6 topic_ai_stats  (THE single stats layer for all agents)
-- One row per topic: frequency + performance + recency + exam urgency.
-- course_has_frequency_data = FALSE means no mapped, reviewed past-paper
-- questions exist yet; the utility agent must then fall back to weakness and
-- recency, and the dashboard should tell the student that mapping is needed.
-- Recency is read live from practice_attempts (never stale).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.topic_ai_stats
WITH (security_invoker = true)
AS
SELECT
    t.id AS topic_id,
    t.course_id,
    t.user_id,
    t.title AS topic_title,
    t.parent_topic_id,
    NOT EXISTS (
        SELECT 1 FROM public.syllabus_topics ch WHERE ch.parent_topic_id = t.id
    ) AS is_leaf,
    f.papers_with_topic,
    f.total_ready_papers,
    f.paper_frequency_percentage,
    BOOL_OR(f.papers_with_topic > 0) OVER (PARTITION BY t.course_id) AS course_has_frequency_data,
    p.attempted_questions,
    p.correct_answers,
    p.accuracy_percentage,
    p.performance_label,
    lp.last_practised_at,
    CASE WHEN lp.last_practised_at IS NULL THEN NULL
         ELSE (CURRENT_DATE - lp.last_practised_at::DATE) END AS days_since_practice,
    c.exam_date,
    CASE WHEN c.exam_date IS NULL THEN NULL
         ELSE (c.exam_date - CURRENT_DATE) END AS days_to_exam
FROM public.syllabus_topics t
JOIN public.courses c ON c.id = t.course_id
JOIN public.topic_frequency f ON f.topic_id = t.id
JOIN public.topic_performance p ON p.topic_id = t.id
LEFT JOIN LATERAL (
    SELECT MAX(pa.answered_at) AS last_practised_at
    FROM public.generated_questions gq
    JOIN public.practice_attempts pa ON pa.question_id = gq.id
    WHERE gq.topic_id = t.id
) lp ON TRUE;


-- ---------------------------------------------------------------------------
-- 14B. PHASE 4 CONSOLIDATION: CHAT HISTORY, PRACTICE OWNERSHIP,
--      PAST-PAPER WRITTEN ATTEMPTS AND QUESTION PAGE/GRADING METADATA
-- ---------------------------------------------------------------------------

-- Chat answer metadata constraints (safe to re-run).
ALTER TABLE public.chat_messages
    ADD COLUMN IF NOT EXISTS depth_mode VARCHAR(20),
    ADD COLUMN IF NOT EXISTS evidence_strength VARCHAR(20);

ALTER TABLE public.chat_messages
    DROP CONSTRAINT IF EXISTS chat_messages_depth_mode_check;
ALTER TABLE public.chat_messages
    ADD CONSTRAINT chat_messages_depth_mode_check
    CHECK (depth_mode IS NULL OR depth_mode IN ('short', 'detailed', 'step_by_step'));

ALTER TABLE public.chat_messages
    DROP CONSTRAINT IF EXISTS chat_messages_evidence_strength_check;
ALTER TABLE public.chat_messages
    ADD CONSTRAINT chat_messages_evidence_strength_check
    CHECK (evidence_strength IS NULL OR evidence_strength IN ('strong', 'partial', 'insufficient'));

-- Match the requested history index definitions exactly. Preserve source-rank
-- lookup performance under a separate index name.
CREATE INDEX IF NOT EXISTS idx_chat_sessions_user_course_updated
    ON public.chat_sessions(user_id, course_id, updated_at DESC);
DROP INDEX IF EXISTS public.idx_chat_messages_session_created;
CREATE INDEX idx_chat_messages_session_created
    ON public.chat_messages(session_id, user_id, created_at ASC);
DROP INDEX IF EXISTS public.idx_chat_sources_message;
CREATE INDEX idx_chat_sources_message
    ON public.chat_message_sources(message_id, user_id);
CREATE INDEX IF NOT EXISTS idx_chat_sources_message_rank
    ON public.chat_message_sources(message_id, source_rank);

-- Composite unique key required by ownership-enforcing generated-question FKs.
CREATE UNIQUE INDEX IF NOT EXISTS idx_generated_questions_id_user
    ON public.generated_questions(id, user_id);

-- Question page range validation. Existing null page values remain valid.
ALTER TABLE public.generated_questions
    DROP CONSTRAINT IF EXISTS generated_questions_source_page_check;
ALTER TABLE public.generated_questions
    ADD CONSTRAINT generated_questions_source_page_check
    CHECK (
        (source_page_start IS NULL OR source_page_start > 0)
        AND (source_page_end IS NULL OR source_page_end > 0)
        AND (source_page_start IS NULL OR source_page_end IS NULL
             OR source_page_end >= source_page_start)
    );

-- Keep the generated question's question-type and marks rules explicit.
ALTER TABLE public.generated_questions
    DROP CONSTRAINT IF EXISTS generated_questions_question_type_check;
ALTER TABLE public.generated_questions
    ADD CONSTRAINT generated_questions_question_type_check
    CHECK (question_type IN ('mcq', 'true_false', 'short_answer', 'long_answer'));
ALTER TABLE public.generated_questions
    DROP CONSTRAINT IF EXISTS generated_questions_max_marks_check;
ALTER TABLE public.generated_questions
    ADD CONSTRAINT generated_questions_max_marks_check
    CHECK (max_marks IS NULL OR max_marks > 0);
CREATE INDEX IF NOT EXISTS idx_generated_questions_type
    ON public.generated_questions(user_id, course_id, question_type);

-- Session questions must belong to the same user as their session and source.
ALTER TABLE public.practice_session_questions
    ALTER COLUMN question_id DROP NOT NULL;
ALTER TABLE public.practice_session_questions
    ADD COLUMN IF NOT EXISTS past_paper_question_id UUID;

ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_questions_question_id_fkey;
ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_questions_past_paper_question_id_fkey;
ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_questions_question_fk;
ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_questions_question_user_fk;
ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS session_question_paper_owner_fk;
ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_questions_session_user_fk;
ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_questions_generated_fk;
ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_questions_paper_owner_fk;
ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_questions_one_source_check;
ALTER TABLE public.practice_session_questions
    DROP CONSTRAINT IF EXISTS practice_session_question_one_source;

ALTER TABLE public.practice_session_questions
    ADD CONSTRAINT practice_session_questions_session_user_fk
    FOREIGN KEY (session_id, user_id)
    REFERENCES public.practice_sessions(id, user_id) ON DELETE CASCADE;
ALTER TABLE public.practice_session_questions
    ADD CONSTRAINT practice_session_questions_generated_fk
    FOREIGN KEY (question_id, user_id)
    REFERENCES public.generated_questions(id, user_id) ON DELETE CASCADE;
ALTER TABLE public.practice_session_questions
    ADD CONSTRAINT practice_session_questions_paper_owner_fk
    FOREIGN KEY (past_paper_question_id, user_id)
    REFERENCES public.past_paper_questions(id, user_id) ON DELETE CASCADE;
ALTER TABLE public.practice_session_questions
    ADD CONSTRAINT practice_session_questions_one_source_check
    CHECK (
        (question_id IS NOT NULL AND past_paper_question_id IS NULL)
        OR (question_id IS NULL AND past_paper_question_id IS NOT NULL)
    );

CREATE UNIQUE INDEX IF NOT EXISTS uq_practice_session_question
    ON public.practice_session_questions(session_id, question_id)
    WHERE question_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_practice_session_question_order
    ON public.practice_session_questions(session_id, question_order);
CREATE UNIQUE INDEX IF NOT EXISTS idx_practice_session_questions_paper_unique
    ON public.practice_session_questions(session_id, past_paper_question_id)
    WHERE past_paper_question_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_practice_session_questions_session
    ON public.practice_session_questions(session_id, question_order);
CREATE INDEX IF NOT EXISTS idx_practice_session_questions_user
    ON public.practice_session_questions(user_id, created_at DESC);

-- Practice attempts: support either generated or past-paper questions, while
-- enforcing that the selected question belongs to the same user.
ALTER TABLE public.practice_attempts
    ADD COLUMN IF NOT EXISTS response_text TEXT,
    ADD COLUMN IF NOT EXISTS grading_status VARCHAR(20) NOT NULL DEFAULT 'graded',
    ADD COLUMN IF NOT EXISTS marks_awarded NUMERIC(6,2),
    ADD COLUMN IF NOT EXISTS text_answer TEXT,
    ADD COLUMN IF NOT EXISTS evaluation_feedback TEXT,
    ADD COLUMN IF NOT EXISTS awarded_marks NUMERIC(7,2),
    ADD COLUMN IF NOT EXISTS max_marks NUMERIC(7,2),
    ADD COLUMN IF NOT EXISTS past_paper_question_id UUID;

ALTER TABLE public.practice_attempts
    ALTER COLUMN question_id DROP NOT NULL,
    ALTER COLUMN is_correct DROP NOT NULL;

ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS practice_attempts_question_id_fkey;
ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS practice_attempts_generated_question_owner_fk;
ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS practice_attempts_past_paper_question_id_fkey;
ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS practice_attempt_paper_owner_fk;
ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS practice_attempt_one_source_check;
ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS practice_attempts_grading_status_check;
ALTER TABLE public.practice_attempts
    DROP CONSTRAINT IF EXISTS practice_attempts_marks_awarded_check;

ALTER TABLE public.practice_attempts
    ADD CONSTRAINT practice_attempts_generated_question_owner_fk
    FOREIGN KEY (question_id, user_id)
    REFERENCES public.generated_questions(id, user_id) ON DELETE CASCADE;
ALTER TABLE public.practice_attempts
    ADD CONSTRAINT practice_attempt_paper_owner_fk
    FOREIGN KEY (past_paper_question_id, user_id)
    REFERENCES public.past_paper_questions(id, user_id) ON DELETE CASCADE;
ALTER TABLE public.practice_attempts
    ADD CONSTRAINT practice_attempt_one_source_check
    CHECK (
        (question_id IS NOT NULL AND past_paper_question_id IS NULL)
        OR (question_id IS NULL AND past_paper_question_id IS NOT NULL)
    );
ALTER TABLE public.practice_attempts
    ADD CONSTRAINT practice_attempts_grading_status_check
    CHECK (grading_status IN ('graded', 'pending_review'));
ALTER TABLE public.practice_attempts
    ADD CONSTRAINT practice_attempts_marks_awarded_check
    CHECK (marks_awarded IS NULL OR marks_awarded >= 0);

DROP INDEX IF EXISTS public.uq_practice_attempt_per_question;
CREATE UNIQUE INDEX IF NOT EXISTS uq_attempt_generated_question
    ON public.practice_attempts(session_id, question_id)
    WHERE question_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_attempt_past_paper_question
    ON public.practice_attempts(session_id, past_paper_question_id)
    WHERE past_paper_question_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_practice_attempts_session_answered
    ON public.practice_attempts(session_id, answered_at DESC);
CREATE INDEX IF NOT EXISTS idx_practice_attempts_user_correct
    ON public.practice_attempts(user_id, is_correct, answered_at DESC);

-- Dedicated written-answer records for reviewed past-paper questions.
CREATE TABLE IF NOT EXISTS public.past_paper_practice_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL,
    past_paper_question_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    response_text TEXT NOT NULL CHECK (length(trim(response_text)) > 0),
    self_assessment VARCHAR(20)
        CHECK (self_assessment IS NULL OR self_assessment IN
            ('needs_review', 'partially_understood', 'understood')),
    response_time_seconds INTEGER
        CHECK (response_time_seconds IS NULL OR response_time_seconds >= 0),
    answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT past_paper_attempt_session_user_fk
        FOREIGN KEY (session_id, user_id)
        REFERENCES public.practice_sessions(id, user_id) ON DELETE CASCADE,
    CONSTRAINT past_paper_attempt_question_owner_fk
        FOREIGN KEY (past_paper_question_id, user_id)
        REFERENCES public.past_paper_questions(id, user_id) ON DELETE CASCADE,
    CONSTRAINT uq_past_paper_attempt_per_question
        UNIQUE (session_id, past_paper_question_id)
);

CREATE INDEX IF NOT EXISTS idx_past_paper_questions_course_review
    ON public.past_paper_questions(course_id, review_status, paper_year DESC);
CREATE INDEX IF NOT EXISTS idx_past_paper_attempts_user_answered
    ON public.past_paper_practice_attempts(user_id, answered_at DESC);
CREATE INDEX IF NOT EXISTS idx_past_paper_attempts_session
    ON public.past_paper_practice_attempts(session_id);
CREATE INDEX IF NOT EXISTS idx_practice_attempts_session_answered
    ON public.practice_attempts(session_id, answered_at DESC);
CREATE INDEX IF NOT EXISTS idx_practice_attempts_user_correct
    ON public.practice_attempts(user_id, is_correct, answered_at DESC);

-- ---------------------------------------------------------------------------
-- 15. ROW LEVEL SECURITY
-- Enable RLS on every application table.
-- Internal job/chunk/chat/answer records are read-only or inaccessible to
-- authenticated clients where writes must be performed by trusted services.
-- ---------------------------------------------------------------------------
ALTER TABLE public.ai_idempotency_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.syllabus_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_chunk_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.past_paper_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_topic_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_message_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_session_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.past_paper_practice_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_follow_up_tasks ENABLE ROW LEVEL SECURITY;

-- Drop/recreate named policies so this migration can be safely re-run.
DO $$
DECLARE
    p RECORD;
BEGIN
    FOR p IN
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN (
            'profiles','courses','documents','processing_jobs','document_chunks',
            'syllabus_topics','topic_chunk_links','past_paper_questions','question_topic_mappings',
            'chat_sessions','chat_messages','chat_message_sources',
            'generated_questions','question_options','practice_sessions',
            'practice_attempts','practice_session_questions','past_paper_practice_attempts','practice_follow_up_tasks','topic_progress','topic_prerequisites',
            'study_plans','study_plan_items'
          )
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I',
            p.policyname, p.schemaname, p.tablename);
    END LOOP;
END $$;

-- Profiles
CREATE POLICY profiles_select_policy ON public.profiles
FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY profiles_update_policy ON public.profiles
FOR UPDATE TO authenticated
USING (id = (SELECT auth.uid()) OR public.is_admin())
WITH CHECK (id = (SELECT auth.uid()) OR public.is_admin());

-- Courses
CREATE POLICY courses_select_policy ON public.courses
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY courses_insert_policy ON public.courses
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY courses_update_policy ON public.courses
FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin())
WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY courses_delete_policy ON public.courses
FOR DELETE TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- Documents: users/admins can read metadata; trusted backend handles mutations.
CREATE POLICY documents_select_policy ON public.documents
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- Processing jobs: no authenticated table access; worker/service role only.
-- Document chunks: owner/admin can read retrieved text, worker writes embeddings.
CREATE POLICY document_chunks_select_policy ON public.document_chunks
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- Topics: students can manage their own topics.
CREATE POLICY syllabus_topics_owner_policy ON public.syllabus_topics
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin())
WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_admin());


-- Topic-chunk links: authenticated owners/admins can manage their own links.
DROP POLICY IF EXISTS topic_chunk_links_owner_policy
ON public.topic_chunk_links;

CREATE POLICY topic_chunk_links_owner_policy
ON public.topic_chunk_links
FOR ALL
TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR public.is_admin()
)
WITH CHECK (
    user_id = (SELECT auth.uid())
    OR public.is_admin()
);

-- Past-paper questions and mappings: students can review/correct their own data.
CREATE POLICY past_paper_questions_owner_policy ON public.past_paper_questions
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin())
WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY question_topic_mappings_owner_policy ON public.question_topic_mappings
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin())
WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_admin());

-- Chat records are owner-scoped. Backend should create assistant messages/sources.
CREATE POLICY chat_sessions_owner_policy ON public.chat_sessions
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin())
WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY chat_messages_select_policy ON public.chat_messages
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY chat_message_sources_select_policy ON public.chat_message_sources
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- Generated questions are visible to their owner; writes are trusted backend only.
CREATE POLICY generated_questions_select_policy ON public.generated_questions
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- Options expose only non-answer columns to authenticated users (see grants below).
CREATE POLICY question_options_select_policy ON public.question_options
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.generated_questions q
        WHERE q.id = question_options.question_id
          AND (q.user_id = (SELECT auth.uid()) OR public.is_admin())
    )
);

CREATE POLICY practice_sessions_owner_policy ON public.practice_sessions
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin())
WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY practice_attempts_select_policy ON public.practice_attempts
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY practice_session_questions_select_own
ON public.practice_session_questions
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY practice_session_questions_insert_own
ON public.practice_session_questions
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY past_paper_attempts_select_own
ON public.past_paper_practice_attempts
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY past_paper_attempts_insert_own
ON public.past_paper_practice_attempts
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can read their own follow up tasks"
ON public.practice_follow_up_tasks
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- 15.5. DAILY AI USAGE QUOTA
-- The backend consumes quota through one atomic, concurrency-safe function.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_usage_daily (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
    request_count INTEGER NOT NULL DEFAULT 0
        CHECK (request_count >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, usage_date)
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_daily_date
    ON public.ai_usage_daily(usage_date);

ALTER TABLE public.ai_usage_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage_daily FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_usage_daily TO service_role;

-- Atomic quota consumption. The upsert locks the user's daily row, so
-- concurrent requests cannot exceed the configured daily limit.
CREATE OR REPLACE FUNCTION public.consume_ai_usage(
    p_user_id UUID,
    p_daily_limit INTEGER
)
RETURNS TABLE (
    allowed BOOLEAN,
    requests_used INTEGER,
    daily_limit INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    current_count INTEGER;
BEGIN
    IF p_daily_limit IS NULL OR p_daily_limit < 1 THEN
        RAISE EXCEPTION 'Daily AI limit must be at least 1.';
    END IF;

    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'User ID is required.';
    END IF;

    INSERT INTO public.ai_usage_daily (
        user_id,
        usage_date,
        request_count
    )
    VALUES (
        p_user_id,
        CURRENT_DATE,
        1
    )
    ON CONFLICT (user_id, usage_date)
    DO UPDATE SET
        request_count = public.ai_usage_daily.request_count + 1,
        updated_at = NOW()
    WHERE public.ai_usage_daily.request_count < p_daily_limit
    RETURNING request_count INTO current_count;

    IF current_count IS NOT NULL THEN
        RETURN QUERY SELECT TRUE, current_count, p_daily_limit;
    ELSE
        SELECT usage.request_count
        INTO current_count
        FROM public.ai_usage_daily AS usage
        WHERE usage.user_id = p_user_id
          AND usage.usage_date = CURRENT_DATE;

        RETURN QUERY SELECT FALSE, current_count, p_daily_limit;
    END IF;
END;
$$;

-- Only the trusted backend service role may consume AI quota.
REVOKE ALL ON FUNCTION public.consume_ai_usage(UUID, INTEGER)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_usage(UUID, INTEGER)
    TO service_role;

-- ---------------------------------------------------------------------------
-- 16. TABLE PRIVILEGES
-- Revoke broad defaults and grant only what the application needs.
-- service_role bypasses RLS and is used only on trusted server/worker code.
-- ---------------------------------------------------------------------------
-- Idempotency records are managed only by the trusted backend.
REVOKE ALL ON public.ai_idempotency_requests FROM anon, authenticated;
GRANT ALL ON public.ai_idempotency_requests TO service_role;
GRANT ALL ON public.topic_chunk_links TO service_role;
GRANT ALL ON public.practice_follow_up_tasks TO service_role;

REVOKE ALL ON public.profiles FROM anon, authenticated;
REVOKE ALL ON public.courses FROM anon, authenticated;
REVOKE ALL ON public.documents FROM anon, authenticated;
REVOKE ALL ON public.processing_jobs FROM anon, authenticated;

REVOKE ALL ON public.document_chunks FROM anon, authenticated;
REVOKE ALL ON public.syllabus_topics FROM anon, authenticated;
REVOKE ALL ON public.topic_chunk_links FROM anon, authenticated;
REVOKE ALL ON public.past_paper_questions FROM anon, authenticated;
REVOKE ALL ON public.question_topic_mappings FROM anon, authenticated;
REVOKE ALL ON public.chat_sessions FROM anon, authenticated;
REVOKE ALL ON public.chat_messages FROM anon, authenticated;
REVOKE ALL ON public.chat_message_sources FROM anon, authenticated;
REVOKE ALL ON public.generated_questions FROM anon, authenticated;
REVOKE ALL ON public.question_options FROM anon, authenticated;
REVOKE ALL ON public.practice_sessions FROM anon, authenticated;
REVOKE ALL ON public.practice_attempts FROM anon, authenticated;
REVOKE ALL ON public.practice_session_questions FROM anon, authenticated;
REVOKE ALL ON public.past_paper_practice_attempts FROM anon, authenticated;
REVOKE ALL ON public.practice_follow_up_tasks FROM anon, authenticated;

-- Practice history: clients can read and assign their own session questions;
-- written past-paper answers are owner-scoped. Trusted backend keeps full access.
GRANT ALL ON public.practice_session_questions TO service_role;
GRANT ALL ON public.past_paper_practice_attempts TO service_role;
GRANT SELECT, INSERT ON public.practice_session_questions TO authenticated;
GRANT SELECT, INSERT ON public.past_paper_practice_attempts TO authenticated;

-- Week 01 profile/course permissions retained with protected role column.
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, avatar_url, program, semester, preferred_language) ON public.profiles TO authenticated;

GRANT SELECT, INSERT, DELETE ON public.courses TO authenticated;
GRANT UPDATE (title, course_code, description, semester, exam_date, ai_priority_weights) ON public.courses TO authenticated;

-- Documents and chunks are readable by owner; mutations go through trusted API.
GRANT SELECT ON public.documents TO authenticated;
GRANT SELECT ON public.document_chunks TO authenticated;

-- Student-editable academic review data.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.syllabus_topics TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.topic_chunk_links TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.past_paper_questions TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.question_topic_mappings TO authenticated;

-- Chat sessions are visible to owner. Message writes are handled by backend.
GRANT SELECT ON public.chat_sessions TO authenticated;
GRANT SELECT ON public.chat_messages TO authenticated;
GRANT SELECT ON public.chat_message_sources TO authenticated;

-- MCQ question/options are read-only to students. Never grant is_correct.
GRANT SELECT ON public.generated_questions TO authenticated;
GRANT SELECT (id, question_id, option_text, option_order)
    ON public.question_options TO authenticated;

-- Practice sessions can be viewed by owner; trusted backend writes scored attempts.
GRANT SELECT ON public.practice_sessions TO authenticated;
GRANT SELECT ON public.practice_attempts TO authenticated;
GRANT SELECT ON public.practice_follow_up_tasks TO authenticated;

-- Explicitly ensure internal queue has no client grants.
REVOKE ALL ON public.processing_jobs FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- 16B. RLS, PRIVILEGES AND FUNCTION ACCESS FOR THE AI LAYER (added in v2)
-- ---------------------------------------------------------------------------
ALTER TABLE public.topic_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_prerequisites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_plan_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS topic_progress_select_policy ON public.topic_progress;
CREATE POLICY topic_progress_select_policy ON public.topic_progress
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS topic_prerequisites_owner_policy ON public.topic_prerequisites;
CREATE POLICY topic_prerequisites_owner_policy ON public.topic_prerequisites
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin())
WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS study_plans_select_policy ON public.study_plans;
CREATE POLICY study_plans_select_policy ON public.study_plans
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS study_plan_items_select_policy ON public.study_plan_items;
CREATE POLICY study_plan_items_select_policy ON public.study_plan_items
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- Student may tick an item done (only is_done / done_at are updatable).
DROP POLICY IF EXISTS study_plan_items_update_policy ON public.study_plan_items;
CREATE POLICY study_plan_items_update_policy ON public.study_plan_items
FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.topic_progress FROM anon, authenticated;
REVOKE ALL ON public.topic_prerequisites FROM anon, authenticated;
REVOKE ALL ON public.study_plans FROM anon, authenticated;
REVOKE ALL ON public.study_plan_items FROM anon, authenticated;

-- Progress and plans are written by the trusted AI service (service_role).
GRANT SELECT ON public.topic_progress TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.topic_prerequisites TO authenticated;
GRANT SELECT ON public.study_plans TO authenticated;
GRANT SELECT ON public.study_plan_items TO authenticated;
GRANT UPDATE (is_done, done_at, status, skipped_at, rescheduled_from)
    ON public.study_plan_items TO authenticated;

GRANT ALL ON public.topic_progress, public.topic_prerequisites,
             public.study_plans, public.study_plan_items TO service_role;

-- Views: signed-in users only (security_invoker keeps RLS in force).
REVOKE ALL ON public.topic_frequency, public.topic_performance, public.topic_ai_stats FROM anon;
GRANT SELECT ON public.topic_frequency, public.topic_performance, public.topic_ai_stats
    TO authenticated, service_role;

-- AI helper functions take a user id, so only the trusted service may call them.
REVOKE ALL ON FUNCTION public.refresh_topic_progress(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_topic_progress(UUID, UUID, UUID) TO service_role;
REVOKE ALL ON FUNCTION public.get_topic_subtree(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_topic_subtree(UUID, UUID, UUID) TO service_role;


-- ---------------------------------------------------------------------------
-- 17. STORAGE BUCKET
-- Private bucket. Recommended object path: {auth.uid()}/{course_id}/{uuid}.pdf
-- The Express backend may upload using service_role after checking ownership.
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'course-documents',
    'course-documents',
    FALSE,
    26214400,
    ARRAY['application/pdf', 'application/octet-stream']
)
ON CONFLICT (id) DO UPDATE SET
    public = FALSE,
    file_size_limit = 26214400,
    allowed_mime_types = ARRAY['application/pdf', 'application/octet-stream'];

DROP POLICY IF EXISTS "course_documents_read_own" ON storage.objects;
CREATE POLICY "course_documents_read_own"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'course-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
);

DROP POLICY IF EXISTS "course_documents_insert_own" ON storage.objects;
CREATE POLICY "course_documents_insert_own"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'course-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
);

DROP POLICY IF EXISTS "course_documents_update_own" ON storage.objects;
CREATE POLICY "course_documents_update_own"
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'course-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
)
WITH CHECK (
    bucket_id = 'course-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
);

DROP POLICY IF EXISTS "course_documents_delete_own" ON storage.objects;
CREATE POLICY "course_documents_delete_own"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'course-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
);

-- ---------------------------------------------------------------------------
-- 18. SCHEMA CACHE RELOAD
-- ---------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';


-- ---------------------------------------------------------------------------
-- 15.6. WORKER HEARTBEATS
-- Heartbeat records are written and monitored by trusted backend workers.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.worker_heartbeats (
    worker_id TEXT PRIMARY KEY,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_worker_heartbeats_last_seen
    ON public.worker_heartbeats(last_seen_at DESC);

-- Worker heartbeat data must not be accessible to client-side roles.
ALTER TABLE public.worker_heartbeats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.worker_heartbeats FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.worker_heartbeats TO service_role;

-- ---------------------------------------------------------------------------
-- 15.7. USER NOTIFICATIONS
-- Trusted backend workers create notifications; users can read their own
-- notifications and update only their read-state fields.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,
    document_id UUID
        REFERENCES public.documents(id) ON DELETE CASCADE,
    notification_type VARCHAR(40) NOT NULL
        CHECK (notification_type IN (
            'document_ready',
            'document_failed'
        )),
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT notification_read_consistency
        CHECK (is_read OR read_at IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
    ON public.notifications(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
    ON public.notifications(user_id, is_read)
    WHERE is_read = FALSE;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_select_own
    ON public.notifications;
CREATE POLICY notifications_select_own
    ON public.notifications
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS notifications_update_own
    ON public.notifications;
CREATE POLICY notifications_update_own
    ON public.notifications
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- No client-side INSERT policy. Clients may only read notifications and
-- update their read state; trusted backend workers create the records.
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (is_read, read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

COMMIT;



-- ============================================================================
-- POST-RUN CHECKS (run separately after the transaction)
-- ============================================================================
-- SELECT extname FROM pg_extension WHERE extname IN ('vector', 'pgcrypto');
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public' ORDER BY table_name;
-- SELECT * FROM storage.buckets WHERE id = 'course-documents';
-- SELECT * FROM public.topic_frequency LIMIT 10;
-- SELECT * FROM public.topic_performance LIMIT 10;
-- SELECT * FROM public.topic_ai_stats LIMIT 10;
-- SELECT * FROM public.topic_chunk_links LIMIT 10;
-- SELECT * FROM public.practice_session_questions LIMIT 10;
-- SELECT * FROM public.past_paper_practice_attempts LIMIT 10;
-- SELECT id, title, ai_priority_weights FROM public.courses LIMIT 10;


-- ============================================================================
-- N-01 (applied from Schema/migrations/001_n01_account_status.sql)
-- ============================================================================

BEGIN;

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
    ADD COLUMN IF NOT EXISTS suspended_by UUID
        REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_account_status_check;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_account_status_check
    CHECK (account_status IN ('active', 'suspended'));

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_suspension_consistency;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_suspension_consistency
    CHECK (
        account_status = 'suspended'
        OR (suspended_at IS NULL
            AND suspended_reason IS NULL
            AND suspended_by IS NULL)
    );

CREATE INDEX IF NOT EXISTS idx_profiles_suspended
    ON public.profiles(account_status)
    WHERE account_status <> 'active';

-- Students can only update the columns granted earlier (name, avatar, program,
-- semester, language). The new columns are deliberately NOT granted, so only
-- the trusted backend (service role) can suspend or restore an account.

COMMIT;


-- ============================================================================
-- ML model registry (applied from Schema/migrations/002_ml_models.sql)
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.ml_models (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    model_type VARCHAR(30) NOT NULL
        CHECK (model_type IN ('topic_classifier', 'difficulty', 'performance', 'patterns')),
    algorithm VARCHAR(60) NOT NULL,
    version INTEGER NOT NULL CHECK (version > 0),
    n_training_samples INTEGER NOT NULL CHECK (n_training_samples >= 0),
    metrics JSONB NOT NULL DEFAULT '{}'::JSONB,       -- accuracy, macro-F1, confusion matrix ...
    comparison JSONB NOT NULL DEFAULT '[]'::JSONB,    -- every candidate model and its score
    artifact_path TEXT NOT NULL,                      -- joblib file in private storage
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    trained_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ml_model_version
        UNIQUE (user_id, course_id, model_type, version)
);

-- Only one active model per student, course and model type.
CREATE UNIQUE INDEX IF NOT EXISTS uq_ml_models_one_active
    ON public.ml_models (user_id, course_id, model_type)
    WHERE is_active;

CREATE INDEX IF NOT EXISTS idx_ml_models_course_type
    ON public.ml_models (course_id, model_type, version DESC);

ALTER TABLE public.ml_models ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ml_models_owner_select ON public.ml_models;
CREATE POLICY ml_models_owner_select ON public.ml_models
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- Read-only for students; only the backend (service role) trains and activates.
GRANT SELECT ON public.ml_models TO authenticated;

COMMIT;


-- ============================================================================
-- ML predicted difficulty (applied from Schema/migrations/003_past_paper_predicted_difficulty.sql)
-- ============================================================================
BEGIN;

ALTER TABLE public.past_paper_questions
    ADD COLUMN IF NOT EXISTS predicted_difficulty VARCHAR(10),
    ADD COLUMN IF NOT EXISTS difficulty_confidence NUMERIC(5,4),
    ADD COLUMN IF NOT EXISTS difficulty_model_version INTEGER;

ALTER TABLE public.past_paper_questions
    DROP CONSTRAINT IF EXISTS past_paper_questions_predicted_difficulty_check;
ALTER TABLE public.past_paper_questions
    ADD CONSTRAINT past_paper_questions_predicted_difficulty_check
    CHECK (predicted_difficulty IS NULL
           OR predicted_difficulty IN ('easy', 'medium', 'hard'));

ALTER TABLE public.past_paper_questions
    DROP CONSTRAINT IF EXISTS past_paper_questions_difficulty_confidence_check;
ALTER TABLE public.past_paper_questions
    ADD CONSTRAINT past_paper_questions_difficulty_confidence_check
    CHECK (difficulty_confidence IS NULL
           OR difficulty_confidence BETWEEN 0 AND 1);

COMMIT;


-- ============================================================================
-- ML global models (applied from Schema/migrations/004_ml_models_global.sql)
-- ============================================================================

BEGIN;

ALTER TABLE public.ml_models ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.ml_models ALTER COLUMN course_id DROP NOT NULL;

ALTER TABLE public.ml_models
    DROP CONSTRAINT IF EXISTS ml_models_scope_check;
ALTER TABLE public.ml_models
    ADD CONSTRAINT ml_models_scope_check
    CHECK (
        (user_id IS NULL AND course_id IS NULL)
        OR (user_id IS NOT NULL AND course_id IS NOT NULL)
    );

-- NULLs never collide in a plain UNIQUE constraint, so replace the old
-- uniqueness rules with ones that treat "global" as a value of its own.
ALTER TABLE public.ml_models DROP CONSTRAINT IF EXISTS uq_ml_model_version;
DROP INDEX IF EXISTS public.uq_ml_models_one_active;

CREATE UNIQUE INDEX IF NOT EXISTS uq_ml_models_version
    ON public.ml_models (
        COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::UUID),
        COALESCE(course_id, '00000000-0000-0000-0000-000000000000'::UUID),
        model_type,
        version
    );

CREATE UNIQUE INDEX IF NOT EXISTS uq_ml_models_one_active
    ON public.ml_models (
        COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::UUID),
        COALESCE(course_id, '00000000-0000-0000-0000-000000000000'::UUID),
        model_type
    )
    WHERE is_active;

-- Students can read their own models and the global ones (the global model
-- holds only aggregate metrics, no personal data).
DROP POLICY IF EXISTS ml_models_owner_select ON public.ml_models;
CREATE POLICY ml_models_owner_select ON public.ml_models
    FOR SELECT TO authenticated
    USING (user_id IS NULL OR user_id = (SELECT auth.uid()));

COMMIT;