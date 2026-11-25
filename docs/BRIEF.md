# Task brief

Copy this, fill all five lines, paste into the agent. A vague brief is the
single biggest cause of wasted work and wasted quota.

```
GOAL:        one sentence describing the outcome, not the activity
NON-GOALS:   what must NOT change or be touched
IN SCOPE:    exact files or folders
ACCEPTANCE:  testable statement, e.g. "transfer to self returns error 4"
VERIFY WITH: exact command whose output proves it
```

## Bad vs good

Bad: `improve the escrow contract`

Good:
```
GOAL:        escrow releases funds to seller after buyer confirms delivery
NON-GOALS:   do not change the mint or admin contracts
IN SCOPE:    contracts/escrow/src/lib.rs, contracts/escrow/src/test.rs
ACCEPTANCE:  release before confirmation returns Error::NotConfirmed;
             release after confirmation transfers full balance; releasing twice fails
VERIFY WITH: cargo test -p escrow
```
