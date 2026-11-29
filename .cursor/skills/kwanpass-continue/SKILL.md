---
name: kwanpass-continue
description: Use when joining or resuming work on KwanPass. Read AGENTS.md, PROGRESS.md, and docs/HANDOFF.md, then pick the next docs/contracts file with status todo.
---

# Continue KwanPass

Use this when joining or resuming work on KwanPass.

1. Read `AGENTS.md`, then `PROGRESS.md`, then `docs/HANDOFF.md`.
2. Pick the next `docs/contracts/*.md` in filename order whose `status` is `todo`.
3. Run `pnpm check` before editing product code. Do not start a unit whose test cannot go red.
4. Work one unit at a time. One commit per unit. Update `PROGRESS.md` last.
5. `pnpm check:e2e` exits 1 on purpose. Read `tests/README.md` before touching Playwright.
6. `.gitignore` lists `AGENTS.md` and `.cursor/`. Those paths are tracked. New files there need `git add -f`.

Do not use this skill to submit the buildathon entry, merge, redeploy, or spend. Those gates are in `docs/HANDOFF.md`.
