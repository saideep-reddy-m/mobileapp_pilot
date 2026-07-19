# iOS Home Ad Evidence Design

## Goal

Produce a real-iPhone Best Buy Home report that a non-technical reviewer can use
to distinguish a real pass from a false pass, with visible evidence for every
sponsored ad claim and an explicit incomplete result whenever page coverage has
a gap.

## Verified problem

The 2026-07-18 baseline captured 21 screenshots and ended after three identical
post-swipe screenshots. It passed, but viewport 13 remained a low-content loading
frame after 20 seconds. The test accepted that frame and swiped again, so content
could have been skipped. Screenshot byte size alone is not a valid loaded-content
signal.

The loaded iOS Home accessibility tree is not usable because full hierarchy reads
can exceed the MobileCLI RPC timeout. Screenshot evidence is therefore the source
of truth for this guarded real-device test.

## Design

The sweep is a state machine:

1. Capture a screenshot without swiping.
2. Measure the scrollable content region, excluding fixed header/footer chrome.
3. Reject low-information/loading frames and wait in place.
4. If the loading budget expires, stop as `incomplete-loading` and fail the test.
5. OCR each accepted viewport with macOS Vision.
6. Record every visible `Sponsored` disclosure and attach an expanded crop around
   it plus the full viewport.
7. Swipe only after the current viewport has been accepted.
8. Stop complete only after repeated identical screenshots prove no scroll progress.
9. Treat the swipe cap as `incomplete-max-cap`, never as success.

## Consumer report

The Playwright title and steps use customer language. A verdict attachment is
written in `finally`, even after failure, and includes:

- Overall verdict: `PASS`, `FAIL`, or `INCOMPLETE`
- What was tested and why
- Completion reason and coverage certification
- Per-stage expected/observed result
- Every accepted and rejected viewport
- Sponsored disclosure text, OCR confidence and evidence attachment names
- First-party promotions listed separately from sponsored advertising when known
- Analytics explicitly marked `NOT TESTED`

A pass certifies only that all visually disclosed sponsored placements encountered
in a gap-free full-page sweep have evidence. It does not certify analytics delivery
or undisclosed advertising.
