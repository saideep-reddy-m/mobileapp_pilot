# Best Buy Slot Health Design

## Goal

Audit whether expected Best Buy advertising slots render correctly across app pages. Advertiser and campaign identity are not part of slot identity and are retained only as optional visual evidence.

## Scope

The audit reports each observed or expected slot as present, missing, rendered, blank, clipped, overlapped, loading, or incorrect-size. It records the page, stable structural selector, design template, runtime bounds, disclosure state, analytics state, and evidence artifacts.

The existing device connection, page navigation, scrolling, loading recovery, screenshots, raw accessibility capture, and report attachments remain reusable.

## Data Model

### Slot template

A reviewed page catalog defines expected slot families:

- stable structural selectors
- page and logical placement name
- design format and expected design dimensions
- whether Sponsored disclosure is required
- expected analytics event names

The initial Home catalog contains Marquee `320x50`, Panel `300x250`, Leaderboard `320x100`, and Sponsored Product Module templates. Two Panel instances in the supplied design reference are separate expected slots of the same template.

### Observation

Every viewport produces slot observations containing the sweep index, structural selector, bounds, visibility fraction, disclosure evidence, and screenshot/tree evidence. Creative text is excluded from identity and deduplication.

### Tracked slot

Observations become one tracked slot when they occur in adjacent viewports and their structural selector, template, horizontal geometry, and displacement agree with page scroll progress. A selector that disappears and later returns starts a new slot instance. Slot IDs use page, structural selector/template, and encounter ordinal rather than advertiser copy or viewport `y`.

### Slot result

The canonical result contains:

- `slotId`, page, logical placement, and template
- expected design dimensions and actual best bounds
- first/last sweep and all observations
- health status and reasons
- disclosure requirement/result
- impression and click analytics status
- screenshot and tree evidence references

Runtime slot count, creative count, and raw accessibility-node count remain separate metrics.

## Detection Strategy

Use a hybrid slot-first approach:

1. Structural identifiers and Sponsored disclosure locate candidate slots.
2. The page template catalog classifies known slot families.
3. Sequential tracking merges clipped observations across overlapping viewports.
4. Screenshot crops determine whether an opaque slot painted meaningful pixels.
5. Accessibility bounds detect clipping, overlap, and zero-size rendering.

Unknown structural slots remain in the report as `unknown`; the system never forces them into a known template based only on advertiser copy or approximate bounds.

## Completion And Errors

A page certification is valid only when `completion.complete` is true. Loading timeouts, unavailable trees, and safety-cap exits produce useful evidence but cannot certify missing slots.

Each expected slot receives an explicit result. Infrastructure failures and unavailable analytics are reported separately from product failures.

## Analytics

Analytics uses three states: `passed`, `failed`, or `not-observable`. An impression or click is marked passed only when an observable event matches the slot and interaction. Missing access to encrypted traffic, SDK debug output, or an internal event stream produces `not-observable`, never a fabricated pass or failure.

Safe click validation is limited to ad destinations and must not trigger checkout, purchases, account changes, or other destructive actions.

## Verification Gates

1. The supplied synthetic Home topology remains five expected placements.
2. Replaying duplicated/clipped observations does not increase slot count.
3. Reordering creative text does not change slot IDs.
4. A repeated structural selector after a real feed gap creates a new slot.
5. Incomplete sweeps cannot certify missing slots.
6. One final Home run must complete before PLP rollout.

## Rollout

Implement and certify Home offline first, then run Home once. After the Home gate passes, add page catalogs and navigation scenarios in this order: PLP, PDP, cart, and store. Analytics observability is investigated before multiplying the workflow across pages.
