-- Independent Stir Social tables. Does not modify existing public.recipes.
CREATE TABLE IF NOT EXISTS stir_users (
 id UUID PRIMARY KEY,
 name VARCHAR(60) NOT NULL,
 email VARCHAR(254) NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS stir_recipes (
 id UUID PRIMARY KEY,
 owner_id UUID REFERENCES stir_users(id) ON DELETE SET NULL,
 title VARCHAR(150) NOT NULL,
 ingredients TEXT NOT NULL,
 instructions TEXT NOT NULL,
 cuisine VARCHAR(80) NOT NULL,
 difficulty VARCHAR(10) NOT NULL CHECK (difficulty IN ('easy','medium','hard')),
 cooking_time INT NOT NULL CHECK (cooking_time BETWEEN 1 AND 10080),
 image_url TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stir_recipes_owner_idx ON stir_recipes(owner_id);
CREATE TABLE IF NOT EXISTS stir_saved (
 user_id UUID NOT NULL REFERENCES stir_users(id) ON DELETE CASCADE,
 recipe_id UUID NOT NULL REFERENCES stir_recipes(id) ON DELETE CASCADE,
 PRIMARY KEY(user_id,recipe_id)
);
CREATE TABLE IF NOT EXISTS stir_ratings (
 user_id UUID NOT NULL REFERENCES stir_users(id) ON DELETE CASCADE,
 recipe_id UUID NOT NULL REFERENCES stir_recipes(id) ON DELETE CASCADE,
 stars INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
 PRIMARY KEY(user_id,recipe_id)
);
CREATE TABLE IF NOT EXISTS stir_comments (
 id UUID PRIMARY KEY,
 user_id UUID NOT NULL REFERENCES stir_users(id) ON DELETE CASCADE,
 recipe_id UUID NOT NULL REFERENCES stir_recipes(id) ON DELETE CASCADE,
 text VARCHAR(2000) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stir_comments_recipe_idx ON stir_comments(recipe_id);
CREATE TABLE IF NOT EXISTS stir_sessions (
 sid VARCHAR(255) PRIMARY KEY,
 sess JSONB NOT NULL,
 expire TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS stir_sessions_expire_idx ON stir_sessions(expire);
