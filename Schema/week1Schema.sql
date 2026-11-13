
-- =====================================================
-- COURSEMIND AI
-- WEEK 1: AUTHENTICATION + USER + COURSE MANAGEMENT
-- DATABASE: SUPABASE POSTGRESQL
-- =====================================================


-- =====================================================
-- 1. PROFILES TABLE
-- =====================================================

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    full_name VARCHAR(150) NOT NULL,

    role VARCHAR(20) NOT NULL DEFAULT 'user'
        CHECK (role IN ('admin', 'user')),

    avatar_url TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =====================================================
-- 2. COURSES TABLE
-- =====================================================

CREATE TABLE public.courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    title VARCHAR(200) NOT NULL,

    course_code VARCHAR(50),

    description TEXT,

    semester VARCHAR(50),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =====================================================
-- 3. INDEXES
-- =====================================================

CREATE INDEX idx_courses_user_id
ON public.courses(user_id);

CREATE INDEX idx_courses_created_at
ON public.courses(created_at DESC);

CREATE INDEX idx_profiles_role
ON public.profiles(role);


-- =====================================================
-- 4. UPDATED_AT TRIGGER FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


-- Apply updated_at trigger to profiles

CREATE TRIGGER set_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();


-- Apply updated_at trigger to courses

CREATE TRIGGER set_courses_updated_at
BEFORE UPDATE ON public.courses
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();


-- =====================================================
-- 5. AUTOMATIC PROFILE CREATION
-- =====================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (
        id,
        full_name,
        role
    )
    VALUES (
        NEW.id,
        COALESCE(
            NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''),
            'New User'
        ),
        'user'
    );

    RETURN NEW;
END;
$$;


CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();


-- =====================================================
-- 6. ADMIN CHECK FUNCTION
-- =====================================================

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


-- =====================================================
-- 7. ENABLE ROW LEVEL SECURITY
-- =====================================================

ALTER TABLE public.profiles
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.courses
ENABLE ROW LEVEL SECURITY;


-- =====================================================
-- 8. PROFILES POLICIES
-- =====================================================

-- Users can view their own profiles.
-- Admins can view all profiles.

CREATE POLICY "profiles_select_policy"
ON public.profiles
FOR SELECT
TO authenticated
USING (
    id = (SELECT auth.uid())
    OR public.is_admin()
);


-- Users can update their own profile.
-- Admins can update other users' profiles.
-- Role changes are restricted separately below.

CREATE POLICY "profiles_update_policy"
ON public.profiles
FOR UPDATE
TO authenticated
USING (
    id = (SELECT auth.uid())
    OR public.is_admin()
)
WITH CHECK (
    id = (SELECT auth.uid())
    OR public.is_admin()
);


-- =====================================================
-- 9. PROTECT ROLE COLUMN
-- =====================================================

-- Prevent authenticated users from changing their role
-- through ordinary profile updates.

REVOKE UPDATE ON public.profiles FROM authenticated;

GRANT UPDATE (full_name, avatar_url)
ON public.profiles
TO authenticated;


-- =====================================================
-- 10. COURSES POLICIES
-- =====================================================

-- Users can view their own courses.
-- Admins can view all courses.

CREATE POLICY "courses_select_policy"
ON public.courses
FOR SELECT
TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR public.is_admin()
);


-- Normal users can create courses for themselves.

CREATE POLICY "courses_insert_policy"
ON public.courses
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = (SELECT auth.uid())
);


-- Users can update their own courses.
-- Admins can update any course.

CREATE POLICY "courses_update_policy"
ON public.courses
FOR UPDATE
TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR public.is_admin()
)
WITH CHECK (
    user_id = (SELECT auth.uid())
    OR public.is_admin()
);


-- Users can delete their own courses.
-- Admins can delete any course.

CREATE POLICY "courses_delete_policy"
ON public.courses
FOR DELETE
TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR public.is_admin()
);


-- =====================================================
-- 11. GRANT TABLE PERMISSIONS
-- =====================================================

GRANT SELECT
ON public.profiles
TO authenticated;

GRANT SELECT, INSERT, DELETE
ON public.courses
TO authenticated;

GRANT UPDATE (title, course_code, description, semester)
ON public.courses
TO authenticated;

-- =====================================================
-- 11B. HARDEN COURSES UPDATE PRIVILEGES
-- =====================================================

-- Supabase grants full table privileges to "authenticated" by default.
-- Remove table-wide UPDATE so only the whitelisted columns remain editable.

REVOKE UPDATE ON public.courses FROM authenticated;

GRANT UPDATE (title, course_code, description, semester)
ON public.courses
TO authenticated;

-- =====================================================
-- 12. SCHEMA COMPLETED
-- =====================================================
