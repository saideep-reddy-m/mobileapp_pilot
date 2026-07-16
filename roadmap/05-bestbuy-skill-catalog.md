# 05 — Best Buy Skill Catalog

> **Build status (2026-07-16):** `home` ✅ only — skill JSON + generated page
> object, promoted from the live corpus. ⚠️ Caveat: no test consumes `HomePage`
> yet (`bestbuy-home.test.ts` drives raw testIds directly), so the skill is
> validated but functionally dead until the milestone-5 rewrite. The other five
> page skills and all three setup skills are ❌ not started — blocked
> deliberately on the ch. 02 runtime fixes.


One recording session per flow; the learner splits them into page skills.

**Status (2026-07-15): Home promoted; remaining page skills and analytics validation pending.**
The reviewed Home skill is generated from structural evidence in completed run
`bestbuy-home-20260716000647578` and the synthetic topology corpus. It excludes
rotating creative copy, runtime bounds, and live placement counts.

| Skill (page) | Elements to capture | Actions | Ad placements owned |
|---|---|---|---|
| `home` ✅ | heroBanner, sponsoredCarousel, sponsoredBadge*, searchEntry, six tab selectors | `openSearch()`, `openTab(name)` metadata | hero banner, sponsored carousel, promo banners |
| `search` | input, suggestionRow | `search(query)` → search-results | — |
| `search-results` (PLP) | productCard*, sponsoredBadge*, sortButton, filterButton | `openProduct(i)`, `applySort(o)`, `applyFilter(f)` | sponsored products above/inline organic |
| `product-detail` (PDP) | title, price, addToCart, sponsoredCarousel*, relatedItems*, freqBought* | `addToCart()`, `openRelated(i)` | Sponsored / Recommended / Related / Frequently-bought |
| `cart` | lineItem*, upsellModule*, checkoutButton | `removeItem(i)` (never tap checkout) | cart upsells |
| `store` | storeCard*, promoBanner* | `selectStore(i)` | store page promos |

`*` = collection element. Recording effort: ~30–45 min of guided navigation for all six.

Setup skills recorded alongside the page skills (see [04 §4.7](04-framework-changes.md)):
`sign-in`, `reset-state`, `set-zip`.

Home evidence:

- Skill: `skills/bestbuy/pages/home.skill.json`
- Generated page: `skills/bestbuy/pages/home.ts`
- Complete canary: 34 captured viewports, `stable-tree`, 30 raw records,
  9 grouped runtime modules, 13 creatives, no infrastructure errors
- Retained corpus: `e2e/fixtures/bestbuy/live/bestbuy-home-20260716000647578/`
- Still pending: ad impression/click analytics validation and all non-Home page skills

Next: [06 — Ad-placement layer](06-ad-placement-layer.md)
