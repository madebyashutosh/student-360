import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { storage, validateFile } from "@/lib/storage";
import { recordAudit } from "@/modules/audit/record";
import { displayFileName, matchesSignature } from "@/modules/events";
import { personMap, personOf } from "@/modules/mentoring";
import { auditActor, authorizeForStudent, canSeeConfidential, canVerifyFor, canWriteFor, moduleActions } from "./scope";
import { BUCKET, MAX_DOCUMENTS_PER_RECORD, type DocumentView } from "./shared";

const EXTENSIONS: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

export interface UploadFile {
  bytes: Buffer;
  contentType: string;
  fileName: string;
}

type DocRow = Awaited<ReturnType<typeof prisma.placementDocument.findMany>>[number];

async function toViews(rows: DocRow[]): Promise<DocumentView[]> {
  const people = await personMap(rows.flatMap((r) => [r.uploadedById, r.removedById]));
  return rows.map((r) => ({
    id: r.id,
    fileName: r.fileName,
    contentType: r.contentType,
    size: r.size,
    uploadedAt: r.uploadedAt,
    uploadedBy: personOf(people, r.uploadedById),
    removedAt: r.removedAt,
    removedBy: personOf(people, r.removedById),
    href: `/api/v1/placement-documents/${r.id}`,
  }));
}

/** Documents of one record, oldest first. Callers must already have checked `placement:confidential`. */
export async function listDocuments(placementId: string): Promise<DocumentView[]> {
  return toViews(await prisma.placementDocument.findMany({ where: { placementId }, orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] }));
}

/** Active-document counts for many records, for list views. */
export async function activeDocumentCounts(ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await prisma.placementDocument.groupBy({ by: ["placementId"], where: { placementId: { in: ids }, removedAt: null }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.placementId, r._count._all]));
}

export async function removeStoredObjects(keys: string[]): Promise<void> {
  await Promise.all(keys.map((key) => storage.delete(BUCKET, key).catch(() => undefined)));
}

async function loadRecord(placementId: string) {
  const row = await prisma.placementRecord.findUnique({
    where: { id: placementId },
    select: { id: true, studentId: true, companyName: true, verificationStatus: true },
  });
  if (!row) throw AppError.notFound("Placement record not found");
  return row;
}

/** Writing documents needs the module's EDIT action, a write grant over the student and the confidential grant. */
async function authorizeWrite(actor: Actor, studentId: string) {
  const { scoped, resource } = await authorizeForStudent(actor, "EDIT", "placement:write", studentId);
  const actions = await moduleActions(actor);
  if (!canWriteFor(scoped, resource, actions) || !canSeeConfidential(scoped, resource)) throw AppError.forbidden();
  return { scoped, resource, verifier: canVerifyFor(scoped, resource, actions) };
}

export async function uploadDocument(actor: Actor, placementId: string, file: UploadFile): Promise<DocumentView> {
  const record = await loadRecord(placementId);
  const { verifier } = await authorizeWrite(actor, record.studentId);
  validateFile({ contentType: file.contentType, size: file.bytes.byteLength });
  if (!matchesSignature(file.contentType, file.bytes)) throw AppError.validation("The file content does not match its type");
  if ((await prisma.placementDocument.count({ where: { placementId, removedAt: null } })) >= MAX_DOCUMENTS_PER_RECORD) {
    throw AppError.validation(`A record can have at most ${MAX_DOCUMENTS_PER_RECORD} documents`);
  }

  const id = randomUUID();
  const storageKey = `placements/${record.studentId}/${placementId}/${id}.${EXTENSIONS[file.contentType]}`;
  await storage.upload({ bucket: BUCKET, path: storageKey, body: file.bytes, contentType: file.contentType });
  const reopen = !verifier && record.verificationStatus !== "PENDING";

  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.placementDocument.create({
        data: { id, placementId, studentId: record.studentId, fileName: displayFileName(file.fileName), contentType: file.contentType, size: file.bytes.byteLength, storageKey, uploadedById: actor.userId },
      });
      if (reopen) await tx.placementRecord.update({ where: { id: placementId }, data: { verificationStatus: "PENDING", updatedById: actor.userId } });
      await tx.placementRecordEvent.create({
        data: { placementId, action: "DOCUMENT_ADDED", fromStatus: record.verificationStatus, toStatus: reopen ? "PENDING" : record.verificationStatus, changes: { document: { from: null, to: created.fileName } }, actorId: actor.userId },
      });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "PLACEMENT_DOCUMENT_UPLOADED",
        targetType: "PLACEMENTS",
        targetId: placementId,
        targetLabel: record.companyName,
        summary: "Placement document uploaded",
        changes: { documentId: id, studentId: record.studentId, contentType: file.contentType, size: file.bytes.byteLength },
      });
      return created;
    });
    return (await toViews([row]))[0];
  } catch (err) {
    await removeStoredObjects([storageKey]);
    throw err;
  }
}

async function loadDocument(id: string) {
  const doc = await prisma.placementDocument.findUnique({ where: { id }, include: { placement: { select: { companyName: true, verificationStatus: true } } } });
  if (!doc) throw AppError.notFound("Document not found");
  return doc;
}

/** Retires a document. The stored object and its row are kept so earlier evidence remains part of the history. */
export async function removeDocument(actor: Actor, id: string): Promise<void> {
  const doc = await loadDocument(id);
  if (doc.removedAt) return;
  const { verifier } = await authorizeWrite(actor, doc.studentId);
  const reopen = !verifier && doc.placement.verificationStatus !== "PENDING";
  await prisma.$transaction(async (tx) => {
    await tx.placementDocument.update({ where: { id }, data: { removedAt: new Date(), removedById: actor.userId } });
    if (reopen) await tx.placementRecord.update({ where: { id: doc.placementId }, data: { verificationStatus: "PENDING", updatedById: actor.userId } });
    await tx.placementRecordEvent.create({
      data: { placementId: doc.placementId, action: "DOCUMENT_REMOVED", fromStatus: doc.placement.verificationStatus, toStatus: reopen ? "PENDING" : doc.placement.verificationStatus, changes: { document: { from: doc.fileName, to: null } }, actorId: actor.userId },
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "PLACEMENT_DOCUMENT_REMOVED",
      targetType: "PLACEMENTS",
      targetId: doc.placementId,
      targetLabel: doc.placement.companyName,
      summary: "Placement document removed",
      changes: { documentId: id, studentId: doc.studentId },
    });
  });
}

/**
 * Authorizes the read and returns a short-lived signed URL. Every request is checked; the URL itself is never stored
 * or shared. Offer documents need `placement:confidential` over the student, so HoD / Dean cannot open them.
 */
export async function getDocumentUrl(actor: Actor, id: string): Promise<string> {
  const doc = await loadDocument(id);
  const { scoped, resource } = await authorizeForStudent(actor, "VIEW", "placement:read", doc.studentId);
  if (!canSeeConfidential(scoped, resource)) throw AppError.forbidden();
  if (doc.studentId !== actor.userId) {
    await recordAudit(prisma, {
      actor: auditActor(actor),
      action: "PLACEMENT_DOCUMENT_VIEWED",
      targetType: "PLACEMENTS",
      targetId: doc.placementId,
      summary: "Placement document viewed",
      changes: { documentId: doc.id, studentId: doc.studentId },
    });
  }
  return storage.getSignedUrl(BUCKET, doc.storageKey);
}
