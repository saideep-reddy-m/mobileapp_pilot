import { test, expect } from '@playwright/test';
import type { ViewNode } from '@mywright/protocol';
import {
  extractBestBuyPdpIdentity,
  findSponsoredPlpCards,
} from './bestbuy-commerce.js';

function node(overrides: Partial<ViewNode> & { type?: string } = {}): ViewNode {
  return {
    type: 'android.view.ViewGroup',
    isVisible: true,
    isEnabled: true,
    bounds: { x: 0, y: 0, width: 720, height: 100 },
    children: [],
    ...overrides,
  };
}

test('finds only indexed PLP cards containing their own sponsored disclosure', () => {
  const tree = [
    node({
      identifier: 'PromoPLPProductListSection-TestID',
      children: [
        node({
          identifier: 'PromoPLPProductListItem-TestID-0',
          children: [
            node({ identifier: 'rn-sponsored', text: 'Sponsored' }),
            node({ text: 'HP - OmniBook X' }),
          ],
        }),
        node({
          identifier: 'PromoPLPProductListItem-TestID-1',
          children: [node({ text: 'Dell - Plus 16' })],
        }),
      ],
    }),
  ];

  expect(findSponsoredPlpCards(tree)).toEqual([
    {
      cardIdentifier: 'PromoPLPProductListItem-TestID-0',
      disclosureText: 'Sponsored',
    },
  ]);
});

test('does not associate a disclosure outside an indexed PLP card', () => {
  const tree = [
    node({ identifier: 'rn-sponsored', text: 'Sponsored' }),
    node({ identifier: 'PromoPLPProductListItem-TestID-0' }),
  ];

  expect(findSponsoredPlpCards(tree)).toEqual([]);
});

test('extracts a ready PDP identity from stable title, SKU, and seller nodes', () => {
  const tree = [
    node({
      identifier: 'Unified-PDP-List-TestID',
      children: [
        node({ identifier: 'Product-Details-Title-TestID', label: 'Dell Plus 16' }),
        node({ identifier: 'Product-Details-Sku-TestID', text: 'SKU: 11956308' }),
        node({ identifier: 'MPX-Seller-Detail-PDP-Header-TestID', text: 'Sold & shipped by PC Heaven' }),
      ],
    }),
  ];

  expect(extractBestBuyPdpIdentity(tree)).toEqual({
    title: 'Dell Plus 16',
    sku: '11956308',
    seller: 'Sold & shipped by PC Heaven',
  });
});

test('rejects a PDP skeleton without a non-empty SKU', () => {
  const tree = [
    node({
      identifier: 'Unified-PDP-List-TestID',
      children: [
        node({ identifier: 'Product-Details-Title-TestID', label: 'Dell Plus 16' }),
        node({ identifier: 'Product-Details-Sku-TestID', text: 'SKU:' }),
      ],
    }),
  ];

  expect(extractBestBuyPdpIdentity(tree)).toBeNull();
});
