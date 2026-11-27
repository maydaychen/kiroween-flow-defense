/** Minimal DOM stand-in for HUD tests in the node environment (only what the DDoS Bastion HUD touches). */

class FakeClassList {
  constructor(private readonly owner: FakeElement) {}
  private get set(): Set<string> {
    return new Set(this.owner.className.split(/\s+/).filter(Boolean));
  }
  private write(s: Set<string>): void {
    this.owner.className = [...s].join(" ");
  }
  contains(c: string): boolean {
    return this.set.has(c);
  }
  add(...cs: string[]): void {
    const s = this.set;
    for (const c of cs) s.add(c);
    this.write(s);
  }
  remove(...cs: string[]): void {
    const s = this.set;
    for (const c of cs) s.delete(c);
    this.write(s);
  }
  toggle(c: string, force?: boolean): boolean {
    const s = this.set;
    const on = force ?? !s.has(c);
    if (on) s.add(c);
    else s.delete(c);
    this.write(s);
    return on;
  }
}

export class FakeElement {
  className = "";
  textContent = "";
  hidden = false;
  disabled = false;
  tabIndex = 0;
  src = "";
  scrollTop = 0;
  scrollHeight = 0;
  offsetWidth = 0;
  children: Array<FakeElement | { text: string }> = [];
  readonly attributes = new Map<string, string>();
  readonly style: Record<string, string> & { setProperty(k: string, v: string): void } = Object.assign(
    Object.create(null) as Record<string, string>,
    { setProperty: (k: string, v: string): void => void (this.style[k] = v) }
  );
  readonly dataset: Record<string, string> = {};
  readonly classList = new FakeClassList(this);
  readonly listeners = new Map<string, Array<(ev: unknown) => void>>();
  replaceCount = 0;

  constructor(readonly tagName: string) {}

  setAttribute(k: string, v: string): void {
    this.attributes.set(k, v);
  }
  getAttribute(k: string): string | null {
    return this.attributes.get(k) ?? null;
  }
  append(...nodes: Array<FakeElement | { text: string }>): void {
    this.children.push(...nodes);
  }
  get firstElementChild(): FakeElement | null {
    return this.children.find((c): c is FakeElement => c instanceof FakeElement) ?? null;
  }
  removeChild<T extends FakeElement | { text: string }>(node: T): T {
    const i = this.children.indexOf(node);
    if (i < 0) throw new Error("NotFoundError: node is not a child");
    this.children.splice(i, 1);
    return node;
  }
  replaceChildren(...nodes: Array<FakeElement | { text: string }>): void {
    this.replaceCount += 1;
    this.children = [...nodes];
  }
  addEventListener(type: string, fn: (ev: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  click(): void {
    for (const fn of this.listeners.get("click") ?? []) fn({ detail: 0, currentTarget: this });
  }
  focus(): void {
    fakeDocument.activeElement = this;
  }
  blur(): void {
    if (fakeDocument.activeElement === this) fakeDocument.activeElement = null;
  }
}

export const fakeDocument = {
  activeElement: null as FakeElement | null,
  documentElement: new FakeElement("html"),
  createElement: (tag: string): FakeElement => new FakeElement(tag.toUpperCase()),
  createTextNode: (text: string): { text: string } => ({ text })
};

export const fakeWindow = {
  setTimeout: (_fn: () => void, _ms?: number): number => 0,
  clearTimeout: (_id?: number): void => undefined
};

/** Depth-first search for every element carrying class `cls`. */
export function findAll(root: FakeElement, cls: string): FakeElement[] {
  const out: FakeElement[] = [];
  const walk = (n: FakeElement): void => {
    if (n.classList.contains(cls)) out.push(n);
    for (const c of n.children) if (c instanceof FakeElement) walk(c);
  };
  walk(root);
  return out;
}

export function findOne(root: FakeElement, cls: string): FakeElement {
  const hit = findAll(root, cls)[0];
  if (!hit) throw new Error(`No element with class '${cls}'`);
  return hit;
}

/** Concatenated text of an element and its descendants. */
export function textOf(n: FakeElement | { text: string }): string {
  if (!(n instanceof FakeElement)) return n.text;
  return n.textContent + n.children.map(textOf).join("");
}

/** In-memory Storage double; `failing` makes every call throw like a locked-down browser. */
export function memoryStorage(failing = false): { getItem(k: string): string | null; setItem(k: string, v: string): void; data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem(k: string): string | null {
      if (failing) throw new Error("SecurityError");
      return data.get(k) ?? null;
    },
    setItem(k: string, v: string): void {
      if (failing) throw new Error("QuotaExceededError");
      data.set(k, v);
    }
  };
}
