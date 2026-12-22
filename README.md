# MealMuse

A full-stack meal planning app: search recipes, save favorites, plan a week of meals and get a shopping list generated from the plan. React SPA on the front, Express + PostgreSQL (Prisma) on the back, recipe data from the Spoonacular API.

**Live demo:** https://mealmuserecipe.vercel.app

The demo has two caveats you should know about before opening it:

- **Cold start.** The backend runs on Render's free plan, which suspends the service after about 15 minutes of inactivity. The first request after that takes roughly 25 to 50 seconds (measured). The client retries during the wake-up and shows a "starting the server" banner (see [Cold-start handling](#cold-start-handling)).
- **Spoonacular quota.** Recipe data comes from the free tier of the Spoonacular API. When its daily quota is used up, search and recipe details stop returning data until the quota resets. Registration, login and the data stored in the database keep working.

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
├── client/                 React frontend
│   └── src/
│       ├── components/     Navbar, Footer, RecipeModal
│       ├── context/        Auth context (token and user in localStorage)
│       ├── pages/          Login, Register, Recipes, Favorites, MealPlan, ShoppingList
│       ├── services/       Axios instance and API calls (api.ts)
│       └── types/
└── server/                 Express backend
    ├── prisma/             schema.prisma and migrations
    └── src/
        ├── controllers/    auth, recipe, mealPlan
        ├── middleware/     JWT auth middleware
        ├── routes/
        └── index.ts        app setup, CORS, route mounting
```

## Data model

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
- `mealType` is a free-form string. The client sends Breakfast, Lunch or Dinner, but the server does not enforce it.
- Foreign keys are `ON DELETE RESTRICT`. There is no endpoint that deletes users.
- The second migration adds `MealPlan.recipeTitle` and `MealPlan.recipeImage`, but `schema.prisma` does not declare them and no code reads or writes them. See [Known limitations](#known-limitations).

## API

All routes are mounted in `server/src/index.ts`. "Auth" means a `Authorization: Bearer <token>` header is required.

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | No | Liveness check, returns `{ status }`. |
| POST | `/api/auth/register` | No | Body `{ email, password, name }`. Returns `201 { token, user }`, or `400` if the email is already registered. |
| POST | `/api/auth/login` | No | Body `{ email, password }`. Returns `{ token, user }`, or `400 Invalid credentials`. |
| GET | `/api/recipes/search` | No | Proxies Spoonacular `complexSearch`. Query: `query`, `cuisine`, `diet`, `number` (default 12). |
| GET | `/api/recipes/:id` | No | Proxies Spoonacular recipe information for one recipe ID. |
| GET | `/api/recipes/favorites/list` | Yes | Current user's favorites, newest first. |
| POST | `/api/recipes/favorites/toggle` | Yes | Body `{ recipeId }`. Adds the favorite (`201`) or removes it if it exists. |
| GET | `/api/mealplan` | Yes | Current user's entries between query params `startDate` and `endDate`, ordered by date. |
| POST | `/api/mealplan` | Yes | Body `{ date, mealType, recipeId }`. Creates an entry (`201`). |
| DELETE | `/api/mealplan/:id` | Yes | Deletes an entry. Returns `404` if it does not exist or belongs to another user. |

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

Prerequisites: Node.js 18 or newer, PostgreSQL, and a Spoonacular API key.

```bash
git clone https://github.com/vukasinriznic/mealmuse.git
cd mealmuse
```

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

Use `migrate deploy` rather than `migrate dev` for now: the Prisma schema and the migration history are out of sync (see [Known limitations](#known-limitations)), and `migrate dev` would try to generate a migration that drops two columns.

The CORS allow-list in `server/src/index.ts` includes `http://localhost:5173`.

## Tests

There are no automated tests yet. See [Known limitations](#known-limitations).

## Deployment

What the repository confirms:

- **Client:** deployed on Vercel. `client/vercel.json` rewrites all routes to `index.html` for the SPA. The production API URL is set in `client/.env.production` (`VITE_API_URL`).
- **Server:** deployed on Render (free plan). The service's build and start commands are configured in Render, not in this repository. `package.json` provides `npm run build` (`tsc`) and `npm run start` (`node dist/index.js`).
- **Environment variables on the server:** `DATABASE_URL`, `JWT_SECRET`, `SPOONACULAR_API_KEY`, optionally `PORT`.
- **CORS:** allowed origins are hard-coded in `server/src/index.ts`. A new frontend domain requires a code change and redeploy.

There is no CI/CD configuration in the repository. Deployments are triggered by the hosting platforms.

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
- **Prisma with SQL migrations.** Typed queries and a migration history that is committed to the repository. The history currently has the drift described below.
- **Retry in the client for cold starts.** No paid hosting tier or keep-alive pinger needed. See the trade-offs above.

## Known limitations

- **No automated tests, no Docker setup, no CI.** None exist in this repository.
- **Schema drift.** `server/prisma/migrations/20260323142855_add_recipe_info_to_mealplan` adds `recipeTitle` and `recipeImage` to `MealPlan`, but `schema.prisma` does not contain them and no code uses them. `prisma migrate dev` would generate a migration that removes them.
- **No input validation.** The server does not validate email format, password length, `mealType`, dates or `recipeId`. Invalid dates or missing fields surface as `500 Server error`. There is no rate limiting on login or register.
- **Spoonacular errors are passed through.** `searchRecipes` and `getRecipeById` do not check the upstream response status. When the quota is exceeded, Spoonacular's error body is returned with HTTP 200, and the client shows an empty result instead of an error message.
- **Favorites are not unique per user and recipe.** There is no unique constraint on `(userId, recipeId)`, so concurrent toggles could create duplicates.
- **Shopping list.** Checked state is stored in `localStorage` under the ingredient name, shared by every account on that browser. Ingredient amounts are summed without unit conversion.
- **Auth.** No token refresh, no automatic logout on `401`, and no password reset or email verification.
- **CORS origins are hard-coded**, including several old Vercel preview URLs.
- **Cold start on the live demo** (see above) and **Spoonacular daily quota** (see above).

### Possible improvements

- Add integration tests for auth and meal plan with a real PostgreSQL test database, then a CI workflow that runs them.
- Add a Dockerfile and `docker-compose.yml` (API and PostgreSQL) for one-command local setup.
- Fix the schema drift, add request validation (for example with Zod), a unique index on `Favorite(userId, recipeId)`, and rate limiting on the auth routes.
- Cache Spoonacular responses (for example recipe details by ID) so repeat views do not spend quota. This is a proposal only and is not implemented.

## Author

Vukasin Riznic, [github.com/vukasinriznic](https://github.com/vukasinriznic)
