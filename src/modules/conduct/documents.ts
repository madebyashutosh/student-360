import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { storage, validateFile, type UploadFile } from "@/lib/storage";
import { recordAudit } from "@/modules/audit/record";
import { displayFileName, matchesSignature } from "@/modules/events";
import { personMap, personOf } from "@/modules/mentoring";
import { auditActor, authorizeCase, authorizeStudent } from "./scope";
import { BUCKET, MAX_EVIDENCE_PER_CASE, isDecidedStatus, type DocumentView } from "./shared";

export type { UploadFile };

const EXTENSIONS: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

type DocRow = Prisma.ConductDocumentGetPayload<object>;

export async function toDocumentViews(rows: DocRow[]): Promise<DocumentView[]> {
  const people = await personMap(rows.flatMap((r) => [r.uploadedById, r.removedById]));
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    responseId: r.responseId,
    fileName: r.fileName,
    contentType: r.contentType,
    size: r.size,
    uploadedAt: r.uploadedAt,
    uploadedBy: personOf(people, r.uploadedById),
    sharedWithStudent: r.sharedWithStudent,
    removedAt: r.removedAt,
    removedBy: personOf(people, r.removedById),
    href: `/api/v1/conduct-documents/${r.id}`,
  }));
}

/** Documents of one case, oldest first. A reporter-level viewer gets only the evidence they uploaded themselves. */
export async function listDocuments(caseId: string, reporterOnlyId?: string): Promise<DocumentView[]> {
  const rows = await prisma.conductDocument.findMany({
    where: { caseId, ...(reporterOnlyId ? { uploadedById: reporterOnlyId, kind: "EVIDENCE" as const, removedAt: null } : {}) },
    orderBy: [{ uploadedAt: "asc" }, { id: "asc" }],
  });
  return toDocumentViews(rows);
}

export async function removeStoredObjects(keys: string[]): Promise<void> {
  await Promise.all(keys.map((key) => storage.delete(BUCKET, key).catch(() => undefined)));
}

export interface StoredFile {
  id: string;
  storageKey: string;
  fileName: string;
  contentType: string;
  size: number;
}

/** Validates type, size and signature, then writes the object. Callers must have authorized first; keys are generated here, never from file names. */
export async function storeFile(studentId: string, caseId: string, file: UploadFile): Promise<StoredFile> {
  validateFile({ contentType: file.contentType, size: file.bytes.byteLength });
  if (!matchesSignature(file.contentType, file.bytes)) throw AppError.validation("The file content does not match its type");
  const id = randomUUID();
  const storageKey = `conduct/${studentId}/${caseId}/${id}.${EXTENSIONS[file.contentType]}`;
  await storage.upload({ bucket: BUCKET, path: storageKey, body: file.bytes, contentType: file.contentType });
  return { id, storageKey, fileName: displayFileName(file.fileName), contentType: file.contentType, size: file.bytes.byteLength };
}

/** Adds staff evidence, or a decision / warning document once a finding is recorded. */
export async function uploadDocument(actor: Actor, caseId: string, file: UploadFile, kind: "EVIDENCE" | "DECISION_DOCUMENT" = "EVIDENCE"): Promise<DocumentView> {
  const key = await prisma.conductCase.findUnique({ where: { id: caseId }, select: { id: true, caseNumber: true, status: true, studentId: true, reportedById: true, reviewerId: true } });
  if (!key) throw AppError.notFound("Case not found");
  const access = await authorizeCase(actor, key);
  if (key.status === "CLOSED") throw AppError.conflict("This case is closed and can no longer be changed.");
  if (kind === "EVIDENCE" ? !access.permissions.uploadEvidence : !access.permissions.decide || !isDecidedStatus(key.status)) throw AppError.forbidden();
  if (kind === "EVIDENCE" && (await prisma.conductDocument.count({ where: { caseId, kind: "EVIDENCE", removedAt: null } })) >= MAX_EVIDENCE_PER_CASE) {
    throw AppError.validation(`A case can have at most ${MAX_EVIDENCE_PER_CASE} evidence files`);
  }
  const communicated = kind === "DECISION_DOCUMENT" ? !!(await prisma.conductDecision.findFirst({ where: { caseId }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }], select: { communicatedAt: true } }))?.communicatedAt : false;

  const stored = await storeFile(key.studentId, caseId, file);
  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.conductDocument.create({
        data: { id: stored.id, caseId, kind, studentId: key.studentId, fileName: stored.fileName, contentType: stored.contentType, size: stored.size, storageKey: stored.storageKey, uploadedById: actor.userId, sharedWithStudent: communicated },
      });
      await tx.conductEvent.create({ data: { caseId, action: "DOCUMENT_ADDED", details: { document: stored.fileName, kind }, actorId: actor.userId } });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "CONDUCT_DOCUMENT_UPLOADED",
        targetType: "CONDUCT",
        targetId: caseId,
        targetLabel: key.caseNumber,
        summary: "Conduct document uploaded",
        changes: { documentId: stored.id, studentId: key.studentId, kind, contentType: stored.contentType, size: stored.size },
      });
      return created;
    });
    return (await toDocumentViews([row]))[0];
  } catch (err) {
    await removeStoredObjects([stored.storageKey]);
    throw err;
  }
}

/** Retires a staff document. Student response attachments are part of the record and cannot be removed. */
export async function removeDocument(actor: Actor, id: string): Promise<void> {
  const doc = await prisma.conductDocument.findUnique({ where: { id }, include: { case: { select: { id: true, caseNumber: true, status: true, studentId: true, reportedById: true, reviewerId: true } } } });
  if (!doc) throw AppError.notFound("Document not found");
  const access = await authorizeCase(actor, doc.case);
  if (doc.kind === "RESPONSE_ATTACHMENT") throw AppError.forbidden("A student's response cannot be altered");
  const allowed = doc.kind === "EVIDENCE" ? access.permissions.uploadEvidence && (access.level === "FULL" || doc.uploadedById === actor.userId) : access.permissions.decide;
  if (!allowed) throw AppError.forbidden();
  if (doc.removedAt) return;
  await prisma.$transaction(async (tx) => {
    await tx.conductDocument.update({ where: { id }, data: { removedAt: new Date(), removedById: actor.userId } });
    await tx.conductEvent.create({ data: { caseId: doc.caseId, action: "DOCUMENT_REMOVED", details: { document: doc.fileName, kind: doc.kind }, actorId: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "CONDUCT_DOCUMENT_REMOVED", targetType: "CONDUCT", targetId: doc.caseId, targetLabel: doc.case.caseNumber, summary: "Conduct document removed", changes: { documentId: id, studentId: doc.studentId } });
  });
}

/**
 * Authorizes the read, audits it, and returns a short-lived signed URL (never stored or shared).
 * - Students: only their own response attachments and staff documents explicitly shared with them; anything else is 404,
 *   so a student cannot tell whether a restricted document exists.
 * - Staff: full access to the case (reporters only their own evidence). Retired documents are visible to full viewers only.
 */
export async function getDocumentUrl(actor: Actor, id: string): Promise<string> {
  const doc = await prisma.conductDocument.findUnique({ where: { id }, include: { case: { select: { id: true, caseNumber: true, status: true, studentId: true, reportedById: true, reviewerId: true } } } });
  if (!doc) throw AppError.notFound("Document not found");

  if (actor.roles.every((r) => r === "STUDENT")) {
    await authorizeStudent(actor).catch(() => {
      throw AppError.notFound("Document not found");
    });
    const own = doc.studentId === actor.userId && !doc.removedAt && (doc.kind === "RESPONSE_ATTACHMENT" || doc.sharedWithStudent);
    if (!own) throw AppError.notFound("Document not found");
  } else {
    const access = await authorizeCase(actor, doc.case);
    if (access.level !== "FULL" && (doc.kind !== "EVIDENCE" || doc.uploadedById !== actor.userId || doc.removedAt)) throw AppError.forbidden();
  }
  await recordAudit(prisma, {
    actor: auditActor(actor),
    action: "CONDUCT_DOCUMENT_VIEWED",
    targetType: "CONDUCT",
    targetId: doc.caseId,
    targetLabel: doc.case.caseNumber,
    summary: "Conduct document viewed",
    changes: { documentId: doc.id, studentId: doc.studentId, kind: doc.kind },
  });
  return storage.getSignedUrl(BUCKET, doc.storageKey);
}
