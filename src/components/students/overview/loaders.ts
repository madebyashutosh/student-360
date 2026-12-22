import { cache } from "react";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { getStudentAcademicRecord } from "@/modules/academics";
import { getStudentAttendance } from "@/modules/attendance";
import { getStudentEvents } from "@/modules/events";
import { getStudentMentoring } from "@/modules/mentoring";
import { getStudentPlacements } from "@/modules/placements";
import { getStudentRecognition } from "@/modules/recognition";

/**
 * Each loader goes through the owning module's service, so that module's permission and student scope apply exactly as on
 * its own tab. A source the viewer may not read resolves to null (shown as "unavailable"); any other error propagates.
 * `cache` makes the highlights, domain cards and journey share one query per request.
 */
const readable = <T,>(load: () => Promise<T>) =>
  load().catch((err: unknown) => {
    if (err instanceof AppError && (err.status === 403 || err.status === 404)) return null;
    throw err;
  });

export const loadAcademic = cache((actor: Actor, id: string) => readable(() => getStudentAcademicRecord(actor, id)));
export const loadAttendance = cache((actor: Actor, id: string) => readable(() => getStudentAttendance(actor, id)));
export const loadEvents = cache((actor: Actor, id: string) => readable(() => getStudentEvents(actor, id)));
export const loadMentoring = cache((actor: Actor, id: string) => readable(() => getStudentMentoring(actor, id)));
export const loadPlacements = cache((actor: Actor, id: string) => readable(() => getStudentPlacements(actor, id)));
export const loadRecognition = cache((actor: Actor, id: string) => readable(() => getStudentRecognition(actor, id)));
