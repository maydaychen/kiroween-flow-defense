import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ActionWorldBlueprint, WorldBlueprint } from "@kiroween/flow-defense-core";

export interface AppEntry {
  slug: string;
  blueprintPath: string;
  /** Node type ids in the order the victory script prefers to build them. */
  priority: string[];
  /** Expected unique route end cells, in first-seen order. */
  routeEnds: Array<{ x: number; y: number }>;
}

export interface ActionAppEntry {
  slug: string;
  blueprintPath: string;
  skillIds: string[];
  enemyTypeIds: string[];
}

function repoPath(relative: string): string {
  return fileURLToPath(new URL(`../../${relative}`, import.meta.url));
}

/** Grid-TD apps (Crypt Warden). */
export const APPS: AppEntry[] = [
  {
    slug: "crypt-warden",
    blueprintPath: repoPath("apps/crypt-warden/src/blueprint.json"),
    priority: ["lantern", "frost_obelisk", "silver_ballista", "alchemical_mortar"],
    routeEnds: [{ x: 13, y: 2 }]
  }
];

/** 2D Side-Scrolling Action Platformer apps (DDoS Bastion). */
export const ACTION_APPS: ActionAppEntry[] = [
  {
    slug: "ddos-bastion",
    blueprintPath: repoPath("apps/ddos-bastion/src/blueprint.json"),
    skillIds: ["edge_cdn", "rate_limiter", "waf_engine", "elastic_pool"],
    enemyTypeIds: ["bot_scraper", "cache_stampede", "sqli_payload", "syn_tsunami"]
  }
];

export function loadBlueprint(app: AppEntry): WorldBlueprint {
  return JSON.parse(readFileSync(app.blueprintPath, "utf8")) as WorldBlueprint;
}

export function loadActionBlueprint(app: ActionAppEntry): ActionWorldBlueprint {
  return JSON.parse(readFileSync(app.blueprintPath, "utf8")) as ActionWorldBlueprint;
}
