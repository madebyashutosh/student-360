import { createPlacement, placementCreateSchema, placementUpdateSchema, reviewPlacement, reviewSchema, updatePlacement, uploadDocument } from "@/modules/placements";
import type { StudentDef } from "./catalog";
import { email } from "./config";
import { resolveStudent, type Sel } from "./lookup";
import { actorFor, attempt, created, demoFile, existing, log, prisma } from "./runtime";

type Status = "OFFERED" | "ACCEPTED" | "JOINED" | "DECLINED" | "WITHDRAWN";
interface Def {
  who: Sel;
  company: string;
  role: string;
  status: Status;
  offerYear: number;
  joiningYear?: number;
  ctc?: number;
  /** "staff": placement officer records it (verified on entry). "admin": an administrator records it, so it needs review. */
  by: "staff" | "admin";
  officer?: "placement1" | "placement2";
  review?: "verify" | "reject" | "correct" | "correct-fix-verify" | "none";
  fixCtc?: number;
  doc?: boolean;
  remarks?: string;
}

const P: Def[] = [
  // Placement-success persona: several offers, one joined, plus a correction round on another
  { who: "placement", company: "Nimbus Cloudworks", role: "Software Development Engineer", status: "JOINED", offerYear: 2025, joiningYear: 2026, ctc: 18.5, by: "staff", officer: "placement1", doc: true },
  { who: "placement", company: "Infosolve Technologies", role: "Associate Software Engineer", status: "DECLINED", offerYear: 2025, ctc: 7.2, by: "staff", officer: "placement1" },
  { who: "placement", company: "Karnataka Silicon Labs", role: "Design Engineer", status: "DECLINED", offerYear: 2025, ctc: 12, by: "staff", officer: "placement2", doc: true },
  { who: "placement", company: "Vertex Analytics", role: "Data Engineer", status: "WITHDRAWN", offerYear: 2025, ctc: 9.5, by: "admin", review: "correct-fix-verify", fixCtc: 9.8, remarks: "The package in the record (9.5 LPA) does not match the offer letter. Please correct it." },
  // High performer
  { who: "high", company: "Nimbus Cloudworks", role: "Software Development Engineer", status: "ACCEPTED", offerYear: 2026, ctc: 21, by: "staff", officer: "placement1", doc: true },
  { who: "high", company: "Orbit Fintech", role: "Backend Engineer", status: "OFFERED", offerYear: 2026, ctc: 16, by: "staff", officer: "placement2" },
  // Cohort 2022 (graduated)
  { who: "BTCSE-2022-A#2", company: "Infosolve Technologies", role: "Associate Software Engineer", status: "JOINED", offerYear: 2025, joiningYear: 2026, ctc: 7.2, by: "staff", officer: "placement1" },
  { who: "BTCSE-2022-A#3", company: "Orbit Fintech", role: "Backend Engineer", status: "JOINED", offerYear: 2025, joiningYear: 2026, ctc: 14, by: "staff", officer: "placement2", doc: true },
  { who: "BTCSE-2022-A#3", company: "Pinnacle Consulting", role: "Technology Analyst", status: "DECLINED", offerYear: 2025, ctc: 8.5, by: "staff", officer: "placement2" },
  { who: "BTCSE-2022-A#4", company: "Bharat Digital Services", role: "Systems Engineer", status: "JOINED", offerYear: 2025, joiningYear: 2026, ctc: 6.5, by: "admin", review: "verify" },
  { who: "BTCSE-2022-A#5", company: "Karnataka Silicon Labs", role: "Verification Engineer", status: "ACCEPTED", offerYear: 2026, ctc: 11.5, by: "staff", officer: "placement1" },
  { who: "BTCSE-2022-A#6", company: "Pinnacle Consulting", role: "Technology Analyst", status: "JOINED", offerYear: 2025, joiningYear: 2026, ctc: 8.5, by: "admin", review: "none", doc: true },
  { who: "BTCSE-2022-A#7", company: "Meridian Health Tech", role: "QA Engineer", status: "WITHDRAWN", offerYear: 2025, ctc: 6, by: "admin", review: "reject", remarks: "No offer letter or company confirmation was provided; the record cannot be verified." },
  // Cohort 2023 (placement season)
  { who: "BTCSE-2023-A#2", company: "Orbit Fintech", role: "Backend Engineer", status: "ACCEPTED", offerYear: 2026, ctc: 16, by: "staff", officer: "placement2" },
  { who: "BTCSE-2023-A#3", company: "Infosolve Technologies", role: "Associate Software Engineer", status: "ACCEPTED", offerYear: 2026, ctc: 7.5, by: "staff", officer: "placement1" },
  { who: "BTCSE-2023-A#3", company: "Bharat Digital Services", role: "Systems Engineer", status: "DECLINED", offerYear: 2026, ctc: 6.8, by: "staff", officer: "placement1" },
  { who: "BTCSE-2023-A#4", company: "Meridian Health Tech", role: "Software Engineer", status: "OFFERED", offerYear: 2026, ctc: 10, by: "admin", review: "none" },
  { who: "BTCSE-2023-A#5", company: "Nimbus Cloudworks", role: "Cloud Support Engineer", status: "OFFERED", offerYear: 2026, ctc: 12.5, by: "admin", review: "none", doc: true },
  { who: "BTCSE-2023-A#6", company: "Vertex Analytics", role: "Data Analyst", status: "ACCEPTED", offerYear: 2026, ctc: 8, by: "admin", review: "correct", remarks: "Please upload the signed offer letter; the attachment is unreadable." },
  { who: "BTCSE-2023-A#7", company: "Pinnacle Consulting", role: "Technology Analyst", status: "ACCEPTED", offerYear: 2026, ctc: 8.5, by: "admin", review: "verify", doc: true },
  { who: "BTCSE-2023-A#8", company: "Karnataka Silicon Labs", role: "Design Engineer", status: "OFFERED", offerYear: 2026, ctc: 12, by: "staff", officer: "placement2" },
  { who: "BTCSE-2023-A#9", company: "Bharat Digital Services", role: "Systems Engineer", status: "DECLINED", offerYear: 2026, ctc: 6.8, by: "staff", officer: "placement1" },
];

export async function seedPlacements(all: StudentDef[]): Promise<void> {
  const admin = await actorFor(email("admin"));
  for (const d of P) {
    const student = await resolveStudent(all, d.who);
    if (!student) continue;
    const key = d.company.toLowerCase().replace(/\s+/g, " ");
    await attempt(`placement ${d.who}/${d.company}`, async () => {
      let row = await prisma.placementRecord.findFirst({ where: { studentId: student.actor.userId, companyKey: key, offerYear: d.offerYear }, select: { id: true, verificationStatus: true, _count: { select: { documents: true } } } });
      if (row) existing("placement records");
      else {
        const creator = d.by === "admin" ? admin : await actorFor(email(d.officer ?? "placement1"));
        const record = await createPlacement(creator, placementCreateSchema.parse({ studentId: student.actor.userId, companyName: d.company, designation: d.role, status: d.status, offerYear: d.offerYear, joiningYear: d.joiningYear ?? null, ctcLpa: d.ctc ?? null }));
        created("placement records");
        row = { id: record.id, verificationStatus: record.verificationStatus, _count: { documents: 0 } };
      }
      const id = row.id;
      const officer = await actorFor(email(d.officer ?? (id.charCodeAt(0) % 2 ? "placement1" : "placement2")));
      // Steps depend on the record's stored state, so an interrupted run resumes where it stopped.
      if (d.doc && row._count.documents === 0) {
        await uploadDocument(officer, id, demoFile("offer-letter.pdf", `Offer letter, ${d.company}`));
        created("placement documents");
      }
      const decide = async (decision: "VERIFY" | "REJECT" | "REQUEST_CORRECTION", remarks?: string) => {
        const v = await reviewPlacement(officer, id, reviewSchema.parse({ decision, remarks }));
        row!.verificationStatus = v.verificationStatus;
      };
      const asked = async () => (await prisma.placementRecordEvent.count({ where: { placementId: id, action: "CORRECTION_REQUESTED" } })) > 0;
      switch (d.review) {
        case "verify":
          if (row.verificationStatus === "PENDING") await decide("VERIFY", "Matched with the company's confirmation email.");
          break;
        case "reject":
          if (row.verificationStatus === "PENDING") await decide("REJECT", d.remarks);
          break;
        case "correct":
          if (row.verificationStatus === "PENDING") await decide("REQUEST_CORRECTION", d.remarks);
          break;
        case "correct-fix-verify":
          if (row.verificationStatus === "PENDING" && !(await asked())) await decide("REQUEST_CORRECTION", d.remarks);
          if (row.verificationStatus === "CORRECTION_REQUESTED") {
            const v = await updatePlacement(admin, id, placementUpdateSchema.parse({ ctcLpa: d.fixCtc }));
            row.verificationStatus = v.verificationStatus;
          }
          if (row.verificationStatus === "PENDING") await decide("VERIFY", "Package now matches the offer letter.");
          break;
      }
    });
  }
  log("  placements done");
}
