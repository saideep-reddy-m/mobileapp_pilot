# Request to Ads Engineering: analytics access for automated impression/click validation

**From:** Ads Engineering Automation
**Priority:** High — this is the highest-value deliverable for the project
**Ask:** access + docs, not new engineering (items below likely already exist)

## Goal

Automatically verify, on every run, that the ad analytics events actually fire
with correct payloads — not just that an ad *looks* right on screen. UI
automation can prove a slot rendered; it cannot prove `ad_impression` fired. That
proof is what ads engineering is accountable for, so it's the deliverable that
makes this automation matter.

## What we need (any one path unblocks us — in order of preference)

1. **Debug/QA build with analytics observable**, one of:
   - a debug event console / on-device analytics log we can read over the
     automation bridge, or
   - certificate pinning disabled (or a QA proxy allowlist) so a local proxy
     (mitmproxy/Charles) can capture the analytics calls.

   Context: against the production build, pinning blocks proxy capture. We
   assume an internal build already relaxes this — please confirm which build
   and how analytics surface on it.

2. **The event schema** for the ad analytics events, specifically:
   - event names for impression and click (we've been assuming `ad_impression`
     / `ad_click` — please confirm the real names),
   - the payload fields per event, especially: placement/slot ID, creative ID,
     product SKU, screen name, search query, slot position, timestamp.

3. **A staging or test ad server** (if one exists) so runs are deterministic and
   don't depend on whatever live campaign is serving.

## What we will validate once we have access

Per the original ads test plan, for each slot:

- `ad_impression` fires when the slot becomes viewable — **exactly once** per
  viewable slot (no duplicate impressions on small scrolls: we scroll ±50pt
  around a slot and assert the impression count is unchanged)
- `ad_click` fires on tap, before the destination screen commits
- payload contains placement ID, creative ID, SKU, screen, query, position,
  timestamp (presence + shape, not exact values)
- impression↔click correlation: a click's placement/creative IDs match a prior
  impression

## How it plugs in

The automation already sweeps every page, identifies each slot, and captures
screenshot + tree evidence. Analytics validation becomes a per-slot assertion
layered on top: capture the analytics stream during the run, and for each slot
we observed on screen, assert its impression event appears with the right
payload. Output is an "actual vs. expected" report per slot, per run.

## Two questions to start

1. Which internal build should automation target, and how do analytics events
   surface on it (log? console? proxy-capturable)?
2. Where is the current event schema documented for ad impression/click?
