import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { WorldBlueprint } from "@kiroween/flow-defense-core";

export interface AppEntry {
  slug: string;
  blueprintPath: string;
  /** Node type ids in the order the victory script prefers to build them. */
  priority: string[];
  /** Expected unique route end cells, in first-seen order. */
  routeEnds: Array<{ x: number; y: number }>;
}

function repoPath(relative: string): string {
  return fileURLToPath(new URL(`../../${relative}`, import.meta.url));
}

export const APPS: AppEntry[] = [
  {
    slug: "crypt-warden",
    blueprintPath: repoPath("apps/crypt-warden/src/blueprint.json"),
    priority: ["lantern", "frost_obelisk", "silver_ballista", "alchemical_mortar"],
    routeEnds: [{ x: 13, y: 2 }]
  },
  {
    slug: "ddos-bastion",
    blueprintPath: repoPath("apps/ddos-bastion/src/blueprint.json"),
    priority: ["edge_cdn", "rate_limiter", "waf_engine", "elastic_pool"],
    routeEnds: [
      { x: 13, y: 2 },
      { x: 13, y: 6 }
    ]
  }
];

export function loadBlueprint(app: AppEntry): WorldBlueprint {
  return JSON.parse(readFileSync(app.blueprintPath, "utf8")) as WorldBlueprint;
}
