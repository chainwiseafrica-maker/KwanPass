# Acceptance criteria

This file is the objective. Write it before code. Every reviewer checks this
file, not the code's style. If a criterion cannot be checked by a command or a
demo step, rewrite it until it can.

## Must work (demo blockers)

- [ ] Given <state>, when <action>, then <observable result>.
      Verify: `<command>`
- [ ] Given <state>, when <action>, then <observable result>.
      Verify: `<command>`

## Must not break

- [ ] <failure case> returns <specific error>, not a crash.
      Verify: `<command>`

## Demo proof

- [ ] A person with only `README.md` can run the project in under 5 minutes.
- [ ] The deployed contract responds on testnet: `<command>`

## Out of scope (do not build)

- <thing you are deliberately not doing>
