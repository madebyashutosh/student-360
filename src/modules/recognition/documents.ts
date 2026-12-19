import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { storage, validateFile, type UploadFile } from "@/lib/storage";
import { recordAudit } from "@/modules/audit/record";
import { displayFileName, matchesSignature } from "@/modules/events";
import { personMap, personOf } from "@/modules/mentoring";
import { auditActor, authorizeForStudent, canWriteFor, moduleActions } from "./scope";
import { BUCKET, MAX_DOCUMENTS_PER_RECORD, type DocumentView } from "./shared";

export type { UploadFile };

const EXTENSIONS: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

type DocRow = Awaited<ReturnType<typeof prisma.recognitionDocument.findMany>>[number];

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
    href: `/api/v1/recognition-documents/${r.id}`,
  }));
}

/** Documents of one recognition, oldest first. Callers must already have authorized the read. */
export async function listDocuments(recognitionId: string): Promise<DocumentView[]> {
  return toViews(await prisma.recognitionDocument.findMany({ where: { recognitionId }, orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] }));
}

/** Active-document counts for many records, for list views. */
export async function activeDocumentCounts(ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await prisma.recognitionDocument.groupBy({ by: ["recognitionId"], where: { recognitionId: { in: ids }, removedAt: null }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.recognitionId, r._count._all]));
}

export async function removeStoredObjects(keys: string[]): Promise<void> {
  await Promise.all(keys.map((key) => storage.delete(BUCKET, key).catch(() => undefined)));
}

async function loadRecognition(id: string) {
  const row = await prisma.studentRecognition.findUnique({ where: { id }, select: { id: true, studentId: true, title: true, status: true } });
  if (!row) throw AppError.notFound("Recognition not found");
  return row;
}

/** Writing documents needs the module's EDIT action and a write grant over the student. */
async function authorizeWrite(actor: Actor, studentId: string) {
  const { scoped, resource } = await authorizeForStudent(actor, "EDIT", "recognition:write", studentId);
  if (!canWriteFor(scoped, resource, await moduleActions(actor))) throw AppError.forbidden();
}

export async function uploadDocument(actor: Actor, recognitionId: string, file: UploadFile): Promise<DocumentView> {
  const record = await loadRecognition(recognitionId);
  await authorizeWrite(actor, record.studentId);
  validateFile({ contentType: file.contentType, size: file.bytes.byteLength });
  if (!matchesSignature(file.contentType, file.bytes)) throw AppError.validation("The file content does not match its type");
  if ((await prisma.recognitionDocument.count({ where: { recognitionId, removedAt: null } })) >= MAX_DOCUMENTS_PER_RECORD) {
    throw AppError.validation(`A recognition can have at most ${MAX_DOCUMENTS_PER_RECORD} documents`);
  }

  const id = randomUUID();
  const storageKey = `recognition/${record.studentId}/${recognitionId}/${id}.${EXTENSIONS[file.contentType]}`;
  await storage.upload({ bucket: BUCKET, path: storageKey, body: file.bytes, contentType: file.contentType });
  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.recognitionDocument.create({
        data: { id, recognitionId, studentId: record.studentId, fileName: displayFileName(file.fileName), contentType: file.contentType, size: file.bytes.byteLength, storageKey, uploadedById: actor.userId },
      });
      await tx.studentRecognition.update({ where: { id: recognitionId }, data: { updatedById: actor.userId } });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "RECOGNITION_DOCUMENT_UPLOADED",
        targetType: "RECOGNITION",
        targetId: recognitionId,
        targetLabel: record.title,
        summary: "Recognition document uploaded",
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
  const doc = await prisma.recognitionDocument.findUnique({ where: { id }, include: { recognition: { select: { title: true, status: true } } } });
  if (!doc) throw AppError.notFound("Document not found");
  return doc;
}

/** Retires a document. The stored object and its row are kept so earlier evidence remains part of the history. */
export async function removeDocument(actor: Actor, id: string): Promise<void> {
  const doc = await loadDocument(id);
  if (doc.removedAt) return;
  await authorizeWrite(actor, doc.studentId);
  await prisma.$transaction(async (tx) => {
    await tx.recognitionDocument.update({ where: { id }, data: { removedAt: new Date(), removedById: actor.userId } });
    await tx.studentRecognition.update({ where: { id: doc.recognitionId }, data: { updatedById: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "RECOGNITION_DOCUMENT_REMOVED",
      targetType: "RECOGNITION",
      targetId: doc.recognitionId,
      targetLabel: doc.recognition.title,
      summary: "Recognition document removed",
      changes: { documentId: id, studentId: doc.studentId },
    });
  });
}

/**
 * Authorizes the read and returns a short-lived signed URL. Every request is checked; the URL is never stored. The same
 * rules as the record apply: read grant over the student; withdrawn records and retired documents stay hidden from the student.
 */
export async function getDocumentUrl(actor: Actor, id: string): Promise<string> {
  const doc = await loadDocument(id);
  const { scoped, resource } = await authorizeForStudent(actor, "VIEW", "recognition:read", doc.studentId);
  if (!can(scoped, "recognition:read", resource)) throw AppError.forbidden();
  if ((doc.recognition.status === "WITHDRAWN" || doc.removedAt) && !can(scoped, "recognition:write", resource)) throw AppError.notFound("Document not found");
  if (doc.studentId !== actor.userId) {
    await recordAudit(prisma, {
      actor: auditActor(actor),
      action: "RECOGNITION_DOCUMENT_VIEWED",
      targetType: "RECOGNITION",
      targetId: doc.recognitionId,
      summary: "Recognition document viewed",
      changes: { documentId: doc.id, studentId: doc.studentId },
    });
  }
  return storage.getSignedUrl(BUCKET, doc.storageKey);
}
