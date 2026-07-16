# Best Buy Home ad sweep - 2026-07-14

## Run result

- Target: Best Buy Android app home page (GHP)
- Configured capture cap: 45 swipes
- Completed captures: 41 swipes
- End reason reported by that run: `stable-tree`
- Raw ad-related accessibility records: 24
- Viewports containing ad records: 0, 7, 8, 9, 10, 11
- Distinct placement modules after grouping nested and overlapping records: 5
- Distinct creatives: 6

The final capture showed a loading skeleton. That exposed a false end condition: repeated skeleton trees were being accepted as stable content. The implementation now excludes loading nodes from stability and uses a no-scroll-progress guard. A complete post-fix 45-cap rerun did not start successfully because `mobilecli`/UIAutomator repeatedly failed while obtaining the foreground app or UI XML.

## Observed placements

| Location | Placement classification | Observed creative | Runtime evidence | Label evidence |
| --- | --- | --- | --- | --- |
| Sweep 0, below header | Marquee, design size 320x50 | Klarna on Apple Pay | 560x88 | `Generic-Custom-AdBanner-Component-TestID`; no visible Sponsored text |
| Sweeps 7-8, mid-feed | Probable Panel, design size 300x250 fluid | Instacart - Get fresh groceries delivered | up to 560x377, partially clipped between captures | Visible Sponsored label |
| Sweeps 8-9, mid-feed | Probable Panel, design size 300x250 fluid | My Best Buy Appreciation Event | clipped records 560x309 and 560x73 | Visible Sponsored label |
| Sweep 10, mid-feed | Leaderboard, design size 320x100 | Meta Glasses - Meet your match | about 560x175 visual; 560x199 including label | Visible Sponsored label |
| Sweeps 10-11, product rail | Sponsored product module / recommendation carousel | Microsoft Surface Laptop and Lenovo Yoga 7i | 720x302 container; 304x156 cards, with clipping | Sponsored header and sponsored carousel identifiers |

The design sizes are placement-template names taken from the supplied design reference. Runtime accessibility bounds are rendered device pixels and can include labels, padding, clipping, or a fluid resize; they should not replace the design sizes.

## What was learned

1. Raw accessibility-node count is not ad count. Parent containers, labels, cards, and overlapping captures must be grouped into placement modules.
2. Sponsored text is important but not sufficient. A display ad can be identified by a dedicated ad-banner identifier without a visible Sponsored label.
3. Home creatives rotate. Structural placement type and selector evidence are more stable than advertiser copy.
4. Full-tree equality is not a reliable bottom signal because carousels and loading states mutate independently of scroll position.
5. A repeated loading skeleton is a transitional failure state, not proof that the page stabilized or reached the bottom.
6. The current evidence found no new ad nodes from sweep 12 through 41, but it does not prove there are no later placements because the final state was a skeleton and the post-fix rerun was blocked.
7. `mobilecli` UI dumps and emulator responsiveness are now the main infrastructure constraint for long sweeps.

## Skill status

No Best Buy page skill was created or updated by this run. The reusable page-sweep helper and ad-placement classifier were updated, but those are test/runtime libraries rather than a learned `skills/bestbuy/pages/home.skill.json` artifact.

The evidence is suitable input for a future Home skill: stable page anchors, structural ad selectors, placement categories, and loading-state exclusions. Promotion should wait until nested ad records are grouped and a post-fix long sweep completes successfully.

## Post-fix canary - 2026-07-15

- Run ID: `bestbuy-home-20260715235908229`
- App: `com.bestbuy.android` version `26.6.11`
- Emulator: `Small_Phone`, Android 17, `sdk_gphone16k_arm64`
- Configured cap: 45 viewports
- Captured viewports: 22 (sweep indexes 0 through 21)
- Duration: 90.5 seconds
- End reason: `loading-timeout`
- Completion gate: **failed** (`completion.complete: false`)
- Raw placement records: 15
- Grouped placements: 4
- Distinct creatives: 9
- Ad-bearing viewports: 5
- Loading retries: 4 after the initial loading tree (5 attempts total)
- Tree-read retries: 0
- Error: `Loading UI did not resolve after 5 attempts`

Observed grouped modules in this incomplete run:

| First-last sweep | Classification | Design format | Best runtime bounds | Source records | Creatives |
| --- | --- | --- | --- | --- | --- |
| 0 | Display ad | Unknown | 560x88 | 1 | 0 |
| 6 | Sponsored recommendation | Sponsored product module | 560x491 | 2 | 2 |
| 7 | Sponsored recommendation | Sponsored product module | 560x300 | 2 | 2 |
| 8-9 | Sponsored recommendation | Sponsored product module | 720x373 | 10 | 5 |

This run reached the post-fix sweep and preserved raw and grouped attachments, but it did not reach a valid page-end signal. It therefore does not replace the earlier design-reference mapping and cannot prove that all Home placements were captured. The compact canonical result is retained at `memory/bestbuy-home-runs/bestbuy-home-20260715235908229.json`; it is intentionally not copied into the verified live fixture corpus.

An earlier attempt used the ADB serial `emulator-5554` as `MOBILEWRIGHT_DEVICE_ID`. Mobilecli identifies the same emulator as `Small_Phone`; the mismatch caused the test to wait in `beforeEach` for 10 minutes while Best Buy remained backgrounded. Direct mobilecli launch, foreground, and UI-dump probes with `Small_Phone` succeeded, and the corrected canary entered the sweep immediately. Future local runs must use the mobilecli device ID, not the ADB serial.

## Current promotion status

The synthetic five-placement topology corpus passes, and the live run proves that raw-record retention and grouped reporting work on the app. The Home page skill remains blocked because the latest canonical report has `completion.complete: false`. The canary now asserts that field is true so an incomplete loading-timeout run cannot be reported as green again.

## Completed canary - 2026-07-15

- Run ID: `bestbuy-home-20260716000647578`
- App: `com.bestbuy.android` version `26.6.11`
- Emulator: `Small_Phone`, Android 17, `sdk_gphone16k_arm64`
- Configured cap: 45 viewports
- Captured viewports: 34 (sweep indexes 0 through 33)
- Duration: 2.2 minutes
- End reason: `stable-tree`
- Completion gate: **passed** (`completion.complete: true`)
- Raw placement records: 30
- Grouped runtime modules: 9
- Distinct creatives: 13
- Ad-bearing viewports: 10
- Loading retries: 9
- Tree-read retries: 0
- Infrastructure errors: none

The longer Home-specific loading allowance recovered the transient lazy-feed skeleton and allowed the sweep to continue. The run discovered additional sponsored structures at sweeps 28 through 33, confirming that the prior 22-viewport result had stopped too early. The completed live corpus is retained at `e2e/fixtures/bestbuy/live/bestbuy-home-20260716000647578/` with rotating creative text removed.

The nine runtime groups are observations, not nine guaranteed business placements. Clipped modules and repeated structural identifiers can still produce separate groups at different vertical positions. The reliable promotion inputs are the page anchors and structural ad selectors; advertiser names and exact live module counts remain unsuitable for a page skill.

## Promotion gate result

Task 7 is unblocked by the completed canary and green synthetic corpus. The Home skill may include `UnifiedHeader-SearchField-TestID`, `story-boundary`, `Generic-Custom-AdBanner-Component-TestID`, and `Sponsored-Layout-Container-TestID`. It must not include rotating advertiser or campaign copy.
