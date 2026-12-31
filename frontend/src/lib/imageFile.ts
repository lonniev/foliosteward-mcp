const IMAGE_EXT = /\.(png|jpe?g|gif|webp|heic|heif)$/i;

/** iPad Safari often leaves type empty, or uses image/heic for a camera roll photo. */
export function isImageFile(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  if (type.startsWith("image/")) return true;
  return !type && IMAGE_EXT.test(file.name || "");
}

export function imageMime(file: File): string {
  if (file.type) return file.type;
  const name = (file.name || "").toLowerCase();
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  if (name.endsWith(".gif")) return "image/gif";
  if (name.endsWith(".heic") || name.endsWith(".heif")) return "image/heic";
  return "image/jpeg";
}
