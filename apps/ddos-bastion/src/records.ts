/**
 * Per-blueprint personal bests for DDoS Bastion in localStorage, stored as
 * `{ normal: { [blueprintId]: best }, bossDemo: { [blueprintId]: best } }` so Boss Arena Demo clears can
 * never collide with a blueprint id. When the store is missing or throws, bests fall back to an
 * in-memory session table (`persisted: false`) so a worse rerun is not hailed as NEW BEST!.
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
  isNewBest: boolean;
  /** False when the best only lives in the in-memory session table (storage missing or failing). */
  persisted: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const RECORDS_KEY = "ddos-bastion:records:v2";
/** v1 kept a flat map with `${id}#boss-demo` keys; it is read once as a migration source. */
export const LEGACY_RECORDS_KEY = "ddos-bastion:records:v1";
const LEGACY_BOSS_DEMO_SUFFIX = "#boss-demo";

/** Normal runs and Boss Arena Demo clears (which skip Zones 01-02) keep separate top-level buckets. */
export type RecordBucket = "normal" | "bossDemo";
const BUCKETS: readonly RecordBucket[] = ["normal", "bossDemo"];

export function recordBucket(bossDemo: boolean): RecordBucket {
  return bossDemo ? "bossDemo" : "normal";
}

type RecordTable = Record<string, BestRecord>;
type RecordFile = Record<RecordBucket, RecordTable>;

/** Null-prototype tables: ids like "constructor" or "toString" never resolve to Object.prototype members. */
const table = (): RecordTable => Object.create(null) as RecordTable;
const emptyFile = (): RecordFile => ({ normal: table(), bossDemo: table() });

const sessionRecords: RecordFile = emptyFile();

/** Forgets the in-memory session fallback (tests and fresh sessions). */
export function clearSessionRecords(): void {
  for (const b of BUCKETS) sessionRecords[b] = table();
}

/** The browser localStorage, or null when it is missing or access throws. */
export function defaultStorage(): StorageLike | null {
  try {
    const s = (globalThis as { localStorage?: StorageLike }).localStorage;
    return s && typeof s.getItem === "function" && typeof s.setItem === "function" ? s : null;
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

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function copyInto(target: RecordTable, source: unknown, keyMap: (id: string) => string | null = (id) => id): void {
  if (!isObject(source)) return;
  for (const [id, rec] of Object.entries(source)) {
    const key = keyMap(id);
    if (key !== null && isRecord(rec)) target[key] = { score: rec.score, bestElapsedMs: rec.bestElapsedMs };
  }
}

const parse = (raw: string | null): unknown => {
  try {
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
};

/** Parsed stored buckets; `ok` is false when the store is missing or reading it threw. */
function readStored(storage: StorageLike | null): { ok: boolean; file: RecordFile } {
  const file = emptyFile();
  if (!storage) return { ok: false, file };
  let raw: string | null;
  let legacy: string | null = null;
  try {
    raw = storage.getItem(RECORDS_KEY);
    if (raw === null) legacy = storage.getItem(LEGACY_RECORDS_KEY);
  } catch {
    return { ok: false, file };
  }
  const parsed = parse(raw);
  if (isObject(parsed)) {
    for (const b of BUCKETS) copyInto(file[b], parsed[b]);
  } else if (legacy !== null) {
    const old = parse(legacy);
    const demo = (id: string) => (id.endsWith(LEGACY_BOSS_DEMO_SUFFIX) ? id.slice(0, -LEGACY_BOSS_DEMO_SUFFIX.length) : null);
    copyInto(file.normal, old, (id) => (id.endsWith(LEGACY_BOSS_DEMO_SUFFIX) ? null : id));
    copyInto(file.bossDemo, old, demo);
  }
  return { ok: true, file };
}

function mergedFile(storage: StorageLike | null): { ok: boolean; file: RecordFile } {
  const stored = readStored(storage);
  for (const b of BUCKETS) Object.assign(stored.file[b], sessionRecords[b]);
  return stored;
}

/** Reads every record in `bucket` (dropping malformed entries), overlaid with unsaved session bests. */
export function readRecords(storage: StorageLike | null = defaultStorage(), bucket: RecordBucket = "normal"): RecordTable {
  return mergedFile(storage).file[bucket];
}

export function getBest(
  levelId: string,
  storage: StorageLike | null = defaultStorage(),
  bucket: RecordBucket = "normal"
): BestRecord | null {
  const all = readRecords(storage, bucket);
  return Object.hasOwn(all, levelId) ? (all[levelId] ?? null) : null;
}

/** Merges a victory (higher score, faster clear) into `bucket` and persists it when it improved. */
export function recordVictory(
  levelId: string,
  score: number,
  elapsedMs: number,
  storage: StorageLike | null = defaultStorage(),
  bucket: RecordBucket = "normal"
): RecordOutcome {
  const { ok, file } = mergedFile(storage);
  const all = file[bucket];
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
  let persisted = ok && !Object.hasOwn(sessionRecords[bucket], levelId);
  if (isNewBest && best.bestElapsedMs > 0) {
    persisted = false;
    all[levelId] = best;
    // Only write when the read worked, so a failed read can never overwrite other records.
    if (storage && ok) {
      try {
        storage.setItem(RECORDS_KEY, JSON.stringify({ normal: { ...file.normal }, bossDemo: { ...file.bossDemo } }));
        persisted = true;
      } catch {
        // Quota or private mode: fall through to the session table.
      }
    }
    // A successful write includes every session best, so the fallback table is no longer needed.
    if (persisted) clearSessionRecords();
    else sessionRecords[bucket][levelId] = best;
  }
  return { levelId, previous, best, newScore, newTime, isNewBest, persisted };
}

function clock(ms: number): string {
  const sec = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/** Postmortem-ready personal best summary: `{ newBest, line }`. */
export interface RecordNote {
  newBest: boolean;
  line: string;
}

/** Describes a victory outcome ("NEW BEST!" with the previous best) or, after a breach, the stored best. */
export function describeRecord(outcome: RecordOutcome | null, storedBest: BestRecord | null = null): RecordNote {
  const fmt = (r: BestRecord): string => `${r.score} pts · ${clock(r.bestElapsedMs)}`;
  if (outcome) {
    const prev = outcome.previous ? `prev ${fmt(outcome.previous)}` : "first clear";
    const note = outcome.persisted ? "" : " · this session only";
    if (outcome.isNewBest) return { newBest: true, line: `NEW BEST! ${fmt(outcome.best)} (${prev})${note}` };
    return { newBest: false, line: `Best ${fmt(outcome.best)} (not beaten this run)${note}` };
  }
  return { newBest: false, line: storedBest ? `Best ${fmt(storedBest)}` : "No clear recorded yet" };
}
