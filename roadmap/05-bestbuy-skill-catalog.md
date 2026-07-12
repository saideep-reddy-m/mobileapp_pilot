# 05 — Best Buy Skill Catalog

One recording session per flow; the learner splits them into page skills.

| Skill (page) | Elements to capture | Actions | Ad placements owned |
|---|---|---|---|
| `home` | heroBanner, sponsoredCarousel, searchEntry, tabBar | `openSearch()`, `openTab(name)` | hero banner, sponsored carousel, promo banners |
| `search` | input, suggestionRow | `search(query)` → search-results | — |
| `search-results` (PLP) | productCard*, sponsoredBadge*, sortButton, filterButton | `openProduct(i)`, `applySort(o)`, `applyFilter(f)` | sponsored products above/inline organic |
| `product-detail` (PDP) | title, price, addToCart, sponsoredCarousel*, relatedItems*, freqBought* | `addToCart()`, `openRelated(i)` | Sponsored / Recommended / Related / Frequently-bought |
| `cart` | lineItem*, upsellModule*, checkoutButton | `removeItem(i)` (never tap checkout) | cart upsells |
| `store` | storeCard*, promoBanner* | `selectStore(i)` | store page promos |

`*` = collection element. Recording effort: ~30–45 min of guided navigation for all six.

Setup skills recorded alongside the page skills (see [04 §4.7](04-framework-changes.md)):
`sign-in`, `reset-state`, `set-zip`.

Next: [06 — Ad-placement layer](06-ad-placement-layer.md)
