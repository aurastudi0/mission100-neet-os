import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Global singleton prevents AWS SDK HTTP Agent / socket memory leaks in Next.js
const globalForB2 = globalThis as unknown as { __b2Client?: S3Client };

export function getB2Client(): S3Client {
  if (!globalForB2.__b2Client) {
    globalForB2.__b2Client = new S3Client({
      endpoint: process.env.B2_ENDPOINT!,
      region: process.env.B2_REGION || "us-east-005",
      credentials: {
        accessKeyId: process.env.B2_KEY_ID!,
        secretAccessKey: process.env.B2_APPLICATION_KEY!,
      },
      forcePathStyle: true,
      // Critical fix for @aws-sdk/client-s3 v3.700+ compatibility with Backblaze B2 S3 API
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return globalForB2.__b2Client;
}

export type MediaFolder = "workouts" | "study" | "tasks";

function extensionFromMime(contentType: string): string {
  if (contentType === "application/pdf") return "pdf";
  if (contentType === "image/png") return "png";
  if (contentType === "image/webp") return "webp";
  return "jpg";
}

function sanitizeSegment(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "file"
  );
}

export async function uploadMediaAssetDirect(params: {
  userId: string;
  dateISO: string;
  folder: MediaFolder;
  tag?: string;
  contentType: string;
  body: Buffer;
}) {
  const ext = extensionFromMime(params.contentType);
  const safeTag = params.tag ? sanitizeSegment(params.tag) : "asset";
  const rand = Math.random().toString(36).slice(2, 7);
  const objectKey = `${params.folder}/${params.userId}/${params.dateISO}/${safeTag}-${Date.now()}-${rand}.${ext}`;

  const command = new PutObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME!,
    Key: objectKey,
    Body: params.body,
    ContentType: params.contentType,
    CacheControl: "public, max-age=31536000, immutable",
  });

  await getB2Client().send(command);
  return { objectKey };
}

export async function uploadWorkoutPhotoDirect(params: {
  userId: string;
  dateISO: string;
  contentType: string;
  body: Buffer;
}) {
  return uploadMediaAssetDirect({
    userId: params.userId,
    dateISO: params.dateISO,
    folder: "workouts",
    tag: "proof",
    contentType: params.contentType,
    body: params.body,
  });
}

export async function createWorkoutPhotoUploadUrl(params: {
  userId: string;
  dateISO: string;
  contentType: string;
}) {
  const ext = extensionFromMime(params.contentType);
  const objectKey = `workouts/${params.userId}/${params.dateISO}/proof.${ext}`;

  const command = new PutObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME!,
    Key: objectKey,
    ContentType: params.contentType,
  });

  const uploadUrl = await getSignedUrl(getB2Client(), command, { expiresIn: 120 });
  return { uploadUrl, objectKey };
}

export async function createWorkoutPhotoReadUrl(objectKey: string) {
  const command = new GetObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME!,
    Key: objectKey,
  });
  // 1-hour expiry allows smooth browser image caching across date/tab switches
  return getSignedUrl(getB2Client(), command, { expiresIn: 3600 });
}
