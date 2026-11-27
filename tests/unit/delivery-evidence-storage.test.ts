import { describe, expect, test } from "bun:test";
import { AppError } from "../../lib/errors";
import { readS3EvidenceStorageConfig } from "../../services/delivery-evidence-storage";

const credentials = {
  DELIVERY_EVIDENCE_S3_BUCKET: "resqgrid-evidence",
  DELIVERY_EVIDENCE_S3_ACCESS_KEY_ID: "storage-key",
  DELIVERY_EVIDENCE_S3_SECRET_ACCESS_KEY: "storage-secret",
};

describe("delivery evidence S3 configuration", () => {
  test("accepts Neon endpoints and derives their AWS region", () => {
    expect(
      readS3EvidenceStorageConfig({
        ...credentials,
        DELIVERY_EVIDENCE_S3_ENDPOINT:
          "https://br-wispy-cake-bis3scrt.storage.c-1.ap-southeast-1.aws.neon.tech",
      }),
    ).toEqual({
      endpoint:
        "https://br-wispy-cake-bis3scrt.storage.c-1.ap-southeast-1.aws.neon.tech",
      bucket: "resqgrid-evidence",
      accessKeyId: "storage-key",
      secretAccessKey: "storage-secret",
      region: "ap-southeast-1",
    });
  });

  test("keeps Cloudflare R2 support with its auto region", () => {
    expect(
      readS3EvidenceStorageConfig({
        ...credentials,
        DELIVERY_EVIDENCE_S3_ENDPOINT:
          "https://account-id.r2.cloudflarestorage.com",
      }).region,
    ).toBe("auto");
  });

  test("rejects insecure, unknown, and path-based endpoints", () => {
    for (const endpoint of [
      "http://br-wispy-cake-bis3scrt.storage.c-1.ap-southeast-1.aws.neon.tech",
      "https://storage.example.com",
      "https://br-wispy-cake-bis3scrt.storage.c-1.ap-southeast-1.aws.neon.tech/path",
    ]) {
      expect(() =>
        readS3EvidenceStorageConfig({
          ...credentials,
          DELIVERY_EVIDENCE_S3_ENDPOINT: endpoint,
        }),
      ).toThrow(AppError);
    }
  });
});
