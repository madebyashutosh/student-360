import {
  actionSchema,
  addNote,
  caseCreateSchema,
  closeCase,
  closeSchema,
  communicateDecision,
  communicateSchema,
  decisionSchema,
  markReadyForDecision,
  noteSchema,
  recordAction,
  recordDecision,
  reportIncident,
  requestResponse,
  responseRequestSchema,
  responseSchema,
  startReview,
  submitResponse,
  uploadDocument,
} from "@/modules/conduct";
import type { StudentDef } from "./catalog";
import { email } from "./config";
import { resolveStudent, type Sel } from "./lookup";
import { actorFor, attempt, created, demoFile, existing, log, prisma } from "./runtime";

/**
 * Fictional, neutral scenarios. Each case is carried only as far as `stage`; an allegation is never recorded as an
 * established fact unless a decision in the workflow says so. Stages: 0 reported, 1 under review, 2 response requested,
 * 3 response received, 4 ready for decision, 5 decision recorded, 6 formal action recorded, 7 communicated, 8 closed.
 */
interface Def {
  who: Sel;
  category: string;
  title: string;
  description: string;
  incidentDate: string;
  reporter: string;
  reviewer: string;
  stage: number;
  finding?: "CONFIRMED" | "NOT_SUBSTANTIATED" | "INCONCLUSIVE";
  evidence?: boolean;
  response?: string;
}

const CASES: Def[] = [
  { who: "BTECE-2024-A#5", category: "REPORTED_INCIDENT", title: "Late entry to laboratory without prior intimation", description: "The student reportedly entered the electronics laboratory twenty minutes after the session began and did not inform the instructor beforehand.", incidentDate: "2026-12-10", reporter: "faculty1.ece", reviewer: "hod.ece", stage: 0 },
  { who: "BTCSE-2024-A#7", category: "POLICY_VIOLATION", title: "Shared workstation login in the programming lab", description: "A lab assistant noted that one workstation was used under another student's login during a practical session.", incidentDate: "2026-11-27", reporter: "faculty2.cse", reviewer: "hod.cse", stage: 1 },
  { who: "BTME-2025-A#4", category: "REPORTED_INCIDENT", title: "Workshop equipment returned after closing time", description: "Hand tools issued for a practical were reportedly returned after the workshop store had closed.", incidentDate: "2026-11-19", reporter: "faculty2.me", reviewer: "hod.me", stage: 2 },
  { who: "BTCSE-2025-A#8", category: "POLICY_VIOLATION", title: "Mobile phone use during a class test", description: "The invigilator reported seeing a mobile phone on the desk during the unit test, contrary to the test instructions.", incidentDate: "2026-11-12", reporter: "faculty3.cse", reviewer: "hod.cse", stage: 3, response: "I had switched the phone off and kept it on the desk because the bag area was full. I did not use it during the test." },
  { who: "MBA-2025-A#6", category: "REPORTED_INCIDENT", title: "Absence from a mandatory group presentation", description: "The student was absent from the scheduled group presentation and had not informed the course coordinator before the session.", incidentDate: "2026-11-24", reporter: "faculty1.mgt", reviewer: "hod.mgt", stage: 4, response: "I was unwell on that day and informed my team leader, but I did not email the coordinator. I can share the medical note." },
  { who: "BTECE-2025-A#7", category: "EXAMINATION_MISCONDUCT", title: "Similar content in two laboratory records", description: "A faculty member observed substantial similarity between two submitted laboratory records for the same experiment.", incidentDate: "2026-10-21", reporter: "faculty3.ece", reviewer: "hod.ece", stage: 5, finding: "NOT_SUBSTANTIATED", evidence: true, response: "We worked on the experiment together and discussed the readings, but each of us wrote our own observations and calculations." },
  { who: "BTCSE-2024-B#8", category: "REPORTED_INCIDENT", title: "Disagreement within a group project team", description: "Two members of a project team raised a complaint about conduct during a project meeting.", incidentDate: "2026-10-05", reporter: "faculty4.cse", reviewer: "dean.engg", stage: 7, finding: "INCONCLUSIVE", response: "There was a disagreement about task allocation, which we have since resolved. I regret that it became heated." },
  { who: "BTECE-2025-A#9", category: "POLICY_VIOLATION", title: "Photography in the library reading room", description: "A librarian reported that photographs of other students were taken in the reading room, where photography is not permitted.", incidentDate: "2026-09-16", reporter: "faculty2.ece", reviewer: "hod.ece", stage: 7, finding: "CONFIRMED", response: "I was taking a photo of my notes and did not realise others were in the frame. I have deleted it." },
  { who: "conduct", category: "REPORTED_INCIDENT", title: "Machine operated in the workshop without supervisor approval", description: "A workshop supervisor reported that a lathe was operated for a few minutes before the supervisor had signed off the practical.", incidentDate: "2026-08-28", reporter: "faculty1.me", reviewer: "hod.me", stage: 8, finding: "NOT_SUBSTANTIATED", evidence: true, response: "The supervisor had verbally permitted the setup check; I started only the idle run and stopped as soon as I was asked." },
];

export async function seedConduct(all: StudentDef[]): Promise<void> {
  const categories = await prisma.conductCategory.findMany();
  for (const d of CASES) {
    const student = await resolveStudent(all, d.who);
    const category = categories.find((c) => c.code === d.category) ?? categories[0];
    if (!student || !category) continue;
    await attempt(`conduct ${d.title}`, async () => {
      const reporter = await actorFor(email(d.reporter));
      const reviewer = await actorFor(email(d.reviewer));
      let row = await prisma.conductCase.findFirst({ where: { studentId: student.actor.userId, title: d.title }, select: { id: true } });
      if (row) existing("conduct cases");
      else {
        const view = await reportIncident(reporter, caseCreateSchema.parse({ studentId: student.actor.userId, categoryId: category.id, title: d.title, description: d.description, incidentDate: d.incidentDate }));
        created("conduct cases");
        row = { id: view.id };
      }
      const id = row.id;
      const status = async () => (await prisma.conductCase.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
      const done = async (action: string) => (await prisma.conductEvent.count({ where: { caseId: id, action: action as never } })) > 0;

      if (d.evidence && (await prisma.conductDocument.count({ where: { caseId: id } })) === 0) {
        await uploadDocument(reporter, id, demoFile("incident-note.pdf", "Synthetic supporting note"), "EVIDENCE");
        created("conduct evidence files");
      }
      // Each step is conditional on what already happened, so an interrupted run resumes where it stopped.
      if (d.stage >= 1 && !(await done("REVIEW_STARTED"))) {
        await startReview(reviewer, id);
        await addNote(reviewer, id, noteSchema.parse({ kind: "REVIEW", body: "Reviewed the report with the reporter. The student's account is needed before any conclusion." }));
      }
      if (d.stage >= 2 && !(await done("RESPONSE_REQUESTED"))) {
        await requestResponse(reviewer, id, responseRequestSchema.parse({ sharedSummary: `You are asked to respond to a report regarding: ${d.title.toLowerCase()}. Please describe what happened from your point of view.`, deadline: "2027-01-10" }));
      }
      if (d.stage >= 3 && d.response && !(await done("RESPONSE_SUBMITTED"))) await submitResponse(student.actor, id, responseSchema.parse({ body: d.response }));
      if (d.stage >= 4 && (await status()) === "RESPONSE_RECEIVED") await markReadyForDecision(reviewer, id);
      if (d.stage >= 5 && d.finding && !(await done("DECISION_RECORDED"))) {
        await recordDecision(reviewer, id, decisionSchema.parse({ finding: d.finding, rationale: d.finding === "CONFIRMED" ? "The student acknowledged the facts, and the policy on photography in the reading room applies." : d.finding === "NOT_SUBSTANTIATED" ? "The material reviewed, together with the student's response, does not establish the concern." : "The accounts differ and the available information does not allow a firm conclusion." }));
      }
      if (d.stage >= 6 && d.finding === "CONFIRMED" && !(await done("ACTION_RECORDED"))) await recordAction(reviewer, id, actionSchema.parse({ kind: "FORMAL_WARNING", description: "A written reminder of the library rules; no further action." }));
      if (d.stage >= 7 && !(await done("DECISION_COMMUNICATED"))) await communicateDecision(reviewer, id, communicateSchema.parse({ message: "The outcome of this matter has been recorded. Please speak to the department office if you have questions." }));
      if (d.stage >= 8 && (await status()) !== "CLOSED") await closeCase(reviewer, id, closeSchema.parse({ remarks: "Closed after the decision was communicated to the student." }));
    });
  }
  log("  conduct done");
}
