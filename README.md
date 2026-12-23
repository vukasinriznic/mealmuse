# MealMuse

[![CI](https://github.com/vukasinriznic/mealmuse/actions/workflows/ci.yml/badge.svg)](https://github.com/vukasinriznic/mealmuse/actions/workflows/ci.yml)

A full-stack meal planning app: search recipes, save favorites, plan a week of meals and get a shopping list generated from the plan. React SPA on the front, Express + PostgreSQL (Prisma) on the back, recipe data from the Spoonacular API.

**Live demo:** https://mealmuserecipe.vercel.app

The demo has two caveats you should know about before opening it:

- **Cold start.** The backend runs on Render's free plan, which suspends the service after about 15 minutes of inactivity. The first request after that takes roughly 25 to 50 seconds (measured). The client retries during the wake-up and shows a "starting the server" banner (see [Cold-start handling](#cold-start-handling)).
- **Spoonacular quota.** Recipe data comes from the free tier of the Spoonacular API. When its daily quota is used up, the API answers `429` for search and recipe details and the app shows an error message instead of recipes, until the quota resets. Registration, login and the data stored in the database keep working.

## Screenshots

Taken from the running app, so the interface can be seen even when the live demo is asleep or out of Spoonacular quota.

![Recipe search results for "meat" with favorite buttons](docs/search.png)

Recipe search. Results come from Spoonacular through the API; the heart on each card toggles a favorite.

![Weekly meal plan grid with Breakfast, Lunch and Dinner rows](docs/planner.png)

Meal planner. A Monday to Sunday grid with Breakfast, Lunch and Dinner slots; each planned recipe can be removed with the trash icon.

![Shopping list with progress counter and unchecked ingredients](docs/shopping-list.png)

Shopping list. Ingredients are collected from the recipes planned for the current week, with a progress counter and a check-off per item.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS, React Router, Axios |
| Backend | Node.js, Express 5, TypeScript |
| Database | PostgreSQL via Prisma 5 (migrations in `server/prisma/migrations`) |
| Auth | JWT (`jsonwebtoken`), password hashing with `bcryptjs` |
| External API | Spoonacular (recipe search and details) |
| Hosting | Vercel (client), Render free plan (API) |

## Architecture

```mermaid
flowchart LR
    Browser["React SPA (Vercel)"] -->|"HTTPS + JWT"| API["Express API (Render)"]
    API -->|Prisma| DB[(PostgreSQL)]
    API -->|"HTTPS + API key"| Spoon["Spoonacular API"]
```

- The browser never talks to Spoonacular. The API key lives only in the server environment, and the server proxies two read-only calls (search and recipe details).
- The database stores only users, favorites and meal plan entries. Recipe content is not stored, only the Spoonacular recipe ID.
- The shopping list is computed in the browser: it loads the current week's meal plan, fetches each distinct recipe, and merges ingredients by name.

### Project structure

```
mealmuse/
├── docker-compose.yml      API + PostgreSQL for local use
├── .github/workflows/      CI
├── client/                 React frontend
│   └── src/
│       ├── components/     Navbar, Footer, RecipeModal
│       ├── context/        Auth context (token and user in localStorage)
│       ├── pages/          Login, Register, Recipes, Favorites, MealPlan, ShoppingList
│       ├── services/       Axios instance and API calls (api.ts)
│       └── types/
└── server/                 Express backend
    ├── prisma/             schema.prisma and migrations
    ├── tests/              Vitest + Supertest integration tests
    ├── Dockerfile
    └── src/
        ├── controllers/    auth, recipe, mealPlan
        ├── middleware/     JWT auth, request validation
        ├── routes/
        ├── validation/     Zod schemas
        ├── app.ts          Express app: CORS, JSON parsing, route mounting
        └── index.ts        loads .env and calls listen
```

## Data model

Diagram images for slides or a portfolio site: [`docs/architecture.svg`](docs/architecture.svg) and [`docs/er-diagram.svg`](docs/er-diagram.svg).

```mermaid
erDiagram
    User ||--o{ MealPlan : has
    User ||--o{ Favorite : has

    User {
        int id PK
        string email UK
        string password "bcrypt hash"
        string name
        datetime createdAt
        datetime updatedAt
    }
    MealPlan {
        int id PK
        int userId FK
        datetime date
        string mealType
        int recipeId "Spoonacular recipe ID"
        datetime createdAt
    }
    Favorite {
        int id PK
        int userId FK
        int recipeId "Spoonacular recipe ID"
        datetime createdAt
    }
```

Notes:

- `recipeId` is an ID from Spoonacular, not a foreign key to a local table.
- `mealType` is stored as a string. The API accepts only `Breakfast`, `Lunch` or `Dinner` (enforced by request validation, not by a database constraint).
- Foreign keys are `ON DELETE RESTRICT`. There is no endpoint that deletes users.
- `Favorite` has a unique index on `(userId, recipeId)`, added by migration `20261222120000_favorite_unique_user_recipe`. That migration first deletes duplicate rows (keeping the lowest `id`) and then creates the index. It has been applied to the production database by Render's start command; see [Deployment](#deployment).
- `MealPlan` also has `recipeTitle` and `recipeImage` (text, default empty), added by the second migration. They are declared in `schema.prisma` so the schema matches the migrations, but no code reads or writes them yet.

## API

All routes are mounted in `server/src/app.ts`. "Auth" means an `Authorization: Bearer <token>` header is required. Request bodies, query strings and ids on the auth, recipe and meal plan routes are validated with Zod and rejected with `400 { message, errors: [{ path, message }] }`.

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | No | Liveness check, returns `{ status }`. |
| POST | `/api/auth/register` | No | Body `{ email, password, name }`: valid email, password 8 to 72 characters, name 1 to 100 characters. Returns `201 { token, user }`, `400` if validation fails or the email is already registered. |
| POST | `/api/auth/login` | No | Body `{ email, password }` (non-empty strings). Returns `{ token, user }`, or `400 Invalid credentials`. |
| GET | `/api/recipes/search` | No | Proxies Spoonacular `complexSearch`. Optional query: `query`, `cuisine`, `diet` (up to 100 characters each, empty allowed), `number` (integer 1 to 100, default 12). Upstream quota exhaustion returns `429`, other upstream failures `500`. |
| GET | `/api/recipes/:id` | No | Proxies Spoonacular recipe information. `id` must be a positive integer (`400` otherwise). `404` if Spoonacular does not know it, `429` on quota exhaustion. |
| GET | `/api/recipes/favorites/list` | Yes | Current user's favorites, newest first. |
| POST | `/api/recipes/favorites/toggle` | Yes | Body `{ recipeId }` (positive integer, `400` otherwise). Adds the favorite (`201`) or removes it if it exists. |
| GET | `/api/mealplan` | Yes | Current user's entries between query params `startDate` and `endDate` (both required, ISO 8601), ordered by date. |
| POST | `/api/mealplan` | Yes | Body `{ date, mealType, recipeId }`: ISO 8601 date, `Breakfast` / `Lunch` / `Dinner`, positive integer. Creates an entry (`201`). |
| DELETE | `/api/mealplan/:id` | Yes | Deletes an entry. `id` must be a positive integer (`400` otherwise). Returns `404` if it does not exist or belongs to another user. |

## Authentication flow

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as PostgreSQL
    C->>A: POST /api/auth/login {email, password}
    A->>D: find user by email
    A->>A: bcrypt.compare(password, hash)
    A-->>C: { token (JWT, 7 days), user }
    C->>C: store token and user in localStorage
    C->>A: GET /api/mealplan (Authorization: Bearer token)
    A->>A: authMiddleware verifies JWT, sets req.userId
    A->>D: query rows WHERE userId = req.userId
    A-->>C: JSON
```

- The JWT payload is `{ userId }`, signed with `JWT_SECRET`, expiring after 7 days.
- Passwords are hashed with bcrypt (cost factor 10) before storage.
- Every query on `MealPlan` and `Favorite` filters by the `userId` taken from the token, so one user cannot read or delete another user's rows.
- The Axios request interceptor in `client/src/services/api.ts` attaches the token from `localStorage`.

## Running locally

Prerequisites: Node.js 22.12 or newer, PostgreSQL (or Docker), and a Spoonacular API key. The minimum comes from the dev dependencies, not from an `engines` field (neither `package.json` declares one): Vitest 5 in `server` requires `^22.12.0 || ^24.0.0 || >=26.0.0`, and Vite 8 (client build, and the Vitest toolchain) requires `^20.19.0 || >=22.12.0`. CI and the Docker image use Node 22.

```bash
git clone https://github.com/vukasinriznic/mealmuse.git
cd mealmuse
```

### Option A: Docker Compose (API + PostgreSQL)

```bash
export SPOONACULAR_API_KEY=your-key      # optional; recipe search needs it
docker compose up --build                # API on http://localhost:5000, migrations run on start
```

`JWT_SECRET` defaults to a local development value in `docker-compose.yml`; override it with an environment variable. The client is not part of the compose stack, so start it as shown below.

### Option B: without Docker

Backend:

```bash
cd server
npm install
cp .env.example .env          # then fill in DATABASE_URL, JWT_SECRET, SPOONACULAR_API_KEY
npx prisma migrate deploy     # applies the migrations in prisma/migrations
npm run dev                   # http://localhost:5000
```

Frontend (in a second terminal):

```bash
cd client
npm install
cp .env.example .env          # optional, VITE_API_URL defaults to http://localhost:5000/api
npm run dev                   # http://localhost:5173
```

The CORS allow-list in `server/src/app.ts` includes `http://localhost:5173`.

## Tests

The server has integration tests (Vitest + Supertest) that run against a real PostgreSQL database. There are no client tests.

```bash
cd server
# any empty database whose name contains "test"
export TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/mealmuse_test
npm test
```

- `npm test` applies the migrations to the test database and truncates all tables before every test. It refuses to start if the database name does not contain `test`.
- The Express `app` is imported directly (`server/src/app.ts`), so no port is opened.
- The only mock is the HTTP boundary to Spoonacular (global `fetch`). Everything else, including Prisma and bcrypt, is real.
- Covered: register and login (duplicate email, wrong password), JWT claims, expiry and forged tokens, protected routes with and without a token, meal plan create/read/delete and isolation between users, favorites toggle and uniqueness under concurrent requests, input validation for auth, recipes and meal plan, and Spoonacular error mapping.
- Account existence: login does not reveal whether an account exists (an unknown email and a wrong password both return `400 Invalid credentials`), but register returns `400 User already exists` for a taken email, so an email's registration status can still be learned through register.
- Not covered: the React client, and the cold-start retry logic in `client/src/services/api.ts`.

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests:

- **client:** `npm run lint` and `npm run build`.
- **server:** TypeScript type check (the server has no ESLint config) and `npm test` against a PostgreSQL service container.
- **docker:** builds the image, starts the compose stack with `docker compose up --wait` (waits for the database and API health checks), then calls `/health` and registers a user through the running container. This job runs and passes on GitHub Actions (the stack has not been run with Docker on the author's machine, so the CI job is the verification). Locally, the production image's steps (production-only install, `prisma generate`, `migrate deploy`, start from `dist/`) were also reproduced without a container.

## Deployment

What the repository confirms:

- **Client:** deployed on Vercel. `client/vercel.json` rewrites all routes to `index.html` for the SPA. The production API URL is set in `client/.env.production` (`VITE_API_URL`).
- **Server:** deployed on Render (free plan) as a Node web service, configured in the Render dashboard (not in this repository):
  - Root directory: `server`
  - Build command: `npm install && npx prisma generate && npm run build`
  - Start command: `npx prisma migrate deploy && node dist/index.js`

  The start command applies pending migrations before the server starts, so a new migration reaches the production database automatically on deploy (the Render log shows the migrations being applied). The `Favorite` unique migration was applied this way on deploy. Render does not use the `Dockerfile` (it is for the local compose setup and the CI smoke test).
- **Environment variables on the server:** `DATABASE_URL`, `JWT_SECRET`, `SPOONACULAR_API_KEY`, optionally `PORT`.
- **CORS:** allowed origins are hard-coded in `server/src/app.ts`. A new frontend domain requires a code change and redeploy.

CI does not deploy anything and does not touch the production database. Deployments are triggered by the hosting platforms.

Schema changes reach a database through `npx prisma migrate deploy`. On Render this runs on every start, so merging a new migration applies it to production on the next deploy. The `Favorite` unique migration has been applied to production that way. It deletes repeated rows of the same favorite (same user and recipe), keeping the oldest one, then creates the index. The query that finds such duplicates (none can exist once the index is in place):

```sql
SELECT "userId", "recipeId", COUNT(*) FROM "Favorite" GROUP BY 1, 2 HAVING COUNT(*) > 1;
```

## Cold-start handling

Render's free plan sleeps the service when idle, and while it wakes up it answers with its own HTML loading page or a 502/503 instead of JSON. Without handling, the first real action (for example registering) failed.

`client/src/services/api.ts` adds an Axios response interceptor that treats these as "server is waking up", not as failures:

- Triggers: HTTP 502/503, no response at all (network error), or a `text/html` response where JSON is expected.
- Retries the same request up to 6 times with delays of 4, 6, 8, 10, 12 and 15 seconds (about 55 seconds in total).
- Dispatches a `server:wakeup` window event; `WakeupBanner` in `client/src/App.tsx` shows a fixed banner while retries are in progress.

Trade-offs: the retry applies to every request method, including POST, and to any network error (including ones that are not cold starts), so a request that failed after reaching the server could in principle be sent twice. The banner text is static ("about 30s") and does not reflect actual progress.

## Key technical decisions and trade-offs

- **Proxy Spoonacular through the API.** Keeps the API key out of the browser bundle. Cost: every recipe view is a live upstream call, so usage is bound to the Spoonacular quota, and there is no caching layer.
- **Store recipe IDs only.** The schema stays small and there is no data to keep in sync. Cost: the favorites page issues one Spoonacular request per favorite, and the meal plan page issues one per distinct planned recipe to get its title and image.
- **Stateless JWT in `localStorage`.** Simple to implement and no server-side session store. Cost: tokens cannot be revoked before they expire, there is no refresh flow, and a token in `localStorage` is readable by any script that runs on the page (XSS exposure).
- **Shopping list computed on the client.** No extra tables or endpoints. Cost: it re-fetches recipes on every refresh, and merges ingredients by lower-cased name and adds the amounts without converting units.
- **Prisma with SQL migrations.** Typed queries and a migration history committed to the repository. `prisma migrate diff` against the schema reports no difference.
- **Zod validation as route middleware.** Validation lives in `server/src/validation` and `middleware/validate.ts`, so controllers stay unchanged. Login deliberately validates less than register (non-empty strings only), so accounts created before validation existed can still sign in. Register caps passwords at 72 characters because bcrypt ignores everything after 72 bytes.
- **Integration tests on a real PostgreSQL instead of mocking Prisma.** Slower than mocks (a few seconds per run) but they exercise the real queries, constraints and migrations. Only the Spoonacular HTTP call is mocked.
- **Upstream errors avoid 502/503.** The client treats 502/503 as a Render cold start and retries for about 55 seconds, so Spoonacular failures are mapped to 429, 404 or 500 instead.
- **Retry in the client for cold starts.** No paid hosting tier or keep-alive pinger needed. A keep-alive ping was considered and not used: the author runs other projects on Render's free plan that share the same monthly free-hour allowance (750 h) and already use daily wake windows, so a third always-on ping would exceed it. A paid plan was not chosen because this is a portfolio project. See the trade-offs above.

## Known limitations

- **No client tests.** Only the server has automated tests. The cold-start retry in `client/src/services/api.ts` is not covered by any test.
- **Validation covers the HTTP inputs only.** There is no rate limiting on login or register, and no email verification, so any well-formed email can be registered.
- **Unused columns.** `MealPlan.recipeTitle` and `MealPlan.recipeImage` exist in the database and schema but no code uses them. They were added to avoid a Spoonacular call per planned recipe, but the code was never connected to them.
- **Shopping list.** Checked state is stored in `localStorage` under the ingredient name, shared by every account on that browser. Ingredient amounts are summed without unit conversion.
- **Auth.** No token refresh, no automatic logout on `401`, and no password reset or email verification. Register tells a caller whether an email is already taken.
- **CORS origins are hard-coded**, including several old Vercel preview URLs.
- **Cold start on the live demo** (see above) and **Spoonacular daily quota** (see above).

### Possible improvements

- Add rate limiting on the auth routes and email verification.
- Cache Spoonacular responses (for example recipe details by ID) so repeat views do not spend quota. This is a proposal only and is not implemented.
- Add client tests, starting with the retry interceptor.

## Author

Vukasin Riznic, [github.com/vukasinriznic](https://github.com/vukasinriznic)
