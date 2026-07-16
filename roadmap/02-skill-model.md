# 02 — The Skill Model

> **Build status (2026-07-16):** ✅ Built (`packages/skills`: schema, SkillPage
> runtime, generator) and covered by the unit suite; the home skill validates and
> generates a byte-identical page object. ⚠️ NOT working as designed — three
> confirmed runtime bugs, unfixed because the ads pipeline took priority
> (scheduled: ch. 14 §14.7 step 4): (1) `assertOnPage()` ignores
> `signature.structureHash`, and the learner emits hash-only signatures, so page
> identity is vacuous for every learned skill; (2) `SkillLocator.count()` throws
> when nothing matches — absence assertions (`count() === 0`) are impossible;
> (3) chain resolution has no auto-wait, so still-rendering pages log false
> drift. Also: `validateSkill` never validates the `actions` block. Do not record
> milestone-5 skills until these land.


A **skill** is a learned, versioned description of one app page. Skills are the unit of
reuse: tests compose skills; skills own selectors; recordings update skills.

## 2.1 Skill file (learned artifact, JSON — machine-written, human-reviewable)

```jsonc
// skills/bestbuy/pages/search-results.skill.json
{
  "app": "com.bestbuy.buyphone",
  "page": "search-results",
  "version": 3,
  "signature": {
    // How the runtime knows "we are on this page". All must match.
    "anyOf": [
      { "kind": "testId", "value": "plp.container" },
      { "kind": "role", "value": "list", "nameHint": "results" }
    ],
    "textAnchors": ["results for", "Sort", "Filter"],   // fuzzy, ≥2 must appear
    "structureHash": "a91f…"                             // top-2-level type/identifier hash
  },
  "elements": {
    "searchInput":   { "chain": [ { "kind": "testId", "value": "search.input" },
                                  { "kind": "role", "value": "textfield", "name": "Search" },
                                  { "kind": "placeholder", "value": "Search Best Buy" } ],
                       "stability": 0.97, "lastSeen": "2026-07-11" },
    "productCard":   { "chain": [ { "kind": "role", "value": "listitem" } ], "collection": true },
    "sponsoredBadge":{ "chain": [ { "kind": "text", "value": "(?i)\\bsponsored\\b", "regex": true } ],
                       "collection": true },
    "sortButton":    { "chain": [ { "kind": "text", "value": "Sort" } ] }
  },
  "actions": {
    "openProduct": { "params": ["index"], "steps": [ { "tap": "productCard", "nth": "$index" } ],
                     "transitionsTo": "product-detail" },
    "applySort":   { "params": ["option"], "steps": [ { "tap": "sortButton" }, { "tap": { "kind": "text", "value": "$option" } } ] }
  },
  "provenance": { "recordings": ["rec-2026-07-11-01"], "visits": 14 }
}
```

Key ideas:

- **Locator chain, not single locator.** Ordered fallbacks (testId → role → label → text →
  type+bounds). The runtime tries each; a hit deeper in the chain logs a *drift warning* so
  the skill can be re-learned before it breaks.
- **Page signature.** Text anchors + structure hash + anchor locators. Lets the runtime
  assert "I'm on the PLP" without brittle full-tree comparison, and lets the recorder
  segment a session into pages.
- **Actions with transitions.** Recorded action sequences become parameterized methods and
  declare which page they land on — this yields an app **navigation graph** for free.

## 2.2 Generated page object (typed facade, generated from the skill file)

```ts
// skills/bestbuy/pages/search-results.ts  (generated — do not edit)
export class SearchResultsPage extends SkillPage {
  static skill = loadSkill('bestbuy/search-results');
  get productCards() { return this.collection('productCard'); }
  get sponsoredBadges() { return this.collection('sponsoredBadge'); }
  async openProduct(index: number): Promise<ProductDetailPage> { … }
  async assertOnPage(): Promise<void> { … } // signature check
}
```

Tests then read like intent, not selectors:

```ts
const plp = await home.search('laptop');           // returns SearchResultsPage
await plp.assertOnPage();
const ads = await capturePlacements(plp.sponsoredBadges, { screen: 'PLP', query: 'laptop' });
```

Next: [03 — Learning by demonstration](03-learning-by-demonstration.md)
