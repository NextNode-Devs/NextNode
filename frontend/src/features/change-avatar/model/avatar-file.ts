/** What a picture may be. Clerk's own limit is 10 MB; the types are the ones every browser shows. */
export const AVATAR_LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  types: ["image/png", "image/jpeg", "image/webp", "image/gif"],
  accept: "image/png,image/jpeg,image/webp,image/gif",
} as const;

/** A sentence saying what's wrong with the chosen file, or null when it can be uploaded. */
export function avatarFileProblem(file: { type: string; size: number }): string | null {
  if (!(AVATAR_LIMITS.types as readonly string[]).includes(file.type)) {
    return "Choose a PNG, JPEG, WebP or GIF image.";
  }
  if (file.size > AVATAR_LIMITS.maxBytes) return "Choose an image of 10 MB or less.";
  if (file.size === 0) return "That file is empty. Choose another image.";
  return null;
}
