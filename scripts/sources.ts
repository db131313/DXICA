import { boot } from "../src/server/boot";
import { probeSources } from "../src/search/run";

async function main() {
  await boot();
  const reports = await probeSources();
  for (const report of reports) {
    const key = report.missingKey ? ` missing ${report.missingKey}` : "";
    const error = report.error ? ` ${report.error}` : "";
    console.log(`${report.name}: ${report.ok ? "works" : "skipped"} · ${report.count} results${key}${error}`);
  }
}

void main().finally(() => {
  process.exit(0);
});
