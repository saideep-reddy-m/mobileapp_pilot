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
