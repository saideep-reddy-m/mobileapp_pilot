# Internal requests

Ready-to-file asks to other Best Buy teams that remove technical blockers in the
ads-automation project. Each is written to hand over as a ticket, with the
supporting evidence already in it.

| # | To | Ask | Unblocks | Priority |
|---|---|---|---|---|
| [01](01-slot-specific-testids.md) | Mobile app team | Slot-specific `testID` per ad slot instance | Exact cross-platform slot identity; kills the phantom-slot problem at the source | High |
| [02](02-analytics-validation-access.md) | Ads engineering | Debug build + analytics event schema | Automated `ad_impression`/`ad_click` validation — the deliverable the job is accountable for | High |
| [03](03-ad-slot-spec-and-test-infra.md) | Ads/Product + QA/Platform | Official slot spec; test account, staging, device lab | Spec-based reports; team-scale CI; cart/checkout coverage | Medium |

Why these exist: the automation roadmap was originally built assuming
black-box/no-source access, so it solves several problems with heuristics
(geometry-based slot identity, screenshot-only ad detection, hand-counted
baselines). From inside Best Buy those same problems have direct solutions —
these requests are how to claim them. See
[roadmap risk 5a](../../roadmap/08-risks.md) and
[chapter 14](../../roadmap/14-trustworthy-measurement.md) for the evidence each
request cites.
