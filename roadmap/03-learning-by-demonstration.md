# 03 — Learning by Demonstration (the recorder)

> **Build status (2026-07-16):** ✅ Built — inspector record API + UI
> (start/stop/event, tap-through, JSONL export); snapshot retry + degraded-step
> preservation fixed 2026-07-16. Verified by unit tests and a mocked-device UI
> test. ⚠️ Never yet exercised against the real Best Buy app (no recorded
> session exists; milestone 5 pending). Known unfixed defects from the
> 2026-07-12 review — deprioritized, revisit before recording sessions: device
> lock held without timeout (a hung driver call bricks the inspector until
> restart); recording sessions aren't bound to a device (mid-recording device
> switch pollutes the JSONL); stop/tap race returns a bare 500; screenshot-pane
> clicks tap the LIVE device even outside record mode; `/record/stop` returns
> its payload twice. Learner: `computeStructureHash` truncates at depth 1
> (real iOS/Android pages can collide into one skill) and `skills learn`
> silently overwrites same-named skill files.


The user drives the app **through the Inspector's mirrored screen**. Every interaction
goes through the driver, so we see it perfectly — no OS-level touch sniffing needed. This
is the decisive simplification.

Verified starting point: the inspector already has a browser UI with a screenshot pane and
a derived-locator element list, and `GET /api/inspect` already returns screenshot + view
tree + locators as one consistent snapshot — the recorder is an *extension* of this, not a
new tool. Two things are genuinely net-new: (a) **input forwarding** (the API is read-only
today; add `POST /api/input/tap|type|swipe` that proxy to the driver), and (b) the
**"mirror"** — neither driver exposes a screencast stream, so v1 mirrors by screenshot
polling (the UI already has an auto-refresh loop to build on); a true stream is a future
driver/protocol addition.

## 3.1 Recording pipeline

```
user tap/type in Inspector UI
        │
        ▼
POST /record/event ──► driver.tap()/typeText()          (action executes on device)
        │
        ├── before: viewTree + screenshot   (already cached per frame)
        ├── event:  {type, x, y, text}
        ├── hit-test: deepest ViewNode containing (x,y)
        ├── deriveLocator(node)  ← reuse inspector/lib/locator-derivation.ts
        └── after (debounced ~800ms): viewTree + screenshot
        │
        ▼
recording.jsonl  (one RecordedStep per line)
```

## 3.2 From recording → skills (the "learner", offline pass)

1. **Page segmentation.** Compute a signature per post-event tree (structure hash of top 2
   levels + nav-bar/tab-bar text). Cluster consecutive steps with the same signature into a
   page visit. New signature ⇒ page transition.
2. **Page naming.** Inspector UI prompts the user: "You visited 5 screens — name them"
   (pre-filled from nav-bar title, e.g. *"laptop — 128 results" → search-results*). Human
   naming is the only manual step, and only on first visit.
3. **Element mining.** For each interacted node, build the fallback chain: derived locator
   first, then progressively weaker strategies that still uniquely match in that tree.
   Nodes seen across ≥2 visits with the same derivation get a higher stability score.
4. **Action mining.** Consecutive steps on one page ending in a transition become a named
   action (user can rename: `tapCell(3)` → `openProduct(index)`), with the destination page
   recorded as `transitionsTo`.
5. **Merge.** If a skill file for that page exists, merge: new elements appended, changed
   derivations bump `version` and keep the old locator as a deeper fallback, stability
   scores updated. Skills improve monotonically with every recorded session.

## 3.3 Self-healing at replay time

When a test resolves `plp.productCard`:

- chain[0] hit → normal.
- chain[0] miss, chain[k] hit → action proceeds, **drift event** logged to the run report
  with before/after derivations; `mywright skills doctor` lists pages needing re-recording.
- full miss → failure artifact = screenshot + tree + nearest-neighbor suggestions (reuse
  `deriveElementList` to propose the 3 most similar nodes).

Next: [04 — Framework changes](04-framework-changes.md)
