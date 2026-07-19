# Mywright

Evidence-first automation for native iOS and Android apps.

Mywright controls simulators, emulators, and physical devices through a
Playwright-style API. Its current focus is trustworthy commerce testing:
navigation, sponsored-placement discovery, full-page sweeps, visual evidence,
and reports that distinguish measured facts from inference and unknowns.

## Current Capabilities

- Native iOS and Android device control through `mobilecli`
- Physical-device and simulator/emulator test projects
- Playwright-style fixtures, locators, assertions, and HTML reports
- Full-page sweeps with loading, scroll-progress, and maximum-cap guards
- Sponsored placement identity across clipped and repeated viewports
- Density-normalized ad geometry and placement health checks
- Screenshot, crop, hierarchy, and OCR evidence attachments
- Plain-language `PASS`, `FAIL`, and `INCOMPLETE` conclusions
- Explicit reporting when analytics are not observable

The Best Buy validation suites under [`e2e/src`](e2e/src) are the primary live
consumer of these capabilities. They are test applications for the framework,
not claims of affiliation with Best Buy or its advertising partners.

## Quick Start

Requirements:

- Node.js 18 or newer
- Xcode for iOS testing or Android SDK/ADB for Android testing
- A booted simulator/emulator or connected physical device
- `mobilecli` for the local device driver

Install dependencies and build:

```bash
npm install
npm run build
```

Create `mywright.config.ts`:

```typescript
import { defineConfig } from 'mywright';

export default defineConfig({
  testDir: './tests',
  projects: [
    { name: 'ios', use: { platform: 'ios' } },
    { name: 'android', use: { platform: 'android' } },
  ],
});
```

Write a test:

```typescript
import { test, expect } from '@mywright/test';

test('opens the account screen', async ({ screen }) => {
  await screen.getByRole('button', { name: 'Account' }).tap();
  await expect(screen.getByText('Sign in')).toBeVisible();
});
```

Run it:

```bash
npx mywright test
```

## Evidence Model

A green command exit is not enough for a trustworthy mobile audit. Mywright
records why a conclusion is allowed:

| Confidence | Meaning |
|---|---|
| `measured` | Runtime evidence, geometry, health, and required attachments exist |
| `inferred` | A structural or visual signal exists, but the complete measurement chain does not |
| `unknown` | The page, slot, analytics event, or completion state could not be established |

Incomplete sweeps do not certify absence. Loading skeletons do not count as the
end of a page. Repeated sticky creatives are not automatically counted as new
placements.

## Repository Map

| Path | Purpose |
|---|---|
| [`packages/mywright`](packages/mywright) | CLI, configuration, launchers, and test runner |
| [`packages/mywright-core`](packages/mywright-core) | Device, screen, locator, and assertion APIs |
| [`packages/protocol`](packages/protocol) | Driver and accessibility-tree contracts |
| [`packages/driver-mobilecli`](packages/driver-mobilecli) | Local `mobilecli` driver |
| [`packages/test`](packages/test) | Mywright test fixtures |
| [`packages/inspector`](packages/inspector) | Browser-based device inspector |
| [`e2e`](e2e) | Device tests and live evidence workflows |
| [`roadmap`](roadmap) | Build state, milestones, known defects, and scheduled repairs |

## Development

```bash
npm run lint
npm test
```

Device-free evidence and sweep tests can also be run from `e2e/` with the
Mywright CLI and an Android project selection.

Generated reports are written to `mywright-report/`. They are local evidence
artifacts and are not committed by default.

## Compatibility

Some exported TypeScript names and environment variables still contain
`Mobilewright` for source compatibility with the project this code originated
from. They are compatibility contracts, not the current product name. Renaming
them requires a versioned migration rather than a cosmetic search-and-replace.

## Independence

Mywright is independently maintained and is not affiliated with Playwright,
Microsoft, Mobile Next, Best Buy, or the advertisers used in live validation.

## Provenance And License

Mywright began from Apache-2.0-licensed Mobilewright code and has since added its
own package namespace, runner/report branding, slot-identity pipeline,
measurement-confidence model, calibration workflow, commerce suites, Android
evidence collection, and physical-iPhone OCR evidence path.

The upstream origin and license are preserved in [`NOTICE`](NOTICE) and
[`LICENSE`](LICENSE). Mywright remains licensed under Apache License 2.0.
