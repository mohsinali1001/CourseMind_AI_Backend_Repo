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
| GET | /admin/stats | admin | Platform statistics |
| GET | /admin/users | admin | List users |
| GET | /admin/courses | admin | List all courses |

## Response format

Success: `{ "success": true, "data": ..., "meta": ... }`
Error: `{ "success": false, "error": { "code", "message", "details?", "request_id" } }`