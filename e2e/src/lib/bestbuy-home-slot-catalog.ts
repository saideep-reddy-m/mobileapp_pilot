import type { AdSlotTemplate } from './ad-slot.js';

const DISPLAY_BANNER_SELECTOR = 'Generic-Custom-AdBanner-Component-TestID';
const SPONSORED_LAYOUT_SELECTOR = 'Sponsored-Layout-Container-TestID';
const SPONSORED_LABEL_SELECTOR = 'sponsored-label-TestID';
const SPONSORED_GRID_SELECTOR = 'sponsored-grid-header-container';
const SPONSORED_GRID_LABEL_SELECTOR = 'sponsored-grid-sub-header';

export const HOME_SLOT_CATALOG = [
  {
    page: 'home',
    logicalName: 'marquee',
    referenceInstance: 1,
    template: 'marquee_320x50',
    expectedSize: { width: 320, height: 50 },
    structuralSelectors: [DISPLAY_BANNER_SELECTOR],
    disclosureSelectors: [],
    disclosureRequired: false,
    expectedAnalytics: { impression: 'ad_impression', click: 'ad_click' },
    provenance: 'supplied-design-reference:marquee-320x50',
  },
  {
    page: 'home',
    logicalName: 'panel',
    referenceInstance: 1,
    template: 'panel_300x250',
    expectedSize: { width: 300, height: 250 },
    structuralSelectors: [DISPLAY_BANNER_SELECTOR],
    disclosureSelectors: [SPONSORED_LABEL_SELECTOR],
    disclosureRequired: true,
    expectedAnalytics: { impression: 'ad_impression', click: 'ad_click' },
    provenance: 'supplied-design-reference:panel-300x250-1',
  },
  {
    page: 'home',
    logicalName: 'panel',
    referenceInstance: 2,
    template: 'panel_300x250',
    expectedSize: { width: 300, height: 250 },
    structuralSelectors: [DISPLAY_BANNER_SELECTOR],
    disclosureSelectors: [SPONSORED_LABEL_SELECTOR],
    disclosureRequired: true,
    expectedAnalytics: { impression: 'ad_impression', click: 'ad_click' },
    provenance: 'supplied-design-reference:panel-300x250-2',
  },
  {
    page: 'home',
    logicalName: 'leaderboard',
    referenceInstance: 1,
    template: 'leaderboard_320x100',
    expectedSize: { width: 320, height: 100 },
    structuralSelectors: [DISPLAY_BANNER_SELECTOR],
    disclosureSelectors: [SPONSORED_LABEL_SELECTOR],
    disclosureRequired: true,
    expectedAnalytics: { impression: 'ad_impression', click: 'ad_click' },
    provenance: 'supplied-design-reference:leaderboard-320x100',
  },
  {
    page: 'home',
    logicalName: 'sponsored-products',
    referenceInstance: 1,
    template: 'sponsored_product_module',
    expectedSize: null,
    structuralSelectors: [SPONSORED_LAYOUT_SELECTOR, SPONSORED_GRID_SELECTOR],
    disclosureSelectors: [SPONSORED_LABEL_SELECTOR, SPONSORED_GRID_LABEL_SELECTOR],
    disclosureRequired: true,
    expectedAnalytics: { impression: 'ad_impression', click: 'ad_click' },
    provenance: 'supplied-design-reference:sponsored-product-module',
  },
] satisfies readonly AdSlotTemplate[];
