import brandNocSpiritUrl from "./assets/sprites/brand-noc-spirit.png";
import nodeEdgeCdnUrl from "./assets/sprites/node-edge-cdn.png";
import nodeElasticPoolUrl from "./assets/sprites/node-elastic-pool.png";
import nodeRateLimiterUrl from "./assets/sprites/node-rate-limiter.png";
import nodeWafEngineUrl from "./assets/sprites/node-waf-engine.png";
import propIngressPortUrl from "./assets/sprites/prop-ingress-port.png";
import propJunctionHubUrl from "./assets/sprites/prop-junction-hub.png";
import propOriginCoreUrl from "./assets/sprites/prop-origin-core.png";
import propReservedSwitchUrl from "./assets/sprites/prop-reserved-switch.png";
import tileRackFloorUrl from "./assets/sprites/tile-rack-floor.png";
import threatBotScraperUrl from "./assets/sprites/threat-bot-scraper.png";
import threatCacheStampedeUrl from "./assets/sprites/threat-cache-stampede.png";
import threatSqliPayloadUrl from "./assets/sprites/threat-sqli-payload.png";
import threatSynTsunamiUrl from "./assets/sprites/threat-syn-tsunami.png";

const NODE_URLS: Readonly<Record<string, string>> = {
  edge_cdn: nodeEdgeCdnUrl,
  rate_limiter: nodeRateLimiterUrl,
  waf_engine: nodeWafEngineUrl,
  elastic_pool: nodeElasticPoolUrl
};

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

// Preload all NOC sprites on boot in browser contexts so later waves render without pop-in.
for (const url of [
  brandNocSpiritUrl,
  ...Object.values(NODE_URLS),
  ...Object.values(THREAT_URLS),
  propReservedSwitchUrl,
  propOriginCoreUrl,
  tileRackFloorUrl,
  propIngressPortUrl,
  propJunctionHubUrl
]) {
  warm(url);
}

export function getBrandSpriteUrl(): string {
  return brandNocSpiritUrl;
}

export function getNodeSpriteUrl(blueprintId: string): string | null {
  return NODE_URLS[blueprintId] ?? null;
}

export function getThreatSpriteUrl(blueprintId: string): string | null {
  return THREAT_URLS[blueprintId] ?? null;
}

export function getNodeSprite(blueprintId: string): HTMLImageElement | null {
  return readyImage(NODE_URLS[blueprintId]);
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
