import {
  blueskyConnector,
  githubConnector,
  linkConnector,
  mastodonConnector,
  mediumConnector,
  podcastConnector,
  rssConnector,
  substackConnector,
  websiteConnector,
  youtubeConnector,
} from "./connectors/free";
import { instagramConnector, keywordConnector, oembedItem, tiktokConnector, xConnector } from "./connectors/paid";
import type { Connector, FetchKeys, SourceType } from "./types";

export * from "./types";
export { canonicalizeUrl } from "./canonicalize";
export { detectSource } from "./detect";
export { scoreIdentity, placementForScore, applyFeedback } from "./identity";
export { rankKeywordItems } from "./rank";
export { assertPublicHttpUrl, isBlockedIp } from "./ssrf";
export { safeFetch } from "./fetcher";
export { keywordFixtures, handleFixtures, mentionsForOtherPerson } from "./fixtures";
export { oembedItem };

export function createConnectors(keys: FetchKeys): Record<string, Connector> {
  const list: Connector[] = [
    keywordConnector(keys),
    websiteConnector(),
    rssConnector,
    substackConnector,
    mediumConnector,
    podcastConnector(),
    youtubeConnector(keys),
    blueskyConnector(keys),
    mastodonConnector(keys),
    githubConnector(keys),
    instagramConnector(keys),
    tiktokConnector(keys),
    xConnector(keys),
    linkConnector(),
  ];
  return Object.fromEntries(list.map((connector) => [connector.id, connector]));
}

export function connectorFor(type: SourceType, keys: FetchKeys): Connector {
  const connectors = createConnectors(keys);
  return connectors[type] ?? connectors.website!;
}
