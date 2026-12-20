// Zpracování fotek v prohlížeči PŘED odesláním:
//  • zmenšení na max 1600 px a komprese do WebP (~300 kB), náhled 320 px
//  • EXIF (včetně GPS) zmizí, protože obrázek znovu kreslíme přes canvas
//  • rozmazání obličejů (automaticky, kde prohlížeč umí FaceDetector) a ručně označených oblastí (SPZ, tváře)
import type { PhotoKind, ProcessedPhoto } from "@/data/types";

export interface BlurBox { x: number; y: number; w: number; h: number } // v poměru 0–1 vůči obrázku

const MAX = 1600, THUMB = 320, TARGET_BYTES = 300 * 1024;

async function load(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* fallback níže */ }
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Fotku se nepodařilo načíst."));
    img.src = URL.createObjectURL(file);
  });
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b && b.type === "image/webp") return resolve(b);
      // Safari < 16 neumí WebP z canvasu → JPEG
      canvas.toBlob((j) => (j ? resolve(j) : reject(new Error("Fotku se nepodařilo zpracovat."))), "image/jpeg", quality);
    }, "image/webp", quality);
  });
}

function draw(src: ImageBitmap | HTMLImageElement, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * scale);
  c.height = Math.round(src.height * scale);
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Nevratně rozmaže oblast (pixelace + blur), aby nešla zpětně zaostřit. */
function blurRegion(c: HTMLCanvasElement, b: BlurBox) {
  const ctx = c.getContext("2d")!;
  const x = Math.max(0, Math.round(b.x * c.width)), y = Math.max(0, Math.round(b.y * c.height));
  const w = Math.min(c.width - x, Math.round(b.w * c.width)), h = Math.min(c.height - y, Math.round(b.h * c.height));
  if (w < 2 || h < 2) return;
  const tiny = document.createElement("canvas");
  tiny.width = Math.max(1, Math.round(w / 24));
  tiny.height = Math.max(1, Math.round(h / 24));
  tiny.getContext("2d")!.drawImage(c, x, y, w, h, 0, 0, tiny.width, tiny.height);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.filter = "blur(6px)";
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(tiny, 0, 0, tiny.width, tiny.height, x, y, w, h);
  ctx.restore();
}

/** Automatická detekce obličejů (Chrome/Android). Jinde vrací [] a uživatel označí oblast ručně. */
export async function detectFaces(file: Blob): Promise<BlurBox[]> {
  const FD = (window as unknown as { FaceDetector?: new (o?: object) => { detect(i: ImageBitmapSource): Promise<{ boundingBox: DOMRectReadOnly }[]> } }).FaceDetector;
  if (!FD) return [];
  try {
    const img = await load(file);
    const faces = await new FD({ fastMode: true, maxDetectedFaces: 10 }).detect(img as ImageBitmap);
    return faces.map((f) => {
      const pad = 0.2;
      const bx = f.boundingBox;
      return {
        x: (bx.x - bx.width * pad) / img.width, y: (bx.y - bx.height * pad) / img.height,
        w: (bx.width * (1 + 2 * pad)) / img.width, h: (bx.height * (1 + 2 * pad)) / img.height,
      };
    });
  } catch {
    return [];
  }
}

export async function processPhoto(file: Blob, kind: PhotoKind, isPublic: boolean, blur: BlurBox[] = []): Promise<ProcessedPhoto> {
  const src = await load(file);
  const canvas = draw(src, MAX);
  for (const b of blur) blurRegion(canvas, b);
  let q = 0.8;
  let full = await toBlob(canvas, q);
  while (full.size > TARGET_BYTES && q > 0.4) {
    q -= 0.1;
    full = await toBlob(canvas, q);
  }
  const thumb = await toBlob(draw(canvas as unknown as HTMLImageElement, THUMB), 0.7);
  if ("close" in src) src.close();
  return { full, thumb, kind, is_public: isPublic };
}
