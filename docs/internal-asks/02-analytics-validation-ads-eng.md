# Ask: analytics validation enablement (debug build, event schema, test env)

**To:** ads engineering / mobile analytics
**From:** ads engineering automation
**Goal:** extend our working UI-level ad validation into automated verification
that `ad_impression` / `ad_click` events actually fire, exactly once, with the
right payloads — the part of ads QA that screenshots cannot prove and that
billing depends on.

## Where automation stands today (working, evidence-backed)

- Drives the real Best Buy app on Android (emulator + Pixel 8a) and iOS
  (iPhone 16 Plus), sweeps full pages, detects every sponsored surface, and
  produces evidence reports: per-slot screenshots/crops, bounds, disclosure
  ("Sponsored" label) presence, and health status.
- Every analytics field in our reports currently — and honestly — says
  `not-observable`, because we have no sanctioned way to observe events.

## What we need (any subset helps; ranked by usefulness)

1. **A debug/QA build** where HTTPS proxying is possible (cert pinning disabled
   or a QA proxy trust path), so a scripted proxy (mitmproxy/Charles) can
   capture the analytics calls during automated runs. If a debug analytics
   console / verbose event logging flag exists instead, that works too.
2. **The ad event schema:** exact event names, payload fields (placement ID,
   creative ID, SKU, screen, search query, position, timestamp), the endpoint(s)
   they post to, batching behavior, and the viewability rule that triggers an
   impression (e.g. ≥50% visible for ≥1s).
3. **A test account and