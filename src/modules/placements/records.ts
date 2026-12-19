import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor, Resource } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { clampPage, pageOf, personMap, personOf, studentRefSelect, studentSearch, toStudentRef } from "@/modules/mentoring";
import { activeDocumentCounts, listDocuments, removeStoredObjects } from "./documents";
import { placementRulesSchema, type PlacementCreateInput, type PlacementListQuery, type PlacementUpdateInput } from "./schemas";
import {
  and,
  auditActor,
  authorizeForStudent,
  authorizeList,
  canSeeConfidential,
  canVerifyFor,
  canWriteFor,
  moduleActions,
  readScope,
  studentWhere,
  type ModuleActions,
} from "./scope";
import {
  PLACED_STATUSES,
  PLACEMENT_STATUS_LABELS,
  normalizeKey,
  type HistoryEventView,
  type Paged,
  type PlacementOptions,
  type PlacementView,
  type StudentPlacementsView,
} from "./shared";

export const include = {
  student: { select: { ...studentRefSelect, user: { select: { name: true, profile: { select: { institutionalId: true, departmentId: true, department: { select: { name: true } } } } } } } },
} satisfies Prisma.PlacementRecordInclude;
export type PlacementRow = Prisma.PlacementRecordGetPayload<{ include: typeof include }>;

interface ViewContext {
  scoped: Actor;
  actions: ModuleActions;
}

const EDITABLE = ["companyName", "designation", "status", "offerYear", "joiningYear", "ctcLpa"] as const;

/** Package and documents are filled in only where the viewer holds `placement:confidential` for that student. */
export async function toPlacementViews(rows: PlacementRow[], ctx: ViewContext, opts: { withDocuments?: boolean } = {}): Promise<PlacementView[]> {
  if (!rows.length) return [];
  const people = await personMap(rows.flatMap((r) => [r.createdById, r.updatedById, r.reviewedById]));
  const counts = await activeDocumentCounts(rows.map((r) => r.id));
  return Promise.all(
    rows.map(async (r) => {
      const resource: Resource = { studentId: r.studentId, departmentId: r.student.user.profile?.departmentId ?? undefined };
      const confidential = canSeeConfidential(ctx.scoped, resource);
      const writable = canWriteFor(ctx.scoped, resource, ctx.actions);
      return {
        id: r.id,
        student: toStudentRef(r.student),
        companyName: r.companyName,
        designation: r.designation,
        status: r.status,
        offerYear: r.offerYear,
        joiningYear: r.joiningYear,
        ctcLpa: confidential && r.ctcLpa !== null ? Number(r.ctcLpa) : null,
        confidentialVisible: confidential,
        verificationStatus: r.verificationStatus,
        reviewedBy: personOf(people, r.reviewedById),
        reviewedAt: r.reviewedAt,
        reviewRemarks: r.reviewRemarks,
        createdBy: personOf(people, r.createdById),
        createdAt: r.createdAt,
        updatedBy: personOf(people, r.updatedById),
        updatedAt: r.updatedAt,
        documentCount: confidential ? (counts.get(r.id) ?? 0) : 0,
        documents: confidential && opts.withDocuments ? await listDocuments(r.id) : [],
        canEdit: writable,
        canVerify: canVerifyFor(ctx.scoped, resource, ctx.actions) && (r.verificationStatus === "PENDING" || r.verificationStatus === "VERIFIED"),
        canDelete: ctx.actions.delete && can(ctx.scoped, "placement:write", resource),
      };
    }),
  );
}

async function loadRow(id: string): Promise<PlacementRow> {
  const row = await prisma.placementRecord.findUnique({ where: { id }, include });
  if (!row) throw AppError.notFound("Placement record not found");
  return row;
}

export function placementFilters(q: Partial<PlacementListQuery>): Prisma.PlacementRecordWhereInput | undefined {
  const parts: Prisma.PlacementRecordWhereInput[] = [];
  if (q.q) {
    parts.push({
      OR: [
        { student: studentSearch(q.q) },
        { companyName: { contains: q.q, mode: "insensitive" } },
        { designation: { contains: q.q, mode: "insensitive" } },
      ],
    });
  }
  if (q.studentId) parts.push({ studentId: q.studentId });
  if (q.departmentId) parts.push({ student: { user: { profile: { departmentId: q.departmentId } } } });
  if (q.admissionYear) parts.push({ student: { admissionYear: q.admissionYear } });
  if (q.company) parts.push({ companyKey: normalizeKey(q.company) });
  if (q.offerYear) parts.push({ offerYear: q.offerYear });
  if (q.status) parts.push({ status: q.status });
  if (q.verificationStatus) parts.push({ verificationStatus: q.verificationStatus });
  return parts.length ? { AND: parts } : undefined;
}

/** Filterable, paginated placement records within the viewer's read scope. */
export async function listPlacements(actor: Actor, query: PlacementListQuery): Promise<Paged<PlacementView>> {
  const scoped = await authorizeList(actor);
  const where = and<Prisma.PlacementRecordWhereInput>(readScope(scoped), placementFilters(query));
  const total = await prisma.placementRecord.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total
    ? await prisma.placementRecord.findMany({
        where,
        include,
        orderBy: [{ offerYear: "desc" }, { createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * query.pageSize,
        take: query.pageSize,
      })
    : [];
  return pageOf(await toPlacementViews(rows, { scoped, actions: await moduleActions(actor) }), total, page, query.pageSize);
}

export async function getPlacement(actor: Actor, id: string): Promise<PlacementView> {
  const row = await loadRow(id);
  const { scoped } = await authorizeForStudent(actor, "VIEW", "placement:read", row.studentId);
  return (await toPlacementViews([row], { scoped, actions: await moduleActions(actor) }, { withDocuments: true }))[0];
}

/** Everything the profile's Placement tab shows. Multiple offers are separate records, newest offer year first. */
export async function getStudentPlacements(actor: Actor, studentId: string): Promise<StudentPlacementsView> {
  const { scoped, resource } = await authorizeForStudent(actor, "VIEW", "placement:read", studentId);
  const actions = await moduleActions(actor);
  const rows = await prisma.placementRecord.findMany({ where: { studentId }, include, orderBy: [{ offerYear: "desc" }, { createdAt: "desc" }, { id: "asc" }] });
  const records = await toPlacementViews(rows, { scoped, actions }, { withDocuments: true });
  return {
    records,
    placedRecords: rows.filter((r) => (PLACED_STATUSES as readonly string[]).includes(r.status) && r.verificationStatus !== "REJECTED").length,
    canRecord: actions.create && can(scoped, "placement:write", resource),
    confidentialVisible: canSeeConfidential(scoped, resource),
  };
}

export async function getPlacementOptions(actor: Actor): Promise<PlacementOptions> {
  const scoped = await authorizeList(actor);
  const where = readScope(scoped);
  const studentScope = studentWhere(scoped, "placement:read");
  const [deptRows, batches, companies, years] = await Promise.all([
    prisma.userProfile.findMany({ where: { user: { studentProfile: { is: studentScope ?? {} } } }, distinct: ["departmentId"], select: { department: { select: { id: true, name: true } } } }),
    prisma.studentProfile.findMany({ where: studentScope ?? {}, distinct: ["admissionYear"], select: { admissionYear: true }, take: 100 }),
    prisma.placementRecord.groupBy({ by: ["companyKey"], where, _min: { companyName: true }, orderBy: { companyKey: "asc" }, take: 500 }),
    prisma.placementRecord.groupBy({ by: ["offerYear"], where, orderBy: { offerYear: "desc" } }),
  ]);
  return {
    departments: deptRows.flatMap((r) => (r.department ? [r.department] : [])).sort((a, b) => a.name.localeCompare(b.name)),
    batches: batches.map((b) => b.admissionYear).sort((a, b) => b - a),
    companies: companies.map((c) => ({ key: c.companyKey, name: c._min.companyName ?? c.companyKey })),
    years: years.map((y) => y.offerYear),
  };
}

async function resolveStudent(input: { studentId?: string; institutionalId?: string }): Promise<string> {
  if (input.institutionalId) {
    const profile = await prisma.userProfile.findUnique({ where: { institutionalId: input.institutionalId }, select: { userId: true, user: { select: { studentProfile: { select: { userId: true } } } } } });
    if (!profile?.user.studentProfile) throw AppError.validation("No student has this institutional ID", [{ path: ["institutionalId"], message: "No student has this institutional ID" }]);
    if (input.studentId && input.studentId !== profile.userId) throw AppError.validation("The student ID and institutional ID refer to different students", [{ path: ["studentId"], message: "Does not match the institutional ID" }]);
    return profile.userId;
  }
  const student = await prisma.studentProfile.findUnique({ where: { userId: input.studentId! }, select: { userId: true } });
  if (!student) throw AppError.validation("The selected student does not exist", [{ path: ["studentId"], message: "The selected student does not exist" }]);
  return student.userId;
}

const duplicate = () => AppError.conflict("This student already has a placement record for the same company, designation and offer year. Edit that record instead.");
const isUniqueViolation = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/**
 * Creates a record. The student must exist and be reachable through the actor's write grant. A record entered by
 * someone who may also verify is verified on creation; otherwise it waits for Placement Staff to review it.
 */
export async function createPlacement(actor: Actor, input: PlacementCreateInput): Promise<PlacementView> {
  const studentId = await resolveStudent(input);
  const { scoped, resource } = await authorizeForStudent(actor, "CREATE", "placement:write", studentId);
  if (input.ctcLpa !== null && !canSeeConfidential(scoped, resource)) throw AppError.forbidden("You may not record package details");
  const actions = await moduleActions(actor);
  const verified = canVerifyFor(scoped, resource, actions);
  const companyName = input.companyName.replace(/\s+/g, " ");
  const designation = input.designation.replace(/\s+/g, " ");

  try {
    const id = await prisma.$transaction(async (tx) => {
      const created = await tx.placementRecord.create({
        data: {
          studentId,
          companyName,
          companyKey: normalizeKey(companyName),
          designation,
          designationKey: normalizeKey(designation),
          status: input.status,
          offerYear: input.offerYear,
          joiningYear: input.joiningYear,
          ctcLpa: input.ctcLpa,
          source: "OFFICIAL_STAFF",
          verificationStatus: verified ? "VERIFIED" : "PENDING",
          ...(verified ? { reviewedById: actor.userId, reviewedAt: new Date() } : {}),
          createdById: actor.userId,
        },
      });
      await tx.placementRecordEvent.create({ data: { placementId: created.id, action: "CREATED", toStatus: created.verificationStatus, actorId: actor.userId } });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "PLACEMENT_CREATED",
        targetType: "PLACEMENTS",
        targetId: created.id,
        targetLabel: `${companyName} · ${designation}`,
        summary: `Placement record created (${PLACEMENT_STATUS_LABELS[input.status]}, ${input.offerYear})`,
        changes: { studentId, status: input.status, offerYear: input.offerYear, joiningYear: input.joiningYear, verificationStatus: created.verificationStatus },
      });
      return created.id;
    });
    return getPlacement(actor, id);
  } catch (err) {
    if (isUniqueViolation(err)) throw duplicate();
    throw err;
  }
}

type Editable = (typeof EDITABLE)[number];

/**
 * Edits a record. Editing returns it to review, unless the editor may verify, in which case it stays verified
 * (or becomes verified). Every changed field is kept in the record's history with its earlier value.
 */
export async function updatePlacement(actor: Actor, id: string, input: PlacementUpdateInput): Promise<PlacementView> {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeForStudent(actor, "EDIT", "placement:write", row.studentId);
  const actions = await moduleActions(actor);
  if (!canWriteFor(scoped, resource, actions)) throw AppError.forbidden();
  if (input.ctcLpa !== undefined && !canSeeConfidential(scoped, resource)) throw AppError.forbidden("You may not change package details");

  const next = {
    companyName: input.companyName?.replace(/\s+/g, " ") ?? row.companyName,
    designation: input.designation?.replace(/\s+/g, " ") ?? row.designation,
    status: input.status ?? row.status,
    offerYear: input.offerYear ?? row.offerYear,
    joiningYear: input.joiningYear === undefined ? row.joiningYear : input.joiningYear,
    ctcLpa: input.ctcLpa === undefined ? (row.ctcLpa === null ? null : Number(row.ctcLpa)) : input.ctcLpa,
  };
  const merged = placementRulesSchema.safeParse(next);
  if (!merged.success) throw AppError.validation(merged.error.issues[0].message, merged.error.issues.map((i) => ({ path: i.path, message: i.message })));

  const before: Record<Editable, unknown> = { companyName: row.companyName, designation: row.designation, status: row.status, offerYear: row.offerYear, joiningYear: row.joiningYear, ctcLpa: row.ctcLpa === null ? null : Number(row.ctcLpa) };
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of EDITABLE) if (before[key] !== next[key]) changes[key] = { from: before[key], to: next[key] };
  if (!Object.keys(changes).length) return getPlacement(actor, id);

  const verifier = canVerifyFor(scoped, resource, actions);
  const toStatus = verifier ? "VERIFIED" : "PENDING";
  try {
    await prisma.$transaction(async (tx) => {
      await tx.placementRecord.update({
        where: { id },
        data: {
          companyName: next.companyName,
          companyKey: normalizeKey(next.companyName),
          designation: next.designation,
          designationKey: normalizeKey(next.designation),
          status: next.status,
          offerYear: next.offerYear,
          joiningYear: next.joiningYear,
          ctcLpa: next.ctcLpa,
          verificationStatus: toStatus,
          ...(verifier ? { reviewedById: actor.userId, reviewedAt: new Date(), reviewRemarks: null } : {}),
          updatedById: actor.userId,
        },
      });
      await tx.placementRecordEvent.create({
        data: { placementId: id, action: "EDITED", fromStatus: row.verificationStatus, toStatus, changes: changes as Prisma.InputJsonValue, actorId: actor.userId },
      });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "PLACEMENT_UPDATED",
        targetType: "PLACEMENTS",
        targetId: id,
        targetLabel: `${next.companyName} · ${next.designation}`,
        summary: `Placement record updated (${Object.keys(changes).join(", ")})`,
        changes: { studentId: row.studentId, fields: changes, verificationStatus: { from: row.verificationStatus, to: toStatus } },
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw duplicate();
    throw err;
  }
  return getPlacement(actor, id);
}

/** Removes an entry made in error. The audit log keeps what was deleted; stored files are removed with it. */
export async function deletePlacement(actor: Actor, id: string): Promise<void> {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeForStudent(actor, "DELETE", "placement:write", row.studentId);
  if (!can(scoped, "placement:write", resource)) throw AppError.forbidden();
  const documents = await prisma.placementDocument.findMany({ where: { placementId: id }, select: { storageKey: true } });
  await prisma.$transaction(async (tx) => {
    await tx.placementRecord.delete({ where: { id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "PLACEMENT_DELETED",
      targetType: "PLACEMENTS",
      targetId: id,
      targetLabel: `${row.companyName} · ${row.designation}`,
      summary: "Placement record deleted",
      changes: { studentId: row.studentId, status: row.status, offerYear: row.offerYear, verificationStatus: row.verificationStatus, documents: documents.length },
    });
  });
  await removeStoredObjects(documents.map((d) => d.storageKey));
}

function withoutPackage(changes: HistoryEventView["changes"], show: boolean): HistoryEventView["changes"] {
  if (!changes || show) return changes;
  const rest = { ...changes };
  delete rest.ctcLpa;
  return Object.keys(rest).length ? rest : null;
}

/** Change history of one record. Restricted to staff who may record or verify for the student; students do not see it. */
export async function getPlacementHistory(actor: Actor, id: string): Promise<HistoryEventView[]> {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeForStudent(actor, "VIEW", "placement:read", row.studentId);
  const actions = await moduleActions(actor);
  if (!canWriteFor(scoped, resource, actions) && !canVerifyFor(scoped, resource, actions)) throw AppError.forbidden();
  const events = await prisma.placementRecordEvent.findMany({ where: { placementId: id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const people = await personMap(events.map((e) => e.actorId));
  const showPackage = canSeeConfidential(scoped, resource);
  return events.map((e) => ({
    id: e.id,
    action: e.action,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    remarks: e.remarks,
    changes: withoutPackage(e.changes as HistoryEventView["changes"], showPackage),
    actor: personOf(people, e.actorId),
    createdAt: e.createdAt,
  }));
}
