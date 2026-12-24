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

export async function uploadWorkoutPhotoDirect(params: {
  userId: string;
  dateISO: string;
  contentType: string;
  body: Buffer;
}) {
  const ext =
    params.contentType === "image/png"
      ? "png"
      : params.contentType === "image/webp"
      ? "webp"
      : "jpg";
  const objectKey = `workouts/${params.userId}/${params.dateISO}/proof-${Date.now()}.${ext}`;

  const command = new PutObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME!,
    Key: objectKey,
    Body: params.body,
    ContentType: params.contentType,
  });

  await getB2Client().send(command);
  return { objectKey };
}

export async function createWorkoutPhotoUploadUrl(params: {
  userId: string;
  dateISO: string;
  contentType: string;
}) {
  const ext = params.contentType === "image/png" ? "png" : params.contentType === "image/webp" ? "webp" : "jpg";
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
  return getSignedUrl(getB2Client(), command, { expiresIn: 900 });
}
