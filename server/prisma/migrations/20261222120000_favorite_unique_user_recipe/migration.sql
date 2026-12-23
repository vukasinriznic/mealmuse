-- Remove duplicate favorites before adding the constraint, keeping the oldest row (lowest id)
-- for each (userId, recipeId) pair.
DELETE FROM "Favorite" a
USING "Favorite" b
WHERE a."userId" = b."userId"
  AND a."recipeId" = b."recipeId"
  AND a."id" > b."id";

-- CreateIndex
CREATE UNIQUE INDEX "Favorite_userId_recipeId_key" ON "Favorite"("userId", "recipeId");
