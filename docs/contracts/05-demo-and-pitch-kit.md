status: todo

# 05 — Demo and pitch kit

## goal

A judge can be shown the product that is actually on Testnet, from a seed that does not double-credit, with a two-minute script, a current diagram, a pitch outline, and a submission checklist the owner runs.

## output

One pull request into `main`. The owner submits. This unit does not submit, upload a video, or make the repo public.

## scope

`scripts/seed-demo.mjs` (new), a test next to it or in `packages/kwanpass-clients`, `docs/DEMO_SCRIPT.md`, `README.md` (the mermaid diagram only, plus a sentence that is already false), `docs/PITCH.md` (new), `docs/SUBMISSION.md` (new), `PROGRESS.md`, `tests/README.md`.

## never

Do not open the buildathon form. Do not post the video. Do not change contract ids. Do not put a seed in the script. The seed reads `.env.testnet` or Friendbot-funded keys at run time. Do not invent judging scores.

## done_when

1. Seed. `scripts/seed-demo.mjs` tops up a named demo card with `top_up_ref` and is safe to run twice. Test `seed_is_idempotent`: call the credit function twice with the same payment ref against a fake client. The first call submits one transaction. The second call does not. That test fails before the function exists (the import or the assertion is red). It passes after. A live run is optional and, if you do it, the hashes go in `PROGRESS.md`. A second live run must not increase the card balance.

2. Two-minute script. Rewrite `docs/DEMO_SCRIPT.md` so every click exists on the PWA: `/start` passkey, SEP-24 top-up with Paystack test mode (test MoMo `0551234987`, or the test card named in `DemoControl.tsx`), validator button `Charge tap` (`data-testid="tap-submit"` in `apps/web/src/pages/Validator.tsx`), train discount, taxi `pay_trip` after a grant, withdraw, `/ops`. The dock button is Network, not Demo Control. The sheet does not top up by itself. Test `demo_script_matches_the_app` reads the file and fails if it contains `sandbox` or `Demo Control` or `Pick fresh card`, and fails if it does not contain `Charge tap` and `0551234987`. The file on `main` contains the first three and not the phone number, so the test is red before the rewrite and green after.

3. Diagram. The README mermaid flowchart names `services/anchor`, `services/gateway`, FareEngine, TaxiTariff, and Settlement, and it does not name a payment service that is not in the repo. Test `readme_diagram_matches_the_layout` reads `README.md` and fails when any of those five names is missing. Keep the diagram current when a box changes. `docs/architecture.md` stays the sequence page. Do not paste it twice.

4. Pitch. Add `docs/PITCH.md` with the outline already in `PLAN.md` §7 (problem, demo, Stellar, what is real, what needs a partner, business model, go-to-market, regulation, team, Instaward). Include this heading, empty underneath, exactly:

   ```markdown
   ## Judging criteria

   LEAD-FILLS-CRITERIA
   ```

   The lead adds the criteria. Do not research them and do not write scores. Test `pitch_leaves_criteria_for_the_lead` fails if that heading or the marker is missing, and fails if the file contains a number presented as a judge's score.

5. Submission checklist. Add `docs/SUBMISSION.md` with the checklist in `PLAN.md` §7 (public repo, README, canonical ids, tests and CI, demo video, deck, security checklist). End with the sentence `The owner submits. Agents do not.` Test `submission_checklist_is_the_owners` fails before the file exists and passes when the sentence is present. Do not check the boxes yourself for a step you did not just verify. The public-repo box stays unchecked until the owner decides.

## sensors

The five tests named above, each red before and green after. `pnpm check`.

## status

todo
