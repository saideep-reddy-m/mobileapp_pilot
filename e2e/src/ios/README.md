# iOS Best Buy test instructions

> **Build status (2026-07-18):** Real-iPhone app launch, screenshots, and swipes
> work through MobileCLI. Best Buy Home's loaded accessibility hierarchy does not:
> `screen.viewTree()` can exceed a 60-second RPC timeout. Screenshot-only Home
> sweeping is therefore the current iOS evidence path. The guarded evidence
> sweep now rejects loading frames, uses a reversible recovery bounce for the
> lazy feed, OCR-checks every accepted viewport, and only passes after proving
> no scroll progress at the real page end.

## Device prerequisites

1. Connect the iPhone by cable, unlock it, and trust the Mac.
2. Enable Developer Mode on the iPhone.
3. Install and trust the MobileCLI DeviceKit runner.
4. Start MobileCLI and obtain its real-device ID:

   ```bash
   mobilecli devices --platform ios --type real --verbose
   mobilecli server start --listen 127.0.0.1:12000
   ```

Use the MobileCLI device ID from that output, not the CoreDevice UUID returned by
`xcrun devicectl`.

## Run the tests

Run commands from `e2e/`.

One-swipe control smoke test:

```bash
BESTBUY_REAL_DEVICE_SWIPE_SMOKE=1 \
MOBILEWRIGHT_DEVICE_ID=<mobilecli-device-id> \
MOBILEWRIGHT_DRIVER=mobilecli \
node ../packages/mywright/dist/cli.js test \
  --config mobilewright.config.ts \
  --project=ios \
  src/ios/bestbuy-real-device-swipe-smoke.test.ts
```

Evidence-first Home sweep:

```bash
BESTBUY_REAL_DEVICE_HOME_SWEEP=1 \
MOBILEWRIGHT_DEVICE_ID=<mobilecli-device-id> \
MOBILEWRIGHT_DRIVER=mobilecli \
node ../packages/mywright/dist/cli.js test \
  --config mobilewright.config.ts \
  --project=ios \
  src/ios/bestbuy-real-device-home-sweep.test.ts
```

The hierarchy spike is diagnostic only. Do not use it for an ad inventory until
the loaded Home hierarchy timeout is fixed:

```bash
BESTBUY_REAL_DEVICE_SPIKE=1 \
MOBILEWRIGHT_DEVICE_ID=<mobilecli-device-id> \
MOBILEWRIGHT_DRIVER=mobilecli \
node ../packages/mywright/dist/cli.js test \
  --config mobilewright.config.ts \
  --project=ios \
  src/ios/bestbuy-real-device-spike.test.ts
```

## Verified behavior

The 2026-07-18 real-iPhone smoke test launched Best Buy, captured Home, performed
one 500-point upward swipe, and captured a visibly different viewport. It passed
in 17 seconds. This proves device control; it does not prove inventory coverage.

The first 35-swipe Home run completed in 1.3 minutes, but screenshots showed that
the test scrolled through loading skeletons. That green result is invalid as a
full-page inventory. A stricter rerun used 350-point swipes, slower settling, and
a 20-second content-loading guard. It captured 11 viewports and then failed on a
139 KB skeleton that never hydrated. This failure is the correct result.

The repaired evidence run passed on the physical iPhone on 2026-07-18 in 2.6
minutes. It accepted 19 loaded viewports, rejected 26 loading-frame captures,
recovered two lazy-feed gaps, OCR-checked every accepted viewport, and stopped
after three loaded screenshots showed no further scroll progress.

Confirmed visible sponsored advertising evidence:

- A `Featured products` sponsored recommendation carousel.
- A rotating sponsored promotional panel. Live runs observed both a DICK'S
  `Sport Your Style` creative and a `Meet your match` AI-glasses creative in
  this same slot.
- A PayPal `Gear up for back-to-school` sponsored banner.
- The PayPal banner remained visible across four end-of-page viewports. Those are
  repeated occurrences of one placement, not four additional unique ads.

The report counts only content with a literal visible `Sponsored` disclosure.
First-party Best Buy promotions are preserved in the full viewport screenshots
but are not counted as sponsored ads. Analytics events are not tested by this
screenshot-only run.

## Sweep acceptance rules

Use this sequence for every screenshot-only iOS viewport:

```text
wait for loaded content -> capture -> swipe -> verify movement -> recover or fail
```

- A repeated screenshot may be a frozen loading skeleton, not the page end.
- Reaching a swipe cap proves truncation, not complete coverage.
- A skeleton that does not hydrate after the bounded recovery bounce must produce
  `incomplete-loading` or fail.
- A cap termination must produce `max-cap` and remain uncertified.
- Only loaded content with verified no-scroll progress may produce `complete`.
- Do not publish placement counts from an incomplete run.
- Keep every viewport screenshot in the report so sponsored labels and first-party
  promotions can be reviewed separately.

## Report review

Open `mywright-report/index.html`, select the Home evidence test, and read
`RESULT - Read this first.md`. Full screenshots are named `Evidence - Home
viewport ...`; focused crops are named `Evidence - sponsored ad ...`. The JSON
attachment contains the stop reason, loading recoveries, OCR geometry, occurrence
count, distinct crop grouping, and the explicit `NOT TESTED` analytics status.

Investigate a limited visible-node hierarchy endpoint separately; do not block
screenshot capture on the full accessibility tree.
