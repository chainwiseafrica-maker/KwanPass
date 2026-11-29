---
name: kwanpass-continue
description: Use when joining or resuming work on KwanPass. Read AGENTS.md, PROGRESS.md, and docs/HANDOFF.md, then pick the next docs/contracts file with status todo.
---

# Continue KwanPass

Use this when joining or resuming work on KwanPass.

1. Read `AGENTS.md`, then `PROGRESS.md`, then `docs/HANDOFF.md`.
2. Pick the next `docs/contracts/*.md` in filename order whose `status` is `todo`. Skip `status: template`.
3. Run `pnpm check` before editing product code. Do not start a unit whose test cannot go red.
4. Work one unit at a time. One commit per unit. Update `PROGRESS.md` last.
5. `pnpm check:e2e` exits 1 on purpose. Read `tests/README.md` before touching Playwright.

Do not use this skill to submit the buildathon entry, post publicly, touch mainnet, or spend. Do not merge into `feat/render-deploy` or redeploy qns7 unless the contract you are on says the lead has gated that step. Those gates are in `docs/HANDOFF.md`.
