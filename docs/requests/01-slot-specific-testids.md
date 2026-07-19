# Request to Mobile App Team: slot-specific testIDs for ad containers

**From:** Ads Engineering Automation
**Priority:** High — unblocks reliable automated ad-slot validation on both platforms
**Effort ask:** small (naming change on existing components; no new instrumentation)

## What we need

Give each **ad slot instance** a stable, unique `testID` that encodes its
logical placement, instead of every display ad sharing one generic container ID.

Today, on both Android and iOS, every display ad on the home page renders under
the same identifier:

```
Generic-Custom-AdBanner-Component-TestID
```

We're asking for slot-scoped IDs, e.g.:

```
AdSlot-home-marquee-1
AdSlot-home-panel-1
AdSlot-home-panel-2
AdSlot-home-leaderboard-1
AdSlot-pdp-trench-1
AdSlot-plp-promoted-<index>
```

Exact naming is yours — the only requirements are: **unique per slot instance**,
**stable across app versions**, and **encoding the page + logical slot name**.

## Why (with evidence)

Our automation sweeps each page top-to-bottom and must identify *which* physical
slot each captured ad belongs to, so we can report "the home marquee is
missing" rather than "an ad is missing somewhere."

Because all display ads share one container ID, we currently infer slot identity
from geometry (position + size). That is unreliable, and we have the data to
prove it:

- **The same physical banner classifies as three different slot types across
  three consecutive scroll positions.** In a captured run, one
  `Generic-Custom-AdBanner-Component-TestID` measured 560×491 (→ panel), then
  560×52 (→ marquee), then 560×199 (→ leaderboard) as it scrolled — because the
  viewport clips it differently each frame. Geometry-based identity split one ad
  into three phantom "slots."
- **Absolute size is not even available on Android.** The automation driver
  reports raw pixels with no display-density scale (`scale: 1`), so we cannot
  reliably map runtime bounds to design sizes (a 320×50pt marquee measures
  560×88px on one device and 870×136px on another).

A slot-specific ID removes all of this: slot identity becomes an exact string
match, and it works identically on Android and iOS (we've verified the two
platforms already ship byte-identical testIDs — e.g. the Shop tab exposes the
same `Shoptab-Products-Button-TestID-<category>` IDs on both).

## Scope / prioritization

If a full rollout is large, the highest-value first slice is the home page
display slots (marquee / panel / leaderboard) and the PDP sponsored trench —
those are where the phantom-slot problem is worst. PLP promoted products and the
PDP sponsored carousel **already** have good indexed IDs
(`PromoPLPProductListItem-TestID-<n>`, `Sponsored-Carousel-Item-TestID-<n>`) and
need no change.

## What this unblocks

- Exact, cross-platform slot identity (no geometry heuristics, no phantom slots)
- Trustworthy "expected vs. observed slot" reports
- Much cheaper test maintenance when the app changes
