# 11 — The Self-Improvement Loop

> **Build status (2026-07-16):** ❌ Not built. Foundations that exist: the step
> seam ✅ and a drift callback ✅ — but drift data is currently unusable as
> telemetry (undeduped; no-wait chain resolution records timing flakes as
> drift — fix scheduled with the ch. 02 runtime trio). None of the flywheel
> mechanisms (corpus auto-growth, re-record queue, scheduled canary, doctor)
> exist yet. Milestone 9.


The goal: the system **learns from every run and every recording, and gets stronger
automatically** — human effort is spent only on approval, never on rediscovery. This
chapter wires the pieces from chapters 02–10 into one closed flywheel.

## 11.1 The flywheel

```
                ┌────────────────────────────────────────────┐
                │                                            │
                ▼                                            │
   ┌─────────────────────┐    drift events,     ┌────────────┴────────────┐
   │  RUNS               │    stability scores, │  TELEMETRY STORE        │
   │  (tests, canaries,  ├─────────────────────►│  per skill, per app     │
   │  monitors)          │    placement records │  version, per element   │
   └─────────┬───────────┘                      └────────────┬────────────┘
             │ every viewTree capture                        │ skills doctor
             ▼                                               ▼
   ┌─────────────────────┐                      ┌─────────────────────────┐
   │  GOLDEN-TREE CORPUS │                      │  RE-RECORD / REPAIR     │
   │  (auto-grown        │                      │  QUEUE                  │
   │  fixtures)          │                      │  ranked by usage ×      │
   └─────────┬───────────┘                      │  instability            │
             │ replayed on every                └────────────┬────────────┘
             │ selector-engine change                        │
             ▼                                               ▼
   ┌─────────────────────┐    merge (03 §3.2)   ┌─────────────────────────┐
   │  FRAMEWORK CI       │◄─────────────────────┤  NEW RECORDINGS         │
   │  (conformance,      │    version bump,     │  human demo, agent      │
   │  golden replay)     │    old chain kept    │  exploration, or LLM    │
   └─────────────────────┘    as fallback       │  repair proposal        │
                                                └─────────────────────────┘
```

Every arrow is automated; humans sit at exactly two gates: **approving skill merges** and
**approving LLM repair PRs**.

## 11.2 The mechanisms, in dependency order

1. **Telemetry from every run (milestone 7).** Chain resolution depth, signature match
   scores, placement capture diffs, app version — appended to a per-skill ledger. This is
   the raw experience the system learns from; without it nothing downstream exists.
   Carrier verified: every locator action already flows through one injectable step hook
   (`setStepFn` → Playwright steps with title, source location, timing) — drift events are
   step attachments harvested from the JSON report, not a new pipeline.
2. **Corpus auto-growth (milestone 9).** Every run's view trees are candidates for the
   golden-tree corpus ([10 §10.1](10-reliability-maintenance.md)); a sampler keeps one
   representative tree per (page, app version). The framework's own selector tests get
   stronger every time anyone runs anything — experience compounding into CI.
3. **Drift-triggered re-record queue (milestone 9).** `skills doctor` runs on a schedule,
   ranks skills by *usage × instability*, and opens a queue item ("re-record
   `product-detail`, stability 0.71, drifting since app v25.3") with the recording session
   pre-configured. The human contribution drops to a 10-minute guided demo.
4. **Merge keeps old knowledge (03 §3.2).** Re-recordings never overwrite: changed
   derivations bump the version and demote the old locator to a deeper fallback. Skills are
   monotonic — every experience adds resilience, none is thrown away until provably dead
   (fallback unused for N app versions → pruned automatically, recorded in provenance).
5. **Scheduled canary (milestone 9).** A daily milestone-1-scope run detects Best Buy app
   updates within 24h and immediately re-scores every skill against the new version —
   the system notices the world changed before any nightly suite fails.
6. **Agent exploration (future, [09 §9.2](09-future-architecture.md)).** A crawler walks
   the navigation graph weekly, visits known pages, and flags unknown signatures as
   *proposed new skills*. Coverage grows without anyone asking for it.
7. **LLM repair PRs (future, [09 §9.2](09-future-architecture.md)).** On full locator miss,
   a model gets (old node, new tree, screenshot crop) and proposes the repaired chain as a
   PR. Merged repairs feed back into the merge mechanism above — the system heals, with
   provenance.

## 11.3 Upgrade strength, measured

"Getting stronger" must be a number, or it's a slogan. Track per quarter:

| Metric | Direction | Source |
|---|---|---|
| Mean chain-resolution depth (0 = strongest) | ↓ | run telemetry |
| Skill stability score, fleet-wide median | ↑ | doctor ledger |
| Time from app update → all skills green | ↓ | canary + queue timestamps |
| Human minutes per app update absorbed | ↓ | re-record queue |
| Golden-corpus size / page coverage | ↑ | corpus sampler |
| % of new pages discovered by agent vs. human | ↑ | exploration reports |

If mean chain depth trends *up* across app versions, the learner is losing to churn —
that's the early-warning signal to invest in stronger strategies (OCR fallback, LLM
repair) before users feel it.

## 11.4 Governance: the roadmap learns too

The same loop applies to this folder ([README](README.md)): milestone close-outs fold
learnings into chapters, doctor findings become roadmap items, risks close only with
evidence. A plan that doesn't ingest its own telemetry rots exactly like an unowned skill.
