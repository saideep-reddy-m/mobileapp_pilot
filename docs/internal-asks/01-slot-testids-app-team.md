# Ask: slot-specific testIDs on ad containers

**To:** mobile app team (React Native)
**From:** ads engineering automation
**Effort estimate:** small — a testID prop change at ad-container render sites
**Platforms covered by one change:** both (verified: RN `testID` surfaces identically in the Android and iOS accessibility trees — see evidence below)

## Problem

Every display-ad placement in the app renders under one shared container
identifier:

```
Generic-Custom-AdBanner-Component-TestID
```

Our ads-validation automation drives the real app, sweeps each page, and
verifies ad slots (rendered / sized / disclosed, with screenshot evidence). With
one generic ID, automation cannot tell WHICH slot it is looking at — the home
marquee, the mid-feed panel, and the leaderboard are indistinguishable except by
measured size, and measured size is unreliable for scroll-clipped sightings.
In our captured run corpus, one physical banner was classified as three
different slots across three consecutive scroll positions, producing phantom
slots and inflated counts that we currently correct with fragile geometry
heuristics.

## Request

Render a slot-identifying testID on each ad container instance, e.g.:

```
Ad-Slot-{page}-{slotName}-{instance}-TestID
   e.g. Ad-Slot-home-marquee-1-TestID
        Ad-Slot-home-panel-2-TestID
        Ad-Slot-pdp-trench-1-TestID
```

Any stable scheme works as long as (a) the slot identity is in the identifier,
(b) it is stable across app sessions for the same placement, and (c) rotating
creatives inside a slot do NOT change the container ID. If changing the existing
ID is risky for other consumers, an additive variant is equally fine (keep
`Generic-Custom-AdBanner-Component-TestID` on the component, add the slot ID on
a wrapper).

Nice-to-have in the same pass: the sponsored product carousels already expose
indexed items (`Sponsored-Carousel-Item-TestID-0`) — the same instance-indexing
on `Sponsored-Layout-Container-TestID` when a page hosts more than one would
help identically.

## Why it is worth doing

- Slot identity becomes exact instead of inferred: phantom/duplicate slot
  reports go to zero by construction, on both platforms, with no heuristics to
  maintain.
- Ads QA reports become per-slot ("home marquee rendered, disclosed, 320x50")
  rather than per-guess.
- It also future-proofs against a current driver limitation: Android
  accessibility reports no display density, so size-based slot identification
  is structurally unreliable there.

## Evidence available on request

- Corpus of captured accessibility trees + per-sweep screenshots from live runs
  (Android emulator, Pixel 8a, iPhone 16 Plus) showing the shared-ID ambiguity
  and the misclassification sequence.
- Current identifier inventory per page (home / search PLP / PDP) from
  real-device recon, including the existing sponsored-infrastructure IDs
  (`rn-sponsored`, `PromoPLPProductListItem-TestID-<n>`,
  `Sponsored-PDP-Trench-TestID`, `sponsored-label-TestID`).

## Acceptance (what we will verify when it ships)

1. Each ad container on home / PLP / PDP exposes a distinct, stable slot ID in
   the accessibility tree on Android and iOS.
2. Creative rotation within a slot does not change the container ID.
3. Our automation resolves every slot by ID with zero geometric fallback, and
   observed-slot count equals the page's slot spec exactly.
