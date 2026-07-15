import type { Bounds, ViewNode } from '@mywright/protocol';

const AD_LABEL = /\b(ad|advert|advertisement|sponsored|promoted)\b/i;

// Identifiers use camelCase/kebab-case ("Generic-Custom-AdBanner-Component-TestID"),
// where \b(ad)\b never matches — "Ad" is glued to the next word. Match known
// ad-ish identifier fragments instead. Deliberately NOT a bare /ad/i: that would
// false-positive on e.g. "Header".
const AD_IDENTIFIER = /(ad[-_]?banner|ad[-_]?placement|ad[-_]?slot|sponsor|advert|promot)/i;

export function isAdNode(node: ViewNode): boolean {
  const identifiers = [node.identifier, node.resourceId].filter(Boolean).join(' ');
  return AD_IDENTIFIER.test(identifiers) || AD_LABEL.test(accessibleText(node));
}

export interface PlacementContext {
  screen: string;
  query: string;
  placementName: string;
}

export interface AdPlacementRecord {
  screen: string;
  query: string;
  placement_name: string;
  label: string;
  bounds: Bounds;
  creative_text: string;
  clickable: boolean;
  analytics_expected: ['ad_impression', 'ad_click'];
}

export function captureAdPlacementsFromTree(
  tree: ViewNode[],
  context: PlacementContext,
): AdPlacementRecord[] {
  const nodes = flattenTree(tree);
  return nodes
    .filter(isAdNode)
    .map((node) => ({
      screen: context.screen,
      query: context.query,
      placement_name: context.placementName,
      label: primaryText(node),
      bounds: node.bounds,
      creative_text: creativeTextNear(nodes, node),
      clickable: isClickable(node),
      analytics_expected: ['ad_impression', 'ad_click'],
    }));
}

export function flattenTree(nodes: ViewNode[]): ViewNode[] {
  return nodes.flatMap((node) => [node, ...flattenTree(node.children)]);
}

export function accessibleText(node: ViewNode): string {
  return [
    node.label,
    node.text,
    node.value,
    node.identifier,
    node.resourceId,
  ].filter(Boolean).join(' ');
}

function primaryText(node: ViewNode): string {
  return node.label ?? node.text ?? node.value ?? node.identifier ?? node.resourceId ?? '';
}

function isClickable(node: ViewNode): boolean {
  return node.isEnabled && node.bounds.width > 0 && node.bounds.height > 0;
}

function creativeTextNear(nodes: ViewNode[], labelNode: ViewNode): string {
  const minY = labelNode.bounds.y - 80;
  const maxY = labelNode.bounds.y + 600;

  return nodes
    .filter((node) => node.bounds.y >= minY && node.bounds.y <= maxY)
    .map(accessibleText)
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
