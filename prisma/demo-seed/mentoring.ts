import { assignMentor, assignMentorSchema, changeInterventionStatus, completeFollowUp, createIntervention, createSession, followUpCompleteSchema, interventionInputSchema, interventionStatusSchema, sessionInputSchema } from "@/modules/mentoring";
import type { Actor } from "@/lib/permissions/types";
import { COHORTS, type StudentDef } from "./catalog";
import { cohortStudents } from "./academics";
import { email } from "./config";
import { actorFor, addDays, attempt, created, existing, hashSeed, log, prisma, rng, TODAY } from "./runtime";

/** cohort → [mentor, how many of its students that mentor takes]. The rest of each cohort stays unassigned. */
const ASSIGNMENTS: Record<string, [string, number][]> = {
  "BTCSE-2023-A": [["mentor4.cse", 10]],
  "BTCSE-2024-A": [["mentor1.cse", 9]],
  "BTCSE-2024-B": [["mentor2.cse", 8]],
  "BTCSE-2025-A": [["mentor3.cse", 9]],
  "BTAIML-2024-A": [["mentor1.cse", 5]],
  "MCA-2025-A": [["mentor3.cse", 8]],
  "BTECE-2024-A": [["mentor1.ece", 9]],
  "BTECE-2025-A": [["mentor2.ece", 8]],
  "BTME-2024-A": [["mentor1.me", 8]],
  "BTME-2025-A": [["mentor2.me", 6]],
  "MBA-2025-A": [["mentor1.mgt", 8]],
  "MBA-2026-A": [["mentor2.mgt", 6]],
};

const MEETING = ["IN_PERSON", "ONLINE", "IN_PERSON", "PHONE", "IN_PERSON"] as const;
const FOCUS: { summary: string; academic: string; next: string }[] = [
  { summary: "Discussed progress in the current semester and how the student is planning the mid-semester revision.", academic: "Comfortable with core subjects; needs a steadier routine for laboratory records.", next: "Share a weekly study plan by the next meeting." },
  { summary: "Reviewed attendance and the reasons behind missed classes in the last month.", academic: "Missed two consecutive lab sessions; understands the minimum attendance requirement.", next: "Attend all scheduled labs; mentor will check the register after two weeks." },
  { summary: "Talked through internship and higher-study options and which skills to build this semester.", academic: "Interested in data-driven roles; should strengthen statistics fundamentals.", next: "Shortlist two certification courses and discuss them next time." },
  { summary: "Checked in on settling into the programme and the workload across subjects.", academic: "Adjusting well; asks for help with assignment planning.", next: "Attend the faculty doubt-clearing hour on Thursdays." },
  { summary: "Followed up on the earlier discussion about managing project deadlines alongside coursework.", academic: "Project on track; one subject needs more regular practice.", next: "Submit the project milestone report to the guide." },
  { summary: "Discussed results of the last examination and the plan for the subjects that need improvement.", academic: "Strong in theory subjects; practical components need attention.", next: "Meet the subject faculty for feedback on the practical paper." },
];
const CONFIDENTIAL = "Student mentioned a difficult family situation affecting study time. Handle with care; no action outside mentoring unless the student agrees.";

export async function seedMentoring(admin: Actor, all: StudentDef[]): Promise<void> {
  // 1. assignments, by the administrator (assigning mentors needs MANAGE)
  const mentees = new Map<string, { id: string; def: StudentDef }[]>();
  for (const c of COHORTS) {
    const members = await cohortStudents(c, all);
    let offset = 0;
    for (const [mentorLocal, take] of ASSIGNMENTS[c.key] ?? []) {
      const mentor = await actorFor(email(mentorLocal));
      const chunk = members.slice(offset, offset + take);
      offset += take;
      mentees.set(mentorLocal, [...(mentees.get(mentorLocal) ?? []), ...chunk]);
      const active = await prisma.mentorAssignment.findMany({ where: { studentId: { in: chunk.map((m) => m.id) }, endedAt: null }, select: { studentId: true } });
      const have = new Set(active.map((a) => a.studentId));
      existing("mentor assignments", have.size);
      const missing = chunk.filter((m) => !have.has(m.id));
      if (missing.length) {
        await attempt(`assign ${mentorLocal}/${c.key}`, async () => {
          await assignMentor(admin, assignMentorSchema.parse({ studentIds: missing.map((m) => m.id), mentorId: mentor.userId, reason: "Mentor allocation for the 2026-27 academic year", reassign: false }));
          created("mentor assignments", missing.length);
        });
      }
    }
  }

  // 2. sessions, follow-ups and interventions, written by the mentors themselves
  for (const [mentorLocal, list] of mentees) {
    const mentor = await actorFor(email(mentorLocal));
    for (const m of list) {
      if (await prisma.mentoringSession.count({ where: { studentId: m.id, mentorId: mentor.userId } })) {
        existing("mentoring students");
        continue;
      }
      const r = rng(hashSeed(`mentoring-${m.def.institutionalId}`));
      const persona = m.def.persona;
      const count = persona === "atrisk" ? 5 : persona === "average" ? 4 : persona === "pending" || persona === "events" ? 3 : m.def.ability < 55 ? 3 : m.def.seq % 4 === 0 ? 0 : 1 + Math.floor(r() * 3);
      await attempt(`mentoring ${m.def.institutionalId}`, async () => {
        for (let k = 0; k < count; k++) {
          const date = addDays("2026-08-17", Math.floor(((k + r() * 0.8) / Math.max(count, 1)) * 110));
          const focus = FOCUS[persona === "atrisk" ? (k % 2 === 0 ? 1 : 5) : Math.floor(r() * FOCUS.length)];
          const last = k === count - 1;
          // Follow-ups: older ones were completed or are overdue; the last one for key students is still ahead.
          let follow: string | undefined;
          if (!last && r() < 0.6) follow = addDays(date, 14);
          if (last && (persona === "atrisk" || (persona === "average" && r() < 1))) follow = "2027-01-08";
          const session = await createSession(
            mentor,
            sessionInputSchema.parse({
              studentId: m.id,
              meetingDate: date > TODAY ? TODAY : date,
              meetingType: MEETING[(k + m.def.seq) % MEETING.length],
              summary: focus.summary,
              academicObservations: focus.academic,
              nextSteps: focus.next,
              supportNeeds: persona === "atrisk" ? "Attendance counselling and a structured revision plan" : undefined,
              confidentialNotes: persona === "atrisk" && k === 0 ? CONFIDENTIAL : undefined,
              nextFollowUpDate: follow,
            }),
          );
          created("mentoring sessions");
          if (follow) {
            created("follow-ups");
            // Half of the past-due follow-ups were completed; the others stay overdue.
            if (follow <= TODAY && (m.def.seq + k) % 2 === 0) {
              const fu = await prisma.followUp.findFirst({ where: { sessionId: session.id, status: "PENDING" }, select: { id: true } });
              if (fu) {
                await completeFollowUp(mentor, fu.id, followUpCompleteSchema.parse({ completionNotes: "Checked progress with the student; the agreed steps were followed." }));
                created("completed follow-ups");
              }
            }
          }
        }
      });
    }

    // 3. interventions for students who need structured support
    for (const m of list.filter((x) => x.def.persona === "atrisk" || x.def.ability < 42)) {
      if (await prisma.intervention.count({ where: { studentId: m.id } })) continue;
      await attempt(`intervention ${m.def.institutionalId}`, async () => {
        const atRisk = m.def.persona === "atrisk";
        const row = await createIntervention(
          mentor,
          interventionInputSchema.parse({
            studentId: m.id,
            category: atRisk ? "ATTENDANCE" : "ACADEMIC",
            reason: atRisk ? "Attendance below the departmental minimum in several subjects" : "Low marks in the last examination",
            description: atRisk ? "Attendance has stayed under 60% across most subjects this semester, and marks in the mid-semester examination are weak." : "Several subjects were below the passing mark; the student needs a revision plan and faculty support.",
            actionPlan: "Fortnightly mentor meetings, remedial classes in weak subjects, attendance review every month.",
            priority: atRisk ? "HIGH" : "MEDIUM",
            expectedFollowUpOn: "2027-01-08",
          }),
        );
        created("interventions");
        await changeInterventionStatus(mentor, row.id, interventionStatusSchema.parse({ status: "IN_PROGRESS", note: "Remedial classes arranged with the department." }));
        if (!atRisk && m.def.seq % 2 === 0) {
          await changeInterventionStatus(mentor, row.id, interventionStatusSchema.parse({ status: "RESOLVED", resolutionNotes: "Cleared the pending subjects in the supplementary examination." }));
        }
      });
    }
  }
  log("  mentoring done");
}
