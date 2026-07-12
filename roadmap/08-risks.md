# 08 — Risks

A risk is closed only by linking evidence (spike result, shipped mitigation) — never
silently deleted.

| # | Risk | Impact | Mitigation | Status |
|---|---|---|---|---|
| 1 | **Real-device support in mobilecli** — the whole plan gates on milestone 0. Simulator is not an option (App Store apps don't install on simulators). Audit evidence raises this risk: the driver is simulator-first (`resolveDevice` prefers simulators; agent auto-install is simulator-only — real iPhone needs manual `mywright install`; all real-device plumbing is inside the opaque pinned `mobilecli` binary). | Blocks everything | ½-day spike before any other work: manual agent install on a real iPhone, then `getViewHierarchy` against Best Buy | 🔴 open |
| 2 | **Certificate pinning** blocks mitmproxy → analytics validation degrades to UI-only. | Loses §analytics | Fallback: debug event console or backend export; called out in the original test plan | 🔴 open |
| 3 | **Webview-rendered promos** — `webViewBridge` is real but mobilecli-only, works via JS-evaluate (no CDP input), and iOS flattens webview content so only a single unambiguous webview can attach per screen; real-device attach unverified. | Blind spots in placement detection | Detect at milestone 0; webview locators are In Progress on the main ROADMAP | 🔴 open |
| 4 | **Third-party app churn** — Best Buy ships weekly. | Constant selector breakage | This is exactly what locator chains + drift reports + cheap re-recording are designed to absorb. It's the justification for building skills at all, not a reason to avoid them. | 🟡 designed-for |
| 5 | **No stable IDs** (no app source): chains bottom out at label/text strategies more often. | Fragile pages | Stability scores identify fragile pages; OCR fallback as last resort (post-v1) | 🟡 designed-for |
| 6 | **Learner produces noisy skills** (over-segmented pages, junk elements) early on. | Skill review burden | Human naming/approval gate in the review UI; provenance kept so bad merges are revertible | 🟡 designed-for |

Next: [09 — Future architecture](09-future-architecture.md)
