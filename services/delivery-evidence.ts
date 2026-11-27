import "server-only";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  realpath,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { AppError } from "@/lib/errors";
import { getEnv } from "@/lib/env";
import { assertRole } from "@/lib/policy";
import { prisma } from "@/lib/prisma";
import { inventoryId } from "@/validators/inventory";
import { assertDestination, canVerify } from "./delivery-transactions";
import { audit, lockedWrite } from "./locked-write";
import type { Actor } from "./users";

const maxFileSize = 5 * 1024 * 1024;
const maxRequestSize = maxFileSize + 32 * 1024;
const allowed = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
const run = promisify(execFile);
const evidenceInfo = {
  id: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
  createdAt: true,
} as const;

async function evidenceDirectory() {
  const configured = process.env.DELIVERY_EVIDENCE_DIR;
  if (process.env.NODE_ENV === "production" && !configured) {
    throw new AppError(
      503,
      "STORAGE_UNAVAILABLE",
      "Evidence storage is not configured.",
    );
  }
  const directory = resolve(/*turbopackIgnore: true*/
    configured ??
      join(
        process.env.XDG_DATA_HOME ??
          process.env.LOCALAPPDATA ??
          join(homedir(), ".local", "share"),
        "resqgrid",
        "delivery-evidence",
      ),
  );
  const workspace = await realpath(process.cwd());
  const inWorkspace = (path: string) =>
    path === workspace || path.startsWith(workspace + sep);
  if (inWorkspace(directory))
    throw new AppError(
      503,
      "STORAGE_UNAVAILABLE",
      "Evidence storage must be outside the application directory.",
    );
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const canonical = await realpath(/*turbopackIgnore: true*/ directory);
  if (
    inWorkspace(canonical) ||
    (process.platform !== "win32" &&
      ((await stat(canonical)).mode & 0o077) !== 0)
  ) {
    throw new AppError(
      503,
      "STORAGE_UNAVAILABLE",
      "Evidence storage must use a private directory.",
    );
  }
  return canonical;
}

async function uploadForm(request: Request) {
  if (request.headers.get("origin") !== new URL(getEnv().NEXTAUTH_URL).origin) {
    throw new AppError(
      403,
      "INVALID_ORIGIN",
      "Request origin is not permitted.",
    );
  }
  const contentType = request.headers.get("content-type");
  if (
    !contentType?.toLowerCase().startsWith("multipart/form-data;") ||
    !request.body
  ) {
    throw new AppError(
      422,
      "INVALID_CONTENT_TYPE",
      "Send a multipart form with one photo.",
    );
  }
  if (Number(request.headers.get("content-length")) > maxRequestSize) {
    throw new AppError(413, "FILE_TOO_LARGE", "Photos can be up to 5 MiB.");
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxRequestSize) {
        await reader.cancel();
        throw new AppError(413, "FILE_TOO_LARGE", "Photos can be up to 5 MiB.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return await new Response(Buffer.concat(chunks), {
      headers: { "content-type": contentType },
    }).formData();
  } catch {
    throw new AppError(
      422,
      "INVALID_MULTIPART",
      "The multipart upload is malformed.",
    );
  }
}

async function normalizePhoto(file: File, quarantinePath: string) {
  const format = Object.hasOwn(allowed, file.type)
    ? allowed[file.type as keyof typeof allowed]
    : null;
  if (!format || file.size === 0)
    throw new AppError(
      422,
      "INVALID_PHOTO",
      "Upload a JPEG, PNG, or WebP photo.",
    );
  if (file.size > maxFileSize)
    throw new AppError(413, "FILE_TOO_LARGE", "Photos can be up to 5 MiB.");
  const source = Buffer.from(await file.arrayBuffer());
  await writeFile(quarantinePath, source, { flag: "wx", mode: 0o600 });
  try {
    const scanner = process.env.DELIVERY_EVIDENCE_SCANNER;
    if (scanner) {
      if (!isAbsolute(scanner))
        throw new AppError(
          503,
          "SCANNER_UNAVAILABLE",
          "Evidence scanner is not configured correctly.",
        );
      try {
        await run(scanner, ["--no-summary", quarantinePath], {
          timeout: 10_000,
          maxBuffer: 4096,
        });
      } catch {
        throw new AppError(
          422,
          "EVIDENCE_SCAN_FAILED",
          "The photo did not pass evidence screening.",
        );
      }
    }
    try {
      const image = sharp(source, {
        limitInputPixels: 24_000_000,
        failOn: "warning",
      });
      const metadata = await image.metadata();
      if (metadata.format !== format || (metadata.pages ?? 1) > 1)
        throw new Error("Invalid photo format");
      const normalized = await image
        .autoOrient()
        .resize({
          width: 2048,
          height: 2048,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality: 85 })
        .toBuffer();
      if (normalized.length > maxFileSize)
        throw new Error("Photo exceeds normalized bound");
      return normalized;
    } catch {
      throw new AppError(
        422,
        "INVALID_PHOTO",
        "The file must be a valid single JPEG, PNG, or WebP photo.",
      );
    }
  } finally {
    await unlink(quarantinePath);
  }
}

export async function uploadEvidence(actor: Actor, request: Request) {
  assertRole(actor.role, "GROUND_OFFICER");
  const form = await uploadForm(request);
  const dispatchId = inventoryId.parse(form.get("dispatchId"));
  const file = form.get("file");
  if (!(file instanceof File) || form.getAll("file").length !== 1) {
    throw new AppError(422, "PHOTO_REQUIRED", "Attach one photo per upload.");
  }
  const dispatch = await prisma.dispatch.findUniqueOrThrow({
    where: { id: dispatchId },
  });
  await assertDestination(prisma, actor, dispatch.destinationAreaId);
  if (!canVerify(dispatch.status))
    throw new AppError(
      409,
      "DISPATCH_INELIGIBLE",
      "This delivery cannot receive evidence.",
    );
  const directory = await evidenceDirectory();
  const fileKey = randomUUID();
  const photo = await normalizePhoto(
    file,
    join(directory, `${fileKey}.quarantine`),
  );
  const path = join(directory, fileKey);
  const sanitizedName = file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 80);
  await writeFile(path, photo, { flag: "wx", mode: 0o600 });
  try {
    return await lockedWrite(actor, "GROUND_OFFICER", async (tx) => {
      const current = await tx.dispatch.findUniqueOrThrow({
        where: { id: dispatchId },
      });
      await assertDestination(tx, actor, current.destinationAreaId);
      if (!canVerify(current.status))
        throw new AppError(
          409,
          "DISPATCH_INELIGIBLE",
          "This delivery cannot receive evidence.",
        );
      const evidence = await tx.deliveryEvidence.create({
        data: {
          dispatchId,
          fileKey,
          verificationId: null,
          fileName: `${sanitizedName || "delivery-photo"}.jpg`,
          mimeType: "image/jpeg",
          fileSize: photo.length,
          uploadedById: actor.id,
        },
        select: evidenceInfo,
      });
      await audit(
        tx,
        actor,
        "DELIVERY_EVIDENCE_UPLOADED",
        "DeliveryEvidence",
        evidence.id,
        { dispatchId, fileSize: photo.length },
      );
      return evidence;
    });
  } catch (error) {
    // A check after an ambiguous commit protects a file with committed metadata.
    const existing = await prisma.deliveryEvidence
      .findUnique({ where: { fileKey }, select: { id: true } })
      .catch(() => undefined);
    if (existing === null) await unlink(path).catch(() => {});
    throw error;
  }
}

export async function downloadEvidence(actor: Actor, rawId: string) {
  const id = inventoryId.parse(rawId);
  const evidence = await prisma.deliveryEvidence.findUniqueOrThrow({
    where: { id },
    include: {
      dispatch: { select: { destinationAreaId: true } },
    },
  });
  await assertDestination(prisma, actor, evidence.dispatch.destinationAreaId);
  if (!evidence.verificationId || !/^[\da-f-]{36}$/.test(evidence.fileKey)) {
    throw new AppError(
      404,
      "NOT_FOUND",
      "Delivery evidence is not attached to a verification.",
    );
  }
  const path = join(await evidenceDirectory(), evidence.fileKey);
  const body = await readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT")
      throw new AppError(404, "NOT_FOUND", "Delivery evidence file not found.");
    throw error;
  });
  await audit(
    prisma,
    actor,
    "DELIVERY_EVIDENCE_DOWNLOADED",
    "DeliveryEvidence",
    id,
    { dispatchId: evidence.dispatchId },
  );
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Disposition": `attachment; filename="${evidence.fileName.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
