import "server-only";
import { createHash } from "node:crypto";
import { GridFSBucket, ObjectId } from "mongodb";
import sharp from "sharp";
import { fileTypeFromBuffer } from "file-type";
import { connectToDatabase } from "@/server/db/mongoose";
import { PrivateFile } from "@/server/db/models";
import { ApiError } from "@/server/http/errors";

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const buckets = new Map<string, GridFSBucket>();

async function bucket(name: "private_images" | "generated_food_images") {
  const connection = await connectToDatabase();
  const db = connection.connection.db;
  if (!db) throw new Error("MongoDB connection is not ready");
  const existing = buckets.get(name);
  if (existing) return existing;
  const created = new GridFSBucket(db, { bucketName: name });
  buckets.set(name, created);
  return created;
}

async function streamToBuffer(stream: NodeJS.ReadableStream) {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export async function optimizeImage(input: Buffer) {
  if (input.length > MAX_IMAGE_BYTES) {
    throw new ApiError(413, "INVALID_INPUT", "Изображението е по-голямо от позволеното.");
  }
  const detected = await fileTypeFromBuffer(input);
  if (!detected || !["image/jpeg", "image/png", "image/webp"].includes(detected.mime)) {
    throw new ApiError(415, "INVALID_INPUT", "Поддържат се JPEG, PNG и WebP изображения.");
  }
  const source = sharp(input, { failOn: "error", limitInputPixels: 40_000_000 });
  const metadata = await source.metadata();
  if (!metadata.width || !metadata.height) throw new ApiError(400, "INVALID_INPUT", "Размерите на изображението не могат да бъдат прочетени.");
  const output = await source.rotate().resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  const processed = await sharp(output).metadata();
  return {
    buffer: output,
    mimeType: "image/webp",
    width: processed.width!,
    height: processed.height!,
    checksum: createHash("sha256").update(output).digest("hex"),
  };
}

export async function uploadPrivateImage(input: {
  ownerId: ObjectId;
  kind: "FOOD_UPLOAD" | "PROGRESS_PHOTO" | "PROFILE_PHOTO" | "CUSTOM_FOOD";
  buffer: Buffer;
  localDate?: string;
  category?: string;
  notes?: string;
}) {
  const image = await optimizeImage(input.buffer);
  const imageBucket = await bucket("private_images");
  const upload = imageBucket.openUploadStream(`${input.kind.toLowerCase()}-${Date.now()}.webp`, {
    metadata: { ownerId: input.ownerId.toHexString(), kind: input.kind, contentType: image.mimeType },
  });
  upload.end(image.buffer);
  await new Promise<void>((resolve, reject) => {
    upload.once("finish", () => resolve());
    upload.once("error", reject);
  });
  return PrivateFile.create({
    ownerId: input.ownerId,
    gridFsFileId: upload.id,
    kind: input.kind,
    mimeType: image.mimeType,
    size: image.buffer.length,
    width: image.width,
    height: image.height,
    checksum: image.checksum,
    localDate: input.localDate ?? null,
    category: input.category ?? null,
    notes: input.notes ?? null,
  });
}

export async function readPrivateImage(fileId: string, ownerId: ObjectId) {
  const metadata = await PrivateFile.findOne({ _id: fileId, ownerId }).lean();
  if (!metadata) throw new ApiError(404, "NOT_FOUND", "Изображението не е намерено.");
  const imageBucket = await bucket("private_images");
  const buffer = await streamToBuffer(imageBucket.openDownloadStream(metadata.gridFsFileId));
  return { metadata, buffer };
}

export async function deletePrivateImage(fileId: string, ownerId: ObjectId) {
  const metadata = await PrivateFile.findOneAndDelete({ _id: fileId, ownerId });
  if (!metadata) throw new ApiError(404, "NOT_FOUND", "Изображението не е намерено.");
  await (await bucket("private_images")).delete(metadata.gridFsFileId);
}

export async function storeGeneratedImage(buffer: Buffer, cacheKey: string) {
  const image = await optimizeImage(buffer);
  const imageBucket = await bucket("generated_food_images");
  const upload = imageBucket.openUploadStream(`${cacheKey}.webp`, {
    metadata: { cacheKey, contentType: image.mimeType },
  });
  upload.end(image.buffer);
  await new Promise<void>((resolve, reject) => {
    upload.once("finish", () => resolve());
    upload.once("error", reject);
  });
  return { ...image, gridFsFileId: upload.id };
}

export async function readGeneratedImage(gridFsFileId: ObjectId) {
  return streamToBuffer((await bucket("generated_food_images")).openDownloadStream(gridFsFileId));
}
