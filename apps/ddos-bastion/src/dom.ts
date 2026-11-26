/** Tiny DOM builder shared by the DDoS Bastion HUD modules. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text = "",
  attrs: Record<string, string> = {}
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Writes through `apply` only when `value` changed for `key`, so per-frame HUD updates skip redundant DOM writes. */
export type CachedSetter = (key: string, value: string, apply: (v: string) => void) => void;

export function createCachedSetter(cache: Map<string, string>): CachedSetter {
  return (key, value, apply) => {
    if (cache.get(key) === value) return;
    cache.set(key, value);
    apply(value);
  };
}
