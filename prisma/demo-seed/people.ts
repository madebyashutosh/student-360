import { randomUUID } from "node:crypto";
import { createUser, createUserSchema, updateUser, updateUserSchema } from "@/modules/users";
import { createStudent, createStudentSchema } from "@/modules/students";
import type { Actor } from "@/lib/permissions/types";
import { email } from "./config";
import { STAFF, type StudentDef } from "./catalog";
import type { Structure } from "./structure";
import { actorFor, activateAccount, attempt, created, demoPasswordHash, existing, prisma } from "./runtime";

/** The very first administrator cannot be created through a service (nobody is authorised yet), so it is bootstrapped like prisma/seed.ts does. */
export async function bootstrapAdmin(): Promise<Actor> {
  const def = STAFF[0];
  const addr = email(def.local);
  let user = await prisma.user.findUnique({ where: { email: addr } });
  if (!user) {
    const id = randomUUID();
    user = await prisma.user.create({
      data: {
        id,
        name: def.name,
        email: addr,
        emailVerified: true,
        accounts: { create: { id: randomUUID(), accountId: id, providerId: "credential", password: await demoPasswordHash() } },
        roles: { create: [{ role: "ADMINISTRATOR" }] },
        profile: { create: { status: "ACTIVE", activatedAt: new Date(), institutionalId: def.institutionalId } },
      },
    });
    created("staff accounts");
  } else existing("staff accounts");
  return actorFor(addr);
}

export async function seedStaff(admin: Actor, structure: Structure): Promise<void> {
  for (const def of STAFF.slice(1)) {
    const addr = email(def.local);
    if (await prisma.user.findUnique({ where: { email: addr } })) {
      existing("staff accounts");
      continue;
    }
    await attempt(`staff ${addr}`, async () => {
      const { id } = await createUser(
        admin,
        createUserSchema.parse({
          name: def.name,
          email: addr,
          roles: [def.role],
          status: "PENDING_ACTIVATION",
          institutionalId: def.institutionalId,
          departmentId: def.dept ? structure.deptId[def.dept] : null,
          phone: null,
        }),
      );
      await activateAccount(id);
      created("staff accounts");
    });
  }
}

const GUARDIAN_FIRST = ["Rajesh", "Sunil", "Anita", "Vijay", "Sangeeta", "Mahesh", "Lata", "Ramesh", "Geeta", "Dinesh", "Usha", "Prakash"];

export async function seedStudents(admin: Actor, structure: Structure, students: StudentDef[]): Promise<void> {
  const departmentOf = (program: string) => (program === "BTECE" ? "ECE" : program === "BTME" ? "ME" : program === "MBA" ? "MGT" : "CSE");
  for (const st of students) {
    const addr = email(st.emailLocal);
    if (await prisma.user.findUnique({ where: { email: addr } })) {
      existing("students");
      continue;
    }
    await attempt(`student ${addr}`, async () => {
      const c = st.cohort;
      const incomplete = !st.persona && st.seq % 7 === 0; // a few profiles deliberately miss details, to show completion states
      const noGuardian = !st.persona && st.seq % 11 === 0;
      const phone = `+91 9${String(1000000000 + (st.admissionNumber.length * 7919 + st.seq * 104729 + c.admissionYear) % 899999999).slice(0, 9)}`;
      const guardianName = `${GUARDIAN_FIRST[(st.seq + c.admissionYear) % 12]} ${st.name.split(" ").slice(-1)[0]}`;
      const input = createStudentSchema.parse({
        name: st.name,
        email: addr,
        accountStatus: "PENDING_ACTIVATION",
        admissionNumber: st.admissionNumber,
        institutionalId: st.institutionalId,
        admissionYear: c.admissionYear,
        admissionDate: `${c.admissionYear}-07-${String(10 + (st.seq % 10)).padStart(2, "0")}`,
        dateOfBirth: incomplete ? null : `${c.admissionYear - 18 - (st.seq % 2)}-${String(1 + (st.seq * 5) % 12).padStart(2, "0")}-${String(1 + (st.seq * 3) % 27).padStart(2, "0")}`,
        gender: st.female ? "FEMALE" : "MALE",
        personalEmail: incomplete ? null : `${st.emailLocal.replace(/\./g, "_")}@mail.${email("x").split("@")[1]}`,
        phone: incomplete ? null : phone,
        departmentId: structure.deptId[departmentOf(c.program)],
        sectionId: structure.sectionId[c.key],
        semester: c.currentSemester ?? (c.program === "BTCSE" ? 8 : 4),
        academicStatus: c.currentSemester === null ? "GRADUATED" : st.persona === "atrisk" ? "ACTIVE" : "ACTIVE",
        guardian: noGuardian ? null : { name: guardianName, relationship: st.female ? "Father" : "Father", phone: phone.replace(/\d$/, "1"), email: null },
        emergency: noGuardian ? null : { name: `${GUARDIAN_FIRST[(st.seq + 3) % 12]} ${st.name.split(" ").slice(-1)[0]}`, relationship: "Mother", phone: phone.replace(/\d$/, "2"), email: null },
      });
      const { id } = await createStudent(admin, input);
      await activateAccount(id);
      created("students");
    });
  }
}

/** Gives one faculty member the mentor role too, through the user service, so a real role-change audit entry exists. */
export async function seedRoleChange(admin: Actor): Promise<void> {
  const addr = email("faculty2.cse");
  const user = await prisma.user.findUnique({ where: { email: addr }, select: { id: true, name: true, roles: { select: { role: true } }, profile: { select: { institutionalId: true, departmentId: true, phone: true } } } });
  if (!user || user.roles.some((r) => r.role === "MENTOR")) return;
  await attempt("role change", async () => {
    await updateUser(
      admin,
      user.id,
      updateUserSchema.parse({ name: user.name, roles: [...user.roles.map((r) => r.role), "MENTOR"], institutionalId: user.profile?.institutionalId, departmentId: user.profile?.departmentId, phone: user.profile?.phone }),
    );
  });
}
