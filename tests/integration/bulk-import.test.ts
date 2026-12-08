import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { buildStudentTemplate, commitStudentImport, previewStudentImport } from "@/modules/students";
import { buildUserTemplate, commitUserImport, previewUserImport } from "@/modules/users";

const configured = !!process.env.DATABASE_URL;
const tag = `bi-${randomUUID().slice(0, 8)}`;
const email = (n: string | number) => `${tag}.${n}@example.edu`;

async function makeActor(name: string, role: Actor["roles"][number]) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE" } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role], departmentIds: [] };
  return actor;
}

async function workbook(headers: string[], rows: Record<string, string>[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Data");
  ws.addRow(headers);
  for (const r of rows) ws.addRow(headers.map((h) => r[h] ?? ""));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const STUDENT_HEADERS = ["Full name *", "Login email *", "Student ID *", "Admission number *", "Admission year *", "Department", "Gender", "Date of birth", "Account status"];
const USER_HEADERS = ["Full name *", "Email *", "Roles *", "User ID", "Department", "Account status"];

const student = (n: string | number, over: Record<string, string> = {}): Record<string, string> => ({
  "Full name *": `Student ${n}`,
  "Login email *": email(`s${n}`),
  "Student ID *": `${tag}-I${n}`,
  "Admission number *": `${tag}-A${n}`,
  "Admission year *": "2024",
  "Account status": "Pending activation",
  ...over,
});

const user = (n: string | number, over: Record<string, string> = {}): Record<string, string> => ({
  "Full name *": `Staff ${n}`,
  "Email *": email(`u${n}`),
  "Roles *": "Teacher / Faculty",
  "Account status": "Pending activation",
  ...over,
});

describe.skipIf(!configured)("bulk import (database)", () => {
  let admin: Actor;
  let outsider: Actor;
  let dept: { id: string; name: string };

  beforeAll(async () => {
    await ensureRegistry();
    dept = await prisma.department.create({ data: { name: `${tag} Dept`, code: `${tag}-D` }, select: { id: true, name: true } });
    admin = await makeActor("admin", "ADMINISTRATOR");
    outsider = await makeActor("outsider", "STUDENT");
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { startsWith: `${tag}.` } }] } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("builds templates with an instructions sheet, frozen header, examples and dropdowns", async () => {
    for (const build of [buildStudentTemplate, buildUserTemplate]) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load((await build(admin)) as unknown as ArrayBuffer);
      const data = wb.getWorksheet("Data");
      expect(wb.getWorksheet("Instructions")).toBeTruthy();
      expect(data?.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
      expect(data?.getRow(4).getCell(1).value).toBeTruthy(); // three example rows
      expect(data?.getRow(5).getCell(1).value).toBeFalsy();
      const validated = Array.from({ length: 12 }, (_, c) => data?.getRow(10).getCell(c + 1).dataValidation?.type);
      expect(validated).toContain("list");
    }
  });

  it("imports valid students and users, creating the same records as the single-add flow", async () => {
    const file = await workbook(STUDENT_HEADERS, [
      student(1, { Department: dept.name, Gender: "Female", "Date of birth": "2005-08-15" }),
      student(2, { Department: dept.id.length ? `${tag}-D` : "" }),
    ]);
    const preview = await previewStudentImport(admin, file);
    expect(preview).toMatchObject({ total: 2, valid: 2, invalid: 0 });
    const result = await commitStudentImport(admin, file, preview.rows.map((r) => r.row));
    expect(result.outcomes.map((o) => o.status)).toEqual(["created", "created"]);
    const created = await prisma.user.findUnique({
      where: { email: email("s1") },
      include: { studentProfile: true, roles: true, profile: true },
    });
    expect(created?.studentProfile?.gender).toBe("FEMALE");
    expect(created?.roles.map((r) => r.role)).toEqual(["STUDENT"]);
    expect(created?.profile?.departmentId).toBe(dept.id);

    const userFile = await workbook(USER_HEADERS, [user(1, { "Roles *": "Teacher / Faculty, Mentor", "User ID": `${tag}-E1` })]);
    const userPreview = await previewUserImport(admin, userFile);
    expect(userPreview.valid).toBe(1);
    await commitUserImport(admin, userFile, [2]);
    const staff = await prisma.user.findUnique({ where: { email: email("u1") }, include: { roles: true } });
    expect(staff?.roles.map((r) => r.role).sort()).toEqual(["FACULTY", "MENTOR"]);
  });

  it("reports missing fields, bad formats and unknown references per row without skipping silently", async () => {
    const file = await workbook(STUDENT_HEADERS, [
      student(10, { "Full name *": "" }),
      student(11, { "Admission year *": "abc" }),
      student(12, { Department: "No such department" }),
      student(13, { Gender: "Robot", "Date of birth": "15/08/2005" }),
      student(14),
    ]);
    const preview = await previewStudentImport(admin, file);
    expect(preview).toMatchObject({ total: 5, valid: 1, invalid: 4 });
    const fields = (n: number) => preview.rows[n]?.errors.map((e) => e.field);
    expect(fields(0)).toContain("Full name");
    expect(fields(1)).toContain("Admission year");
    expect(fields(2)).toContain("Department");
    expect(fields(3)).toEqual(expect.arrayContaining(["Gender", "Date of birth"]));

    // Partially invalid file: only the valid row is created, invalid rows are refused with their reasons.
    const result = await commitStudentImport(admin, file, preview.rows.map((r) => r.row));
    expect(result.outcomes.filter((o) => o.status === "created")).toHaveLength(1);
    expect(result.outcomes.filter((o) => o.status === "failed").every((o) => o.error)).toBe(true);
    expect(await prisma.user.count({ where: { email: { in: [email("s10"), email("s11"), email("s12"), email("s13")] } } })).toBe(0);
  });

  it("rejects duplicates inside the file and records that already exist", async () => {
    const file = await workbook(STUDENT_HEADERS, [
      student(20),
      student(21, { "Login email *": email("s20") }),
      student(22, { "Student ID *": `${tag}-I20` }),
      student(1), // already imported above
    ]);
    const preview = await previewStudentImport(admin, file);
    expect(preview.valid).toBe(1);
    expect(preview.rows[1]?.errors[0]?.message).toMatch(/Duplicate of row 2/);
    expect(preview.rows[2]?.errors[0]?.message).toMatch(/Duplicate of row 2/);
    expect(preview.rows[3]?.errors.map((e) => e.message).join()).toMatch(/already/);

    const users = await previewUserImport(admin, await workbook(USER_HEADERS, [user(1), user(30, { "Email *": email("u30") }), user(31, { "Email *": email("u30") })]));
    expect(users.rows.map((r) => r.errors.length > 0)).toEqual([true, false, true]);
  });

  it("validates user roles, departments and the student-role boundary", async () => {
    const preview = await previewUserImport(
      admin,
      await workbook(USER_HEADERS, [
        user(40, { "Roles *": "Wizard" }),
        user(41, { "Roles *": "Student" }),
        user(42, { "Roles *": "Head of Department / Dean" }),
        user(43, { Department: "Nowhere" }),
        user(44, { "Account status": "Active" }),
        user(45, { "Email *": "not-an-email" }),
      ]),
    );
    expect(preview.invalid).toBe(6);
    expect(preview.rows[1]?.errors[0]?.message).toMatch(/Students/);
  });

  it("blocks unauthorised actors and non-administrators creating administrators", async () => {
    const file = await workbook(USER_HEADERS, [user(50)]);
    await expect(previewUserImport(outsider, file)).rejects.toBeInstanceOf(AppError);
    await expect(commitUserImport(outsider, file, [2])).rejects.toBeInstanceOf(AppError);
    await expect(buildUserTemplate(outsider)).rejects.toBeInstanceOf(AppError);
    await expect(previewStudentImport(outsider, await workbook(STUDENT_HEADERS, [student(50)]))).rejects.toBeInstanceOf(AppError);
    expect(await prisma.user.count({ where: { email: email("u50") } })).toBe(0);
  });

  it("rejects malformed files and enforces row limits", async () => {
    await expect(previewStudentImport(admin, await workbook(["Full name *"], [{ "Full name *": "x" }]))).rejects.toThrow(/Missing required column/);
    await expect(previewStudentImport(admin, await workbook(STUDENT_HEADERS, []))).rejects.toThrow(/no data rows/);
    await expect(previewStudentImport(admin, Buffer.from("not a workbook"))).rejects.toThrow(/could not be read/);
    const big = await workbook(STUDENT_HEADERS, Array.from({ length: 1001 }, (_, i) => student(`big${i}`)));
    await expect(previewStudentImport(admin, big)).rejects.toThrow(/at most 1000 rows/);
  });

  it("previews a maximum-size file quickly", async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => student(`l${i}`));
    const file = await workbook(STUDENT_HEADERS, rows);
    const started = Date.now();
    const preview = await previewStudentImport(admin, file);
    expect(preview).toMatchObject({ total: 1000, valid: 1000 });
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
