# CourseMind AI: Backend

REST API for CourseMind AI (Node.js, Express 5, Supabase).

## Setup

```bash
npm install
cp .env.example .env     # Windows: copy .env.example .env
# fill in the Supabase values in .env
npm run verify:supabase  # checks database connection and security rules
npm run dev              # http://localhost:5000/api/v1/health
```

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start with auto-restart |
| `npm start` | Start for production |
| `npm test` | Run tests |
| `npm run verify:supabase` | Verify Supabase connection and RLS |

## Architecture

`routes -> controller -> service -> repository -> Supabase`

- **routes**: URL mapping and middleware
- **validation**: Zod schemas, applied by `validateRequest`
- **controller**: HTTP only, no business logic
- **service**: business rules
- **repository**: the only layer that queries the database

User requests query Supabase with the user's own JWT (`req.db`), so Row Level
Security applies. The service-role client is used only for Auth Admin calls.

## API (base path `/api/v1`)

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | /health | - | Health check |
| GET | /health/full | - | Full dependency health check (API, DB, worker, AI) |
| POST | /auth/register | - | Register |
| POST | /auth/login | - | Login |
| POST | /auth/refresh | - | Refresh session |
| POST | /auth/logout | user | Logout |
| GET | /auth/me | user | Current user |
| PATCH | /auth/me | user | Update own profile |
| GET | /courses | user | List own courses (page, limit, search, sort_by, order) |
| POST | /courses | user | Create course |
| GET | /courses/:id | user | Course details (course dashboard) |
| PATCH | /courses/:id | user | Update course |
| DELETE | /courses/:id | user | Delete course |
| * | /courses/:id/ai/* | user | Course AI chat, practice generation, agents, study plan, quiz duel |
| * | /courses/:id/practice/* | user | Practice attempt history and incorrect questions |
| * | /courses/:id/ai/practice/past-paper/* | user | Past-paper practice sessions |
| * | /courses/:courseId/topics*, /topics*, /prerequisites* | user | Syllabus topics and prerequisites (`topic.routes.js`) |
| GET | /courses/:courseId/past-questions | user | List past-paper questions (supports `predicted_difficulty` filter) |
| POST | /courses/:courseId/past-questions | user | Create past-paper question |
| PATCH | /past-questions/:id | user | Update past-paper question |
| DELETE | /past-questions/:id | user | Delete past-paper question |
| POST | /past-questions/:id/topics | user | Map past-paper question to topic |
| POST | /past-questions/:id/topics/:topicId/confirm | user | Confirm AI-suggested topic mapping as manual |
| DELETE | /past-questions/:id/topics/:topicId | user | Unmap topic from past-paper question |
| * | /courses/:courseId/documents*, /documents* | user | Document upload, listing, download, retry (`document.routes.js`) |
| * | /courses/:courseId/priority*, /coverage, /gaps, /paper-insights, /knowledge-map* | user | Course analytics and insights (`analytics.routes.js`) |
| POST | /courses/:courseId/ml/topic-classifier/train | user | Train course topic classifier (rate-limited) |
| GET | /courses/:courseId/ml/status | user | Topic classifier model status |
| POST | /courses/:courseId/ml/classify-questions | user | Suggest topics for past-paper questions |
| POST | /courses/:courseId/ml/difficulty/train | user | Train course difficulty model (rate-limited) |
| GET | /courses/:courseId/ml/difficulty/status | user | Difficulty model status |
| POST | /courses/:courseId/ml/difficulty/predict | user | Predict difficulty for past-paper questions |
| GET | /courses/:courseId/ml/readiness | user | Student performance readiness prediction |
| POST | /ml/patterns/train | user | Train global learning-pattern model (rate-limited) |
| GET | /ml/patterns/status | user | Learning-pattern model status |
| GET | /courses/:courseId/ml/learning-patterns | user | Course learning-pattern assignments |
| POST | /admin/ml/performance/train | admin | Train global pooled performance model (rate-limited) |
| GET | /admin/ml/performance/status | admin | Global performance model status |
| GET | /admin/stats | admin | Platform statistics |
| GET | /admin/users | admin | List users |
| GET | /admin/courses | admin | List all courses |
| * | /notifications* | user | User notifications (`notification.routes.js`) |

## Response format

Success: `{ "success": true, "data": ..., "meta": ... }`
Error: `{ "success": false, "error": { "code", "message", "details?", "request_id" } }`