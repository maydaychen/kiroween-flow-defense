import type { GridPoint } from "./types.js";

/** Returns the canonical string key for an integer grid cell. */
export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

/** Checks whether two grid points lie on the same row or column. */
export function isOrthogonalSegment(a: GridPoint, b: GridPoint): boolean {
  return a.x === b.x || a.y === b.y;
}

/**
 * Expands orthogonal waypoint polylines into unit-step grid cells.
 * Throws if any consecutive waypoint pair moves diagonally.
 */
export function expandOrthogonalRoute(waypoints: readonly GridPoint[]): GridPoint[] {
  if (waypoints.length === 0) {
    return [];
  }

  const first = waypoints[0]!;
  const cells: GridPoint[] = [{ x: first.x, y: first.y }];

  for (let i = 1; i < waypoints.length; i += 1) {
    const prev = cells[cells.length - 1]!;
    const target = waypoints[i]!;

    if (!isOrthogonalSegment(prev, target)) {
      throw new Error(
        `Diagonal route segment from (${prev.x},${prev.y}) to (${target.x},${target.y}) is not allowed.`
      );
    }

    const dx = Math.sign(target.x - prev.x);
    const dy = Math.sign(target.y - prev.y);
    let cx = prev.x;
    let cy = prev.y;

    while (cx !== target.x || cy !== target.y) {
      cx += dx;
      cy += dy;
      cells.push({ x: cx, y: cy });
    }
  }

  return cells;
}

/**
 * Samples world coordinates along an expanded route at cell progress `progressCells`.
 * Cell centers are located at `(cell.x + 0.5, cell.y + 0.5)`.
 */
export function sampleRoutePosition(
  cells: readonly GridPoint[],
  progressCells: number
): { x: number; y: number; reachedEnd: boolean } {
  if (cells.length === 0) {
    return { x: 0.5, y: 0.5, reachedEnd: true };
  }

  if (cells.length === 1) {
    const only = cells[0]!;
    return { x: only.x + 0.5, y: only.y + 0.5, reachedEnd: progressCells >= 0 };
  }

  if (progressCells <= 0) {
    const start = cells[0]!;
    return { x: start.x + 0.5, y: start.y + 0.5, reachedEnd: false };
  }

  const maxProgress = cells.length - 1;
  if (progressCells >= maxProgress) {
    const end = cells[maxProgress]!;
    return { x: end.x + 0.5, y: end.y + 0.5, reachedEnd: true };
  }

  const index = Math.floor(progressCells);
  const frac = progressCells - index;
  const a = cells[index]!;
  const b = cells[index + 1]!;

  return {
    x: a.x + (b.x - a.x) * frac + 0.5,
    y: a.y + (b.y - a.y) * frac + 0.5,
    reachedEnd: false
  };
}
