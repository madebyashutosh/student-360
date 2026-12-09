import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import type { Role } from "../src/generated/prisma/enums";
import { syncModuleRegistry } from "../src/modules/access/sync";

const DEPARTMENTS = [
  { code: "CSE", name: "Computer Science & Engineering" },
  { code: "ECE", name: "Electronics & Communication" },
  { code: "MBA", name: "School of Management" },
];

const SCHOOLS = [
  { code: "SOE", name: "School of Engineering", departments: ["CSE", "ECE"] },
  { code: "SOM", name: "School of Management", departments: ["MBA"] },
];

// Clearly fake accounts, only created when SEED_DEMO_USERS=true (never in production).
const DEMO_USERS: { name: string; email: string; role: Role; id?: string; dept?: string }[] = [
  { name: "Demo Student", email: "student@example.edu", role: "STUDENT", id: "DEMO-STU-001", dept: "CSE" },
  { name: "Demo Faculty", email: "faculty@example.edu", role: "FACULTY", dept: "CSE" },
  { name: "Demo Mentor", email: "mentor@example.edu", role: "MENTOR", dept: "CSE" },
  { name: "Demo Examination Staff", email: "exam@example.edu", role: "EXAMINATION_STAFF", dept: "CSE" },
  { name: "Demo Events Coordinator", email: "events@example.edu", role: "EVENTS_COORDINATOR" },
  { name: "Demo Placement Staff", email: "placement@example.edu", role: "PLACEMENT_STAFF" },
  { name: "Demo Academic Coordinator", email: "coordinator@example.edu", role: "ACADEMIC_COORDINATOR", dept: "CSE" },
  { name: "Demo HoD", email: "hod@example.edu", role: "HOD_DEAN", dept: "CSE" },
];

// Dev seed: idempotent. Creates one administrator via Better Auth's own API so
// password hashing and account records match what Better Auth expects.
async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to seed.");
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

  try {
    const { betterAuth } = await import("better-auth");
    const { prismaAdapter } = await import("better-auth/adapters/prisma");
    const auth = betterAuth({
      secret: process.env.BETTER_AUTH_SECRET,
      baseURL: process.env.BETTER_AUTH_URL,
      database: prismaAdapter(prisma, { provider: "postgresql" }),
      emailAndPassword: { enabled: true },
    });

    await syncModuleRegistry(prisma);
    for (const d of DEPARTMENTS) {
      await prisma.department.upsert({ where: { code: d.code }, create: d, update: { name: d.name } });
    }
    for (const sc of SCHOOLS) {
      const school = await prisma.school.upsert({ where: { code: sc.code }, create: { code: sc.code, name: sc.name }, update: { name: sc.name } });
      await prisma.department.updateMany({ where: { code: { in: sc.departments } }, data: { schoolId: school.id } });
    }

    // Starter grading scheme (editable in the app); only created when none exists.
    if ((await prisma.gradingScheme.count()) === 0) {
      await prisma.gradingScheme.create({
        data: {
          code: "10-POINT",
          name: "10-point scale",
          isDefault: true,
          maxGradePoint: 10,
          cgpaAttemptPolicy: "LATEST",
          cgpaIncludesFailed: false,
          goodStandingMinCgpa: 5,
          bands: {
            create: [
              { grade: "O", minPercent: 90, gradePoints: 10, isPass: true },
              { grade: "A+", minPercent: 80, gradePoints: 9, isPass: true },
              { grade: "A", minPercent: 70, gradePoints: 8, isPass: true },
              { grade: "B+", minPercent: 60, gradePoints: 7, isPass: true },
              { grade: "B", minPercent: 50, gradePoints: 6, isPass: true },
              { grade: "C", minPercent: 40, gradePoints: 5, isPass: true },
              { grade: "F", minPercent: 0, gradePoints: 0, isPass: false },
            ],
          },
        },
      });
    }

    // Demo-only batch / division / semesters for local development; the app manages the real structure.
    async function ensureDemoPlacement() {
      const dept = await prisma.department.findUnique({ where: { code: "CSE" } });
      if (!dept) return null;
      const batch = await prisma.batch.upsert({
        where: { departmentId_name: { departmentId: dept.id, name: "2024-28" } },
        create: { departmentId: dept.id, name: "2024-28", admissionYear: 2024, startYear: 2024, expectedEndYear: 2028 },
        update: {},
      });
      const division = await prisma.division.upsert({
        where: { batchId_name: { batchId: batch.id, name: "A" } },
        create: { batchId: batch.id, name: "A" },
        update: {},
      });
      for (let n = 1; n <= 8; n++) {
        await prisma.semester.upsert({
          where: { departmentId_number: { departmentId: dept.id, number: n } },
          create: { departmentId: dept.id, number: n, name: `Semester ${n}` },
          update: {},
        });
      }
      return { batch, division };
    }
    const demoPlacement = process.env.SEED_DEMO_USERS === "true" ? await ensureDemoPlacement() : null;

    async function ensureUser(name: string, userEmail: string, pass: string, role: Role, extra: { id?: string; dept?: string } = {}) {
      let user = await prisma.user.findUnique({ where: { email: userEmail } });
      if (!user) {
        await auth.api.signUpEmail({ body: { email: userEmail, password: pass, name } });
        user = await prisma.user.findUniqueOrThrow({ where: { email: userEmail } });
      }
      const department = extra.dept ? await prisma.department.findUnique({ where: { code: extra.dept } }) : null;
      await prisma.userRole.upsert({
        where: { userId_role: { userId: user.id, role } },
        create: { userId: user.id, role },
        update: {},
      });
      await prisma.userProfile.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          status: "ACTIVE",
          activatedAt: new Date(),
          institutionalId: extra.id ?? null,
          departmentId: department?.id ?? null,
        },
        update: { status: "ACTIVE" },
      });
      if (role === "STUDENT") {
        await prisma.studentProfile.upsert({
          where: { userId: user.id },
          create: {
            userId: user.id,
            admissionNumber: "ADM-DEMO-001",
            admissionYear: new Date().getFullYear() - 1,
            batch: demoPlacement?.batch.name ?? null,
            batchId: demoPlacement?.batch.id ?? null,
            division: demoPlacement?.division.name ?? null,
            divisionId: demoPlacement?.division.id ?? null,
            semester: demoPlacement ? 3 : null,
          },
          update: {},
        });
      }
      console.log(`Seeded ${role} ${userEmail}`);
    }

    await ensureUser("Administrator", email, password, "ADMINISTRATOR");

    if (process.env.SEED_DEMO_USERS === "true") {
      const demoPassword = process.env.SEED_DEMO_PASSWORD;
      if (!demoPassword) throw new Error("Set SEED_DEMO_PASSWORD to seed demo users.");
      for (const u of DEMO_USERS) await ensureUser(u.name, u.email, demoPassword, u.role, u);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
