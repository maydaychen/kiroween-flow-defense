import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { createSimulation, type GridPoint } from "@kiroween/flow-defense-core";
import { loadBlueprint } from "./apps";
import { loadAll } from "./games";

const RUNS = { numRuns: 150 };
const EPS = 1e-9;

const loaded = await loadAll();

const container = fc.record({
  w: fc.integer({ min: 320, max: 3840 }),
  h: fc.integer({ min: 180, max: 2160 })
});
const grid = fc.record({ cols: fc.integer({ min: 1, max: 30 }), rows: fc.integer({ min: 1, max: 30 }) });

describe.each(loaded.map((l) => [l.entry.app.slug, l] as const))("%s layout and pointer mapping", (_slug, { entry, mod }) => {
  const blueprint = loadBlueprint(entry.app);
  const { cols, rows } = { cols: blueprint.map.width, rows: blueprint.map.height };

  it("round-trips the center of every cell of the real grid at 1280x720", () => {
    const l = mod.computeLayout(1280, 720, cols, rows);
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const c = mod.cellCenter(l, x, y);
        expect(mod.pointerToCell(l, c.x, c.y, cols, rows)).toEqual({ x, y });
      }
    }
  });

  it("falls back to a device pixel ratio of 1 for invalid values", () => {
    for (const bad of [0, -1, -2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(mod.effectiveDpr(bad)).toBe(1);
      expect(mod.backingSize(801, bad)).toBe(801);
    }
    expect(mod.backingSize(801, 1.5)).toBe(Math.round(801 * 1.5));
    expect(mod.effectiveDpr(2)).toBe(2);
    expect(mod.effectiveDpr(1.5)).toBe(1.5);
    expect(mod.effectiveDpr(3)).toBe(3);
    expect(mod.backingSize(800, 3)).toBe(2400);
    expect(mod.cacheDpr(3)).toBe(2);
    expect(mod.cacheDpr(1.5)).toBe(1.5);
    expect(mod.cacheDpr(Number.NaN)).toBe(1);
  });

  it("returns a zero cell size for an empty container", () => {
    expect(mod.computeLayout(0, 500, cols, rows).cellSize).toBe(0);
    expect(mod.computeLayout(500, 0, cols, rows).cellSize).toBe(0);
  });

  it("routeEnds returns the expected unique last cells for the Blueprint", () => {
    const sim = createSimulation(blueprint);
    expect(mod.routeEnds(sim.expandedRoutes)).toEqual(entry.app.routeEnds);
  });

  it("coverageCount counts distinct route cells in range, including 0", () => {
    const sim = createSimulation(blueprint);
    const onRoute = new Set(sim.expandedRoutes.flat().map((c) => `${c.x},${c.y}`));
    const routeCell = sim.expandedRoutes[0]?.[0] as GridPoint;
    expect(mod.coverageCount(sim.expandedRoutes, routeCell, 0.5)).toBe(1);
    let free: GridPoint | undefined;
    for (let y = 0; y < rows && !free; y += 1) {
      for (let x = 0; x < cols && !free; x += 1) {
        if (!onRoute.has(`${x},${y}`)) free = { x, y };
      }
    }
    expect(free).toBeDefined();
    expect(mod.coverageCount(sim.expandedRoutes, free as GridPoint, 0.5)).toBe(0);
    expect(mod.coverageCount(sim.expandedRoutes, free as GridPoint, 40)).toBe(onRoute.size);
  });

  it("frameDt caps the delta at 250 ms and scales by speed", () => {
    expect(mod.frameDt(1000, "1x")).toBe(250);
    expect(mod.frameDt(1000, "2x")).toBe(500);
    expect(mod.frameDt(16, "2x")).toBe(32);
    expect(mod.frameDt(16, "pause")).toBe(0);
    expect(mod.frameDt(Number.NaN, "1x")).toBe(0);
  });

  // Feature: flow-defense-apps-completion, Property 4: Pointer and cell mapping
  it("Property 4: Pointer and cell mapping", () => {
    fc.assert(
      fc.property(
        container,
        grid,
        fc.double({ min: -100, max: 4000, noNaN: true }),
        fc.double({ min: -100, max: 4000, noNaN: true }),
        ({ w, h }, g, px, py) => {
          const l = mod.computeLayout(w, h, g.cols, g.rows);
          for (let y = 0; y < g.rows; y += 1) {
            for (let x = 0; x < g.cols; x += 1) {
              const c = mod.cellCenter(l, x, y);
              expect(mod.pointerToCell(l, c.x, c.y, g.cols, g.rows)).toEqual({ x, y });
            }
          }
          const x0 = l.offsetX;
          const x1 = l.offsetX + g.cols * l.cellSize;
          const y0 = l.offsetY;
          const y1 = l.offsetY + g.rows * l.cellSize;
          const cell = mod.pointerToCell(l, px, py, g.cols, g.rows);
          const outside = px < x0 - 1e-6 || px > x1 + 1e-6 || py < y0 - 1e-6 || py > y1 + 1e-6;
          const inside = px > x0 + 1e-6 && px < x1 - 1e-6 && py > y0 + 1e-6 && py < y1 - 1e-6;
          if (outside) expect(cell).toBeNull();
          if (inside) {
            expect(cell).not.toBeNull();
            expect(cell!.x).toBeGreaterThanOrEqual(0);
            expect(cell!.x).toBeLessThan(g.cols);
            expect(cell!.y).toBeGreaterThanOrEqual(0);
            expect(cell!.y).toBeLessThan(g.rows);
          }
        }
      ),
      RUNS
    );
  });

  // Feature: flow-defense-apps-completion, Property 5: Layout fits the container
  it("Property 5: Layout fits the container", () => {
    const anyNumber = fc.oneof(
      fc.double({ noNaN: false }),
      fc.constantFrom(0, -0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY)
    );
    fc.assert(
      fc.property(container, grid, anyNumber, fc.integer({ min: 0, max: 5000 }), ({ w, h }, g, dpr, css) => {
        const l = mod.computeLayout(w, h, g.cols, g.rows);
        expect(l.cellSize * g.cols).toBeLessThanOrEqual(w + EPS);
        expect(l.cellSize * g.rows).toBeLessThanOrEqual(h + EPS);
        expect(Math.abs(l.offsetX - (w - g.cols * l.cellSize) / 2)).toBeLessThanOrEqual(1);
        expect(Math.abs(l.offsetY - (h - g.rows * l.cellSize) / 2)).toBeLessThanOrEqual(1);
        const eff = mod.effectiveDpr(dpr);
        expect(Number.isFinite(eff) && eff > 0).toBe(true);
        if (Number.isFinite(dpr) && dpr > 0) expect(eff).toBe(dpr);
        expect(mod.cacheDpr(dpr)).toBe(Math.min(eff, 2));
        if (!(Number.isFinite(dpr) && dpr > 0)) expect(eff).toBe(1);
        expect(Number.isInteger(mod.backingSize(css, dpr))).toBe(true);
      }),
      RUNS
    );
  });

  // Feature: flow-defense-apps-completion, Property 8: Route ends are unique last cells
  it("Property 8: Route ends are unique last cells", () => {
    const point = fc.record({ x: fc.integer({ min: 0, max: 13 }), y: fc.integer({ min: 0, max: 8 }) });
    fc.assert(
      fc.property(fc.array(fc.array(point, { maxLength: 8 }), { maxLength: 6 }), (routes) => {
        const ends = mod.routeEnds(routes);
        const keys = ends.map((e) => `${e.x},${e.y}`);
        expect(new Set(keys).size).toBe(keys.length);
        const expected: string[] = [];
        for (const r of routes) {
          const last = r[r.length - 1];
          if (last && !expected.includes(`${last.x},${last.y}`)) expected.push(`${last.x},${last.y}`);
        }
        expect(keys).toEqual(expected);
      }),
      RUNS
    );
  });
});
