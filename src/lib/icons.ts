import { api } from "./api";

const SIZE = 128;

/** Recadre au centre en carré 128 px et réencode (WebP si le navigateur sait, sinon PNG) : quelques Ko, sans métadonnées EXIF. */
export async function resizeIcon(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
  const webp = await encode("image/webp");
  // Safari ancien renvoie du PNG quand il ne sait pas encoder le WebP.
  const blob = webp && webp.type === "image/webp" ? webp : await encode("image/png");
  if (!blob) throw new Error("encode");
  return blob;
}

/** Envoie une image choisie par l'utilisateur ; renvoie l'id de l'icône. */
export async function uploadIcon(file: File): Promise<string> {
  const blob = await resizeIcon(file);
  const { id } = await api<{ id: string }>("/icons", {
    method: "POST",
    body: blob,
    headers: { "content-type": blob.type },
  });
  return id;
}

export const iconUrl = (id: string) => `/api/icons/${id}`;
