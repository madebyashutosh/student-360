import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access";
import { recordAudit } from "@/modules/audit/record";
import { clampPage, holdsPermission, pageOf, personMap, personOf } from "@/modules/mentoring";
import { toDocumentViews } from "./documents";
import type { EventInput, EventListQuery, EventUpdateInput } from "./schemas";
import { auditActor, authorizeManageEvents, withEventsScope } from "./scope";
import { MODULE, academicYearRange, eventStatus, todayUtc, type EventView, type Paged } from "./shared";

const include = { _count: { select: { participations: true } } } satisfies Prisma.EventInclude;
type EventRow = Prisma.EventGetPayload<{ include: typeof include }>;

const EDITABLE = ["name", "category", "description", "organizer", "startDate", "endDate", "venue", "participationMode"] as const;

function toView(r: EventRow, people: Awaited<ReturnType<typeof personMap>>, documents: EventView["documents"]): EventView {
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    description: r.description,
    organizer: r.organizer,
    startDate: r.startDate,
    endDate: r.endDate,
    venue: r.venue,
    participationMode: r.participationMode,
    status: eventStatus(r),
    cancelReason: r.cancelReason,
    cancelledAt: r.cancelledAt,
    participants: r._count.participations,
    createdBy: personOf(people, r.createdById),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    documents,
  };
}

/** Any role with access to the module and a reason to use it may browse the institutional event calendar. */
async function authorizeBrowse(actor: Actor): Promise<void> {
  await authorizeModule(actor, MODULE, "VIEW");
  const scoped = await withEventsScope(actor);
  if (!holdsPermission(scoped, "achievement:read") && !holdsPermission(scoped, "achievement:submit")) throw AppError.forbidden();
}

/** Status is derived from the dates, so a status filter becomes a date condition. */
function statusWhere(status: NonNullable<EventListQuery["status"]>, today: Date): Prisma.EventWhereInput {
  switch (status) {
    case "CANCELLED":
      return { cancelledAt: { not: null } };
    case "UPCOMING":
      return { cancelledAt: null, startDate: { gt: today } };
    case "ONGOING":
      return { cancelledAt: null, startDate: { lte: today }, endDate: { gte: today } };
    case "COMPLETED":
      return { cancelledAt: null, endDate: { lt: today } };
  }
}

export async function listEvents(actor: Actor, query: EventListQuery): Promise<Paged<EventView>> {
  await authorizeBrowse(actor);
  const range = query.academicYear ? academicYearRange(query.academicYear) : null;
  const where: Prisma.EventWhereInput = {
    ...(query.category ? { category: query.category } : {}),
    ...(query.status ? statusWhere(query.status, todayUtc()) : {}),
    ...(range ? { startDate: { gte: range.gte, lt: range.lt } } : {}),
    ...(query.q ? { OR: [{ name: { contains: query.q, mode: "insensitive" } }, { organizer: { contains: query.q, mode: "insensitive" } }, { venue: { contains: query.q, mode: "insensitive" } }] } : {}),
  };
  const total = await prisma.event.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total ? await prisma.event.findMany({ where, include, orderBy: [{ startDate: "desc" }, { id: "asc" }], skip: (page - 1) * query.pageSize, take: query.pageSize }) : [];
  const people = await personMap(rows.map((r) => r.createdById));
  return pageOf(rows.map((r) => toView(r, people, [])), total, page, query.pageSize);
}

/** Ongoing and upcoming (not cancelled) events, soonest first: the institutional calendar ahead. */
export async function listUpcomingEvents(actor: Actor, limit = 20): Promise<EventView[]> {
  await authorizeBrowse(actor);
  const rows = await prisma.event.findMany({ where: { cancelledAt: null, endDate: { gte: todayUtc() } }, include, orderBy: [{ startDate: "asc" }, { id: "asc" }], take: Math.min(Math.max(limit, 1), 50) });
  const people = await personMap(rows.map((r) => r.createdById));
  return rows.map((r) => toView(r, people, []));
}

async function loadEvent(id: string): Promise<EventRow> {
  const row = await prisma.event.findUnique({ where: { id }, include });
  if (!row) throw AppError.notFound("Event not found");
  return row;
}

export async function getEvent(actor: Actor, id: string): Promise<EventView> {
  await authorizeBrowse(actor);
  const row = await loadEvent(id);
  const [people, documents] = await Promise.all([
    personMap([row.createdById]),
    prisma.eventDocument.findMany({ where: { eventId: id }, orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] }).then(toDocumentViews),
  ]);
  return toView(row, people, documents);
}

/** Lightweight list for pickers (participation and achievement forms). Cancelled events are not offered. */
export async function searchEvents(actor: Actor, q: string | undefined): Promise<{ id: string; name: string; startDate: Date; category: EventView["category"] }[]> {
  await authorizeBrowse(actor);
  return prisma.event.findMany({
    where: { cancelledAt: null, ...(q ? { name: { contains: q, mode: "insensitive" } } : {}) },
    select: { id: true, name: true, startDate: true, category: true },
    orderBy: [{ startDate: "desc" }],
    take: 20,
  });
}

export async function createEvent(actor: Actor, input: EventInput): Promise<EventView> {
  await authorizeManageEvents(actor, "CREATE");
  const id = await prisma.$transaction(async (tx) => {
    const event = await tx.event.create({ data: { ...input, createdById: actor.userId }, select: { id: true } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "EVENT_CREATED",
      targetType: "EVENTS",
      targetId: event.id,
      targetLabel: input.name,
      summary: "Event created",
      changes: { category: input.category, startDate: input.startDate.toISOString().slice(0, 10), endDate: input.endDate.toISOString().slice(0, 10) },
    });
    return event.id;
  });
  return getEvent(actor, id);
}

const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : (a ?? null) === (b ?? null));

export async function updateEvent(actor: Actor, id: string, input: EventUpdateInput): Promise<EventView> {
  await authorizeManageEvents(actor, "EDIT");
  const existing = await loadEvent(id);
  if (existing.cancelledAt) throw AppError.validation("A cancelled event cannot be edited");
  const start = input.startDate ?? existing.startDate;
  const end = input.endDate ?? existing.endDate;
  if (end < start) throw AppError.validation("The end date cannot be before the start date", [{ path: ["endDate"], message: "The end date cannot be before the start date" }]);
  const changed = EDITABLE.filter((k) => input[k] !== undefined && !same(input[k], existing[k]));
  if (!changed.length) return getEvent(actor, id);
  await prisma.$transaction(async (tx) => {
    await tx.event.update({ where: { id }, data: { ...Object.fromEntries(changed.map((k) => [k, input[k]])), updatedById: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "EVENT_UPDATED", targetType: "EVENTS", targetId: id, targetLabel: existing.name, summary: "Event updated", changes: { fields: changed } });
  });
  return getEvent(actor, id);
}

/** Events with recorded participation are cancelled, never deleted, so participation history stays intact. */
export async function cancelEvent(actor: Actor, id: string, reason: string): Promise<EventView> {
  await authorizeManageEvents(actor, "EDIT");
  const existing = await loadEvent(id);
  if (existing.cancelledAt) throw AppError.validation("This event is already cancelled");
  await prisma.$transaction(async (tx) => {
    await tx.event.update({ where: { id }, data: { cancelledAt: new Date(), cancelReason: reason, updatedById: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "EVENT_CANCELLED", targetType: "EVENTS", targetId: id, targetLabel: existing.name, summary: "Event cancelled", changes: { reason } });
  });
  return getEvent(actor, id);
}
