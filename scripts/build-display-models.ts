import { mkdir, writeFile } from "node:fs/promises";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { buildDisplayModel } from "../src/workspace/models/display-models.js";

// GLTFExporter only needs this small Blob-to-buffer bridge in Node.
class BlobReader {
  result: ArrayBuffer | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
}
globalThis.FileReader = BlobReader as unknown as typeof FileReader;
await mkdir("src/workspace/models/generated", { recursive: true });
for (const variant of ["single", "double", "triple"] as const) {
  const { model } = buildDisplayModel(variant);
  const binary = await new GLTFExporter().parseAsync(model, { binary: true });
  if (!(binary instanceof ArrayBuffer))
    throw new Error("Expected a binary glTF model");
  await writeFile(
    `src/workspace/models/generated/${variant}.glb`,
    new Uint8Array(binary),
  );
  console.log(`${variant}.glb: ${Math.round(binary.byteLength / 1024)} KiB`);
}
