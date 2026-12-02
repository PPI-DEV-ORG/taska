import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const VALID_ENVS = new Set(["staging", "production"]);
const envName = process.argv[2];

if (!envName || !VALID_ENVS.has(envName)) {
  console.error('Target environment wajib "staging" atau "production".');
  process.exit(1);
}

const envFile = `.env.${envName}`;
const envPath = resolve(process.cwd(), envFile);

if (!existsSync(envPath)) {
  console.error(
    `File ${envFile} tidak ditemukan di ${process.cwd()}.\nSalin dulu dari ${envFile}.example ke ${envFile} lalu sesuaikan nilainya.`,
  );
  process.exit(1);
}

function parseEnvFile(filePath) {
  const raw = readFileSync(filePath, "utf8");
  const parsed = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
  }
  return parsed;
}

const loaded = parseEnvFile(envPath);
console.log(`[mobile] Memuat ${envFile} dan menjalankan build web (${envName})...`);

const isWin = process.platform === "win32";
const res = spawnSync(isWin ? "npx.cmd" : "npx", ["expo", "export", "-p", "web", "-c"], {
  stdio: "inherit",
  shell: isWin,
  env: {
    ...process.env,
    ...loaded,
    APP_ENV: envName,
    NODE_ENV: "production",
  },
});

process.exit(res.status ?? 1);
