/**
 * Per-level best vigil records in localStorage. Every access is guarded: when the store is missing or
 * throws (private mode, quota), records fall back to an in-memory table for the current session.
 */

export interface BestRecord {
  score: number;
  bestElapsedMs: number;
}

export interface RecordOutcome {
  levelId: string;
  /** Stored best before this victory, or null on the first clear. */
  previous: BestRecord | null;
  /** Best after merging this victory. */
  best: BestRecord;
  newScore: boolean;
  newTime: boolean;
  /** True when either record improved. */
  isNewBest: boolean;
  /** False when the best only lives in the in-memory session table (storage missing or failing). */
  persisted: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const RECORDS_KEY = "crypt-warden:records:v1";

/** Bests that could not be persisted; they outrank stored values because they already merged them. */
const sessionRecords = new Map<string, BestRecord>();

/** Forgets the in-memory session fallback (tests and fresh sessions). */
export function clearSessionRecords(): void {
  sessionRecords.clear();
}

/** The browser localStorage, or null when it is missing or access throws. */
export function defaultStorage(): StorageLike | null {
  try {
    const s = (globalThis as { localStorage?: StorageLike }).localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

function isRecord(v: unknown): v is BestRecord {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.score === "number" && Number.isFinite(r.score) && r.score >= 0 &&
    typeof r.bestElapsedMs === "number" && Number.isFinite(r.bestElapsedMs) && r.bestElapsedMs > 0
  );
}

/** Parsed stored records; `ok` is false when the store is missing or reading it threw. */
function readStored(storage: StorageLike | null): { ok: boolean; records: Record<string, BestRecord> } {
  // Null-prototype map: ids like "constructor" or "toString" never resolve to Object.prototype members.
  const records: Record<string, BestRecord> = Object.create(null) as Record<string, BestRecord>;
  if (!storage) return { ok: false, records };
  let raw: string | null;
  try {
    raw = storage.getItem(RECORDS_KEY);
  } catch {
    return { ok: false, records };
  }
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [id, rec] of Object.entries(parsed as Record<string, unknown>)) {
        if (isRecord(rec)) records[id] = { score: rec.score, bestElapsedMs: rec.bestElapsedMs };
      }
    }
  } catch {
    // Corrupt JSON: treat as empty; the next successful write replaces it.
  }
  return { ok: true, records };
}

/** Reads every stored level record (dropping malformed entries), overlaid with unsaved session bests. */
export function readRecords(storage: StorageLike | null = defaultStorage()): Record<string, BestRecord> {
  const { records } = readStored(storage);
  for (const [id, rec] of sessionRecords) records[id] = { ...rec };
  return records;
}

export function getBest(levelId: string, storage: StorageLike | null = defaultStorage()): BestRecord | null {
  const all = readRecords(storage);
  return Object.hasOwn(all, levelId) ? (all[levelId] ?? null) : null;
}

/**
 * Merges a victory into the level record (higher score, shorter time) and persists it when it improved.
 * Without a working store the best is kept in the session table (`persisted: false`).
 */
export function recordVictory(
  levelId: string,
  score: number,
  elapsedMs: number,
  storage: StorageLike | null = defaultStorage()
): RecordOutcome {
  const stored = readStored(storage);
  const all = readRecords(storage);
  const previous = Object.hasOwn(all, levelId) ? (all[levelId] ?? null) : null;
  const s = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
  const t = Number.isFinite(elapsedMs) && elapsedMs > 0 ? Math.round(elapsedMs) : 0;
  const newScore = previous === null || s > previous.score;
  const newTime = t > 0 && (previous === null || t < previous.bestElapsedMs);
  const best: BestRecord = {
    score: newScore ? s : (previous?.score ?? s),
    bestElapsedMs: newTime ? t : (previous?.bestElapsedMs ?? t)
  };
  const isNewBest = newScore || newTime;
  let persisted = stored.ok && !sessionRecords.has(levelId);
  if (isNewBest && best.bestElapsedMs > 0) {
    persisted = false;
    // Only write when the read worked, so a failed read can never overwrite other levels' records.
    if (storage && stored.ok) {
      try {
        storage.setItem(RECORDS_KEY, JSON.stringify({ ...all, [levelId]: best }));
        persisted = true;
      } catch {
        // Quota or private mode: fall through to the session table.
      }
    }
    // A successful write includes every session best, so the fallback table is no longer needed.
    if (persisted) sessionRecords.clear();
    else sessionRecords.set(levelId, best);
  }
  return { levelId, previous, best, newScore, newTime, isNewBest, persisted };
}

/** `m:ss` for a duration in milliseconds. */
export function formatElapsed(ms: number): string {
  const sec = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
