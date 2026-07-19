import { test, expect } from '@playwright/test';
import {
  buildSlotIdentity,
  matchesTrackedSlotTemplate,
  resolveSlotIdentity,
} from './ad-slot.js';
import { HOME_SLOT_CATALOG } from './bestbuy-home-slot-catalog.js';

test('Home slot catalog matches the five supplied reference placements', () => {
  expect(HOME_SLOT_CATALOG.map((slot) => slot.template)).toEqual([
    'marquee_320x50',
    'panel_300x250',
    'panel_300x250',
    'leaderboard_320x100',
    'sponsored_product_module',
  ]);
  expect(HOME_SLOT_CATALOG.map((slot) => slot.expectedSize)).toEqual([
    { width: 320, height: 50 },
    { width: 300, height: 250 },
    { width: 300, height: 250 },
    { width: 320, height: 100 },
    null,
  ]);
});

test('Home slot catalog uses structural evidence without campaign copy', () => {
  expect(HOME_SLOT_CATALOG[0]?.structuralSelectors).toContain(
    'Generic-Custom-AdBanner-Component-TestID',
  );
  expect(HOME_SLOT_CATALOG[4]?.structuralSelectors).toContain(
    'Sponsored-Layout-Container-TestID',
  );
  expect(HOME_SLOT_CATALOG[4]?.disclosureSelectors).toContain('sponsored-label-TestID');
  expect(HOME_SLOT_CATALOG.slice(1).every((slot) => slot.disclosureRequired)).toBe(true);
  expect(JSON.stringify(HOME_SLOT_CATALOG)).not.toMatch(
    /Klarna|Instacart|Meta Glasses|Appreciation Event/,
  );
});

test('slot identity uses page, logical slot name, and encounter ordinal', () => {
  const marquee = HOME_SLOT_CATALOG[0];
  const firstPanel = HOME_SLOT_CATALOG[1];

  expect(marquee && buildSlotIdentity(marquee, 1)).toBe('home:marquee:1');
  expect(firstPanel && buildSlotIdentity(firstPanel, 2)).toBe('home:panel:2');
  expect(marquee).not.toHaveProperty('creativeText');
});

test('configured identity strategy overrides identifier shape', () => {
  const base = HOME_SLOT_CATALOG[0]!;
  const explicitlyIndexed = { ...base, identityStrategy: 'indexed' as const };
  const namedNumeric = { ...base, identityStrategy: 'named' as const };

  expect(resolveSlotIdentity([explicitlyIndexed], 'custom-placement')).toEqual({
    tier: 'indexed',
    key: 'custom-placement',
  });
  expect(resolveSlotIdentity([namedNumeric], 'Singleton-TestID-1')).toEqual({
    tier: 'named',
    key: 'Singleton-TestID-1',
  });
});

test('rejects conflicting configured identity strategies', () => {
  const base = HOME_SLOT_CATALOG[0]!;
  expect(() => resolveSlotIdentity([
    { ...base, identityStrategy: 'indexed' },
    { ...base, identityStrategy: 'named' },
  ], 'ambiguous')).toThrow(/conflicting slot identity strategies/i);
});

test('matches an inferred indexed catalog entry by exact runtime identity', () => {
  const template = {
    ...HOME_SLOT_CATALOG[1]!,
    page: 'plp',
    structuralSelectors: ['PromoPLPProductListItem-TestID-1'],
  };
  const slot = {
    page: 'plp',
    logicalName: template.logicalName,
    template: template.template,
    identityTier: 'indexed' as const,
    identityKey: 'PromoPLPProductListItem-TestID-0',
  };

  expect(matchesTrackedSlotTemplate(slot, template)).toBe(false);
  expect(matchesTrackedSlotTemplate({
    ...slot,
    identityKey: 'PromoPLPProductListItem-TestID-1',
  }, template)).toBe(true);
});
