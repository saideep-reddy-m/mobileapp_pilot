import type { Skill } from './schema.js';

export interface NavigationEdge {
  from: string
  action: string
  to: string
}

export interface NavigationGraph {
  pages: string[]
  edges: NavigationEdge[]
}

export function buildNavigationGraph(skills: Skill[]): NavigationGraph {
  const pages = skills.map((skill) => skill.page).sort();
  const edges = skills
    .flatMap((skill) => Object.entries(skill.actions ?? {})
      .filter(([, action]) => action.transitionsTo)
      .map(([action, definition]) => ({
        from: skill.page,
        action,
        to: definition.transitionsTo!,
      })))
    .sort((a, b) => `${a.from}:${a.action}`.localeCompare(`${b.from}:${b.action}`));

  return { pages, edges };
}

export function findNavigationRoute(
  graph: NavigationGraph,
  from: string,
  to: string,
): NavigationEdge[] | null {
  if (from === to) return [];

  const queue: Array<{ page: string; route: NavigationEdge[] }> = [{ page: from, route: [] }];
  const visited = new Set([from]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of graph.edges.filter((candidate) => candidate.from === current.page)) {
      if (visited.has(edge.to)) continue;
      const route = [...current.route, edge];
      if (edge.to === to) return route;
      visited.add(edge.to);
      queue.push({ page: edge.to, route });
    }
  }

  return null;
}
