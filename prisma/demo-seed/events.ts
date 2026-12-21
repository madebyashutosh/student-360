import {
  addParticipants,
  addParticipantsSchema,
  achievementCreateSchema,
  achievementSubmitSchema,
  achievementUpdateSchema,
  cancelEvent,
  createAchievement,
  createEvent,
  eventInputSchema,
  reviewAchievement,
  reviewSchema,
  submitAchievement,
  updateAchievement,
  uploadDocument,
} from "@/modules/events";
import type { Actor } from "@/lib/permissions/types";
import type { StudentDef } from "./catalog";
import { email } from "./config";
import { resolveMany, resolveStudent, type Sel } from "./lookup";
import { actorFor, addDays, TODAY, attempt, created, demoFile, existing, log, prisma } from "./runtime";

interface EventDef {
  name: string;
  category: string;
  organizer: string;
  start: string;
  end: string;
  venue?: string;
  description: string;
  mode?: "INDIVIDUAL" | "TEAM" | "INDIVIDUAL_OR_TEAM";
  cancelled?: string;
  participants?: { role: "INDIVIDUAL" | "TEAM_MEMBER" | "VOLUNTEER" | "ORGANIZER" | "REPRESENTATIVE"; who: Sel[]; team?: string; result?: string; position?: string }[];
}

const EVENTS: EventDef[] = [
  { name: "Smart Innovation Hackathon 2025", category: "HACKATHON", organizer: "Innovation Cell", start: "2025-09-12", end: "2025-09-14", venue: "Main Auditorium", description: "36-hour inter-department hackathon on campus sustainability problems.",
    participants: [
      { role: "TEAM_MEMBER", who: ["high", "events", "BTCSE-2023-A#4"], team: "Byte Builders", result: "Winner", position: "First" },
      { role: "TEAM_MEMBER", who: ["BTCSE-2024-A#3", "BTCSE-2024-A#6", "BTAIML-2024-A#5"], team: "Null Pointers", result: "Runner-up", position: "Second" },
      { role: "INDIVIDUAL", who: ["average", "BTECE-2024-A#4", "BTCSE-2025-A#6"], result: "Participated" },
    ] },
  { name: "Techfest Aarambh 2025", category: "TECHNICAL_COMPETITION", organizer: "Technical Council", start: "2025-10-04", end: "2025-10-05", venue: "Engineering Block", description: "Annual technical festival with coding, circuits and design events.",
    participants: [
      { role: "INDIVIDUAL", who: ["events", "BTCSE-2023-A#2", "BTECE-2024-A#2", "BTME-2024-A#4"], result: "Participated" },
      { role: "ORGANIZER", who: ["BTCSE-2024-B#4", "BTCSE-2024-A#5"] },
    ] },
  { name: "Annual Sports Meet 2025", category: "SPORTS", organizer: "Department of Physical Education", start: "2025-11-20", end: "2025-11-22", venue: "College Sports Ground", description: "Athletics, cricket, football and badminton across all departments.",
    participants: [
      { role: "REPRESENTATIVE", who: ["average", "conduct", "BTME-2024-A#5", "BTECE-2025-A#3"], team: "Mechanical Strikers", result: "Quarter-finalist" },
      { role: "INDIVIDUAL", who: ["BTCSE-2024-A#8", "MBA-2025-A#3"], result: "100 m finalist" },
    ] },
  { name: "Republic Day Celebration and Flag Parade", category: "INSTITUTIONAL", organizer: "Students' Council", start: "2026-01-26", end: "2026-01-26", venue: "Main Lawn", description: "Flag hoisting and parade by NCC cadets and volunteers.",
    participants: [{ role: "VOLUNTEER", who: ["recognition", "BTCSE-2025-A#4", "MBA-2025-A#5"] }] },
  { name: "Rang Cultural Fiesta 2026", category: "CULTURAL", organizer: "Cultural Committee", start: "2026-02-06", end: "2026-02-08", venue: "Open Air Theatre", description: "Dance, music, theatre and fine arts competitions.",
    participants: [
      { role: "INDIVIDUAL", who: ["recognition"], result: "Classical dance winner", position: "First" },
      { role: "TEAM_MEMBER", who: ["MBA-2025-A#2", "MBA-2025-A#7", "BTCSE-2025-A#9"], team: "Naad Ensemble", result: "Third place", position: "Third" },
    ] },
  { name: "Cloud-Native Development Workshop", category: "WORKSHOP_SEMINAR", organizer: "Department of CSE", start: "2026-03-14", end: "2026-03-14", venue: "Seminar Hall 2", description: "Hands-on workshop on containers and managed cloud services.",
    participants: [{ role: "INDIVIDUAL", who: ["pending", "BTCSE-2024-A#1", "BTCSE-2024-B#6", "BTAIML-2024-A#2", "MCA-2025-A#3"], result: "Attended" }] },
  { name: "Inter-College Robotics Challenge 2026", category: "TECHNICAL_COMPETITION", organizer: "Robotics Society", start: "2026-04-18", end: "2026-04-19", venue: "Mechanical Workshop", description: "Line-follower and robo-soccer challenge with teams from eight colleges.",
    participants: [
      { role: "TEAM_MEMBER", who: ["BTME-2024-A#1", "BTME-2024-A#6", "BTECE-2024-A#6"], team: "Gear Heads", result: "Runner-up", position: "Second" },
    ] },
  { name: "Coding Club Contest Series - Season 3", category: "CLUB", organizer: "Coding Club", start: "2026-08-10", end: "2026-10-25", venue: "Computer Lab 3", description: "Eight fortnightly programming contests with a season leaderboard.",
    participants: [
      { role: "INDIVIDUAL", who: ["events"], result: "Season runner-up", position: "Second" },
      { role: "INDIVIDUAL", who: ["high", "BTCSE-2024-A#9", "BTCSE-2025-A#2", "MCA-2025-A#5"], result: "Participated" },
    ] },
  { name: "Smart India Hackathon Internal Round 2026", category: "HACKATHON", organizer: "Innovation Cell", start: "2026-09-08", end: "2026-09-09", venue: "Main Auditorium", description: "Internal selection round for the national hackathon.",
    participants: [
      { role: "TEAM_MEMBER", who: ["events", "BTCSE-2024-B#2", "BTECE-2024-A#7", "BTME-2024-A#3"], team: "Smart Moves", result: "Selected for nationals", position: "Finalist" },
      { role: "TEAM_MEMBER", who: ["BTCSE-2023-A#6", "BTCSE-2023-A#7"], team: "Data Drift", result: "Participated" },
    ] },
  { name: "Cybersecurity Awareness Seminar", category: "WORKSHOP_SEMINAR", organizer: "Department of CSE", start: "2026-10-15", end: "2026-10-15", venue: "Seminar Hall 1", description: "Industry speaker session on phishing, passwords and safe practices.",
    participants: [{ role: "INDIVIDUAL", who: ["pending", "average", "BTCSE-2025-A#5", "BTAIML-2024-A#7"], result: "Attended" }] },
  { name: "Management Case Study Competition", category: "TECHNICAL_COMPETITION", organizer: "School of Management Studies", start: "2026-11-07", end: "2026-11-07", venue: "Management Block", description: "Case analysis and presentation competition for MBA students.",
    participants: [{ role: "TEAM_MEMBER", who: ["MBA-2025-A#1", "MBA-2025-A#4", "MBA-2025-A#8"], team: "Strategy Six", result: "Winner", position: "First" }] },
  { name: "Annual Sports Meet 2026", category: "SPORTS", organizer: "Department of Physical Education", start: "2026-11-18", end: "2026-11-20", venue: "College Sports Ground", description: "Athletics, cricket, football and badminton across all departments.",
    participants: [
      { role: "REPRESENTATIVE", who: ["BTECE-2024-A#8", "BTECE-2024-A#9", "BTME-2025-A#2"], team: "Electronics Eagles", result: "Semi-finalist" },
      { role: "INDIVIDUAL", who: ["average", "BTCSE-2025-A#7"], result: "Participated" },
    ] },
  { name: "National Technical Symposium 2026", category: "TECHNICAL_COMPETITION", organizer: "Technical Council", start: addDays(TODAY, -1), end: addDays(TODAY, 2), venue: "Engineering Block", description: "Four-day symposium with paper presentations, project expo and guest lectures (in progress).",
    participants: [
      { role: "VOLUNTEER", who: ["events", "BTCSE-2024-A#4", "BTECE-2025-A#2"] },
      { role: "INDIVIDUAL", who: ["high", "BTCSE-2023-A#3", "MCA-2025-A#2"] },
    ] },
  { name: "Career Readiness Workshop Series", category: "WORKSHOP_SEMINAR", organizer: "Training and Placement Cell", start: "2027-01-20", end: "2027-01-22", venue: "Seminar Hall 1", description: "Resume building, aptitude practice and mock group discussions (upcoming)." },
  { name: "Utsav Inter-College Cultural Festival 2027", category: "CULTURAL", organizer: "Cultural Committee", start: "2027-02-12", end: "2027-02-14", venue: "Open Air Theatre", description: "Annual inter-college cultural festival (upcoming)." },
  { name: "Industry-Academia Summit 2027", category: "INSTITUTIONAL", organizer: "Dean's Office", start: "2027-03-05", end: "2027-03-05", venue: "Main Auditorium", description: "Panel discussions with industry leaders on curriculum and internships (upcoming)." },
  { name: "Alumni Meet 2026", category: "INSTITUTIONAL", organizer: "Alumni Association", start: "2026-12-27", end: "2026-12-27", venue: "Main Auditorium", description: "Annual alumni reunion.", cancelled: "Postponed to the next term because of the examination schedule." },
];

type Flow = "approved" | "review" | "pending" | "correction" | "resubmitted" | "rejected" | "staff";
interface AchDef {
  who: Sel;
  title: string;
  category: string;
  level: string;
  date: string;
  flow: Flow;
  event?: string;
  position?: string;
  description?: string;
  organizer?: string;
  reviewer?: string;
  doc?: boolean;
  remarks?: string;
  award?: string;
}

const ACHIEVEMENTS: AchDef[] = [
  { who: "high", title: "Winner, Smart Innovation Hackathon 2025", category: "HACKATHON", level: "INSTITUTIONAL", date: "2025-09-14", flow: "staff", event: "Smart Innovation Hackathon 2025", position: "First", award: "Cash prize and incubation support" },
  { who: "high", title: "Google Cloud Arcade Certification", category: "CERTIFICATION", level: "INTERNATIONAL", date: "2026-05-18", flow: "approved", reviewer: "hod.cse", doc: true, description: "Completed the cloud skills challenge and earned the certification." },
  { who: "high", title: "Paper presented at IEEE Student Technical Conference", category: "TECHNICAL", level: "NATIONAL", date: "2026-03-28", flow: "approved", reviewer: "events1", doc: true, description: "Presented a paper on efficient graph partitioning.", organizer: "IEEE Student Branch" },
  { who: "high", title: "Best Outgoing Project, Department of CSE", category: "INSTITUTIONAL_AWARD", level: "INSTITUTIONAL", date: "2026-06-10", flow: "staff", award: "Department gold medal" },
  { who: "events", title: "Winner, Smart Innovation Hackathon 2025", category: "HACKATHON", level: "INSTITUTIONAL", date: "2025-09-14", flow: "staff", event: "Smart Innovation Hackathon 2025", position: "First" },
  { who: "events", title: "Runner-up, Coding Club Contest Series Season 3", category: "TECHNICAL", level: "INSTITUTIONAL", date: "2026-10-25", flow: "approved", event: "Coding Club Contest Series - Season 3", reviewer: "events1", doc: true, position: "Second" },
  { who: "events", title: "Core organiser, Techfest Aarambh 2025", category: "CONTRIBUTION", level: "INSTITUTIONAL", date: "2025-10-05", flow: "approved", event: "Techfest Aarambh 2025", reviewer: "hod.cse" },
  { who: "events", title: "Selected for Smart India Hackathon national round", category: "HACKATHON", level: "NATIONAL", date: "2026-09-09", flow: "review", event: "Smart India Hackathon Internal Round 2026", reviewer: "events2", doc: true },
  { who: "pending", title: "AWS Certified Cloud Practitioner", category: "CERTIFICATION", level: "INTERNATIONAL", date: "2026-11-02", flow: "pending", doc: true, description: "Passed the foundational cloud certification." },
  { who: "pending", title: "Paper presentation at state-level symposium", category: "TECHNICAL", level: "STATE", date: "2026-10-09", flow: "correction", reviewer: "hod.cse", doc: true, remarks: "Please attach the presentation certificate; the uploaded file shows only the registration." },
  { who: "pending", title: "Volunteer, Cloud-Native Development Workshop", category: "CONTRIBUTION", level: "INSTITUTIONAL", date: "2026-03-14", flow: "resubmitted", event: "Cloud-Native Development Workshop", reviewer: "events1", doc: true, remarks: "Add the coordinator's name and the hours volunteered." },
  { who: "pending", title: "Open-source contribution recognition", category: "TECHNICAL", level: "INTERNATIONAL", date: "2026-07-20", flow: "rejected", reviewer: "events2", remarks: "The linked repository does not show the claimed contribution; the pull request is still open." },
  { who: "recognition", title: "First place, classical dance, Rang Cultural Fiesta 2026", category: "CULTURAL", level: "INTER_COLLEGE", date: "2026-02-07", flow: "approved", event: "Rang Cultural Fiesta 2026", reviewer: "events1", doc: true, position: "First" },
  { who: "recognition", title: "Dean's List, 2025-26", category: "ACADEMIC", level: "INSTITUTIONAL", date: "2026-07-05", flow: "staff", award: "Top 5% of the cohort" },
  { who: "average", title: "NPTEL certification: Programming, Data Structures and Algorithms", category: "CERTIFICATION", level: "NATIONAL", date: "2026-04-30", flow: "approved", reviewer: "hod.cse", doc: true },
  { who: "BTECE-2024-A#6", title: "Runner-up, Inter-College Robotics Challenge 2026", category: "TECHNICAL", level: "INTER_COLLEGE", date: "2026-04-19", flow: "staff", event: "Inter-College Robotics Challenge 2026", position: "Second" },
  { who: "BTME-2024-A#1", title: "Runner-up, Inter-College Robotics Challenge 2026", category: "TECHNICAL", level: "INTER_COLLEGE", date: "2026-04-19", flow: "staff", event: "Inter-College Robotics Challenge 2026", position: "Second" },
  { who: "BTME-2024-A#6", title: "Runner-up, Inter-College Robotics Challenge 2026", category: "TECHNICAL", level: "INTER_COLLEGE", date: "2026-04-19", flow: "approved", event: "Inter-College Robotics Challenge 2026", reviewer: "hod.me", doc: true, position: "Second" },
  { who: "MBA-2025-A#1", title: "Winner, Management Case Study Competition", category: "ACADEMIC", level: "INSTITUTIONAL", date: "2026-11-07", flow: "staff", event: "Management Case Study Competition", position: "First" },
  { who: "MBA-2025-A#4", title: "Winner, Management Case Study Competition", category: "ACADEMIC", level: "INSTITUTIONAL", date: "2026-11-07", flow: "staff", event: "Management Case Study Competition", position: "First" },
  { who: "MBA-2025-A#8", title: "Winner, Management Case Study Competition", category: "ACADEMIC", level: "INSTITUTIONAL", date: "2026-11-07", flow: "pending", event: "Management Case Study Competition", doc: true },
  { who: "BTCSE-2024-A#3", title: "Runner-up, Smart Innovation Hackathon 2025", category: "HACKATHON", level: "INSTITUTIONAL", date: "2025-09-14", flow: "approved", event: "Smart Innovation Hackathon 2025", reviewer: "events2", doc: true, position: "Second" },
  { who: "BTECE-2025-A#3", title: "Inter-department football team captain", category: "LEADERSHIP", level: "INSTITUTIONAL", date: "2026-11-20", flow: "review", reviewer: "hod.ece" },
  { who: "MCA-2025-A#3", title: "Microsoft Azure Fundamentals certification", category: "CERTIFICATION", level: "INTERNATIONAL", date: "2026-08-12", flow: "approved", reviewer: "events1", doc: true },
  { who: "BTAIML-2024-A#2", title: "Kaggle competition bronze medal", category: "TECHNICAL", level: "INTERNATIONAL", date: "2026-06-22", flow: "correction", reviewer: "events2", remarks: "Please add the leaderboard page showing your username and rank." },
  { who: "BTCSE-2025-A#4", title: "NCC 'B' certificate", category: "LEADERSHIP", level: "NATIONAL", date: "2026-05-15", flow: "rejected", reviewer: "events1", remarks: "The certificate number cannot be matched with the unit record. Please contact the NCC office." },
];

export async function seedEvents(all: StudentDef[]): Promise<void> {
  const coordinator = await actorFor(email("events1"));
  const eventId = new Map<string, string>();

  for (const e of EVENTS) {
    const found = await prisma.event.findFirst({ where: { name: e.name }, select: { id: true } });
    if (found) {
      existing("events");
      eventId.set(e.name, found.id);
    } else {
      await attempt(`event ${e.name}`, async () => {
        const view = await createEvent(coordinator, eventInputSchema.parse({ name: e.name, category: e.category, organizer: e.organizer, startDate: e.start, endDate: e.end, venue: e.venue, description: e.description, participationMode: e.mode ?? "INDIVIDUAL_OR_TEAM" }));
        eventId.set(e.name, view.id);
        created("events");
        if (e.cancelled) await cancelEvent(coordinator, view.id, e.cancelled);
      });
    }
    const id = eventId.get(e.name);
    if (!id || !e.participants?.length) continue;
    if (await prisma.eventParticipation.count({ where: { eventId: id } })) {
      existing("participations");
      continue;
    }
    for (const group of e.participants) {
      const students = await resolveMany(all, group.who);
      if (!students.length) continue;
      await attempt(`participation ${e.name}`, async () => {
        const mates = students.map((s) => s.def.name);
        await addParticipants(coordinator, addParticipantsSchema.parse({ eventId: id, studentIds: students.map((s) => s.actor.userId), role: group.role, teamName: group.team, teamMembers: group.team ? mates : undefined, result: group.result, position: group.position }));
        created("participations", students.length);
      });
    }
  }

  const upload = async (student: Actor, achievementId: string, title: string) => {
    await uploadDocument(student, { type: "ACHIEVEMENT", id: achievementId }, "CERTIFICATE", demoFile("certificate.pdf", title));
    created("achievement documents");
  };

  for (const a of ACHIEVEMENTS) {
    const student = await resolveStudent(all, a.who);
    if (!student) continue;
    await attempt(`achievement ${a.title}`, async () => {
      const base = { title: a.title, category: a.category, level: a.level, achievementDate: a.date, description: a.description, organizer: a.organizer, position: a.position, eventId: a.event ? eventId.get(a.event) : undefined };
      let row = await prisma.achievement.findFirst({ where: { studentId: student.actor.userId, title: a.title }, select: { id: true, status: true, version: true, _count: { select: { documents: true } } } });
      if (row) existing("achievements");
      else if (a.flow === "staff") {
        await createAchievement(coordinator, achievementCreateSchema.parse({ ...base, studentId: student.actor.userId, awardDetails: a.award }));
        created("achievements");
        return;
      } else {
        const view = await submitAchievement(student.actor, achievementSubmitSchema.parse(base));
        created("achievements");
        row = { id: view.id, status: "PENDING_VERIFICATION", version: 1, _count: { documents: 0 } };
      }
      if (a.flow === "staff") return;

      // Every step below is conditional on the record's current state, so an interrupted run resumes where it stopped.
      if (a.doc && row._count.documents === 0) await upload(student.actor, row.id, a.title);
      const reviewer = await actorFor(email(a.reviewer ?? "events1"));
      const decide = async (decision: "APPROVE" | "REJECT" | "REQUEST_CORRECTION" | "START_REVIEW", remarks?: string) => {
        const v = await reviewAchievement(reviewer, row!.id, reviewSchema.parse({ decision, remarks }));
        row!.status = v.status;
      };
      const open = () => row!.status === "PENDING_VERIFICATION" || row!.status === "UNDER_REVIEW";
      switch (a.flow) {
        case "review":
          if (row.status === "PENDING_VERIFICATION") await decide("START_REVIEW");
          break;
        case "approved":
          if (row.status === "PENDING_VERIFICATION") await decide("START_REVIEW");
          if (row.status === "UNDER_REVIEW") await decide("APPROVE", "Certificate checked against the issuing body's record.");
          break;
        case "rejected":
          if (open()) await decide("REJECT", a.remarks);
          break;
        case "correction":
          if (open()) await decide("REQUEST_CORRECTION", a.remarks);
          break;
        case "resubmitted":
          if (open() && row.version === 1) await decide("REQUEST_CORRECTION", a.remarks);
          if (row.status === "CORRECTION_REQUESTED") {
            const v = await updateAchievement(student.actor, row.id, achievementUpdateSchema.parse({ description: "Added the coordinator's name and 6 volunteering hours, with the updated certificate." }));
            row.status = v.status;
            row.version = v.version;
          }
          if (row.status === "PENDING_VERIFICATION" && row.version > 1) await decide("APPROVE", "Details now match the workshop attendance record.");
          break;
      }
    });
  }
  log("  events done");
}
