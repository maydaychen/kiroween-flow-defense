/** Design tokens mirrored from apps/crypt-warden/DESIGN.md. DOM-free constants. */

export const COLORS = {
  bgCanvas: "#0a0d12",
  bgSurface: "#121721",
  bgElevated: "#1a2230",
  borderStone: "#2a3548",
  textParchment: "#e8e3d5",
  textAsh: "#94a0b8",
  accentLantern: "#f59e0b",
  accentSpectral: "#34d399",
  accentFrost: "#60a5fa",
  dangerBlood: "#ef4444",
  routeEarth: "#1e2430"
} as const;

export const FONTS = {
  display: '"Cinzel", "Palatino Linotype", Georgia, serif',
  body: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  telemetry: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace'
} as const;

export const RADII = { sm: 4, md: 8, lg: 12 } as const;
export const SPACING = { xs: 4, sm: 8, md: 16, lg: 24 } as const;

/** Battlefield-only shades derived from the slate ramp (no extra hues). */
export const FIELD = {
  ground: "#0e131b",
  stone: "#2b3445",
  moss: "#2f4a3e",
  bone: "#d8d2bf"
} as const;

/** Beam and sigil color per tower id. */
export const TOWER_COLORS: Readonly<Record<string, string>> = {
  lantern: COLORS.accentLantern,
  frost_obelisk: COLORS.accentFrost,
  silver_ballista: "#cbd5e1",
  alchemical_mortar: "#f97316"
};

export const THREAT_COLORS: Readonly<Record<string, string>> = {
  crypt_crawler: "#8a9a7b",
  mist_wraith: "#9fb3c8",
  bone_juggernaut: FIELD.bone,
  necromancer_lich: "#8b7bd8"
};

export function towerColor(blueprintId: string): string {
  return TOWER_COLORS[blueprintId] ?? COLORS.accentLantern;
}

export function threatColor(blueprintId: string): string {
  return THREAT_COLORS[blueprintId] ?? COLORS.textAsh;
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
    "--border-stone": COLORS.borderStone,
    "--text-parchment": COLORS.textParchment,
    "--text-ash": COLORS.textAsh,
    "--accent-lantern": COLORS.accentLantern,
    "--accent-spectral": COLORS.accentSpectral,
    "--accent-frost": COLORS.accentFrost,
    "--danger-blood": COLORS.dangerBlood,
    "--route-earth": COLORS.routeEarth,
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
