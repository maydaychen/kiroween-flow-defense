/** Design tokens mirrored from apps/ddos-bastion/DESIGN.md. DOM-free constants. */

export const COLORS = {
  bgCanvas: "#05070a",
  bgSurface: "#0b1117",
  bgElevated: "#121b24",
  borderTelemetry: "#1f3042",
  textPhosphor: "#e2f1ff",
  textMuted: "#7c94ab",
  accentHealthy: "#22d3ee",
  accentWaf: "#f59e0b",
  accentThrottle: "#38bdf8",
  dangerSla: "#ec4899",
  linkTrace: "#13293d"
} as const;

export const FONTS = {
  display: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  body: '"Inter", system-ui, -apple-system, sans-serif',
  telemetry: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace'
} as const;

export const RADII = { sm: 2, md: 4, lg: 6 } as const;
export const SPACING = { xs: 4, sm: 8, md: 12, lg: 20 } as const;

/** Protocol code shown on each device module and card. */
export const PROTOCOL_CODES: Readonly<Record<string, string>> = {
  edge_cdn: "CDN",
  rate_limiter: "LIM",
  waf_engine: "WAF",
  elastic_pool: "POOL"
};

/** Beam, ring, and module accent color per device id. */
export const BEAM_COLORS: Readonly<Record<string, string>> = {
  edge_cdn: COLORS.accentHealthy,
  rate_limiter: COLORS.accentThrottle,
  waf_engine: COLORS.accentWaf,
  elastic_pool: COLORS.textPhosphor
};

/** Anomaly body colors. Shape, not color alone, tells the families apart. */
export const THREAT_COLORS: Readonly<Record<string, string>> = {
  bot_scraper: "#c4b5fd",
  cache_stampede: "#fb7185",
  sqli_payload: "#f472b6",
  syn_tsunami: COLORS.dangerSla
};

function own(table: Readonly<Record<string, string>>, id: string): string | undefined {
  return Object.hasOwn(table, id) ? table[id] : undefined;
}

export function protocolCode(blueprintId: string): string {
  return own(PROTOCOL_CODES, blueprintId) ?? "";
}

/** Beam color for a device id; unknown ids fall back to the muted text color. */
export function beamColor(blueprintId: string): string {
  return own(BEAM_COLORS, blueprintId) ?? COLORS.textMuted;
}

export function threatColor(blueprintId: string): string {
  return own(THREAT_COLORS, blueprintId) ?? COLORS.textMuted;
}

export function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** CSS custom properties applied to the document root by the HUD. */
export function cssVariables(): Record<string, string> {
  return {
    "--bg-canvas": COLORS.bgCanvas,
    "--bg-surface": COLORS.bgSurface,
    "--bg-elevated": COLORS.bgElevated,
    "--border-telemetry": COLORS.borderTelemetry,
    "--text-phosphor": COLORS.textPhosphor,
    "--text-muted": COLORS.textMuted,
    "--accent-healthy": COLORS.accentHealthy,
    "--accent-waf": COLORS.accentWaf,
    "--accent-throttle": COLORS.accentThrottle,
    "--danger-sla": COLORS.dangerSla,
    "--link-trace": COLORS.linkTrace,
    "--font-display": FONTS.display,
    "--font-body": FONTS.body,
    "--font-telemetry": FONTS.telemetry,
    "--radius-sm": `${RADII.sm}px`,
    "--radius-md": `${RADII.md}px`,
    "--radius-lg": `${RADII.lg}px`,
    "--space-xs": `${SPACING.xs}px`,
    "--space-sm": `${SPACING.sm}px`,
    "--space-md": `${SPACING.md}px`,
    "--space-lg": `${SPACING.lg}px`
  };
}
