import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

function getS3Client() {
  return new S3Client({
    endpoint: process.env.B2_ENDPOINT,
    region: process.env.B2_REGION || "us-east-005",
    credentials: {
      accessKeyId: process.env.B2_KEY_ID || "",
      secretAccessKey: process.env.B2_APP_KEY || "",
    },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED" as any,
    responseChecksumValidation: "WHEN_REQUIRED" as any,
  });
}

export class ObjectStorageService {
  constructor() {}

  async getObjectEntityUploadURL(fileName?: string): Promise<{ uploadURL: string; objectPath: string }> {
    const bucket = process.env.B2_BUCKET;
    if (!bucket) throw new Error("B2_BUCKET not set");
    const extMatch = String(fileName || "").match(/\.[a-zA-Z0-9]{1,8}$/);
    const ext = extMatch ? extMatch[0].toLowerCase() : "";
    const key = `uploads/${randomUUID()}${ext}`;
    const uploadURL = await getSignedUrl(
      getS3Client(),
      new PutObjectCommand({ Bucket: bucket, Key: key }),
      { expiresIn: 3600 }
    );
    return { uploadURL, objectPath: `/objects/${key}` };
  }

  async getObjectEntityDownloadURL(objectPath: string): Promise<string> {
    const bucket = process.env.B2_BUCKET;
    if (!bucket) throw new Error("B2_BUCKET not set");
    const key = objectPath.replace(/^\/objects\//, "").replace(/^\/+/, "");
    return getSignedUrl(
      getS3Client(),
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      { expiresIn: 3600 }
    );
  }

  normalizeObjectEntityPath(rawPath: string): string {
    return rawPath;
  }
}
