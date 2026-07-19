# Request: ad-slot spec + test infrastructure (lower-priority follow-ups)

Two smaller asks that improve report quality and let this run in team CI.
Neither blocks progress the way requests 01 and 02 do.

## A. The official ad-slot spec (to Ads Engineering / Product)

We currently reverse-engineer the expected slots per page from what we observe
live, and we hand-count screenshots to establish a "correct" baseline. If ads
engineering has a placement spec, that becomes the ground truth instead — and
our reports become "actual vs. spec" rather than "actual vs. our best guess."

Per page (home, PLP, PDP, cart, store), we'd use:

- which ad slots are expected, and their logical names,
- expected size / format per slot (marquee, panel, leaderboard, etc.),
- disclosure requirements (which slots must show a "Sponsored" label),
- any conditional logic (slots that only appear for signed-in users, certain
  categories, certain campaigns).

This turns the slot catalog we hand-maintain today into a spec the ads team
owns, so it stays correct as placements change.

## B. Test accounts + device lab (to QA / Platform)

To run this as team infrastructure rather than on a personal device/account:

- **A dedicated test account** with no real payment method — needed to safely
  cover cart and checkout-upsell ad slots, which we currently skip because the
  only account available is personal.
- **A staging/fixed ZIP + store** so location-dependent placements are
  deterministic across runs.
- **Access to the team device lab / device cloud** — today runs happen on one
  emulator plus one personal phone. Team CI needs a stable pool. (Note for
  whoever wires this up: real hardware ran the suite ~27% faster than the
  emulator, so real-device-first is worth considering.)

## Why these are lower priority

Requests 01 (slot testIDs) and 02 (analytics access) remove hard technical
blockers. These two raise report quality and enable team-scale operation — do
them once the core validation is proven with 01 and 02.
