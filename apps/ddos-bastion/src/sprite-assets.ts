import bgNocUrl from "./assets/sprites/bg-noc-scene.jpg";
import brandNocSpiritUrl from "./assets/sprites/brand-noc-spirit.png";
import nodeEdgeCdnUrl from "./assets/sprites/node-edge-cdn.webp";
import nodeEdgeCdnLv2Url from "./assets/sprites/node-edge-cdn-lv2.webp";
import nodeEdgeCdnLv3Url from "./assets/sprites/node-edge-cdn-lv3.webp";
import nodeElasticPoolUrl from "./assets/sprites/node-elastic-pool.webp";
import nodeElasticPoolLv2Url from "./assets/sprites/node-elastic-pool-lv2.webp";
import nodeElasticPoolLv3Url from "./assets/sprites/node-elastic-pool-lv3.webp";
import nodeRateLimiterUrl from "./assets/sprites/node-rate-limiter.webp";
import nodeRateLimiterLv2Url from "./assets/sprites/node-rate-limiter-lv2.webp";
import nodeRateLimiterLv3Url from "./assets/sprites/node-rate-limiter-lv3.webp";
import nodeWafEngineUrl from "./assets/sprites/node-waf-engine.webp";
import nodeWafEngineLv2Url from "./assets/sprites/node-waf-engine-lv2.webp";
import nodeWafEngineLv3Url from "./assets/sprites/node-waf-engine-lv3.webp";
import propIngressPortUrl from "./assets/sprites/prop-ingress-port.webp";
import propJunctionHubUrl from "./assets/sprites/prop-junction-hub.webp";
import propOriginCoreUrl from "./assets/sprites/prop-origin-core.webp";
import propReservedSwitchUrl from "./assets/sprites/prop-reserved-switch.webp";
import sceneryCableUrl from "./assets/sprites/scenery-cable-bay.webp";
import sceneryCoolingUrl from "./assets/sprites/scenery-cooling-pod.webp";
import sceneryConsoleUrl from "./assets/sprites/scenery-ops-console.webp";
import sceneryRackUrl from "./assets/sprites/scenery-server-rack.webp";
import tileRackFloorUrl from "./assets/sprites/tile-rack-floor.webp";
import threatBotScraperUrl from "./assets/sprites/threat-bot-scraper.webp";
import threatCacheStampedeUrl from "./assets/sprites/threat-cache-stampede.webp";
import threatSqliPayloadUrl from "./assets/sprites/threat-sqli-payload.webp";
import threatSynTsunamiUrl from "./assets/sprites/threat-syn-tsunami.webp";

export type SceneryPropKind = "rack" | "cooling" | "cable" | "console";

const SCENERY_URLS: Readonly<Record<SceneryPropKind, string>> = {
  rack: sceneryRackUrl,
  cooling: sceneryCoolingUrl,
  cable: sceneryCableUrl,
  console: sceneryConsoleUrl
};

/** Evolution tiers per skill/service id: [Lv.1, Lv.2, Lv.3]. */
const NODE_TIER_URLS: Readonly<Record<string, readonly [string, string, string]>> = {
  edge_cdn: [nodeEdgeCdnUrl, nodeEdgeCdnLv2Url, nodeEdgeCdnLv3Url],
  rate_limiter: [nodeRateLimiterUrl, nodeRateLimiterLv2Url, nodeRateLimiterLv3Url],
  waf_engine: [nodeWafEngineUrl, nodeWafEngineLv2Url, nodeWafEngineLv3Url],
  elastic_pool: [nodeElasticPoolUrl, nodeElasticPoolLv2Url, nodeElasticPoolLv3Url]
};

/** Level -> tier index: <= 1 is Lv.1, 2 is Lv.2, >= 3 is Lv.3. NaN falls back to Lv.1. */
function tierIndex(level: number): 0 | 1 | 2 {
  return level >= 3 ? 2 : level === 2 ? 1 : 0;
}

const THREAT_URLS: Readonly<Record<string, string>> = {
  bot_scraper: threatBotScraperUrl,
  cache_stampede: threatCacheStampedeUrl,
  sqli_payload: threatSqliPayloadUrl,
  syn_tsunami: threatSynTsunamiUrl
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

/** The 8 Lv.2 / Lv.3 skill sprites. They are not needed for the first frame, so they load later. */
const UPGRADE_URLS: readonly string[] = Object.values(NODE_TIER_URLS).flatMap((tiers) => [tiers[1], tiers[2]]);
let upgradeWarmupScheduled = false;

/** Starts loading every Lv.2 / Lv.3 sprite now (boss demo, Blueprint Lab). Idempotent. */
export function warmUpgradeAssets(): void {
  for (const url of UPGRADE_URLS) warm(url);
}

/**
 * After the first frame, loads the Lv.2 / Lv.3 sprites in idle batches (one skill's tiers per batch) via
 * `requestIdleCallback(..., { timeout: 1500 })`, or `setTimeout` where it is missing. Only schedules once.
 */
export function scheduleIdleUpgradeWarmup(batchSize = 2): void {
  if (upgradeWarmupScheduled || typeof window === "undefined") return;
  upgradeWarmupScheduled = true;
  const pending = [...UPGRADE_URLS];
  const step = Math.max(1, Math.floor(batchSize));
  const later = (cb: () => void): void => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(cb, { timeout: 1500 });
    else window.setTimeout(cb, 200);
  };
  const next = (): void => {
    for (const url of pending.splice(0, step)) warm(url);
    if (pending.length > 0) later(next);
  };
  later(next);
}

/** URLs this module has started loading, in request order (diagnostics and tests). */
export function getRequestedSpriteUrls(): string[] {
  return [...cache.keys()];
}

// Preload only the first-frame sprites on boot (Lv.1 skills, threats, props, scenery, brand).
for (const url of [
  brandNocSpiritUrl,
  ...Object.values(NODE_TIER_URLS).map((tiers) => tiers[0]),
  ...Object.values(THREAT_URLS),
  propReservedSwitchUrl,
  propOriginCoreUrl,
  tileRackFloorUrl,
  propIngressPortUrl,
  propJunctionHubUrl,
  bgNocUrl,
  ...Object.values(SCENERY_URLS)
]) {
  warm(url);
}

export function getBrandSpriteUrl(): string {
  return brandNocSpiritUrl;
}

export function getBrandSprite(): HTMLImageElement | null {
  return readyImage(brandNocSpiritUrl);
}

export function getNodeSpriteUrl(blueprintId: string, level = 1): string | null {
  if (!Object.hasOwn(NODE_TIER_URLS, blueprintId)) return null;
  return NODE_TIER_URLS[blueprintId]?.[tierIndex(level)] ?? null;
}

export function getThreatSpriteUrl(blueprintId: string): string | null {
  return THREAT_URLS[blueprintId] ?? null;
}

/**
 * Target tier first; falls back tier -> tier-1 -> Lv.1 while a higher tier is still decoding.
 * Asking for Lv.2 / Lv.3 starts that sprite's load on demand if the idle warmup has not reached it yet.
 */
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
  return readyImage(propReservedSwitchUrl);
}

export function getCoreSprite(): HTMLImageElement | null {
  return readyImage(propOriginCoreUrl);
}

export function getFloorTile(): HTMLImageElement | null {
  return readyImage(tileRackFloorUrl);
}

export function getIngressSprite(): HTMLImageElement | null {
  return readyImage(propIngressPortUrl);
}

export function getJunctionSprite(): HTMLImageElement | null {
  return readyImage(propJunctionHubUrl);
}

/** Hand-painted NOC floorscape backdrop, or null until it has decoded. */
export function getBackdropImage(): HTMLImageElement | null {
  return readyImage(bgNocUrl);
}

export function getSceneryProp(kind: SceneryPropKind): HTMLImageElement | null {
  return readyImage(SCENERY_URLS[kind]);
}
