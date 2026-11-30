# KYC (test mode)

Demo identity checks for the 4 Dec 2026 pitch. Nothing here is a Bank of Ghana limit, and nothing here is a real ID check. A mainnet KwanPass needs a licensed e-money issuer under the Payment Systems and Services Act, 2019 (Act 987), and a real Ghana Card check such as NIA verification. This build does not call NIA, does not store ID photos, and does not move real cedis.

The numbers live in one place: `KYC_DEMO_LIMITS` in `packages/kwanpass-clients/src/kyc.ts`. They are labelled there as demo placeholders.

## Who has to check, and when

| Person | When | What we ask | After it passes |
|---|---|---|---|
| Rider | The first time they add money. Before that, getting a card needs no check. | Mobile number and Ghana Card number. No photo. | Normal top-ups and cash-out, inside the demo cap. Nothing more is required for ordinary use. |
| Rider, optional | Only if a top-up is above the normal cap. | First name, last name, and date of birth. | A higher demo cap. Skip it and the normal cap stays. |
| Driver | Before the meter can start, and before a payout. | Ghana Card number, a photo of the card, and a photo of the driver's licence. | The meter can start and a payout can be requested, inside the demo cap. |

A rider check does not let someone drive. A refused Ghana Card leaves the meter off and blocks the top-up. The refusal is a status, not a crashed payment: SEP-24 returns `pending_customer_info_update` and does not charge.

## Demo caps

Not Bank of Ghana figures.

| Check | Add at a time | Add today | Holding (sum of top-ups we allowed) | Cash out at a time |
|---|---|---|---|---|
| Not checked | none | none | none | none |
| Rider | GHS 50.00 | GHS 150.00 | GHS 200.00 | GHS 50.00 |
| Higher limit | GHS 1,000.00 | GHS 1,000.00 | GHS 2,000.00 | GHS 500.00 |
| Driver | — | — | — | GHS 2,000.00 payout |

The anchor still refuses anything outside GHS 1 to GHS 1,000. These caps sit inside that.

## Test numbers

Format is `GHA-` plus 9 digits, a hyphen, and one digit. The check is the format plus one known failure. It does not call NIA.

| Value | Result |
|---|---|
| `GHA-000000001-0` | Accepted |
| `GHA-000000000-0` | Refused, so the pitch can show a failed check |
| Any other `GHA-#########-#` | Accepted |
| Mobile number | 10 digits starting with 0, for example `0240000000` |

## Photos

Driver photos are chosen on the phone and are not uploaded. The request sends the token `device` and nothing else. If a request contains image bytes (a data URL, a long file body, or any file other than the two photo fields), the server refuses it and stores nothing.

Anchor Platform may forward a SEP-12 upload as multipart. The business server reads the field names, drops the bytes, and remembers only that a photo was held on the phone. The mock store is the KYC row in `data/kyc.json` (gitignored). It has no image column. Deleting the customer, or deleting that file, clears it.

## Where it is enforced

Off-chain only. The contracts are unchanged. A direct RPC call can still move a Testnet balance; that is the follow-up below.

- `PUT /callbacks/customer` and `PUT /kyc/customer` on the anchor business server are the SEP-12 customer callbacks. Anchor Platform forwards wallet KYC here when `SEP12_ENABLED=true`. Both routes require the callback JWT. `stellar.toml` advertises `KYC_SERVER`.
- `POST /sep24/pay` and `POST /sep24/withdraw` check the customer before Paystack or `request_onchain_funds`. A missing or refused check returns HTTP 403 with `code: verification_needed` or `verification_rejected` and `status: pending_customer_info_update`. Nothing is charged. When the rider is not yet accepted, the interactive deposit page shows mobile number and Ghana Card fields and `POST /sep24/pay` accepts `mobile_number` and `id_number` so the check can complete on that page (covers the case where the gateway record never reached the anchor).
- `PUT /api/kyc` and `POST /api/topups/sep24` on the gateway use the same rules. The gateway also refuses to sponsor `pay_trip`, `withdraw`, `withdraw_amount`, and `owner_withdraw` until the matching check is accepted.
- Set `ANCHOR_BUSINESS_URL` and `CALLBACK_API_SECRET` on the gateway when both processes run, so a check saved in the app is forwarded to the anchor. No new secret belongs in git.

## Screens the other onboarding PR can open

The rider and driver onboarding split can call these without owning the forms. Merge that PR first if both touch onboarding, then this one, or rebase this branch onto it.

| Hook | Module | Opens |
|---|---|---|
| `riderTopUpHook(customer, amountGhs)` | `apps/web/src/kyc-flow.ts` | `/verify/rider` or, over the normal cap, `/verify/rider/limit` |
| `riderCashOutHook(customer, amountGhs)` | same | same |
| `driverOnlineHook(customer)` | same | `/verify/driver` |

`/card` and `/start` call the top-up hook before they open SEP-24. `/driver` will not start the meter, and `/driver/payout` will not withdraw, until `driverOnlineHook` allows it. `/wallet` shows the badge and blocks "Move to wallet" until the rider check passes. `/validator` is untouched.

The Gold / Silver / Platinum card face is not this check. The badge says Not checked, Checked, Higher limit, Check refused, or Driver checked.

## Follow-ups

- Put the caps in the contracts if a public RPC call must not bypass them. This branch does not.
- Point the gateway at the anchor in the deployed environment (`ANCHOR_BUSINESS_URL`, `CALLBACK_API_SECRET`) so there is one record. Until that deploy, the phone keeps the same decision locally when `/api/kyc` is missing.
- Replace the Ghana Card stub with NIA, and the photo attestation with a liveness vendor, under the licensed EMI. Do not send document images to this demo server.
