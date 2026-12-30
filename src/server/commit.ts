import { execSync } from "node:child_process";

/** Short git id for the preview home page. Empty when the checkout has no commit. */
export function shortCommitId(): string {
  const fromEnv = [process.env.COMMIT_REF, process.env.VERCEL_GIT_COMMIT_SHA, process.env.GITHUB_SHA]
    .map((value) => value?.trim() ?? "")
    .find((value) => /^[0-9a-f]{7,40}$/i.test(value));
  if (fromEnv) return fromEnv.slice(0, 7).toLowerCase();
  try {
    const sha = execSync("git rev-parse --short=7 HEAD", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (/^[0-9a-f]{7,12}$/i.test(sha)) return sha.toLowerCase();
  } catch {
    /* preview without git still renders */
  }
  return "";
}
