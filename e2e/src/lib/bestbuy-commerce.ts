import type { ViewNode } from '@mywright/protocol';

const PLP_PRODUCT_CARD = /^PromoPLPProductListItem-TestID-\d+$/;
const PLP_SPONSORED_DISCLOSURE = 'rn-sponsored';
const PDP_ROOT = 'Unified-PDP-List-TestID';
const PDP_TITLE = 'Product-Details-Title-TestID';
const PDP_SKU = 'Product-Details-Sku-TestID';
const PDP_SELLER = 'MPX-Seller-Detail-PDP-Header-TestID';

export interface SponsoredPlpCard {
  cardIdentifier: string;
  disclosureText: string;
}

export interface BestBuyPdpIdentity {
  title: string;
  sku: string;
  seller: string | null;
}

export function findSponsoredPlpCards(tree: ViewNode[]): SponsoredPlpCard[] {
  return flatten(tree)
    .filter((node) => PLP_PRODUCT_CARD.test(node.identifier ?? ''))
    .flatMap((card) => {
      const disclosure = flatten(card.children)
        .find((node) => node.identifier === PLP_SPONSORED_DISCLOSURE);
      if (!disclosure) {
        return [];
      }

      return [{
        cardIdentifier: card.identifier!,
        disclosureText: nodeText(disclosure) || 'Sponsored',
      }];
    });
}

export function extractBestBuyPdpIdentity(tree: ViewNode[]): BestBuyPdpIdentity | null {
  const root = flatten(tree).find((node) => node.identifier === PDP_ROOT);
  if (!root) {
    return null;
  }

  const nodes = flatten(root.children);
  const title = subtreeText(nodes.find((node) => node.identifier === PDP_TITLE));
  const skuText = subtreeText(nodes.find((node) => node.identifier === PDP_SKU));
  const sku = skuText.replace(/^SKU:\s*/i, '').trim();
  if (!title || !sku) {
    return null;
  }

  const seller = subtreeText(nodes.find((node) => node.identifier === PDP_SELLER));
  return { title, sku, seller: seller || null };
}

function flatten(nodes: ViewNode[]): ViewNode[] {
  const result: ViewNode[] = [];
  const visit = (node: ViewNode): void => {
    result.push(node);
    node.children.forEach(visit);
  };
  nodes.forEach(visit);
  return result;
}

function subtreeText(node: ViewNode | undefined): string {
  if (!node) {
    return '';
  }
  return flatten([node]).map(nodeText).filter(Boolean).join(' ').trim();
}

function nodeText(node: ViewNode): string {
  return (node.text ?? node.label ?? node.value ?? '').trim();
}
