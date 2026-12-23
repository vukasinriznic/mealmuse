# MealMuse: case study notes

Facts for a portfolio write-up. Everything below was checked against the code in this repository. Statements about motivation and about which alternatives were considered are the author's own.

Live demo: https://mealmuserecipe.vercel.app. Source: https://github.com/vukasinriznic/mealmuse. See [README.md](README.md) for setup and the full API table. Diagrams: [docs/architecture.svg](docs/architecture.svg), [docs/er-diagram.svg](docs/er-diagram.svg).

## Problem

Planning a week of meals and then writing the shopping list by hand is repetitive. MealMuse lets a signed-in user search recipes (Spoonacular), save favorites, place recipes into a Monday to Sunday grid with Breakfast, Lunch and Dinner slots, and get a shopping list generated from that week's plan.

Why I built it: planning meals and writing the shopping list are repetitive chores, so I wanted to automate them, and to practice React, Express and Prisma on a real problem along the way.

## Architecture

- **Client:** React 19 SPA (Vite, TypeScript, Tailwind), hosted on Vercel.
- **API:** Node.js, Express 5, TypeScript, hosted on Render's free plan.
- **Database:** PostgreSQL through Prisma 5.
- **External API:** Spoonacular, called only from the server so the API key never reaches the browser.
- **Auth:** email and password, bcrypt (cost factor 10), stateless JWT (payload `{ userId }`, 7-day expiry) sent as a Bearer token.

## Database schema

Three tables, three migrations (`init`, `add_recipe_info_to_mealplan`, `favorite_unique_user_recipe`).

| Table | Columns | Relations |
|---|---|---|
| `User` | `id`, `email` (unique), `password` (bcrypt hash), `name`, `createdAt`, `updatedAt` | has many `MealPlan`, has many `Favorite` |
| `MealPlan` | `id`, `userId`, `date`, `mealType`, `recipeId`, `recipeTitle`, `recipeImage`, `createdAt` | belongs to `User` (`ON DELETE RESTRICT`) |
| `Favorite` | `id`, `userId`, `recipeId`, `createdAt`; unique `(userId, recipeId)` | belongs to `User` (`ON DELETE RESTRICT`) |

`recipeId` is a Spoonacular ID, not a foreign key. `recipeTitle` and `recipeImage` exist but no code uses them.

## Key technical decisions

Where an item lists an alternative, it is one the author actually weighed. Decisions 1 and 4 list none.

### 1. Proxy Spoonacular through the API

- **Chosen:** the browser calls `/api/recipes/*` and the server adds the Spoonacular key.
- **Why:** a key in the client bundle is public. **Cost:** every recipe view is a live upstream call, so the free quota is the main scaling limit, and there was no caching (still none).

### 2. Store recipe IDs, not recipe content

- **Chosen:** `MealPlan` and `Favorite` keep only `recipeId`; titles, images and ingredients are fetched when needed.
- **Alternative:** copy the recipe title and image into the row. The second migration added `recipeTitle` and `recipeImage` to avoid a Spoonacular call for every planned recipe, but the code was never connected to them, so they stay unused.
- **Why:** nothing to keep in sync and a small schema. **Cost:** the favorites page makes one upstream request per favorite, the meal plan page one per distinct recipe, and the shopping list fetches every recipe in the week.

### 3. Handle Render's cold start in the client

- **Chosen:** an Axios response interceptor retries and a banner tells the user the server is starting (details below).
- **Alternative:** a scheduled keep-alive ping or a paid Render plan. I considered both.
- **Why:** I did not use a ping because Ancora, TahoService and MealMuse share the same monthly free-hour allowance on Render (750 h), and Ancora and TahoService already use daily wake windows, so a third ping would exceed the limit. I did not take a paid plan because this is a portfolio project. **Cost:** the first request after idle can take 25 to 50 seconds, and the retry applies to every method, including POST.

### 4. Zod validation and integration tests against real PostgreSQL

- **Chosen:** Zod schemas as route middleware; Vitest and Supertest against a real PostgreSQL database, with only the Spoonacular HTTP call mocked.
- **Why:** the risks here are in queries, constraints and per-user filtering, which a mocked Prisma cannot show. **Cost:** tests need a running PostgreSQL and take a few seconds longer.
- **Check that the tests bite:** temporarily removing the `userId` filter from the meal plan delete query made the "cannot delete another user's entry" test fail. The filter was already correct in the code; the test now guards it.

## Hardest problem: the first request after idle looked like a broken site

**Symptom.** The page loaded instantly (Vercel CDN), but the first real action failed. Registration was the confirmed case. Calling `POST /api/auth/login` with bad credentials returned `400 {"message":"Invalid credentials"}` in about 640 ms when the server was awake, so the application and the database were healthy.

**Cause.** Render's free plan suspends the service after about 15 minutes without traffic. While it wakes up (measured at roughly 25 to 50 seconds), Render answers with its own HTML loading page instead of the API's JSON. Axios received HTML where it expected JSON and the request failed.

**Fix** (`client/src/services/api.ts`, `client/src/App.tsx`):

- A response interceptor treats HTTP 502/503, a missing response (network error) and a `text/html` response as "server is waking up".
- It retries the same request up to 6 times with delays of 4, 6, 8, 10, 12 and 15 seconds, about 55 seconds in total.
- While retrying it dispatches a `server:wakeup` event and `WakeupBanner` shows a fixed "starting the server" message.

**A second-order effect found later.** Because the client retries on 502/503, an API that forwarded Spoonacular's 503 would have triggered the same 55-second retry loop. The recipe proxy therefore maps upstream failures to 429, 404 or 500 and never to 502/503, and a test pins that.

**Not solved.** The wait is still there; it is now explained instead of looking like an error. The banner text is static ("about 30s") and the retry is not covered by automated tests.

## Defects found while adding tests and validation

Each was reproduced by a failing test (or, for the schema, by `prisma migrate diff`) before it was fixed:

- `schema.prisma` was missing two columns that the migration history had already created, so `prisma migrate dev` would have generated a migration dropping them. `prisma migrate diff` produced `DROP COLUMN` before the fix and "No difference detected" after.
- When Spoonacular's quota was exhausted, its error body was returned to the client with HTTP 200, which the UI showed as an empty list. It now returns 429.
- Missing or malformed input was not rejected up front and went on to Prisma: an invalid meal plan date, a non-numeric id, an object in place of an email string, and on the favorites toggle an empty body or `recipeId: "abc"` (both returned `500`). All now return `400` with the failing field.
- The recipe `:id` route interpolated whatever string it received into the Spoonacular URL. It now accepts only positive integers.
- `Favorite` had no uniqueness on `(userId, recipeId)`. Eight concurrent toggles for the same recipe left 4 rows in the test database in one run. A unique index fixes it; the repository contains the migration, which also deletes existing duplicates.
- The favorites toggle raced with itself. Two concurrent requests could both find the same favorite and both call `delete()`; the second threw Prisma `P2025` (record not found) and the API answered 500. The concurrency test written for the unique index passed in the first local test run but failed in CI, because it only fails when the requests interleave. Running it 20 times locally reproduced it (16 of 20 runs failed, every logged error was `P2025`). The delete is now `deleteMany`, which is idempotent, and a second test runs 10 rounds of 20 concurrent toggles: it fails on the old code with 500s and passed 20 of 20 repeated runs after the fix.

**Not yet true in production:** the unique-index migration has been verified only on local scratch and test databases. It has not been run against the live database yet; Render's start command runs `prisma migrate deploy`, so it will be applied on the first deploy after this change. It deletes only repeated rows of the same favorite and keeps the oldest.

Already correct and unchanged: deleting a meal plan entry checks that it belongs to the caller.

## Verifiable numbers

As of this repository state:

| Fact | Value |
|---|---|
| HTTP routes | 10 (9 under `/api` plus `/health`) |
| Tables / migrations | 3 / 3 (the third is applied to production on the next deploy) |
| Server integration tests | 99 in 7 files, run against PostgreSQL |
| Client tests | 0 |
| Retry schedule for cold start | 6 retries, about 55 s total |
| Measured cold start | about 25 to 50 s (Render free plan) |
| Warm login response (invalid credentials) | about 640 ms |
| JWT lifetime / bcrypt cost | 7 days / 10 |

## What I would do differently

- Cache Spoonacular responses (or snapshot title, image and ingredients on first use) so the quota is not spent on repeat views. Not implemented.
- Keep the Render service warm differently, or choose a host without sleeping, instead of retrying on the client.
- Replace the token in `localStorage` with an httpOnly cookie and add refresh or revocation; add rate limiting on login and register.
- Add client tests, starting with the retry interceptor, and email verification.
- Handle units in the shopping list instead of summing amounts by ingredient name.
