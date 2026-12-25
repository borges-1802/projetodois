import "server-only";

import sharp from "sharp";

const FORMATS = new Set(["jpeg", "png", "webp"]);
export const AVATAR_SIZE = 512;

export async function reencodeAvatar(input: Buffer): Promise<Buffer | null> {
  try {
    const image = sharp(input, { limitInputPixels: 4096 * 4096 });
    const { format } = await image.metadata();
    if (!format || !FORMATS.has(format)) return null;
    return await image.rotate().resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" }).webp({ quality: 80 }).toBuffer();
  } catch {
    return null;
  }
}
