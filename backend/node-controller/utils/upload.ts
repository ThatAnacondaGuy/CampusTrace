import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import multer from 'multer';
import sharp from 'sharp';

const UPLOAD_DIR = path.join(process.cwd(), 'backend', 'uploads');
const FORMATS = ['jpeg', 'png', 'webp', 'heif'];
const MAX_PIXELS = 64_000_000;
const MAX_SIDE = 3000;

// Uploads stay in memory until ID numbers are covered, so an original never reaches the disk.
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 }
});

export class InvalidImageError extends Error {}

/** Checks that the upload really is a photo and re-encodes it, which also drops metadata such as GPS. */
export async function toCleanJpeg(file: Buffer): Promise<Buffer> {
  try {
    const image = sharp(file, { limitInputPixels: MAX_PIXELS });
    const { format } = await image.metadata();
    if (!format || !FORMATS.includes(format)) throw new Error(`unsupported format ${format}`);
    return await image
      .rotate() // Apply the camera's orientation before that metadata is dropped
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer();
  } catch (err) {
    throw new InvalidImageError((err as Error).message);
  }
}

export async function storeImage(image: Buffer): Promise<string> {
  const name = `${randomUUID()}.jpg`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, name), image);
  return name;
}

/** Only the file name is used, so a stored value can never point outside the upload folder. */
export const storedImagePath = (name: string) => path.join(UPLOAD_DIR, path.basename(name));

/** What students see: too small to make out any detail that would help a false claim. */
export const previewImage = (name: string) =>
  sharp(storedImagePath(name)).resize({ width: 8, height: 8, fit: 'inside' }).blur(1).jpeg({ quality: 60 }).toBuffer();
