// Один сервис на сервере: схема БД, затем сайт и бот. Падает один — перезапускается всё.
import { spawn, spawnSync } from "node:child_process";

const pre = spawnSync("node", ["scripts/predb.mjs"], { stdio: "inherit" });
if (pre.status !== 0) process.exit(1);

const push = spawnSync("npx", ["prisma", "db", "push", "--skip-generate"], { stdio: "inherit" });
if (push.status !== 0) process.exit(1);

const children = [
  spawn("npx", ["next", "start"], { stdio: "inherit" }),
  spawn("npx", ["tsx", "src/bot/index.ts"], { stdio: "inherit" }),
];
const stop = (code) => { children.forEach((c) => c.kill("SIGTERM")); process.exit(code); };
children.forEach((c) => c.on("exit", () => stop(1)));
process.on("SIGTERM", () => stop(0));
