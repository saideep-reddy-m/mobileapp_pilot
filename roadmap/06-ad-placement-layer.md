# 06 — Ad-Placement Layer (on top of skills)

A shared helper consumes skill collections and emits the capture record from the test plan:

```ts
// e2e/src/lib/ad-placement.ts
export async function capturePlacements(badges: Locator, ctx: PlacementContext, testInfo: TestInfo) {
  for (const badge of await badges.all()) {
    const card = /* ancestor productCard via filter({ has: badge }) */;
    records.push({
      screen: ctx.screen, query: ctx.query,
      placement_name: ctx.placement, label: await badge.getText(),
      bounds: await card.boundingBox(),                 // size/position checks
      creative_text: await card.getText(),
      clickable: await card.isEnabled(),
      screenshot: await attachCrop(card, testInfo),     // locator.screenshot() crop
      analytics_expected: ['ad_impression', 'ad_click'],
    });
  }
}
```

Checks per placement (pure arithmetic over bounds):

- minimum tap target (≥44pt)
- no overlap with organic cards
- visible "Sponsored" label
- viewport-relative position
- above/below-organic ordering

Capture records are the interface between UI validation and everything downstream:
analytics assertions ([04 §4.6](04-framework-changes.md)), the monitoring time-series
([09](09-future-architecture.md)), and visual regression baselines.

Next: [07 — Milestones](07-milestones.md)
