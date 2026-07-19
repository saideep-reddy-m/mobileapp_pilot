import type { Bounds, ScreenSize, ViewNode } from '@mywright/protocol';
import { isDensityKnown, slug, toPoints, touchesViewportEdge } from './sweep-geometry.js';

const AD_LABEL = /\b(ad|advert|advertisement|sponsored|promoted)\b/i;

// Identifiers use camelCase/kebab-case ("Generic-Custom-AdBanner-Component-TestID"),
// where \b(ad)\b never matches — "Ad" is glued to the next word. Match known
// ad-ish identifier fragments instead. Deliberately NOT a bare /ad/i: that would
// false-positive on e.g. "Header".
const AD_IDENTIFIER = /(ad[-_]?banner|ad[-_]?placement|ad[-_]?slot|sponsor|advert|promot)/i;

export type AdPlacementType = 'display_ad' | 'sponsored_recommendation' | 'promoted_content';
export type AdFormat =
  | 'unclassified'
  | 'marquee_320x50'
  | 'leaderboard_320x100'
  | 'panel_300x250'
  | 'sponsored_product_module'
  | 'unknown';

export type AdEvidenceReason =
  | 'ad-identifier'
  | 'sponsored-identifier'
  | 'sponsored-label'
  | 'promoted-label';

export interface AdSourceEvidence {
  identifier: string | null;
  resourceId: string | null;
  ancestry: string[];
}

export function isAdNode(node: ViewNode): boolean {
  const identifiers = [node.identifier, node.resourceId].filter(Boolean).join(' ');
  return AD_IDENTIFIER.test(identifiers) || AD_LABEL.test(accessibleText(node));
}

export interface PlacementContext {
  screen: string;
  query: string;
  placementName: string;
  /**
   * Device screen size INCLUDING scale. Without it we cannot convert runtime
   * pixels to the design points ad formats are specified in, so `ad_format`
   * reports `unclassified` rather than guessing (see adFormat).
   */
  viewport?: ScreenSize;
}

export interface AdPlacementRecord {
  screen: string;
  query: string;
  placement_name: string;
  label: string;
  bounds: Bounds;
  creative_text: string;
  placement_type: AdPlacementType;
  ad_format: AdFormat;
  sponsored_disclosure_present: boolean;
  placement_group_id: string;
  clickable: boolean;
  analytics_expected: ['ad_impression', 'ad_click'];
  source: AdSourceEvidence;
  evidence: AdEvidenceReason[];
}

export function captureAdPlacementsFromTree(
  tree: ViewNode[],
  context: PlacementContext,
): AdPlacementRecord[] {
  const traversedNodes = traverseTree(tree);
  const nodes = traversedNodes.map(({ node }) => node);
  return traversedNodes
    .filter(({ node }) => isAdNode(node))
    .map(({ node, ancestry }) => {
      const creativeText = creativeTextNear(nodes, node);
      return {
        screen: context.screen,
        query: context.query,
        placement_name: context.placementName,
        label: primaryText(node),
        bounds: node.bounds,
        creative_text: creativeText,
        placement_type: placementType(node, creativeText),
        ad_format: adFormat(node, context.viewport),
        sponsored_disclosure_present: hasSponsoredDisclosure(node, creativeText),
        placement_group_id: placementGroupId(context, creativeText),
        clickable: isClickable(node),
        analytics_expected: ['ad_impression', 'ad_click'],
        source: {
          identifier: node.identifier ?? null,
          resourceId: node.resourceId ?? null,
          ancestry,
        },
        evidence: adEvidence(node),
      };
    });
}

export function flattenTree(nodes: ViewNode[]): ViewNode[] {
  return nodes.flatMap((node) => [node, ...flattenTree(node.children)]);
}

interface TraversedNode {
  node: ViewNode;
  ancestry: string[];
}

function traverseTree(nodes: ViewNode[], ancestry: string[] = []): TraversedNode[] {
  return nodes.flatMap((node) => {
    const identity = node.identifier ?? node.resourceId;
    const childAncestry = identity ? [...ancestry, identity] : ancestry;
    return [
      { node, ancestry },
      ...traverseTree(node.children, childAncestry),
    ];
  });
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

function adEvidence(node: ViewNode): AdEvidenceReason[] {
  const reasons = new Set<AdEvidenceReason>();
  const identifiers = [node.identifier, node.resourceId].filter(Boolean).join(' ');
  const visibleText = [node.label, node.text, node.value].filter(Boolean).join(' ');

  if (/sponsor/i.test(identifiers)) {
    reasons.add('sponsored-identifier');
  } else if (AD_IDENTIFIER.test(identifiers)) {
    reasons.add('ad-identifier');
  }
  if (/\bsponsored\b/i.test(visibleText)) reasons.add('sponsored-label');
  if (/\bpromoted\b/i.test(visibleText)) reasons.add('promoted-label');

  // Generic Ad/Advertisement labels are already accepted by isAdNode. Preserve
  // a non-empty evidence trail until the grouped model distinguishes label kinds.
  if (reasons.size === 0 && AD_LABEL.test(visibleText)) reasons.add('ad-identifier');
  return [...reasons];
}

function placementType(node: ViewNode, creativeText: string): AdPlacementType {
  if (isSponsoredRecommendation(node, creativeText)) return 'sponsored_recommendation';
  if (AD_IDENTIFIER.test([node.identifier, node.resourceId].filter(Boolean).join(' '))) return 'display_ad';
  return 'promoted_content';
}

/**
 * Classify a node against the standard display-ad design sizes.
 *
 * Two things make this honest rather than a guess. First, design sizes are in
 * points but the tree reports device pixels, so the bounds are normalised via
 * the screen scale — the same marquee measures 560x88 on the 1.75x emulator and
 * 870x136 on the 2.625x Pixel, and both normalise to ~320x50. Comparing raw
 * pixels is why every display ad used to fall through to `unknown`.
 *
 * Second, a node flush against a viewport edge is a scroll fragment: its
 * dimensions describe where the viewport cut it, not the creative. Measuring it
 * would mint a phantom format (the corpus shows one banner reading as panel,
 * marquee and leaderboard across three consecutive sweeps). Fragments and
 * unknown-density runs both report `unclassified`, which downstream treats as
 * "size not measurable here" instead of a size claim.
 */
function adFormat(node: ViewNode, viewport?: ScreenSize): AdFormat {
  const sponsoredModule = isSponsoredRecommendation(node, accessibleText(node));

  if (!viewport || !isDensityKnown(viewport)) {
    return sponsoredModule ? 'sponsored_product_module' : 'unclassified';
  }
  if (touchesViewportEdge(node.bounds, viewport)) {
    return sponsoredModule ? 'sponsored_product_module' : 'unclassified';
  }

  const { width, height } = toPoints(node.bounds, viewport);
  if (isApproxSize(width, height, 320, 50)) return 'marquee_320x50';
  if (isApproxSize(width, height, 320, 100)) return 'leaderboard_320x100';
  if (isApproxSize(width, height, 300, 250)) return 'panel_300x250';
  if (sponsoredModule) return 'sponsored_product_module';

  return 'unknown';
}

function hasSponsoredDisclosure(node: ViewNode, creativeText: string): boolean {
  return AD_LABEL.test(accessibleText(node)) || AD_LABEL.test(creativeText) || isSponsoredIdentifier(node);
}

function isSponsoredRecommendation(node: ViewNode, creativeText: string): boolean {
  return isSponsoredIdentifier(node) || AD_LABEL.test(creativeText);
}

function isSponsoredIdentifier(node: ViewNode): boolean {
  return /sponsor/i.test([node.identifier, node.resourceId].filter(Boolean).join(' '));
}

function isApproxSize(width: number, height: number, expectedWidth: number, expectedHeight: number): boolean {
  return Math.abs(width - expectedWidth) <= 24 && Math.abs(height - expectedHeight) <= 24;
}

function placementGroupId(context: PlacementContext, creativeText: string): string {
  return `${context.screen.toLowerCase()}:${context.placementName}:${slug(creativeText)}`;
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
