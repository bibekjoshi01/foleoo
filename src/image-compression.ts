const maxInputBytes = 20_000_000;
const maxPixels = 20_000_000;
const maxStoredBytes = 1_400_000;
const targetBytes = 900_000;

function encodeWebP(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob?.type === "image/webp" ? blob : null),
      "image/webp",
      quality,
    );
  });
}

/** Compress an item photo in the browser before it reaches the upload API. */
export async function compressMenuPhoto(file: File): Promise<Blob> {
  if (file.size > maxInputBytes)
    throw new Error("Choose a photo smaller than 20 MB.");
  if (file.size <= targetBytes) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This photo could not be opened. Choose another image.");
  }
  const pixels = bitmap.width * bitmap.height;
  if (pixels > maxPixels) {
    bitmap.close();
    throw new Error("Choose a photo with 20 megapixels or less.");
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("This photo could not be prepared. Try another image.");
  }

  let best: Blob | null = null;
  try {
    for (const maxDimension of [1600, 1440, 1280, 1120, 960]) {
      const scale = Math.min(
        1,
        maxDimension / Math.max(bitmap.width, bitmap.height),
      );
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.95, 0.92, 0.9, 0.88, 0.86, 0.84]) {
        const candidate = await encodeWebP(canvas, quality);
        if (!candidate) {
          if (file.size <= maxStoredBytes) return file;
          throw new Error(
            "This browser can’t prepare that photo. Try a smaller image.",
          );
        }
        if (!best || candidate.size < best.size) best = candidate;
        if (candidate.size <= targetBytes && candidate.size < file.size)
          return candidate;
      }
    }

    if (best && best.size < file.size && best.size <= maxStoredBytes)
      return best;
    if (file.size <= maxStoredBytes) return file;
    throw new Error(
      "This photo could not be reduced enough. Choose another image.",
    );
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
