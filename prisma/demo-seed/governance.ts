import { setRolePermission, setRolePermissionSchema } from "@/modules/access";
import { auditQuerySchema, listAuditLogs } from "@/modules/audit";
import * as conduct from "@/modules/conduct";
import * as events from "@/modules/events";
import * as placements from "@/modules/placements";
import * as recognition from "@/modules/recognition";
import { updateStudent, updateStudentSchema } from "@/modules/students";
import type { Actor } from "@/lib/permissions/types";
import { email } from "./config";
import { actorFor, attempt, created, existing, log, prisma } from "./runtime";

/**
 * Governance activity produced by the real services, so every audit entry is genuine: a reversible permission change,
 * views of supporting documents by authorised staff, a profile edit, and a visit to the audit log itself.
 */
export async function seedGovernance(admin: Actor): Promise<void> {
  const demoActors = await prisma.user.findMany({ where: { email: { endsWith: "@demo.student360.example" } }, select: { id: true } });
  const demoIds = demoActors.map((u) => u.id);
  const already = (action: string) => prisma.auditLog.count({ where: { action, actorId: { in: demoIds } } });

  // Permission/configuration change: widen and restore one benign grant, as an administrator reviewing access would.
  if (!(await already("PERMISSION_CHANGED"))) {
    await attempt("permission change", async () => {
      const before = (await prisma.rolePermission.findMany({ where: { role: "ACADEMIC_COORDINATOR", moduleKey: "reports" }, select: { action: true } })).map((r) => r.action);
      await setRolePermission(admin, setRolePermissionSchema.parse({ role: "ACADEMIC_COORDINATOR", moduleKey: "reports", actions: [...new Set([...before, "VIEW", "EXPORT"])] }));
      await setRolePermission(admin, setRolePermissionSchema.parse({ role: "ACADEMIC_COORDINATOR", moduleKey: "reports", actions: before }));
      created("permission changes", 2);
    });
  } else existing("permission changes");

  // Profile edit by an administrator, which also fills the profile's last-updated provenance.
  const target = await prisma.user.findUnique({ where: { email: email("rohan.verma") }, select: { id: true, name: true, profile: { select: { institutionalId: true, departmentId: true } }, studentProfile: true } });
  if (target?.studentProfile && !target.studentProfile.updatedById) {
    await attempt("student update", async () => {
      const sp = target.studentProfile!;
      const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
      await updateStudent(admin, target.id, updateStudentSchema.parse({ name: target.name, institutionalId: target.profile?.institutionalId, departmentId: target.profile?.departmentId, sectionId: sp.sectionId, semester: sp.semester, admissionNumber: sp.admissionNumber, admissionYear: sp.admissionYear, admissionDate: day(sp.admissionDate), dateOfBirth: day(sp.dateOfBirth), gender: sp.gender, personalEmail: sp.personalEmail, phone: "+91 98765 43210", academicStatus: sp.academicStatus }));
      created("student updates");
    });
  }

  // Document access: every view is audited by the owning module.
  const view = async (label: string, actionName: string, run: () => Promise<unknown>) => {
    if (await already(actionName)) return existing(`${label} views`);
    await attempt(`${label} view`, async () => {
      await run();
      created("document views");
    });
  };
  const staff = await actorFor(email("placement1"));
  const hodCse = await actorFor(email("hod.cse"));
  const hodMe = await actorFor(email("hod.me"));
  const coordinator = await actorFor(email("events1"));
  await view("placement document", "PLACEMENT_DOCUMENT_VIEWED", async () => {
    const doc = await prisma.placementDocument.findFirst({ where: { removedAt: null, uploadedById: { in: demoIds } }, select: { id: true } });
    if (doc) await placements.getDocumentUrl(staff, doc.id);
  });
  await view("event document", "EVENT_DOCUMENT_VIEWED", async () => {
    const doc = await prisma.eventDocument.findFirst({ where: { removedAt: null, uploadedById: { in: demoIds } }, select: { id: true } });
    if (doc) await events.getDocumentUrl(coordinator, doc.id);
  });
  await view("recognition document", "RECOGNITION_DOCUMENT_VIEWED", async () => {
    const doc = await prisma.recognitionDocument.findFirst({ where: { removedAt: null, uploadedById: { in: demoIds } }, select: { id: true } });
    if (doc) await recognition.getDocumentUrl(hodCse, doc.id);
  });
  await view("conduct document", "CONDUCT_DOCUMENT_VIEWED", async () => {
    const doc = await prisma.conductDocument.findFirst({ where: { removedAt: null, uploadedById: { in: demoIds } }, select: { id: true, case: { select: { reviewerId: true } } } });
    if (doc) await conduct.getDocumentUrl(doc.case.reviewerId === hodMe.userId ? hodMe : await actorFor(email("hod.ece")), doc.id);
  });

  // Visiting the audit log is itself audited.
  if (!(await already("AUDIT_LOG_VIEWED"))) {
    await attempt("audit view", async () => {
      await listAuditLogs(admin, auditQuerySchema.parse({ pageSize: 25 }));
      created("audit log views");
    });
  }
  log("  governance activity done");
}
