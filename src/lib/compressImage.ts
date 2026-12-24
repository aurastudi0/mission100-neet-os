/**
 * Client-side HD Smart Image Compressor for Free Backblaze B2 (10GB free tier).
 * Shrinks 4-8MB phone photos down to ~150-220KB WebP/JPEG at 1280px max edge
 * while preserving crisp Retina quality. Zero memory leaks (explicit cleanup).
 */
export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
}

export async function compressWorkoutImage(
  inputFile: File,
  maxDimension = 1280,
  quality = 0.78
): Promise<CompressedImageResult> {
  const originalBytes = inputFile.size;

  // Skip if already tiny (< 180 KB)
  if (originalBytes <= 180 * 1024) {
    return { file: inputFile, originalBytes, compressedBytes: originalBytes };
  }

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;

  try {
    let srcWidth = 0;
    let srcHeight = 0;
    let drawSource: CanvasImageSource;

    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(inputFile);
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
      drawSource = bitmap;
    } else {
      objectUrl = URL.createObjectURL(inputFile);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image decode failed"));
        el.src = objectUrl!;
      });
      srcWidth = img.naturalWidth;
      srcHeight = img.naturalHeight;
      drawSource = img;
    }

    const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
    const targetW = Math.max(1, Math.round(srcWidth * scale));
    const targetH = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file: inputFile, originalBytes, compressedBytes: originalBytes };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(drawSource, 0, 0, targetW, targetH);

    // Prefer WebP (best quality-to-size ratio), fallback to JPEG
    const tryEncode = (mime: string, q: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), mime, q));

    let blob = await tryEncode("image/webp", quality);
    let finalMime = "image/webp";
    let ext = "webp";

    if (!blob || blob.type !== "image/webp") {
      blob = await tryEncode("image/jpeg", 0.8);
      finalMime = "image/jpeg";
      ext = "jpg";
    }

    // Release GPU/RAM backing buffer immediately
    canvas.width = 0;
    canvas.height = 0;

    if (!blob || blob.size >= originalBytes) {
      return { file: inputFile, originalBytes, compressedBytes: originalBytes };
    }

    const compressedFile = new File([blob], `proof.${ext}`, {
      type: finalMime,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
    };
  } catch {
    return { file: inputFile, originalBytes, compressedBytes: originalBytes };
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {}
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export function formatKB(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  return `${Math.max(1, Math.round(bytes / 1024))}KB`;
}
