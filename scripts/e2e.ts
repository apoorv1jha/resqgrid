import { randomBytes } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localPostgres } from "./postgres";

async function findFreePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as { port: number };
      server.close((error) => (error ? reject(error) : resolve(address.port)));
    });
  });
}

const [databasePort, webPort] = await Promise.all([
  findFreePort(),
  findFreePort(),
]);
const runId = randomBytes(8).toString("hex");
const tsconfigPath = `.tsconfig-e2e-${runId}.json`;
const nextDistDir = `.next-e2e-${runId}`;
const password = () => randomBytes(20).toString("base64url");
const testDir = await mkdtemp(join(tmpdir(), "resqgrid-e2e-"));
const evidenceDir = join(testDir, "evidence");
const postgres = localPostgres({
  databaseDir: join(testDir, "postgres"),
  port: databasePort,
  user: "floodops_test",
  password: password(),
  database: "floodops_test",
});
const env = {
  ...process.env,
  NODE_ENV: "development",
  FLOODOPS_TS_CONFIG: tsconfigPath,
  FLOODOPS_NEXT_DIST_DIR: nextDistDir,
  DELIVERY_EVIDENCE_DIR: evidenceDir,
  DATABASE_URL: postgres.url,
  NEXTAUTH_SECRET: password() + password(),
  E2E_PORT: String(webPort),
  E2E_ORIGIN: `http://localhost:${webPort}`,
  NEXTAUTH_URL: `http://localhost:${webPort}`,
  SEED_ADMIN_EMAIL: "admin@test.example",
  SEED_AUTHORITY_EMAIL: "authority@test.example",
  SEED_OFFICER_EMAIL: "officer@test.example",
  SEED_ADMIN_PASSWORD: password(),
  SEED_AUTHORITY_PASSWORD: password(),
  SEED_OFFICER_PASSWORD: password(),
};
let started = false;
try {
  await mkdir(evidenceDir, { mode: 0o700 });
  await postgres.start();
  started = true;
  await Bun.write(tsconfigPath, await Bun.file("tsconfig.json").text());
  const generatedIndex = "node_modules/.prisma/client/index.js";
  const clientUpToDate =
    existsSync(generatedIndex) &&
    statSync(generatedIndex).mtimeMs >= statSync("prisma/schema.prisma").mtimeMs;
  const commands = [
    ...(clientUpToDate ? [] : [["bun", "run", "db:generate"]]),
    ["bun", "run", "db:migrate"],
    ["bun", "prisma/seed.ts"],
  ];
  let setupFailed = false;
  for (const cmd of commands) {
    const child = Bun.spawn(cmd, { env, stdout: "inherit", stderr: "inherit" });
    const code = await child.exited;
    if (code !== 0) {
      process.exitCode = code;
      setupFailed = true;
      break;
    }
  }
  if (!setupFailed) {
    const suites = [
      "tests/e2e/deliveries.spec.ts",
      "tests/e2e/foundation.spec.ts",
      "tests/e2e/inventory.spec.ts",
      "tests/e2e/operations.spec.ts",
      "tests/e2e/public-information.spec.ts",
      "tests/e2e/rescue-demand.spec.ts",
    ];
    const playwrightArgs = process.argv.slice(2);
    const hasTargetedSpec = playwrightArgs.some((arg) =>
      arg.includes(".spec.ts"),
    );
    const runs = hasTargetedSpec
      ? [playwrightArgs]
      : suites.map((suite) => [suite, ...playwrightArgs]);
    for (const args of runs) {
      const child = Bun.spawn(
        ["bunx", "playwright", "test", ...args],
        { env, stdout: "inherit", stderr: "inherit" },
      );
      const code = await child.exited;
      if (code !== 0) {
        process.exitCode = code;
        break;
      }
    }
  }
} finally {
  try {
    if (started) await postgres.stop();
  } finally {
    await Promise.all([
      rm(nextDistDir, { recursive: true, force: true }),
      rm(tsconfigPath, { force: true }),
      rm(testDir, { recursive: true, force: true }),
    ]);
  }
}
