# CourseMind AI — Backend

Detailed technical documentation for the CourseMind AI REST API.

> **Scope:** This document describes the backend repository in `CourseMind_AI_Backend_Repo-main`. It is based on the source files, route definitions, configuration, scripts, tests, and SQL schema included in the uploaded repository. It does not describe the separate Python AI Services application except where the Node.js backend communicates with it.
>
> **Important:** This README is documentation only. It does not require or make changes to application source code.

---

## 1. What this backend does

The CourseMind AI backend is the central REST API between the React frontend, Supabase, and the separate Python AI Services application.

It is responsible for:

- User registration, login, session refresh, logout, password recovery, and profile management.
- Verifying access tokens and enforcing user roles and account suspension.
- Creating and managing courses.
- Uploading, listing, downloading, retrying, and deleting course documents.
- Managing syllabus topics and prerequisite relationships.
- Managing past-paper questions and topic mappings.
- Calling the AI Services application for chat, question generation, practice, study-plan agents, and other AI-powered workflows.
- Providing analytics, topic priority, coverage, preparation gaps, paper insights, and knowledge-map data.
- Exposing ML training, status, classification, difficulty prediction, readiness, and learning-pattern endpoints.
- Managing notifications, practice history, admin operations, and AI usage limits.

The backend does not itself implement the Gemini/RAG document-processing engine. Those AI operations are delegated to the separate FastAPI AI Services application through the internal AI client.

## 2. Technology stack

| Area | Technology | Purpose |
|---|---|---|
| Runtime | Node.js 20 or later | JavaScript server runtime |
| API framework | Express 5 | HTTP routing and middleware |
| Database and authentication | Supabase | PostgreSQL, Auth, Storage, and RPC functions |
| Validation | Zod 4 | Request parameter, query, and body validation |
| Security headers | Helmet | HTTP security headers |
| CORS | cors | Frontend-origin access policy |
| Rate limiting | express-rate-limit | Request throttling |
| File upload | Multer | Receiving PDF uploads |
| Logging | Pino, pino-http | Structured application and HTTP logs |
| Environment loading | dotenv | Loading `.env` values |
| Testing | Vitest | Unit and integration tests |
| HTTP test client | Supertest | Testing Express endpoints |
| Coverage | V8 / `@vitest/coverage-v8` | Test coverage reporting |

The repository uses JavaScript ES modules (`"type": "module"`).

## 3. High-level architecture

```text
React Frontend
      |
      | HTTPS / JSON / Bearer access token
      v
Node.js + Express Backend
      |
      +--> Middleware
      |      - Request logging and request ID
      |      - CORS and Helmet
      |      - Rate limiting
      |      - Authentication and authorization
      |      - Zod validation
      |      - AI usage quota
      |
      +--> Feature modules
      |      - Auth
      |      - Courses
      |      - Documents
      |      - Topics and prerequisites
      |      - Past questions
      |      - AI and practice
      |      - Analytics and ML
      |      - Notifications
      |      - Admin
      |
      +--> Supabase
      |      - Auth
      |      - PostgreSQL
      |      - Row Level Security
      |      - Storage
      |      - Database RPC functions
      |
      +--> Python AI Services
             - Internal AI API
             - Gemini-powered operations
             - RAG and embeddings
             - Document processing workflows
             - AI agents and ML operations
```

### 3.1 Request lifecycle

A typical authenticated request follows this sequence:

1. The frontend sends a request to `/api/v1/...`.
2. The global API rate limiter checks the request.
3. HTTP logging assigns or accepts an `X-Request-Id`.
4. Security and CORS middleware process the request.
5. Route-level middleware authenticates the Bearer token when required.
6. Zod validates route parameters, query parameters, and request body.
7. The controller receives the validated request and invokes the service.
8. The service applies business rules and calls a repository or the AI client.
9. A repository performs the Supabase operation using the appropriate client.
10. The controller returns a standard success response.
11. Errors are normalized by the centralized error handler.

### 3.2 Backend and AI Services are separate

The Node.js backend and Python AI Services are separate applications:

- **Node.js backend:** public application API, authentication, user/course data access, authorization, quotas, and frontend-facing endpoints.
- **Python AI Services:** internal AI operations, RAG, embeddings, document extraction, generated practice, agents, and model operations.

The backend uses `AI_SERVICE_URL` to locate the Python service and `AI_INTERNAL_KEY` to authenticate internal requests. The internal key must match the key configured in the AI Services environment.

---

## 4. Repository structure

```text
CourseMind_AI_Backend_Repo/
│
├── src/
│   ├── app.js
│   ├── server.js
│   │
│   ├── config/
│   │   ├── env.js
│   │   ├── logger.js
│   │   └── supabase.js
│   │
│   ├── middleware/
│   │   ├── aiUsageQuota.js
│   │   ├── authenticate.js
│   │   ├── authorize.js
│   │   ├── errorHandler.js
│   │   ├── notFound.js
│   │   ├── rateLimiter.js
│   │   └── validateRequest.js
│   │
│   ├── modules/
│   │   ├── admin/
│   │   ├── ai/
│   │   ├── analytics/
│   │   ├── auth/
│   │   ├── courses/
│   │   ├── documents/
│   │   ├── ml/
│   │   ├── notifications/
│   │   ├── past-questions/
│   │   ├── practice/
│   │   └── topics/
│   │
│   ├── routes/
│   │   └── index.js
│   │
│   └── shared/
│       ├── constants/
│       ├── errors/
│       ├── utils/
│       └── validators/
│
├── scripts/
│   ├── seed-admin.js
│   └── verify-supabase.js
│
├── Schema/
│   └── CourseMind Ai schema update 11-22-2026 version 3.0 updated.sql
│
├── SchemaDocs/
│   └── CourseMind_Week1_Schema_Explained.docx
│
├── docs/
│   └── implementation/
│
├── tests/
│   ├── helpers/
│   ├── integration/
│   └── unit/
│
├── .env.example
├── package.json
├── package-lock.json
└── vitest.config.js
```

### 4.1 What the main directories contain

| Directory | Responsibility |
|---|---|
| `src/config` | Environment configuration, logger, and Supabase clients |
| `src/middleware` | Authentication, role checks, validation, rate limits, quotas, and errors |
| `src/modules` | Feature-specific routes, controllers, services, repositories, and validation |
| `src/routes` | Registers feature routers under the API base path |
| `src/shared/constants` | Shared role, account-status, and error-code constants |
| `src/shared/errors` | Application error classes |
| `src/shared/utils` | Response formatting, pagination, and database-error helpers |
| `src/shared/validators` | Reusable Zod validators |
| `scripts` | Supabase verification and admin-account setup scripts |
| `Schema` | SQL schema supplied with this repository |
| `tests/unit` | Isolated unit tests |
| `tests/integration` | API and Supabase-oriented integration tests |
| `tests/helpers` | Shared test setup, API helpers, test users, and AI mocks |

### 4.2 Feature module pattern

Most feature modules use a layered structure:

```text
feature/
├── feature.routes.js
├── feature.controller.js
├── feature.service.js
├── feature.repository.js
└── feature.validation.js
```

Not every module has every file. For example, some modules have specialized repositories or multiple controllers.

- **Routes:** define HTTP methods, URL paths, and middleware.
- **Validation:** define request schemas with Zod.
- **Controller:** handles HTTP input/output and calls the service.
- **Service:** contains business rules and coordinates operations.
- **Repository:** contains database access where the module uses a repository layer.

This separation makes route handling, business rules, and database operations easier to maintain and test.

---

## 5. Application entry points

### `src/server.js`

This is the executable entry point. It:

- Imports the Express application.
- Starts listening on the configured port.
- Logs the server startup.
- Handles server startup errors.
- Handles `SIGTERM` and `SIGINT` for graceful shutdown.
- Logs unhandled promise rejections.
- Exits after uncaught exceptions.

### `src/app.js`

This creates and configures the Express application. It:

- Configures proxy trust for production deployments.
- Adds structured HTTP request logging.
- Creates or accepts a request ID and returns it in `X-Request-Id`.
- Adds Helmet security headers.
- Configures CORS.
- Parses JSON request bodies with a 1 MB limit.
- Mounts all API routes under `/api/v1`.
- Registers not-found and centralized error middleware.

The allowed origins are currently defined directly in `src/app.js`:

- `http://localhost:5173`
- `https://course-mind-ai-frontend-repo.vercel.app`

If the frontend origin changes, the backend CORS configuration must be reviewed and updated deliberately.

---

## 6. Environment variables

Create a `.env` file in the backend project root. Start from `.env.example`.

### 6.1 Variables read by the application

| Variable | Required | Default / behavior | Purpose |
|---|---:|---|---|
| `NODE_ENV` | No | `development` | Environment mode |
| `PORT` | No | `5000` | HTTP server port |
| `CLIENT_URL` | No | `http://localhost:5173` | Frontend URL list used for password-reset fallback and related configuration |
| `PASSWORD_RESET_REDIRECT_URL` | No | First `CLIENT_URL` value plus `/reset-password` | Redirect target for password recovery |
| `LOG_LEVEL` | No | `debug` in development, `info` in production, `silent` in tests | Pino log verbosity |
| `SUPABASE_URL` | Yes | None | Supabase project URL |
| `SUPABASE_ANON_KEY` | Yes | None | Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | None | Server-side Supabase service-role key |
| `AI_SERVICE_URL` | No | `http://localhost:8000` | Base URL of the Python AI Services API |
| `AI_INTERNAL_KEY` | No at startup | Empty string | Shared secret used for internal AI-service requests |
| `AI_TIMEOUT_MS` | No | 20,000 ms | General AI-service request timeout |
| `AI_MCQ_TIMEOUT_MS` | No | 60,000 ms | MCQ/practice AI request timeout |
| `AI_ML_TIMEOUT_MS` | No | 60,000 ms | ML AI-service request timeout |
| `DAILY_AI_LIMIT` | No | 100 | Daily AI usage limit per user |
| `IDEMPOTENCY_WINDOW_SECONDS` | No | 120 seconds | Idempotency-key retention window |

**Configuration observations from the supplied repository:**

- `.env.example` contains `DAILY_AI_LIMIT` twice. Keep only one copy in your local `.env`.
- `.env.example` does not list `AI_TIMEOUT_MS`, although `src/config/env.js` reads it. Add it to your local environment only if you need to override the 20-second default.
- `AI_INTERNAL_KEY` is not required by the startup validation, but AI-service calls need the correct shared key to work.
- `CLIENT_URL` is used by the password-reset redirect fallback. The CORS allowlist itself is currently hardcoded in `src/app.js`; changing `CLIENT_URL` alone does not add a new CORS origin.
- The admin seeding script additionally reads `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optional `ADMIN_NAME`.

### 6.2 Example local `.env`

Replace the placeholders with your own Supabase project values. Do not commit this file.

```env
NODE_ENV=development
PORT=5000

CLIENT_URL=http://localhost:5173
PASSWORD_RESET_REDIRECT_URL=http://localhost:5173/reset-password

LOG_LEVEL=debug

SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY

AI_SERVICE_URL=http://localhost:8000
AI_INTERNAL_KEY=YOUR_SHARED_INTERNAL_KEY

AI_TIMEOUT_MS=20000
AI_MCQ_TIMEOUT_MS=60000
AI_ML_TIMEOUT_MS=60000

DAILY_AI_LIMIT=100
IDEMPOTENCY_WINDOW_SECONDS=120
```

The `AI_INTERNAL_KEY` value must be the same in the Node.js backend `.env` and the Python AI Services `.env`.

### 6.3 Secrets and key handling

- Never commit `.env`.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` in frontend code.
- Never send `AI_INTERNAL_KEY` to the browser.
- Keep production secrets in the hosting provider's environment-variable settings.
- Rotate any key that has been accidentally exposed.

---

## 7. Supabase integration and data access

The backend uses `@supabase/supabase-js`.

### 7.1 Three Supabase client patterns

`src/config/supabase.js` exports three important utilities:

| Export | Key / identity | Intended use |
|---|---|---|
| `supabaseAdmin` | Service-role key | Trusted administrative operations |
| `createAnonClient()` | Anon key | Sign-up and sign-in flows |
| `createUserClient(accessToken)` | Anon key plus user's Bearer JWT | Database operations performed as the authenticated user |

### 7.2 Why the user client matters

For normal user-facing database operations, the backend creates a Supabase client carrying the user's access token. Supabase/PostgreSQL can then evaluate the user's identity and apply Row Level Security (RLS).

This means the backend should not casually replace user-scoped database operations with the service-role client. The service-role key bypasses RLS and must remain restricted to trusted server-side operations.

### 7.3 Authentication middleware attaches request context

After a successful `authenticate` middleware call, controllers and services can use:

- `req.user`: user ID, email, full name, role, and avatar URL.
- `req.accessToken`: verified access token.
- `req.db`: Supabase client operating as that user, so RLS applies.

### 7.4 Database schema

The repository includes a SQL schema file under:

`Schema/CourseMind Ai schema update 11-22-2026 version 3.0 updated.sql`

It also includes an explanatory schema document under `SchemaDocs/`.

The backend expects the database objects, policies, triggers, and RPC functions referenced by its repositories and scripts to exist in the Supabase project. Installing npm packages does not create the database schema.

Before running the application against a new Supabase project:

1. Review the supplied SQL schema and schema notes.
2. Confirm that the SQL corresponds to the version of the backend being deployed.
3. Apply the required schema and migrations using your normal database migration process.
4. Confirm that RLS policies and triggers are enabled as intended.
5. Run the Supabase verification script.
6. Review any additional RPCs or objects used by the AI Services application as well.

Do not assume that the SQL file is automatically applied by the Node.js server.

### 7.5 RPC dependencies

The backend source explicitly calls the following RPCs in relevant workflows:

- `consume_ai_usage` — atomically checks and consumes a user's daily AI quota.

The verification script also checks behavior and database setup around the supplied schema. Other feature repositories may rely on additional tables, views, triggers, or functions. Use the included SQL and repository implementations as the source of truth when setting up a new database.

---

## 8. Authentication and authorization

### 8.1 Authentication flow

1. The user registers or logs in through Supabase Auth via the backend.
2. Supabase returns an access token and session information.
3. The frontend stores and sends the access token according to its authentication implementation.
4. Protected API requests include:

```http
Authorization: Bearer YOUR_ACCESS_TOKEN
```

5. The `authenticate` middleware verifies the token with Supabase Auth.
6. It loads the user's profile.
7. It checks whether the account is suspended.
8. It creates `req.db` using the user's token.
9. It attaches the authenticated user context to the request.

### 8.2 Role authorization

The `authorize` middleware checks `req.user.role` against the allowed roles. Admin routes use both:

```text
authenticate -> authorize(ADMIN) -> route handler
```

A valid login alone does not grant admin access.

### 8.3 Account suspension

The authentication middleware checks the profile's `account_status`. Suspended accounts are rejected even if their access token has not expired. Supabase Auth's banned-user response is also translated into an account-suspension response where applicable.

### 8.4 Authentication endpoints

Base path: `/api/v1/auth`

| Method | Endpoint | Authentication | Purpose |
|---|---|---|---|
| POST | `/register` | No | Create a user account |
| POST | `/login` | No | Sign in |
| POST | `/refresh` | No | Refresh an authentication session |
| POST | `/forgot-password` | No | Request password recovery |
| POST | `/reset-password` | No | Set a new password using the recovery flow |
| POST | `/logout` | Yes | Sign out the authenticated user |
| GET | `/me` | Yes | Get the current user's profile |
| PATCH | `/me` | Yes | Update the current user's profile |
| DELETE | `/me` | Yes | Delete the current user's account |

The exact request fields and constraints are defined in `src/modules/auth/auth.validation.js`.

---

## 9. Middleware and cross-cutting behavior

| Middleware | Responsibility |
|---|---|
| `authenticate` | Verifies the Supabase access token, loads profile, checks suspension, and attaches user-scoped DB client |
| `authorize` | Restricts access by role |
| `validateRequest` | Validates params, query, and body using Zod schemas |
| `aiUsageQuota` | Consumes/checks the user's daily AI quota through Supabase RPC |
| `rateLimiter` | Exposes rate limiters used by the API, auth, registration, and ML training routes |
| `notFound` | Handles unmatched routes |
| `errorHandler` | Converts known and unknown errors into consistent JSON responses |

### 9.1 Global API rate limiting

The app mounts `apiLimiter` for all routes under `/api/v1`. Additional route-specific limiters are used for sensitive or expensive operations, including authentication, registration, and ML training.

The exact thresholds are configured in `src/middleware/rateLimiter.js`. Check that file before changing or documenting deployment-specific rate limits.

### 9.2 AI usage quota

The `aiUsageQuota` middleware calls the Supabase RPC `consume_ai_usage` with:

- The authenticated user's ID.
- The configured `DAILY_AI_LIMIT`.

If the quota is exceeded, the API returns a Too Many Requests error. Successful quota checks expose the remaining allowance in:

```http
X-AI-Requests-Remaining: number
```

Quota middleware is applied to selected AI generation and document-processing routes. Not every endpoint under the AI route prefix necessarily consumes quota.

### 9.3 Request IDs and logs

The backend accepts a valid incoming `X-Request-Id` (up to 100 characters) or generates a UUID. It returns the ID in the response header and includes it in error responses. This ID helps correlate frontend reports with backend logs.

### 9.4 CORS

The current allowlist is defined in `src/app.js`. The configured methods are GET, POST, PUT, PATCH, DELETE, and OPTIONS. Allowed headers include Content-Type, Authorization, and Idempotency-Key. Exposed response headers include AI quota remaining, Idempotency-Key, and X-Request-Id.

---

## 10. Feature modules

### 10.1 Courses

Files are under `src/modules/courses/`.

Responsibilities:

- List the authenticated user's courses.
- Create a course.
- Retrieve course details.
- Update a course.
- Delete a course.
- Validate pagination, filtering, and course input.

Routes use `/api/v1/courses`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/courses` | List the current user's courses |
| POST | `/courses` | Create a course |
| GET | `/courses/:id` | Get course details |
| PATCH | `/courses/:id` | Update a course |
| DELETE | `/courses/:id` | Delete a course |

The list route validates query parameters through `listCoursesQuerySchema`. Refer to `course.validation.js` for accepted filters and fields.

### 10.2 Documents

Files are under `src/modules/documents/`.

Responsibilities:

- Receive PDF uploads.
- Validate upload metadata.
- Store document files using the configured Supabase Storage integration.
- Persist document metadata.
- List documents belonging to a course.
- Retrieve document details.
- Generate a download response/link.
- Retry document processing.
- Retry extraction.
- Delete a document.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/courses/:courseId/documents` | Upload a course document |
| GET | `/courses/:courseId/documents` | List course documents |
| GET | `/documents/:id` | Get document details |
| GET | `/documents/:id/download` | Download a document |
| POST | `/documents/:id/retry` | Retry document processing |
| POST | `/documents/:id/extraction/retry` | Retry extraction |
| DELETE | `/documents/:id` | Delete a document |

The upload route uses `uploadPdf` middleware from `document.upload.js`. It also applies the AI usage quota middleware before the controller handles the upload.

**Processing boundary:** The Node backend handles the user-facing upload and retry API. The separate Python AI Services application performs the AI document processing workflow. Keep both applications running when testing end-to-end document ingestion.

### 10.3 Topics and prerequisites

Files are under `src/modules/topics/`.

Responsibilities:

- List course topics.
- Create topics.
- Update topics.
- Delete topics.
- List prerequisite relationships.
- Add prerequisite relationships.
- Remove prerequisite relationships.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/courses/:courseId/topics` | List course topics |
| POST | `/courses/:courseId/topics` | Create a topic |
| PATCH | `/topics/:id` | Update a topic |
| DELETE | `/topics/:id` | Delete a topic |
| GET | `/courses/:courseId/prerequisites` | List prerequisite relationships |
| POST | `/courses/:courseId/prerequisites` | Add a prerequisite relationship |
| DELETE | `/prerequisites/:id` | Remove a prerequisite relationship |

### 10.4 Past-paper questions

Files are under `src/modules/past-questions/`.

Responsibilities:

- List questions for a course.
- Create a past-paper question.
- Update and delete questions.
- Map a question to one or more syllabus topics.
- Confirm a suggested topic mapping.
- Remove a topic mapping.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/courses/:courseId/past-questions` | List course past-paper questions |
| POST | `/courses/:courseId/past-questions` | Create a past-paper question |
| PATCH | `/past-questions/:id` | Update a question |
| DELETE | `/past-questions/:id` | Delete a question |
| POST | `/past-questions/:id/topics` | Map a question to a topic |
| POST | `/past-questions/:id/topics/:topicId/confirm` | Confirm a topic mapping |
| DELETE | `/past-questions/:id/topics/:topicId` | Remove a topic mapping |

### 10.5 AI chat, practice, agents, and quiz duel

Files are under `src/modules/ai/`.

All routes in this module are mounted under:

`/api/v1/courses/:id/ai`

The router applies authentication to all its endpoints. Selected generation endpoints also apply the AI quota middleware.

**Topic statistics and chat**

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/topic-stats` | Get course topic statistics |
| POST | `/chat` | Send a chat message |
| GET | `/chat/sessions` | List chat sessions |
| GET | `/chat/sessions/:sessionId` | Get a chat session and its messages |
| GET | `/activity-history` | Get AI activity history |

**Practice question generation and sessions**

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/practice/generate` | Generate practice questions |
| POST | `/practice/questions` | List/select questions |
| POST | `/practice/sessions` | Start a practice session |
| POST | `/practice/sessions/:sessionId/attempts` | Submit a practice attempt |
| POST | `/practice/sessions/:sessionId/report` | Get a practice session report |

**Practice formats**

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/practice/formats/generate` | Generate format-specific questions |
| POST | `/practice/formats/sessions` | Start a format-based practice session |
| POST | `/practice/formats/sessions/:sessionId/attempts` | Submit a format-based attempt |

**Branch-based practice**

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/practice/topics/:topicId/branch-session` | Start topic branch practice |

**Agents and study planning**

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/agents/dashboard` | Generate an agent dashboard |
| GET | `/agents/course-dashboard` | Retrieve course dashboard data |
| POST | `/agents/prerequisites/:topicId` | Find prerequisite path for a topic |
| POST | `/agents/syllabus/:topicId/subtree` | Retrieve a syllabus topic subtree |
| POST | `/agents/study-plan/generate` | Generate a study plan |
| POST | `/agents/study-plan/current` | Retrieve the current study plan |
| POST | `/agents/study-plan/complete` | Mark a study-plan item complete |
| PATCH | `/agents/study-plan/items/:itemId` | Update a study-plan item |

**Quiz duel**

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/quiz-duel/start` | Start a quiz-duel game |
| POST | `/quiz-duel/answer` | Submit a quiz-duel answer |

These routes are frontend-facing Node API endpoints. The AI client communicates with the Python service for the AI operations that are implemented there.

### 10.6 Practice history

Files are under `src/modules/practice/`.

Mounted under `/api/v1/courses/:id/practice`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/attempts` | Retrieve practice attempt history |
| GET | `/incorrect` | Retrieve incorrectly answered questions |

### 10.7 Past-paper practice

Files are under `src/modules/practice/`.

Mounted under `/api/v1/courses/:id/ai/practice/past-paper`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/questions` | List past-paper practice questions |
| POST | `/sessions` | Start a past-paper practice session |
| POST | `/sessions/:sessionId/attempts` | Submit a written answer |

### 10.8 Analytics and insights

Files are under `src/modules/analytics/`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/courses/:courseId/topics/:topicId/evidence` | Evidence behind topic frequency |
| GET | `/courses/:courseId/priority` | Topic priority ranking and factor breakdown |
| GET | `/courses/:courseId/priority/weights` | Read priority weights |
| PUT | `/courses/:courseId/priority/weights` | Update priority weights |
| GET | `/courses/:courseId/topics/:topicId/material/suggestions` | Suggest lecture/document material for a topic |
| POST | `/courses/:courseId/topics/:topicId/material` | Create or accept a topic-material link |
| GET | `/courses/:courseId/coverage` | Course topic coverage |
| GET | `/courses/:courseId/gaps` | Preparation gaps and reasons |
| GET | `/courses/:courseId/paper-insights` | Past-paper frequency and marks insights |
| GET | `/courses/:courseId/knowledge-map` | Course knowledge map |
| GET | `/courses/:courseId/knowledge-map/topics/:topicId` | Knowledge-map details for one topic |

### 10.9 Machine learning

Files are under `src/modules/ml/`.

**Course-level ML routes**

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/courses/:courseId/ml/topic-classifier/train` | Train and compare topic-classification models |
| GET | `/courses/:courseId/ml/status` | Topic-classifier status and metrics |
| POST | `/courses/:courseId/ml/classify-questions` | Suggest topics for past-paper questions |
| POST | `/courses/:courseId/ml/difficulty/train` | Train difficulty models |
| GET | `/courses/:courseId/ml/difficulty/status` | Difficulty-model status |
| POST | `/courses/:courseId/ml/difficulty/predict` | Predict question difficulty |
| GET | `/courses/:courseId/ml/readiness` | Student performance readiness prediction |
| GET | `/courses/:courseId/ml/learning-patterns` | Course learning-pattern assignments |

**Global learning-pattern routes**

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/ml/patterns/train` | Train the global learning-pattern model |
| GET | `/ml/patterns/status` | Get learning-pattern model status |

**Admin-only performance model routes**

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/admin/ml/performance/train` | Train the pooled performance model |
| GET | `/admin/ml/performance/status` | Get pooled performance model status |

ML training endpoints use a dedicated rate limiter. The admin performance model routes require the admin role because they operate on pooled student-answer data.

### 10.10 Notifications

Files are under `src/modules/notifications/`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/notifications` | List notifications and unread count |
| PATCH | `/notifications/:id/read` | Mark one notification as read |

The list endpoint accepts query parameters validated by `notificationQuerySchema`. The repository's current route set does not define a mark-all-as-read endpoint.

### 10.11 Admin

Files are under `src/modules/admin/`.

All routes under `/api/v1/admin` require authentication and the admin role.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/stats` | Platform statistics |
| GET | `/admin/users` | List users |
| GET | `/admin/courses` | List courses |
| GET | `/admin/jobs` | Processing-job monitoring |
| POST | `/admin/users/:id/suspend` | Suspend a user |
| POST | `/admin/users/:id/restore` | Restore a suspended user |

The admin ML routes are registered separately under `/api/v1/admin/ml`.

### 10.12 Health

| Method | Endpoint | Authentication | Purpose |
|---|---|---|---|
| GET | `/api/v1/health` | Public | Basic API process health |
| GET | `/api/v1/health/full` | See controller implementation | Full dependency health information |

The basic health endpoint reports status, process uptime, and a timestamp. The full health controller is in `src/modules/admin/health.controller.js` and should be used to inspect external dependencies as implemented there.

---

## 11. AI service communication

The Node backend has an AI client in:

`src/modules/ai/ai.client.js`

The AI module's service/controller layer uses this client to communicate with the separate Python AI Services application.

Relevant environment settings:

- `AI_SERVICE_URL`
- `AI_INTERNAL_KEY`
- `AI_TIMEOUT_MS`
- `AI_MCQ_TIMEOUT_MS`
- `AI_ML_TIMEOUT_MS`

### 11.1 Local service URLs

The repository defaults to:

- Node.js backend: `http://localhost:5000`
- Python AI Services: `http://localhost:8000`

The frontend should call the Node.js API, not bypass it for normal application workflows. The backend is responsible for authenticating the user, enforcing quotas, and applying application access rules before invoking internal AI operations.

### 11.2 Internal key

`AI_INTERNAL_KEY` is a server-to-server secret. Configure the same value in both applications. Do not expose it in a frontend environment variable or browser request.

### 11.3 Timeout behavior

AI operations may take longer than ordinary CRUD requests. The backend has separate timeout settings for general AI calls, MCQ operations, and ML operations. If an AI request times out, check both the Node backend logs and Python AI Services logs.

---

## 12. Standard API response format

### 12.1 Successful response

The shared `sendSuccess` helper returns:

```json
{
  "success": true,
  "data": {},
  "meta": {}
}
```

`meta` is included when supplied by the controller, commonly for pagination or other response metadata.

### 12.2 Error response

The centralized error handler returns a consistent structure:

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Readable error message",
    "details": {},
    "request_id": "request-id"
  }
}
```

Optional fields such as `details` are included only when present. In non-production mode, unexpected errors may include debug information. Production responses do not expose the internal stack trace.

### 12.3 Validation errors

Invalid request parameters, query strings, or bodies are rejected by `validateRequest` using the module's Zod schemas. Check the relevant `*.validation.js` file to determine the exact required fields and constraints.

### 12.4 Pagination

Shared pagination utilities are located in `src/shared/utils/pagination.js`. Individual route schemas determine which query parameters are accepted. Do not assume every list endpoint uses identical pagination fields.

---

## 13. Local setup on Windows

### Prerequisites

Install:

1. Node.js 20 or later.
2. npm (included with Node.js).
3. A configured Supabase project.
4. The separate Python AI Services application if you want to test AI workflows end-to-end.

Verify Node and npm:

```powershell
node --version
npm --version
```

The Node version must satisfy the `engines` requirement in `package.json` (`>=20`).

### Step 1 — Open the backend folder

Open PowerShell or the VS Code terminal and move into the backend directory:

```powershell
cd "D:\path\to\CourseMind_AI_Backend_Repo"
```

Use the actual folder path on your computer.

### Step 2 — Install dependencies

```powershell
npm install
```

This installs dependencies from `package.json` and uses `package-lock.json` to resolve the dependency tree.

For a clean deployment or CI install, use:

```powershell
npm ci
```

Use `npm ci` when the lockfile should be installed exactly; it removes the existing `node_modules` directory first.

### Step 3 — Create the environment file

```powershell
Copy-Item .env.example .env
```

Open `.env` and set at least:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

For AI workflows, also set:

- `AI_SERVICE_URL`
- `AI_INTERNAL_KEY`

Set the correct frontend reset URL if it differs from the local default.

### Step 4 — Verify Supabase configuration

```powershell
npm run verify:supabase
```

This script performs real operations against the configured Supabase project. It creates temporary test users, checks profile creation and RLS behavior, creates and modifies a test course, tests access isolation, and cleans up the users it created.

Run it against a development/test Supabase project, not a production project with real user data. The script requires working Auth, database tables, triggers, and policies.

### Step 5 — Start the backend

Development mode:

```powershell
npm run dev
```

The development script uses Node's watch mode and restarts the server when watched files change.

Production-style local start:

```powershell
npm start
```

### Step 6 — Check the server

Open:

```text
http://localhost:5000/api/v1/health
```

A successful response should have `success: true` and a `data` object containing status, uptime, and timestamp.

### Step 7 — Test protected routes

Use a valid Supabase access token:

```http
Authorization: Bearer YOUR_ACCESS_TOKEN
```

For example, call the current-user endpoint:

```http
GET http://localhost:5000/api/v1/auth/me
Authorization: Bearer YOUR_ACCESS_TOKEN
```

---

## 14. Running the backend with the other CourseMind services

For complete local application testing, the main services are:

| Service | Typical local address | Responsibility |
|---|---|---|
| React frontend | `http://localhost:5173` | User interface |
| Node.js backend | `http://localhost:5000` | Public REST API |
| Python AI Services | `http://localhost:8000` | Internal AI and ML operations |
| Supabase | Hosted project URL | Auth, database, storage, and RPCs |

Recommended startup sequence:

1. Confirm Supabase configuration and schema.
2. Start the Python AI Services application.
3. Start the Node.js backend.
4. Start the React frontend.
5. Sign in and test a normal course workflow.
6. Test an AI workflow and confirm that the Node backend can reach the Python service.

If the backend is deployed remotely, `AI_SERVICE_URL` must point to a reachable deployed AI Services URL rather than `localhost`. In a hosted backend, `localhost` refers to the backend container/instance itself.

---

## 15. Testing

The repository uses Vitest and Supertest.

### 15.1 Run all tests

```powershell
npm test
```

### 15.2 Run unit tests only

```powershell
npm run test:unit
```

### 15.3 Run integration tests only

```powershell
npm run test:integration
```

### 15.4 Run tests in watch mode

```powershell
npm run test:watch
```

### 15.5 Generate coverage

```powershell
npm run test:coverage
```

Coverage output is configured through the V8 provider and includes source files under `src/**/*.js`, excluding `src/server.js`.

### 15.6 Test configuration

`vitest.config.js` specifies:

- Node test environment.
- Test files under `tests/**/*.test.js`.
- Shared setup at `tests/helpers/setup.js`.
- 30-second test timeout.
- 60-second hook timeout.
- File parallelism disabled because integration files share a Supabase project.
- V8 coverage reporting.

The tests are grouped into:

- `tests/unit`: isolated behavior such as validation, middleware, service logic, errors, quota, idempotency, and AI client behavior.
- `tests/integration`: end-to-end API behavior across authentication, courses, documents, AI, analytics, ML, notifications, practice, admin, and health.
- `tests/helpers`: shared mocks and test utilities.

Integration tests may depend on configured test services and Supabase state. Review `tests/helpers/setup.js` and the individual test file before running against a real project.

---

## 16. Supabase verification script

Run:

```powershell
npm run verify:supabase
```

The script is more than a simple connectivity ping. It checks:

- Supabase `profiles` and `courses` tables are reachable.
- An anonymous client cannot read protected course data.
- Two temporary users can be created and signed in.
- A profile row is created for a new user with the expected default role.
- A user can create, list, update, and delete their own course.
- One user cannot read, update, or delete another user's course.
- A user cannot create a course owned by another user.
- A normal user cannot promote themselves to admin.
- Protected course fields cannot be modified by a normal user.

The script attempts to delete the temporary Auth users in a `finally` cleanup block.

**Important:** This script creates and deletes records in the Supabase project configured by `.env`. Use a development/test project.

---

## 17. Creating an administrator account

The repository includes:

```powershell
npm run seed:admin
```

Before running it, add these variables to `.env`:

```env
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=Use-A-Strong-Unique-Password
ADMIN_NAME=CourseMind Administrator
```

Then execute:

```powershell
npm run seed:admin
```

The script validates the credentials using the existing registration schema, checks whether the Auth user already exists, creates the account when needed, assigns the admin role in `profiles`, and tests that the credentials can sign in.

Use a secure password and remove or unset the seeding credentials after the administrator has been created. Do not expose these values in source control or deployment logs.

---

## 18. Troubleshooting

### 18.1 Missing required environment variables

**Symptom:** The server exits with a message listing missing variables.

**Cause:** `src/config/env.js` requires `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

**Resolution:**

1. Confirm `.env` exists in the backend root.
2. Confirm the variable names are exact.
3. Confirm values are not blank.
4. Restart the Node process after changing `.env`.

### 18.2 Cannot connect to Supabase

Check:

- `SUPABASE_URL` is the correct project URL.
- The anon and service-role keys belong to the same project.
- The machine has network access.
- The Supabase project is available.
- Required tables and SQL functions exist.

Run:

```powershell
npm run verify:supabase
```

### 18.3 Unauthorized response

Check:

- The frontend sends `Authorization: Bearer <access_token>`.
- The token is not empty, expired, or malformed.
- The user still exists in Supabase Auth.
- The user's `profiles` row exists.
- The account is not suspended.

### 18.4 Forbidden response on admin endpoints

A valid token is not enough. The user's profile must have the admin role expected by the backend. Use the admin seeding process or the authorized administrative procedure; do not make a normal user's profile self-assign an admin role.

### 18.5 CORS error in the browser

The current allowlist in `src/app.js` contains the local frontend origin and the configured production frontend origin listed in this README.

If your frontend uses a different host, port, or preview deployment URL, review and update the allowlist intentionally. `CLIENT_URL` does not automatically update this hardcoded allowlist.

### 18.6 AI requests fail

Check:

1. The Python AI Services application is running.
2. `AI_SERVICE_URL` points to the correct reachable address.
3. `AI_INTERNAL_KEY` matches on both applications.
4. The AI service's own environment variables are configured.
5. The relevant AI endpoint is available in the Python service.
6. The request has not exceeded the user's daily AI quota.
7. The configured timeout is sufficient for the operation.

Check logs from both applications. A Node API route can be healthy while its downstream AI service is unavailable.

### 18.7 AI quota exceeded

The quota middleware calls the `consume_ai_usage` Supabase RPC. Check:

- `DAILY_AI_LIMIT`.
- The user's usage record and database function.
- The response header `X-AI-Requests-Remaining`.

A quota rejection is expected behavior when the configured daily limit has been consumed.

### 18.8 PDF upload or document processing fails

Check:

- The request uses the upload field and metadata expected by `document.upload.js` and `document.validation.js`.
- The PDF passes upload validation.
- Supabase Storage is configured and the expected bucket exists.
- The Python AI Services app is running and can access the same Supabase project.
- The document processing job and its error details are visible through the relevant admin/health workflows.

The Node backend upload route and Python processing worker are separate parts of the document pipeline.

### 18.9 Port already in use

Change `PORT` in `.env`, then restart:

```env
PORT=5001
```

The backend URL will then use port `5001`.

### 18.10 Tests fail

Check:

- Node.js version is 20 or later.
- Dependencies were installed from the current lockfile.
- Test environment variables and setup are correct.
- Integration tests are using the expected Supabase project.
- External services required by a test are available or mocked as expected.

Run a smaller test group first:

```powershell
npm run test:unit
```

Then run integration tests:

```powershell
npm run test:integration
```

---

## 19. Deployment considerations

Before deploying:

- Set `NODE_ENV=production`.
- Set `PORT` according to the hosting provider's runtime.
- Configure Supabase URL, anon key, and service-role key as server-side secrets.
- Configure the AI service URL and matching internal key.
- Set the production password-reset redirect URL.
- Review CORS origins in `src/app.js`.
- Confirm the production database schema, RLS policies, triggers, and RPC functions.
- Ensure the AI Services URL is reachable from the backend deployment.
- Keep service-role and internal AI keys out of frontend bundles.
- Verify health endpoints after deployment.
- Run tests and database verification in a suitable non-production environment before release.

The server uses `trust proxy` when `NODE_ENV` is production, which is relevant when deployed behind a trusted proxy/load balancer. Review the hosting provider's proxy behavior before changing this setting.

### Example production environment

```env
NODE_ENV=production
PORT=5000

CLIENT_URL=https://your-frontend-domain.example
PASSWORD_RESET_REDIRECT_URL=https://your-frontend-domain.example/reset-password

SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY

AI_SERVICE_URL=https://YOUR_AI_SERVICE_HOST
AI_INTERNAL_KEY=YOUR_SHARED_INTERNAL_KEY

DAILY_AI_LIMIT=100
AI_TIMEOUT_MS=20000
AI_MCQ_TIMEOUT_MS=60000
AI_ML_TIMEOUT_MS=60000
IDEMPOTENCY_WINDOW_SECONDS=120
```

Replace all example values. The example `PORT` is illustrative; use the port required by your hosting provider.

---

## 20. Package scripts reference

| Command | Description |
|---|---|
| `npm install` | Install dependencies |
| `npm ci` | Install exactly from the lockfile |
| `npm run dev` | Start development server with Node watch mode |
| `npm start` | Start server without watch mode |
| `npm test` | Run all tests once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:unit` | Run unit tests |
| `npm run test:integration` | Run integration tests |
| `npm run test:coverage` | Run tests and produce coverage |
| `npm run verify:supabase` | Check Supabase connectivity and key RLS behaviors |
| `npm run seed:admin` | Create/ensure an administrator account |

---

## 21. Important implementation notes

1. **Supabase service-role access bypasses RLS.** Use it only for trusted administrative workflows. Normal user data operations should use `req.db` or the user-scoped client.
2. **The backend is not the Python AI engine.** AI generation and processing are delegated to the separate AI Services application.
3. **The AI internal key is server-to-server only.** It must never be exposed to the frontend.
4. **The current CORS allowlist is hardcoded.** Update `src/app.js` when approved frontend origins change.
5. **The backend requires an existing Supabase schema.** Starting Express does not apply the SQL file or create database objects.
6. **The Supabase verification script mutates test data.** Run it against a development/test project.
7. **Some API routes are quota-limited and some are not.** The route middleware declarations determine where the quota is consumed.
8. **Request schemas are authoritative.** Consult the relevant `*.validation.js` file for exact request fields and constraints rather than guessing payloads from endpoint names.
9. **The repository's existing README is a concise overview.** This document expands it into setup, architecture, feature, security, API, and troubleshooting documentation.
10. **No source-code behavior is changed by this documentation.** Any future changes to endpoints, environment configuration, schema, or middleware should be reflected here after inspecting the implementation.

---

## 22. Quick start checklist

- [ ] Install Node.js 20 or later.
- [ ] Open the backend project folder.
- [ ] Run `npm install`.
- [ ] Copy `.env.example` to `.env`.
- [ ] Configure Supabase URL, anon key, and service-role key.
- [ ] Confirm the required Supabase schema, policies, triggers, and RPC functions exist.
- [ ] Configure `AI_SERVICE_URL` and the matching `AI_INTERNAL_KEY` if AI features are needed.
- [ ] Run `npm run verify:supabase` against a development/test project.
- [ ] Start Python AI Services if testing AI workflows.
- [ ] Run `npm run dev`.
- [ ] Open `http://localhost:5000/api/v1/health`.
- [ ] Start the frontend and test authentication.
- [ ] Run `npm test` before making or releasing backend changes.
