import { cellKey, expandOrthogonalRoute, type GridMap, type GridPoint } from "@kiroween/flow-defense-core";
import { describe, expect, it } from "vitest";
import { planOffPathProps as planCrypt } from "../../apps/crypt-warden/src/scenery-helpers";
import { planPlatformProps } from "../../apps/ddos-bastion/src/side-scroll-scenery";
import { ACTION_APPS, APPS, loadActionBlueprint, loadBlueprint } from "./apps";

interface Prop {
  x: number;
  y: number;
  kind: string;
  scale: number;
  jx: number;
  jy: number;
  flip: boolean;
}
type Plan = (map: GridMap, routes: readonly (readonly GridPoint[])[], occupied: ReadonlySet<string>) => Prop[];

const WORLDS: Array<{ slug: string; plan: Plan; tall: string[] }> = [
  { slug: "crypt-warden", plan: planCrypt, tall: ["tree", "ruin"] }
];
const NONE: ReadonlySet<string> = new Set();

function load(slug: string): { map: GridMap; routes: GridPoint[][]; road: Set<string>; blocked: Set<string> } {
  const app = APPS.find((a) => a.slug === slug);
  if (!app) throw new Error(`Unknown app '${slug}'`);
  const { map } = loadBlueprint(app);
  const routes = map.routes.map((r) => expandOrthogonalRoute(r));
  return {
    map,
    routes,
    road: new Set(routes.flat().map((c) => cellKey(c.x, c.y))),
    blocked: new Set((map.blockedCells ?? []).map((c) => cellKey(c.x, c.y)))
  };
}

function distToRoute(routes: readonly GridPoint[][], x: number, y: number): number {
  return Math.min(...routes.flat().map((c) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y))));
}

describe.each(WORLDS)("off-path scenery planner: $slug", ({ slug, plan, tall }) => {
  const { map, routes, road, blocked } = load(slug);
  const base = plan(map, routes, NONE);

  it("never places a prop on a route or blocked cell, and stays inside the grid", () => {
    expect(road.size).toBeGreaterThan(0);
    for (const p of base) {
      expect(road.has(cellKey(p.x, p.y))).toBe(false);
      expect(blocked.has(cellKey(p.x, p.y))).toBe(false);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThan(map.width);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThan(map.height);
    }
  });

  it("fills the default 14x9 map richly with varied kinds, in deterministic painter's order", () => {
    expect(base.length).toBeGreaterThanOrEqual(45);
    expect(new Set(base.map((p) => p.kind)).size).toBeGreaterThanOrEqual(3);
    expect(plan(map, routes, NONE)).toEqual(base);
    base.forEach((p, i) => {
      expect(p.scale).toBeGreaterThanOrEqual(0.76);
      expect(p.scale).toBeLessThanOrEqual(0.94);
      expect(Math.abs(p.jx)).toBeLessThanOrEqual(0.06 + 1e-9);
      expect(Math.abs(p.jy)).toBeLessThanOrEqual(0.06 + 1e-9);
      const prev = base[i - 1];
      if (prev) expect(prev.y < p.y || (prev.y === p.y && prev.x < p.x)).toBe(true);
    });
  });

  it("clears exactly the occupied cell and restores it once the cell is free again", () => {
    const target = base[Math.floor(base.length / 2)];
    if (!target) throw new Error("expected at least one prop");
    const key = cellKey(target.x, target.y);
    const cleared = plan(map, routes, new Set([key]));
    expect(cleared).toEqual(base.filter((p) => cellKey(p.x, p.y) !== key));
    expect(cleared).toHaveLength(base.length - 1);
    expect(plan(map, routes, NONE)).toEqual(base);
    const empty = [...road][0] ?? key;
    expect(plan(map, routes, new Set([empty]))).toEqual(base);
    const all = new Set<string>();
    for (let y = 0; y < map.height; y += 1) for (let x = 0; x < map.width; x += 1) all.add(cellKey(x, y));
    expect(plan(map, routes, all)).toEqual([]);
  });

  it("keeps tall props off the cells next to the road", () => {
    const roadside = base.filter((p) => distToRoute(routes, p.x, p.y) === 1);
    expect(roadside.length).toBeGreaterThan(0);
    for (const p of roadside) expect(tall).not.toContain(p.kind);
    expect(base.some((p) => tall.includes(p.kind) && distToRoute(routes, p.x, p.y) >= 2)).toBe(true);
  });

  it("handles empty, invalid, and custom resized maps without throwing", () => {
    for (const [width, height] of [[0, 0], [0, 5], [5, 0], [-3, 4], [Number.NaN, 4], [Number.POSITIVE_INFINITY, 4]] as const) {
      expect(plan({ width, height, routes: [] }, [], NONE)).toEqual([]);
    }
    const open = plan({ width: 5, height: 3, routes: [] }, [], NONE);
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((p) => p.x >= 0 && p.x < 5 && p.y >= 0 && p.y < 3)).toBe(true);
    const wide: GridMap = { width: 20, height: 12, routes: [[{ x: 0, y: 3 }, { x: 19, y: 3 }]], blockedCells: [{ x: 4, y: 4 }] };
    const wideRoutes = wide.routes.map((r) => expandOrthogonalRoute(r));
    const props = plan(wide, wideRoutes, NONE);
    expect(props.length).toBeGreaterThan(0);
    expect(props.some((p) => p.y === 3 || (p.x === 4 && p.y === 4))).toBe(false);
  });
});

describe("side-scroll platform scenery planner: ddos-bastion", () => {
  const bp = loadActionBlueprint(ACTION_APPS[0]!);
  const props = planPlatformProps(bp.platforms, bp.spawn, bp.goal);

  it("deterministically anchors props on platform tops away from spawn and goal", () => {
    expect(props.length).toBeGreaterThanOrEqual(8);
    expect(planPlatformProps(bp.platforms, bp.spawn, bp.goal)).toEqual(props);
    expect(new Set(props.map((p) => p.kind)).size).toBeGreaterThanOrEqual(4);
    for (const p of props) {
      const onPlat = bp.platforms.some((pl) => pl.y === p.y && p.x >= pl.x && p.x <= pl.x + pl.width);
      expect(onPlat).toBe(true);
      expect(Math.abs(p.x - bp.spawn.x) < 95 && Math.abs(p.y - bp.spawn.y) < 120).toBe(false);
      expect(p.x >= bp.goal.x - 70 && p.x <= bp.goal.x + bp.goal.width + 40 && Math.abs(p.y - (bp.goal.y + bp.goal.height)) < 120).toBe(false);
    }
  });
});
