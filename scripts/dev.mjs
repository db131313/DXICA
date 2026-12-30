import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";

mkdirSync(".data", { recursive: true });
mkdirSync(".data/uploads", { recursive: true });

const next = spawn("npx", ["next", "dev", "--port", "3000"], {
  stdio: "inherit",
  env: { ...process.env, INNGEST_DEV: process.env.INNGEST_DEV ?? "1" },
});

const inngest = spawn(
  "npx",
  ["--yes", "inngest-cli@latest", "dev", "-u", "http://127.0.0.1:3000/api/inngest"],
  { stdio: "inherit", env: { ...process.env, INNGEST_DEV: "1" } },
);

function shutdown(code = 0) {
  next.kill("SIGTERM");
  inngest.kill("SIGTERM");
  process.exit(code);
}

next.on("exit", (code) => shutdown(code ?? 0));
inngest.on("exit", (code) => {
  if (code && code !== 0) {
    console.error("Inngest dev server exited. Next.js is still running.");
  }
});

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
