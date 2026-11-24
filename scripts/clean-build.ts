import { rm } from "node:fs/promises";
import path from "node:path";

// A fresh output tree prevents deleted prototype files surviving later builds.
const root = path.resolve(import.meta.dirname, "..");
await Promise.all(
  ["dist", "dist-server"].map((directory) =>
    rm(path.join(root, directory), { recursive: true, force: true }),
  ),
);
