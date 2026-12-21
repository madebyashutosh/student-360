import { createRecognition, recognitionCreateSchema, recognitionStatusSchema, setRecognitionStatus, uploadDocument } from "@/modules/recognition";
import type { DeptKey, StudentDef } from "./catalog";
import { email } from "./config";
import { resolveStudent, type Sel } from "./lookup";
import type { Structure } from "./structure";
import { actorFor, attempt, created, demoFile, existing, log, prisma } from "./runtime";

interface Def {
  who: Sel;
  category: string;
  badge?: string;
  title: string;
  date: string;
  by: string;
  authority: string;
  dept?: DeptKey;
  remarks?: string;
  doc?: boolean;
  withdraw?: string;
}

const R: Def[] = [
  // Recognition-history persona
  { who: "recognition", category: "ACADEMIC_EXCELLENCE", badge: "Academic Topper", title: "Topper, first-year B.Tech CSE", date: "2026-07-05", by: "hod.cse", authority: "Head of Department", dept: "CSE", remarks: "Highest SGPA in the batch across both semesters.", doc: true },
  { who: "recognition", category: "ACADEMIC_EXCELLENCE", badge: "Dean's List", title: "Dean's List, 2025-26", date: "2026-07-12", by: "dean.engg", authority: "Dean, School of Engineering and Technology", dept: "CSE" },
  { who: "recognition", category: "LEADERSHIP", badge: "Student Leader", title: "Class representative of the year", date: "2026-04-20", by: "faculty1.cse", authority: "Faculty advisor", dept: "CSE", remarks: "Coordinated course feedback and exam-schedule requests for 60 students." },
  { who: "recognition", category: "SPORTS_CULTURAL", badge: "Cultural Achievement", title: "Classical dance winner, Rang 2026", date: "2026-02-08", by: "admin", authority: "Cultural Committee", doc: true },
  { who: "recognition", category: "VOLUNTEERING", badge: "Community Volunteer", title: "Literacy drive volunteer", date: "2026-09-02", by: "events2", authority: "NSS Unit", remarks: "Taught weekend classes for 12 weeks." },
  { who: "recognition", category: "DISCIPLINE", badge: "Perfect Punctuality", title: "Perfect punctuality, semester 1", date: "2026-01-15", by: "hod.cse", authority: "Department of CSE", dept: "CSE", withdraw: "Recorded against the wrong semester; the corrected entry replaces it." },
  // High performer
  { who: "high", category: "INNOVATION", badge: "Innovation Award", title: "Campus Waste-Tracker project", date: "2026-05-10", by: "hod.cse", authority: "Head of Department", dept: "CSE", doc: true },
  { who: "high", category: "REPRESENTATION", badge: "Institutional Ambassador", title: "Institution representative at the national hackathon", date: "2026-09-30", by: "dean.engg", authority: "Dean's Office", dept: "CSE" },
  { who: "high", category: "ACADEMIC_EXCELLENCE", badge: "Subject Excellence", title: "Highest marks in Machine Learning", date: "2026-07-01", by: "faculty3.cse", authority: "Department of CSE", dept: "CSE" },
  // Events participant
  { who: "events", category: "INNOVATION", badge: "Outstanding Contribution", title: "Techfest core organiser", date: "2025-10-08", by: "admin", authority: "Technical Council", doc: true },
  { who: "events", category: "REPRESENTATION", badge: "Represented the Institution", title: "Represented the college at the national hackathon", date: "2026-10-12", by: "events2", authority: "Innovation Cell" },
  // Other departments
  { who: "BTCSE-2024-A#3", category: "INNOVATION", badge: "Innovation Award", title: "Best project, semester 4 mini project", date: "2026-06-15", by: "hod.cse", authority: "Head of Department", dept: "CSE" },
  { who: "BTCSE-2024-A#9", category: "ACADEMIC_EXCELLENCE", badge: "Subject Excellence", title: "Highest marks in Operating Systems", date: "2026-07-03", by: "faculty2.cse", authority: "Department of CSE", dept: "CSE" },
  { who: "BTCSE-2024-B#2", category: "VOLUNTEERING", badge: "Social Impact", title: "Blood donation camp coordinator", date: "2026-08-14", by: "events2", authority: "NSS Unit" },
  { who: "BTECE-2024-A#2", category: "ACADEMIC_EXCELLENCE", badge: "Academic Topper", title: "Topper, B.Tech ECE semester 4", date: "2026-07-06", by: "hod.ece", authority: "Head of Department", dept: "ECE", doc: true },
  { who: "BTECE-2024-A#6", category: "INNOVATION", badge: "Innovation Award", title: "Autonomous line-follower design", date: "2026-04-25", by: "faculty1.ece", authority: "Department of ECE", dept: "ECE" },
  { who: "BTECE-2025-A#3", category: "LEADERSHIP", badge: "Student Leader", title: "Football team captain", date: "2026-11-21", by: "events1", authority: "Department of Physical Education" },
  { who: "BTECE-2025-A#5", category: "DISCIPLINE", badge: "Exemplary Discipline", title: "Exemplary conduct in laboratory sessions", date: "2026-10-30", by: "faculty2.ece", authority: "Department of ECE", dept: "ECE" },
  { who: "BTME-2024-A#1", category: "INNOVATION", badge: "Innovation Award", title: "Robotics challenge, second place", date: "2026-04-22", by: "hod.me", authority: "Head of Department", dept: "ME", doc: true },
  { who: "BTME-2024-A#4", category: "SPORTS_CULTURAL", badge: "Sports Achievement", title: "Inter-department cricket champion", date: "2025-11-22", by: "events1", authority: "Department of Physical Education" },
  { who: "BTME-2025-A#2", category: "SPORTS_CULTURAL", badge: "Sports Achievement", title: "Semi-finalist, Annual Sports Meet 2026", date: "2026-11-20", by: "events2", authority: "Department of Physical Education" },
  { who: "BTME-2024-A#7", category: "VOLUNTEERING", badge: "Community Volunteer", title: "Road-safety awareness drive", date: "2026-09-18", by: "faculty1.me", authority: "NSS Unit", dept: "ME" },
  { who: "MBA-2025-A#1", category: "ACADEMIC_EXCELLENCE", badge: "Academic Topper", title: "Topper, MBA first year", date: "2026-07-08", by: "hod.mgt", authority: "Head of Department", dept: "MGT", doc: true },
  { who: "MBA-2025-A#4", category: "LEADERSHIP", badge: "Initiative Award", title: "Industry-interaction series organiser", date: "2026-09-25", by: "faculty1.mgt", authority: "Department of Management Studies", dept: "MGT" },
  { who: "MBA-2025-A#8", category: "REPRESENTATION", badge: "Represented the Institution", title: "Represented the institute at the B-school fest", date: "2026-10-10", by: "faculty2.mgt", authority: "Department of Management Studies", dept: "MGT" },
  { who: "MBA-2025-A#2", category: "SPORTS_CULTURAL", badge: "Cultural Achievement", title: "Naad Ensemble, third place", date: "2026-02-08", by: "events2", authority: "Cultural Committee" },
  { who: "MCA-2025-A#3", category: "INNOVATION", badge: "Outstanding Contribution", title: "Open-source maintainer for the campus portal", date: "2026-08-20", by: "hod.cse", authority: "Head of Department", dept: "CSE" },
  { who: "MCA-2025-A#5", category: "ACADEMIC_EXCELLENCE", badge: "Subject Excellence", title: "Highest marks in Advanced Python", date: "2026-07-02", by: "faculty4.cse", authority: "Department of CSE", dept: "CSE" },
  { who: "BTCSE-2022-A#1", category: "ACADEMIC_EXCELLENCE", badge: "Academic Topper", title: "Gold medallist, B.Tech CSE 2022-26", date: "2026-06-25", by: "dean.engg", authority: "Dean, School of Engineering and Technology", dept: "CSE", doc: true },
  { who: "BTCSE-2022-A#3", category: "LEADERSHIP", badge: "Student Leader", title: "Placement committee student coordinator", date: "2025-12-10", by: "admin", authority: "Training and Placement Cell", withdraw: "Entered for the wrong student; recorded again under the correct name." },
  { who: "BTCSE-2025-A#6", category: "DISCIPLINE", badge: "Perfect Punctuality", title: "Perfect punctuality, semester 2", date: "2026-05-30", by: "faculty5.cse", authority: "Department of CSE", dept: "CSE" },
];

export async function seedRecognition(structure: Structure, all: StudentDef[]): Promise<void> {
  const categories = await prisma.recognitionCategory.findMany({ include: { badges: true } });
  for (const d of R) {
    const student = await resolveStudent(all, d.who);
    if (!student) continue;
    const category = categories.find((c) => c.code === d.category);
    const badge = category?.badges.find((b) => b.name === d.badge);
    if (!category) continue;
    await attempt(`recognition ${d.title}`, async () => {
      const issuer = await actorFor(email(d.by));
      let row = await prisma.studentRecognition.findFirst({ where: { studentId: student.actor.userId, title: d.title }, select: { id: true, status: true, _count: { select: { documents: true } } } });
      if (row) existing("recognitions");
      else {
        const view = await createRecognition(
          issuer,
          recognitionCreateSchema.parse({ studentId: student.actor.userId, categoryId: category.id, badgeId: badge?.id ?? null, title: d.title, remarks: d.remarks ?? null, recognitionDate: d.date, issuingDepartmentId: d.dept ? structure.deptId[d.dept] : null, issuingAuthority: d.authority }),
        );
        created("recognitions");
        row = { id: view.id, status: "ACTIVE", _count: { documents: 0 } };
      }
      // The follow-up steps are checked on every run, so a run interrupted after creation is completed next time.
      if (d.doc && row._count.documents === 0) {
        await uploadDocument(issuer, row.id, demoFile("certificate.pdf", d.title));
        created("recognition documents");
      }
      if (d.withdraw && row.status === "ACTIVE") await setRecognitionStatus(issuer, row.id, recognitionStatusSchema.parse({ status: "WITHDRAWN", reason: d.withdraw }));
    });
  }
  log("  recognition done");
}
