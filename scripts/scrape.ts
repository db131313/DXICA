import { connectorFor, detectSource } from "../src/scraper";

const input = process.argv.slice(2).join(" ").trim();
if (!input) {
  console.error("Usage: npm run scrape -- <handle or URL>");
  process.exit(1);
}

const keys = {
  firecrawl: process.env.FIRECRAWL_API_KEY,
  youtube: process.env.YOUTUBE_API_KEY,
  apify: process.env.APIFY_TOKEN,
  x: process.env.X_BEARER_TOKEN,
  github: process.env.GITHUB_TOKEN,
  allowFixtures: process.env.NODE_ENV !== "production",
};

const detected = detectSource(input) ?? { sourceType: "keyword" as const, handle: "", url: input, linkOnly: false };
const connector = connectorFor(detected.sourceType === "link" ? "link" : detected.sourceType, keys);
async function main() {
  const result = await connector.fetch(
    {
      id: "cli",
      sourceType: detected.sourceType,
      input,
      handle: detected.handle,
      url: detected.url,
    },
    { limit: 12, signal: AbortSignal.timeout(20000) },
  );
  console.log(JSON.stringify(result, null, 2));
}

void main();
