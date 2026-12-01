---
name: kwanpass-ui-craft
description: >-
  Elevate KwanPass UI within Daylight Kente. Use when polishing, redesigning, or
  reviewing apps/web screens. Binds Anthropic frontend-design and taste craft to
  docs/DESIGN.md — never replace the Accra transit system with generic SaaS glass.
---

# KwanPass UI craft

Use this whenever you change how `apps/web` looks or feels. Read `docs/DESIGN.md` and `apps/web/RULES.md` first. Installed helpers under `.agents/skills/` (frontend-design, design-taste-frontend, ui-ux-pro-max) are craft tools only. **Daylight Kente wins** if they disagree.

## Product

KwanPass is a Testnet transit card for Accra: bus, train, taxi. Outdoor sun. Light limestone canvas. Forest ink. One kente weave on the card edge and the cap meter — never a page background. The memorable object is the card and the filling cap.

## Law (do not break)

- One type family: Archivo Variable. No second display face.
- No dark theme, no glassmorphism product chrome, no purple SaaS kit.
- No flag clip-art, Adinkra icons, or stock “African pattern” grounds.
- Tokens live in `apps/web/src/styles.css` `:root` (mirrored in `tokens.ts`). Prefer tokens over raw hex.
- Motion: one moment per job. `prefers-reduced-motion` kills animation. No section-by-section fade-up spam.
- Routes, roles, and money copy stay as in `apps/web/RULES.md`. Do not invent fare benefits for Gold/Silver/Platinum.
- Do not redeploy or merge into `feat/render-deploy` from a UI polish unit unless gated.

## Reject these “helpful” suggestions

Generic design-system search often returns dark blue glass, Plus Jakarta, frosted panels. Reject them. Taste-skill photo quotas and shader heroes are for other site kinds — KwanPass shows the live card UI, not stock photos of buses.

## Craft bar

- Brand is a hero-level signal on marketing surfaces; the headline must not erase “KwanPass”.
- First viewport: brand, one headline, one lede, one CTA group, one dominant product visual (the pass fan / rider card).
- Hierarchy by radius and elevation: card > panel > control. Not one radius everywhere.
- Primary actions are forest; press feedback is tactile (`scale` + shadow), never only colour.
- Empty, pending, and error states stay honest and actionable (existing `WakeNotice`, banners, empty card).
- Touch targets ≥ 48px. Focus rings stay visible. Contrast pairs stay at the levels asserted in `ui.test.tsx`.

## Work pattern

1. Name the screen and the one memorable moment.
2. Change tokens / CSS / shared chrome before rewriting page JSX.
3. Keep Vitest that pins structure (`Landing.test.tsx`, chrome tests, empty card).
4. Screenshot at 390 and 1440 **with every overlay open** (`/?fares=1`, How it works). Check console; respect reduced motion. Static Vitest alone does not catch crushed CSS grids.
5. For layout bugs, run `python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<outcome>" --domain ux` then apply Daylight Kente. Taste-skill / ui-ux-pro-max never override `docs/DESIGN.md`.
6. Run `pnpm --filter @kwanpass/web test` and eslint for `apps/web` before calling the polish done. Full `pnpm check` before a commit unit. Commit and `git push -u origin HEAD` as `dr-winner` with no `Co-authored-by`.

## Done when

A stranger in Accra sun can read the primary action at a glance, the card still feels like the product, and nothing about the page could be swapped onto a generic fintech template without noticing the weave and the limestone.
