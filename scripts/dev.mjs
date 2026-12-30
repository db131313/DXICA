import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";

mkdirSync(".data", { recursive: true });
mkdirSync(".data/uploads", { recursive: true });
mkdirSync(".data/pg", { recursive: true });

const next = spawn("npx", ["next", "dev", "--port", "3000"], {
  stdio: "inherit",
  env: process.env,
});

function shutdown(code = 0) {
  next.kill("SIGTERM");
  process.exit(code);
}

next.on("exit", (code) => shutdown(code ?? 0));
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
