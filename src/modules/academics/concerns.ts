import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { studentScopeFilter } from "@/modules/access";
import { activeBacklogSubjects, cgpa, semesterSummaries, type ResultFact } from "./calc";
import { loadPolicy, resultSelect, toFact } from "./facts";
import { authorizeAcademics } from "./scope";

export interface AcademicConcern {
  studentId: string;
  name: string;
  institutionalId: string | null;
  latestSgpa: number | null;
  cgpa: number | null;
  activeBacklogs: number;
}

/** A published latest SGPA below this is a concern even without a backlog. */
export const CONCERN_SGPA = 6;

/**
 * Students inside the actor's academic scope with a pending backlog or a weak latest SGPA, from published results only
 * (drafts never count). Callers that scope by assignment (mentors) must pass an actor that carries `assignedStudentIds`.
 */
export async function getAcademicConcerns(actor: Actor, limit = 8): Promise<{ total: number; students: AcademicConcern[] }> {
  await authorizeAcademics(actor, "VIEW", "academics:read", {});
  if (actor.roles.every((r) => r === "STUDENT")) throw AppError.forbidden();
  const scope = studentScopeFilter(actor, "academics:read");
  const students = await prisma.user.findMany({
    where: { AND: [{ roles: { some: { role: "STUDENT" } }, studentProfile: { is: { academicStatus: "ACTIVE" } } }, ...(scope ? [scope] : [])] },
    select: { id: true, name: true, profile: { select: { institutionalId: true } } },
    take: 5000,
  });
  if (!students.length) return { total: 0, students: [] };
  const [rows, { policy }] = await Promise.all([
    prisma.subjectResult.findMany({ where: { studentId: { in: students.map((s) => s.id) }, publication: "PUBLISHED" }, select: resultSelect }),
    loadPolicy(),
  ]);
  const facts = new Map<string, ResultFact[]>();
  for (const r of rows) facts.set(r.studentId, [...(facts.get(r.studentId) ?? []), toFact(r)]);

  const concerns: AcademicConcern[] = [];
  for (const s of students) {
    const f = facts.get(s.id);
    if (!f?.length) continue;
    const latestSgpa = [...semesterSummaries(f)].reverse().find((x) => x.sgpa !== null)?.sgpa ?? null;
    const backlogs = activeBacklogSubjects(f).length;
    if (backlogs === 0 && (latestSgpa === null || latestSgpa >= CONCERN_SGPA)) continue;
    concerns.push({ studentId: s.id, name: s.name, institutionalId: s.profile?.institutionalId ?? null, latestSgpa, cgpa: cgpa(f, policy), activeBacklogs: backlogs });
  }
  concerns.sort((a, b) => b.activeBacklogs - a.activeBacklogs || (a.latestSgpa ?? 99) - (b.latestSgpa ?? 99) || a.name.localeCompare(b.name));
  return { total: concerns.length, students: concerns.slice(0, limit) };
}
