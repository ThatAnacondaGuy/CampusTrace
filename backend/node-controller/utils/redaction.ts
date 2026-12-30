import sharp from 'sharp';
import { createWorker, Line, Worker } from 'tesseract.js';

const ID_NUMBERS = [
  /[A-Z]{5}\s?[0-9]{4}\s?[A-Z]/gi, // PAN
  /\d(?:[\s-]?\d){11,15}/g, // Aadhaar (12 digits) and Aadhaar virtual ID (16)
];

// OCR only reads text that is roughly level, but phone photos are often sideways or tilted.
const ANGLES = [0, 90, 180, 270, 10, -10];
const OCR_MAX_SIDE = 2000;

type Point = [x: number, y: number];

/** Finds ID numbers in a line of text, including ones the OCR split into several words. */
function idNumberCorners(line: Line): Point[][] {
  let text = '';
  const words = line.words.map((word) => {
    const start = text.length;
    text += `${word.text} `;
    return { bbox: word.bbox, start, end: start + word.text.length };
  });

  const boxes: Point[][] = [];
  for (const pattern of ID_NUMBERS) {
    for (const match of text.matchAll(pattern)) {
      const end = match.index + match[0].length;
      for (const { bbox, ...word } of words) {
        if (word.start >= end || word.end <= match.index) continue;
        const pad = Math.ceil((bbox.y1 - bbox.y0) * 0.25);
        const [x0, y0, x1, y1] = [bbox.x0 - pad, bbox.y0 - pad, bbox.x1 + pad, bbox.y1 + pad];
        boxes.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
      }
    }
  }
  return boxes;
}

/** DPDP Act 2023: covers PAN and Aadhaar numbers in a photo before it is stored. */
export class RedactionPipeline {
  private static worker: Promise<Worker> | null = null;

  public static initialize(): Promise<Worker> {
    // Without errorHandler, a failed OCR job is thrown outside any promise and stops the server.
    this.worker ??= createWorker('eng', 1, {
      errorHandler: (err) => console.error('[Redaction] OCR error:', err)
    }).catch((err) => {
      this.worker = null;
      throw err;
    });
    return this.worker;
  }

  /** Throws if the photo cannot be checked, so that an unchecked photo is never stored. */
  public static async redact(image: Buffer): Promise<{ image: Buffer; redacted: boolean }> {
    const { width = 0, height = 0 } = await sharp(image).metadata();
    const scale = Math.min(1, OCR_MAX_SIDE / Math.max(width, height));
    const upright = await sharp(image).resize({ width: Math.round(width * scale) }).toBuffer();

    const polygons: string[] = [];
    for (const angle of ANGLES) {
      for (const corners of await this.findAt(upright, angle)) {
        polygons.push(`<polygon points="${corners
          .map(([x, y]) => `${x / scale + width / 2},${y / scale + height / 2}`).join(' ')}"/>`);
      }
    }
    if (polygons.length === 0) return { image, redacted: false };

    const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${polygons.join('')}</svg>`);
    return {
      image: await sharp(image).composite([{ input: overlay }]).jpeg({ quality: 90 }).toBuffer(),
      redacted: true
    };
  }

  /** Reads the image turned by `angle` and returns box corners relative to the centre of the unturned image. */
  private static async findAt(image: Buffer, angle: number): Promise<Point[][]> {
    const worker = await this.initialize();
    const { data: turned, info } = await sharp(image).rotate(angle, { background: '#fff' }).jpeg().toBuffer({ resolveWithObject: true });
    const { data } = await worker.recognize(turned, {}, { blocks: true });
    const lines = (data.blocks || []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines);

    const [cos, sin] = [Math.cos(angle * Math.PI / 180), Math.sin(angle * Math.PI / 180)];
    return lines.flatMap(idNumberCorners).map((corners) => corners.map(([px, py]): Point => {
      const [x, y] = [px - info.width / 2, py - info.height / 2];
      return [x * cos + y * sin, y * cos - x * sin];
    }));
  }
}
