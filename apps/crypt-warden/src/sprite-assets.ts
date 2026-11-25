import bgCemeteryUrl from "./assets/sprites/bg-cemetery-scene.jpg";
import brandSpiritUrl from "./assets/sprites/brand-spirit.png";
import propCryptWardUrl from "./assets/sprites/prop-crypt-ward.png";
import propGravestoneUrl from "./assets/sprites/prop-gravestone.png";
import propSpawnGateUrl from "./assets/sprites/prop-spawn-gate.png";
import sceneryBouldersUrl from "./assets/sprites/scenery-moss-boulders.png";
import sceneryPumpkinUrl from "./assets/sprites/scenery-pumpkin-patch.png";
import sceneryRuinUrl from "./assets/sprites/scenery-ruin-pillar.png";
import sceneryTreeUrl from "./assets/sprites/scenery-gnarled-tree.png";
import threatBoneJuggernautUrl from "./assets/sprites/threat-bone-juggernaut.png";
import threatCryptCrawlerUrl from "./assets/sprites/threat-crypt-crawler.png";
import threatMistWraithUrl from "./assets/sprites/threat-mist-wraith.png";
import threatNecromancerLichUrl from "./assets/sprites/threat-necromancer-lich.png";
import towerAlchemicalMortarUrl from "./assets/sprites/tower-alchemical-mortar.png";
import towerAlchemicalMortarLv2Url from "./assets/sprites/tower-alchemical-mortar-lv2.png";
import towerAlchemicalMortarLv3Url from "./assets/sprites/tower-alchemical-mortar-lv3.png";
import towerFrostObeliskUrl from "./assets/sprites/tower-frost-obelisk.png";
import towerFrostObeliskLv2Url from "./assets/sprites/tower-frost-obelisk-lv2.png";
import towerFrostObeliskLv3Url from "./assets/sprites/tower-frost-obelisk-lv3.png";
import towerLanternUrl from "./assets/sprites/tower-lantern.png";
import towerLanternLv2Url from "./assets/sprites/tower-lantern-lv2.png";
import towerLanternLv3Url from "./assets/sprites/tower-lantern-lv3.png";
import tileGroundUrl from "./assets/sprites/tile-ground.png";
import tilePathUrl from "./assets/sprites/tile-path.png";
import towerSilverBallistaUrl from "./assets/sprites/tower-silver-ballista.png";
import towerSilverBallistaLv2Url from "./assets/sprites/tower-silver-ballista-lv2.png";
import towerSilverBallistaLv3Url from "./assets/sprites/tower-silver-ballista-lv3.png";

import type { SceneryPropKind } from "./scenery-helpers";

export type { SceneryPropKind } from "./scenery-helpers";

const SCENERY_URLS: Readonly<Record<SceneryPropKind, string>> = {
  tree: sceneryTreeUrl,
  pumpkin: sceneryPumpkinUrl,
  ruin: sceneryRuinUrl,
  boulders: sceneryBouldersUrl
};

/** Evolution tiers per tower id: [Lv.1, Lv.2, Lv.3]. */
const NODE_TIER_URLS: Readonly<Record<string, readonly [string, string, string]>> = {
  lantern: [towerLanternUrl, towerLanternLv2Url, towerLanternLv3Url],
  frost_obelisk: [towerFrostObeliskUrl, towerFrostObeliskLv2Url, towerFrostObeliskLv3Url],
  silver_ballista: [towerSilverBallistaUrl, towerSilverBallistaLv2Url, towerSilverBallistaLv3Url],
  alchemical_mortar: [towerAlchemicalMortarUrl, towerAlchemicalMortarLv2Url, towerAlchemicalMortarLv3Url]
};

/** Level -> tier index: <= 1 is Lv.1, 2 is Lv.2, >= 3 is Lv.3. NaN falls back to Lv.1. */
function tierIndex(level: number): 0 | 1 | 2 {
  return level >= 3 ? 2 : level === 2 ? 1 : 0;
}

const THREAT_URLS: Readonly<Record<string, string>> = {
  crypt_crawler: threatCryptCrawlerUrl,
  mist_wraith: threatMistWraithUrl,
  bone_juggernaut: threatBoneJuggernautUrl,
  necromancer_lich: threatNecromancerLichUrl
};

const cache = new Map<string, HTMLImageElement>();

function warm(url: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let img = cache.get(url);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    img.src = url;
    cache.set(url, img);
  }
  return img;
}

function readyImage(url: string | undefined): HTMLImageElement | null {
  if (!url) return null;
  const img = warm(url);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

// Preload all sprites on boot in browser contexts so later waves appear without decode pop-in.
for (const url of [
  brandSpiritUrl,
  ...Object.values(NODE_TIER_URLS).flat(),
  ...Object.values(THREAT_URLS),
  propGravestoneUrl,
  propCryptWardUrl,
  tileGroundUrl,
  tilePathUrl,
  propSpawnGateUrl,
  bgCemeteryUrl,
  ...Object.values(SCENERY_URLS)
]) {
  warm(url);
}

export function getBrandSpriteUrl(): string {
  return brandSpiritUrl;
}

export function getNodeSpriteUrl(blueprintId: string, level = 1): string | null {
  if (!Object.hasOwn(NODE_TIER_URLS, blueprintId)) return null;
  return NODE_TIER_URLS[blueprintId]?.[tierIndex(level)] ?? null;
}

export function getThreatSpriteUrl(blueprintId: string): string | null {
  return THREAT_URLS[blueprintId] ?? null;
}

/** Target tier first; falls back tier -> tier-1 -> Lv.1 while a higher tier is still decoding. */
export function getNodeSprite(blueprintId: string, level = 1): HTMLImageElement | null {
  if (!Object.hasOwn(NODE_TIER_URLS, blueprintId)) return null;
  const tiers = NODE_TIER_URLS[blueprintId];
  if (!tiers) return null;
  for (let i = tierIndex(level); i >= 0; i -= 1) {
    const img = readyImage(tiers[i]);
    if (img) return img;
  }
  return null;
}

export function getThreatSprite(blueprintId: string): HTMLImageElement | null {
  return readyImage(THREAT_URLS[blueprintId]);
}

export function getBlockedSprite(): HTMLImageElement | null {
  return readyImage(propGravestoneUrl);
}

export function getCoreSprite(): HTMLImageElement | null {
  return readyImage(propCryptWardUrl);
}

export function getGroundTile(): HTMLImageElement | null {
  return readyImage(tileGroundUrl);
}

export function getPathTile(): HTMLImageElement | null {
  return readyImage(tilePathUrl);
}

export function getSpawnGateSprite(): HTMLImageElement | null {
  return readyImage(propSpawnGateUrl);
}

/** Hand-painted churchyard backdrop, or null until it has decoded. */
export function getBackdropImage(): HTMLImageElement | null {
  return readyImage(bgCemeteryUrl);
}

export function getSceneryProp(kind: SceneryPropKind): HTMLImageElement | null {
  return readyImage(SCENERY_URLS[kind]);
}
