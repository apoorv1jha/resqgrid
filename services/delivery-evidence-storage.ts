import { AppError } from "@/lib/errors";

type EvidenceS3Configuration = {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
};

type EvidenceS3Environment = {
  DELIVERY_EVIDENCE_S3_ENDPOINT?: string;
  DELIVERY_EVIDENCE_S3_BUCKET?: string;
  DELIVERY_EVIDENCE_S3_ACCESS_KEY_ID?: string;
  DELIVERY_EVIDENCE_S3_SECRET_ACCESS_KEY?: string;
};

export function readS3EvidenceStorageConfig(
  env: EvidenceS3Environment = {
    DELIVERY_EVIDENCE_S3_ENDPOINT: process.env.DELIVERY_EVIDENCE_S3_ENDPOINT,
    DELIVERY_EVIDENCE_S3_BUCKET: process.env.DELIVERY_EVIDENCE_S3_BUCKET,
    DELIVERY_EVIDENCE_S3_ACCESS_KEY_ID:
      process.env.DELIVERY_EVIDENCE_S3_ACCESS_KEY_ID,
    DELIVERY_EVIDENCE_S3_SECRET_ACCESS_KEY:
      process.env.DELIVERY_EVIDENCE_S3_SECRET_ACCESS_KEY,
  },
): EvidenceS3Configuration {
  const endpoint = env.DELIVERY_EVIDENCE_S3_ENDPOINT;
  const bucket = env.DELIVERY_EVIDENCE_S3_BUCKET;
  const accessKeyId = env.DELIVERY_EVIDENCE_S3_ACCESS_KEY_ID;
  const secretAccessKey = env.DELIVERY_EVIDENCE_S3_SECRET_ACCESS_KEY;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new AppError(
      503,
      "STORAGE_UNAVAILABLE",
      "S3 evidence storage requires an endpoint, bucket, and access credentials.",
    );
  }

  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(endpoint);
  } catch {
    throw new AppError(
      503,
      "STORAGE_UNAVAILABLE",
      "S3 evidence storage endpoint is invalid.",
    );
  }

  const hostname = parsedEndpoint.hostname.toLowerCase();
  const neonRegion = /^br-[a-z0-9-]+\.storage\.c-\d+\.([a-z0-9-]+)\.aws\.neon\.tech$/.exec(
    hostname,
  )?.[1];
  const isR2 = /^[a-z0-9-]+\.r2\.cloudflarestorage\.com$/.test(hostname);
  if (
    parsedEndpoint.protocol !== "https:" ||
    (!isR2 && !neonRegion) ||
    parsedEndpoint.username ||
    parsedEndpoint.password ||
    parsedEndpoint.port ||
    parsedEndpoint.pathname !== "/" ||
    parsedEndpoint.search ||
    parsedEndpoint.hash
  ) {
    throw new AppError(
      503,
      "STORAGE_UNAVAILABLE",
      "S3 evidence storage must use a supported HTTPS Neon or Cloudflare R2 endpoint.",
    );
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new AppError(
      503,
      "STORAGE_UNAVAILABLE",
      "S3 evidence storage bucket name is invalid.",
    );
  }

  return {
    endpoint: parsedEndpoint.origin,
    bucket,
    accessKeyId,
    secretAccessKey,
    region: neonRegion ?? "auto",
  };
}
