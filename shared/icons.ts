/** Le front redimensionne en 128 px WebP (quelques Ko) : 256 Ko laisse de la marge sans ouvrir la porte aux gros fichiers. */
export const MAX_ICON_BYTES = 256 * 1024;

/** Formats acceptés, reconnus à leurs premiers octets (jamais de SVG, qui peut embarquer du script). */
export function sniffImageType(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  const at = (i: number, ...sig: number[]) => sig.every((b, k) => bytes[i + k] === b);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}
