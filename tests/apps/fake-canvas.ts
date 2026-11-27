/** Recording CanvasRenderingContext2D double for render-cache tests in the node environment. */

export interface CanvasCall {
  op: string;
  args: unknown[];
  fillStyle: unknown;
  globalAlpha: number;
  composite: string;
  filter: string;
}

export type PatternMode = "full" | "no-transform" | "null";

export interface FakePattern {
  transforms: Array<Record<string, number>>;
  setTransform?: (m: Record<string, number>) => void;
}

export interface RecordingCtx {
  ctx: CanvasRenderingContext2D;
  calls: CanvasCall[];
  patterns: FakePattern[];
  /** Every value ever assigned to `ctx.filter`. */
  filters: string[];
  count(op: string): number;
}

export function recordingCtx(opts: { dpr?: number; pattern?: PatternMode } = {}): RecordingCtx {
  const calls: CanvasCall[] = [];
  const patterns: FakePattern[] = [];
  const filters: string[] = [];
  const state: Record<string, unknown> = { fillStyle: "", globalAlpha: 1, globalCompositeOperation: "source-over", filter: "none" };
  const stack: Array<Record<string, unknown>> = [];
  const dpr = opts.dpr ?? 1;
  const special: Record<string, (...args: unknown[]) => unknown> = {
    save: () => void stack.push({ ...state }),
    restore: () => void Object.assign(state, stack.pop() ?? {}),
    getTransform: () => ({ a: dpr, b: 0, c: 0, d: dpr, e: 0, f: 0 }),
    measureText: (t) => ({ width: String(t).length * 6 }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createPattern: () => {
      if (opts.pattern === "null") return null;
      const p: FakePattern = { transforms: [] };
      if (opts.pattern !== "no-transform") p.setTransform = (m) => void p.transforms.push({ ...m });
      patterns.push(p);
      return p;
    }
  };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, key) {
      if (typeof key !== "string") return undefined;
      if (key in state) return state[key];
      const fn = special[key];
      return (...args: unknown[]) => {
        calls.push({
          op: key,
          args,
          fillStyle: state.fillStyle,
          globalAlpha: state.globalAlpha as number,
          composite: state.globalCompositeOperation as string,
          filter: state.filter as string
        });
        return fn?.(...args);
      };
    },
    set(_t, key, value) {
      if (typeof key === "string") {
        if (key === "filter") filters.push(String(value));
        state[key] = value;
      }
      return true;
    }
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, patterns, filters, count: (op) => calls.filter((c) => c.op === op).length };
}

export interface FakeCanvas {
  width: number;
  height: number;
  rec: RecordingCtx;
  getContext(kind: string): CanvasRenderingContext2D | null;
}

/** `document` stand-in whose canvases record their own 2D calls; `withContext: false` simulates no 2D support. */
export function canvasDocument(withContext = true): { createElement(tag: string): FakeCanvas; canvases: FakeCanvas[] } {
  const canvases: FakeCanvas[] = [];
  return {
    canvases,
    createElement(tag: string): FakeCanvas {
      if (tag !== "canvas") throw new Error(`unexpected element ${tag}`);
      const rec = recordingCtx();
      const canvas: FakeCanvas = { width: 0, height: 0, rec, getContext: () => (withContext ? rec.ctx : null) };
      canvases.push(canvas);
      return canvas;
    }
  };
}

/** Decoded-image stand-in accepted by the sprite helpers (`complete` + `naturalWidth > 0`). */
export function fakeImage(w = 64, h = 64): HTMLImageElement {
  return { complete: true, naturalWidth: w, naturalHeight: h, width: w, height: h } as unknown as HTMLImageElement;
}
