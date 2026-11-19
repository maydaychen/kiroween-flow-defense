import { cellKey, expandOrthogonalRoute, isOrthogonalSegment } from "./pathing.js";
import type { GridPoint, ValidationIssue } from "./types.js";

const MIN_GRID = 4;
const MAX_GRID = 64;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

export function pushIssue(issues: ValidationIssue[], code: string, path: string, message: string): void {
  issues.push({ code, path, message });
}

/** Validates grid bounds, orthogonal waypoint segments, obstacles, and buildable cells. */
export function validateMap(
  rawMap: unknown,
  issues: ValidationIssue[]
): { occupiedRouteCells: Set<string>; routeCount: number } {
  const occupiedRouteCells = new Set<string>();
  const blockedKeys = new Set<string>();

  if (!isRecord(rawMap)) {
    pushIssue(issues, "INVALID_MAP", "map", "map must be an object.");
    return { occupiedRouteCells, routeCount: 0 };
  }

  const { width, height, routes, blockedCells } = rawMap;
  if (!isIntInRange(width, MIN_GRID, MAX_GRID) || !isIntInRange(height, MIN_GRID, MAX_GRID)) {
    pushIssue(
      issues,
      "INVALID_MAP_SIZE",
      "map",
      `map width and height must be integers between ${MIN_GRID} and ${MAX_GRID}.`
    );
    return { occupiedRouteCells, routeCount: 0 };
  }

  if (!Array.isArray(routes) || routes.length === 0) {
    pushIssue(issues, "EMPTY_ROUTES", "map.routes", "map.routes must contain at least one route.");
    return { occupiedRouteCells, routeCount: 0 };
  }

  routes.forEach((route, rIdx) => {
    if (!Array.isArray(route) || route.length < 2) {
      pushIssue(issues, "ROUTE_TOO_SHORT", `map.routes[${rIdx}]`, "Each route needs at least 2 waypoints.");
      return;
    }

    const validPoints: GridPoint[] = [];
    let routeValid = true;
    route.forEach((pt, pIdx) => {
      if (!isRecord(pt) || !isIntInRange(pt.x, 0, width - 1) || !isIntInRange(pt.y, 0, height - 1)) {
        pushIssue(
          issues,
          "WAYPOINT_OUT_OF_BOUNDS",
          `map.routes[${rIdx}][${pIdx}]`,
          "Waypoint must be an integer coordinate inside map bounds."
        );
        routeValid = false;
        return;
      }
      validPoints.push({ x: pt.x, y: pt.y });
    });
    if (!routeValid) return;

    for (let i = 1; i < validPoints.length; i += 1) {
      if (!isOrthogonalSegment(validPoints[i - 1]!, validPoints[i]!)) {
        pushIssue(
          issues,
          "DIAGONAL_ROUTE_SEGMENT",
          `map.routes[${rIdx}][${i}]`,
          "Consecutive route waypoints must align horizontally or vertically."
        );
        routeValid = false;
      }
    }
    if (!routeValid) return;

    const expanded = expandOrthogonalRoute(validPoints);
    if (expanded.length < 2) {
      pushIssue(issues, "DEGENERATE_ROUTE", `map.routes[${rIdx}]`, "Route must span at least 2 distinct cells.");
      return;
    }
    for (const cell of expanded) {
      occupiedRouteCells.add(cellKey(cell.x, cell.y));
    }
  });

  if (blockedCells !== undefined) {
    if (!Array.isArray(blockedCells)) {
      pushIssue(issues, "INVALID_BLOCKED_CELLS", "map.blockedCells", "blockedCells must be an array.");
    } else {
      blockedCells.forEach((pt, bIdx) => {
        if (!isRecord(pt) || !isIntInRange(pt.x, 0, width - 1) || !isIntInRange(pt.y, 0, height - 1)) {
          pushIssue(
            issues,
            "BLOCKED_CELL_OUT_OF_BOUNDS",
            `map.blockedCells[${bIdx}]`,
            "Blocked cell must lie within map bounds."
          );
          return;
        }
        blockedKeys.add(cellKey(pt.x, pt.y));
      });
    }
  }

  if (new Set([...occupiedRouteCells, ...blockedKeys]).size >= width * height) {
    pushIssue(
      issues,
      "NO_BUILDABLE_CELLS",
      "map",
      "Map must leave at least 1 open buildable cell outside routes and blockedCells."
    );
  }

  return { occupiedRouteCells, routeCount: routes.length };
}
