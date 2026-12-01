# Stir Social: PostgreSQL + Express Phase 2 integration

This uses the **actual team frontend** and a **new local PostgreSQL instance**. It does not connect to, overwrite, or migrate your teammate's RecipeSharing database.

## Run (requires Docker Desktop)

1. Download this setup package and open the group's repository locally. Run `git status` to ensure your changes are saved.
2. In the outer cloned folder, enter the **inner** folder containing `index.js`, `public/site.js`, and `package.json`.
3. Run `git switch main && git pull origin main && git switch -c keegan-fullstack-sql` (use a fresh branch name if that branch exists).
4. Copy `apply_fullstack.py` and its `files` folder into that inner project folder.
5. Run `python apply_fullstack.py` (Windows: `py apply_fullstack.py`). This preserves the original files under `phase2-original-backup/` and creates a private `.env`.
6. With Docker Desktop running, run `docker compose up --build -d` from the same folder.
7. Open **http://localhost:3001** in a browser. `http://localhost:3001/api/health` should show `{"ok":true,"storage":"postgresql"}`.

If port 3001 is already used, stop the old Node process. If 5433 is already used, change the left port in `compose.yaml`.

## Test

- Register at `/register.html`, log out and log back in at `/login.html`.
- Add a recipe at `/addrecipe.html` and see it on `/recipes.html`.
- Open a recipe and bookmark it, rate it, and comment. Open `/profile.html` to view uploads and bookmarks.
- Restart with `docker compose restart`. Data should still be there.
- Ownership test: Use a different account and confirm you cannot edit/delete the first account's recipe.

## Database and code

- SQL definitions: `db/schema.sql` creates separate `stir_users`, `stir_recipes`, `stir_saved`, `stir_ratings`, `stir_comments`, and `stir_sessions` tables.
- Backend: `index.js`. Frontend: `public/phase2-client.js`, installed in existing HTML pages.
- This is a **local classroom demo**, not hardened for public deployment: more work is needed for CSRF defense, rate limiting, HTTPS-secure cookies, account recovery, automated tests, and production secrets.
- Database credentials are in locally generated `.env`, excluded from Git. A password previously exposed in original GitHub history must be rotated if still used.
- The existing repo has a tracked `node_modules` folder. Remove it from Git tracking **only after coordinating with teammates**: `git rm -r --cached node_modules` if run from a folder with that tracked path, then commit; `.gitignore` alone doesn't remove tracked files.

## Useful commands

```bash
docker compose ps
docker compose logs -f web
docker compose restart
docker compose down             # stops containers, preserves SQL data
docker compose down -v          # WARNING: deletes the demo database data
```

## Push safely

```bash
git status
git add index.js db/schema.sql public/phase2-client.js public/*.html package.json package-lock.json compose.yaml Dockerfile .dockerignore .env.example .gitignore README_FULLSTACK.md
git commit -m "Integrate PostgreSQL and Phase 2 features"
git push -u origin keegan-fullstack-sql
```

**Do not merge into main until teammates review and the test checklist passes.** `phase2-original-backup/` and `.env` must never be committed.
