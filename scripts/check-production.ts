import { access, readdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
async function checkDirectory(directory: string): Promise<void> {
  for (const entry of await readdir(path.join(root, directory), {
    withFileTypes: true,
  })) {
    const relative = `${directory}/${entry.name}`;
    if (
      /^(tests?|fixtures|__tests__|data|backups)$/.test(entry.name) ||
      /^(seed|mock|demo)\./.test(entry.name) ||
      /\.test\./.test(entry.name) ||
      /^\.env(?:\.|$)/.test(entry.name)
    ) {
      throw new Error(`Non-production file in build output: ${relative}`);
    }
    if (entry.isDirectory()) await checkDirectory(relative);
  }
}
await Promise.all([
  access(path.join(root, "dist/index.html")),
  access(path.join(root, "dist-server/server/index.js")),
  checkDirectory("dist"),
  checkDirectory("dist-server"),
]);
console.log(
  "Production outputs contain no test fixtures, seed modules, local data, or environment files.",
);
