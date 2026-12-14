import type { Repositories } from "../repositories";
import type { IconRow } from "../repositories/icons.repository";
import { MAX_ICON_BYTES, sniffImageType } from "../../shared/icons";

export type IconUploadError = "empty" | "too_large" | "unsupported_type";

/** Enregistre l'icône (métadonnées en base, image dans R2). */
export async function uploadIcon(
  repos: Repositories,
  bucket: R2Bucket,
  bytes: Uint8Array,
): Promise<{ icon: IconRow } | { error: IconUploadError }> {
  if (bytes.byteLength === 0) return { error: "empty" };
  if (bytes.byteLength > MAX_ICON_BYTES) return { error: "too_large" };
  const contentType = sniffImageType(bytes);
  if (!contentType) return { error: "unsupported_type" };
  const icon = await repos.icons.create({ contentType, sizeBytes: bytes.byteLength });
  try {
    await bucket.put(repos.icons.objectKey(icon.id), bytes, { httpMetadata: { contentType } });
  } catch (err) {
    await repos.icons.delete(icon.id);
    throw err;
  }
  return { icon };
}

/** Image d'une icône de l'utilisateur, ou null si elle n'est pas à lui. */
export async function readIcon(repos: Repositories, bucket: R2Bucket, id: string) {
  const icon = await repos.icons.get(id);
  if (!icon) return null;
  const object = await bucket.get(repos.icons.objectKey(icon.id));
  return object ? { icon, body: object.body } : null;
}

export async function deleteIcon(repos: Repositories, bucket: R2Bucket, id: string) {
  if (!(await repos.icons.delete(id))) return false;
  await bucket.delete(repos.icons.objectKey(id));
  return true;
}
