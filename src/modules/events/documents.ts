import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { EventDocumentKind, VerificationStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { storage, validateFile, type StorageBucket } from "@/lib/storage";
import { authorizeModule } from "@/modules/access";
import { personMap, personOf } from "@/modules/mentoring";
import { recordAudit } from "@/modules/audit/record";
import { achievementVisibility, auditActor, authorizeForStudent, authorizeManageEvents, moduleActions, withEventsScope } from "./scope";
import { MAX_DOCUMENTS_PER_RECORD, MODULE, type DocumentView } from "./shared";

export type DocumentTarget = { type: "EVENT" | "PARTICIPATION" | "ACHIEVEMENT"; id: string };

const EXTENSIONS: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

/** The declared type is client-controlled, so the file's own signature must agree with it. */
export function matchesSignature(contentType: string, bytes: Uint8Array): boolean {
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  switch (contentType) {
    case "application/pdf":
      return starts([0x25, 0x50, 0x44, 0x46]);
    case "image/jpeg":
      return starts([0xff, 0xd8, 0xff]);
    case "image/png":
      return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    default:
      return false;
  }
}

/** The name is for display only: no path, control characters or markup, and never used as a storage key. */
export function displayFileName(raw: string): string {
  const cleaned = raw.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f<>"]/g, "").trim();
  return (cleaned || "document").slice(0, 120);
}

const bucketOf = (doc: { eventId: string | null }): StorageBucket => (doc.eventId ? "institutional-documents" : "achievement-certificates");

type DocRow = Prisma.EventDocumentGetPayload<object>;

export async function toDocumentViews(rows: DocRow[]): Promise<DocumentView[]> {
  const people = await personMap(rows.flatMap((r) => [r.uploadedById, r.removedById]));
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    fileName: r.fileName,
    contentType: r.contentType,
    size: r.size,
    uploadedAt: r.uploadedAt,
    uploadedBy: personOf(people, r.uploadedById),
    removedAt: r.removedAt,
    removedBy: personOf(people, r.removedById),
    href: `/api/v1/event-documents/${r.id}`,
  }));
}

/** Documents of one record, oldest first. Retired documents stay listed so history is preserved. */
export async function listDocuments(target: DocumentTarget): Promise<DocumentView[]> {
  const where: Prisma.EventDocumentWhereInput =
    target.type === "EVENT" ? { eventId: target.id } : target.type === "PARTICIPATION" ? { participationId: target.id } : { achievementId: target.id };
  return toDocumentViews(await prisma.eventDocument.findMany({ where, orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] }));
}

/** Active-document counts for many records, for list views. */
export async function activeDocumentCounts(key: "achievementId" | "participationId", ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await prisma.eventDocument.groupBy({ by: [key], where: { [key]: { in: ids }, removedAt: null }, _count: { _all: true } });
  return new Map(rows.flatMap((r) => (r[key] ? [[r[key], r._count._all] as const] : [])));
}

interface Parent {
  studentId: string | null;
  ownerKind: "event" | "participation" | "achievement";
  achievementStatus?: VerificationStatus;
}

async function loadParent(target: DocumentTarget): Promise<Parent> {
  if (target.type === "EVENT") {
    const e = await prisma.event.findUnique({ where: { id: target.id }, select: { id: true } });
    if (!e) throw AppError.notFound("Event not found");
    return { studentId: null, ownerKind: "event" };
  }
  if (target.type === "PARTICIPATION") {
    const p = await prisma.eventParticipation.findUnique({ where: { id: target.id }, select: { studentId: true } });
    if (!p) throw AppError.notFound("Participation record not found");
    return { studentId: p.studentId, ownerKind: "participation" };
  }
  const a = await prisma.achievement.findUnique({ where: { id: target.id }, select: { studentId: true, status: true } });
  if (!a) throw AppError.notFound("Achievement not found");
  return { studentId: a.studentId, ownerKind: "achievement", achievementStatus: a.status };
}

/** Who may add or retire documents on a record. Throws when the actor may not. */
async function authorizeWrite(actor: Actor, parent: Parent): Promise<void> {
  if (parent.ownerKind === "event") return authorizeManageEvents(actor, "EDIT");
  const studentId = parent.studentId!;
  if (parent.ownerKind === "participation") {
    await authorizeForStudent(actor, "CREATE", "achievement:write", studentId);
    return;
  }
  // Achievements: the owning student submits their own evidence, staff with write rights act for the student.
  await authorizeModule(actor, MODULE, "CREATE");
  const scoped = await withEventsScope(actor);
  const resource = { studentId, departmentId: (await departmentOf(studentId)) ?? undefined };
  if (!can(scoped, "achievement:submit", resource) && !can(scoped, "achievement:write", resource)) throw AppError.forbidden();
  if (!["PENDING_VERIFICATION", "CORRECTION_REQUESTED", "APPROVED"].includes(parent.achievementStatus!)) {
    throw AppError.validation("Documents cannot be changed while the record is under review or after it was rejected");
  }
}

async function departmentOf(studentId: string): Promise<string | null> {
  const s = await prisma.studentProfile.findUnique({ where: { userId: studentId }, select: { user: { select: { profile: { select: { departmentId: true } } } } } });
  return s?.user.profile?.departmentId ?? null;
}

/** Approved records are never changed silently: a new or removed document sends the record back for verification. */
async function reopenIfApproved(tx: Prisma.TransactionClient, actor: Actor, target: DocumentTarget, status: Parent["achievementStatus"], note: string) {
  if (target.type !== "ACHIEVEMENT" || status !== "APPROVED") return;
  await tx.achievement.update({ where: { id: target.id }, data: { status: "PENDING_VERIFICATION", updatedById: actor.userId } });
  await tx.achievementVerificationEvent.create({
    data: { achievementId: target.id, action: "REOPENED", fromStatus: "APPROVED", toStatus: "PENDING_VERIFICATION", remarks: note, actorId: actor.userId },
  });
}

export interface UploadFile {
  bytes: Buffer;
  contentType: string;
  fileName: string;
}

export async function uploadDocument(actor: Actor, target: DocumentTarget, kind: EventDocumentKind, file: UploadFile): Promise<DocumentView> {
  const parent = await loadParent(target);
  await authorizeWrite(actor, parent);
  validateFile({ contentType: file.contentType, size: file.bytes.byteLength });
  if (!matchesSignature(file.contentType, file.bytes)) throw AppError.validation("The file content does not match its type");

  const where: Prisma.EventDocumentWhereInput = {
    removedAt: null,
    ...(target.type === "EVENT" ? { eventId: target.id } : target.type === "PARTICIPATION" ? { participationId: target.id } : { achievementId: target.id }),
  };
  if ((await prisma.eventDocument.count({ where })) >= MAX_DOCUMENTS_PER_RECORD) {
    throw AppError.validation(`A record can have at most ${MAX_DOCUMENTS_PER_RECORD} documents`);
  }

  const id = randomUUID();
  const folder = parent.ownerKind === "event" ? `events/${target.id}` : `${parent.ownerKind === "participation" ? "participations" : "achievements"}/${parent.studentId}`;
  const storageKey = `${folder}/${id}.${EXTENSIONS[file.contentType]}`;
  const bucket = bucketOf({ eventId: target.type === "EVENT" ? target.id : null });
  await storage.upload({ bucket, path: storageKey, body: file.bytes, contentType: file.contentType });

  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.eventDocument.create({
        data: {
          id,
          kind,
          eventId: target.type === "EVENT" ? target.id : null,
          participationId: target.type === "PARTICIPATION" ? target.id : null,
          achievementId: target.type === "ACHIEVEMENT" ? target.id : null,
          studentId: parent.studentId,
          fileName: displayFileName(file.fileName),
          contentType: file.contentType,
          size: file.bytes.byteLength,
          storageKey,
          uploadedById: actor.userId,
        },
      });
      await reopenIfApproved(tx, actor, target, parent.achievementStatus, "Supporting document added");
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "EVENT_DOCUMENT_UPLOADED",
        targetType: "EVENTS",
        targetId: target.id,
        summary: "Supporting document uploaded",
        changes: { documentId: id, kind, record: target.type, contentType: file.contentType, size: file.bytes.byteLength },
      });
      return created;
    });
    return (await toDocumentViews([row]))[0];
  } catch (err) {
    await storage.delete(bucket, storageKey).catch(() => undefined);
    throw err;
  }
}

async function loadDocument(id: string) {
  const doc = await prisma.eventDocument.findUnique({ where: { id } });
  if (!doc) throw AppError.notFound("Document not found");
  return doc;
}

/** Retires a document. The stored object and its row are kept so earlier evidence remains part of the history. */
export async function removeDocument(actor: Actor, id: string): Promise<void> {
  const doc = await loadDocument(id);
  if (doc.removedAt) return;
  const target: DocumentTarget = doc.eventId ? { type: "EVENT", id: doc.eventId } : doc.participationId ? { type: "PARTICIPATION", id: doc.participationId } : { type: "ACHIEVEMENT", id: doc.achievementId! };
  const parent = await loadParent(target);
  await authorizeWrite(actor, parent);
  await prisma.$transaction(async (tx) => {
    await tx.eventDocument.update({ where: { id }, data: { removedAt: new Date(), removedById: actor.userId } });
    await reopenIfApproved(tx, actor, target, parent.achievementStatus, "Supporting document removed");
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "EVENT_DOCUMENT_REMOVED",
      targetType: "EVENTS",
      targetId: target.id,
      summary: "Supporting document removed",
      changes: { documentId: id, kind: doc.kind, record: target.type },
    });
  });
}

/**
 * Authorizes the read and returns a short-lived signed URL. Every request is checked: the URL itself is never stored
 * or shared. Access by anyone other than the owning student is audit-logged.
 */
export async function getDocumentUrl(actor: Actor, id: string): Promise<string> {
  const doc = await loadDocument(id);
  await authorizeRead(actor, doc);
  if (doc.studentId && doc.studentId !== actor.userId) {
    await recordAudit(prisma, {
      actor: auditActor(actor),
      action: "EVENT_DOCUMENT_VIEWED",
      targetType: "EVENTS",
      targetId: doc.achievementId ?? doc.participationId ?? doc.eventId ?? undefined,
      summary: "Supporting document viewed",
      changes: { documentId: doc.id, studentId: doc.studentId },
    });
  }
  return storage.getSignedUrl(bucketOf(doc), doc.storageKey);
}

async function authorizeRead(actor: Actor, doc: DocRow): Promise<void> {
  await authorizeModule(actor, MODULE, "VIEW");
  const scoped = await withEventsScope(actor);
  if (doc.eventId) {
    if (!can(scoped, "achievement:read") && !can(scoped, "achievement:submit", { studentId: scoped.studentId })) throw AppError.forbidden();
    return;
  }
  const studentId = doc.studentId;
  if (!studentId) throw AppError.forbidden();
  const actions = await moduleActions(actor);
  if (doc.achievementId) {
    // The achievement's own visibility rules decide: unapproved records are limited to the owner and authorized staff.
    const visible = await prisma.achievement.count({ where: { id: doc.achievementId, ...achievementVisibility(scoped, actions) } });
    if (!visible) throw AppError.forbidden();
    return;
  }
  const resource = { studentId, departmentId: (await departmentOf(studentId)) ?? undefined };
  if (!can(scoped, "achievement:read", resource)) throw AppError.forbidden();
}
