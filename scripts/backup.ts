import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
// pg_dump reads connection credentials from the environment, never command arguments.
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Set DATABASE_URL before creating a backup.");
const url = new URL(databaseUrl);
const directory = path.resolve(process.env.BACKUP_DIR || "backups");
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
const filename = path.join(
  directory,
  `foleoo-${new Date().toISOString().replace(/[:.]/g, "-")}.dump`,
);
const env = {
  ...process.env,
  PGHOST: url.hostname,
  PGPORT: url.port || "5432",
  PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password),
  PGDATABASE: url.pathname.slice(1),
  PGSSLMODE:
    process.env.DATABASE_SSL === "verify-full" ? "verify-full" : "disable",
};
const child = spawn(
  "pg_dump",
  ["--format=custom", "--no-owner", "--no-acl", "--file", filename],
  { env, stdio: ["ignore", "inherit", "inherit"] },
);
child.on("error", (error) => {
  try {
    fs.unlinkSync(filename);
  } catch {}
  console.error("Could not run pg_dump:", error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  if (code === 0) {
    fs.chmodSync(filename, 0o600);
    console.log(
      `Backup saved to ${filename}. It includes menus, accounts, sessions, and images. Store it encrypted offsite.`,
    );
  } else {
    try {
      fs.unlinkSync(filename);
    } catch {}
    process.exitCode = code || 1;
  }
});
