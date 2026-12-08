import { prisma } from "@/lib/db/prisma";
import { commitRows, markFileDuplicates, toPreview, type ValidatedRow } from "@/lib/import/engine";
import { isBlank, isIsoDate, lookup, zodErrors } from "@/lib/import/helpers";
import type { ImportCommitResult, ImportFieldError, ImportPreview } from "@/lib/import/types";
import { buildTemplate, readSheet, type TemplateColumn } from "@/lib/import/workbook";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule, withStudentIdentity } from "@/modules/access";
import { createStudentSchema, type CreateStudentInput } from "./schemas";
import { createStudent } from "./service";
import { ACADEMIC_STATUSES, ACADEMIC_STATUS_LABELS, GENDERS, GENDER_LABELS, type AcademicStatus, type Gender } from "./shared";

const MODULE = "students";
const ACCOUNT_STATUSES = { invited: "INVITED", "pending activation": "PENDING_ACTIVATION" } as const;
const academicLabels = ACADEMIC_STATUSES.map((s) => ACADEMIC_STATUS_LABELS[s]);
const genderLabels = GENDERS.map((g) => GENDER_LABELS[g]);
const DATE_FORMAT = "YYYY-MM-DD, e.g. 2003-08-15.";
const PHONE_FORMAT = "7–20 digits; may start with + and include spaces, brackets or hyphens.";

function columns(departments: string[], batches: string[], divisions: string[]): TemplateColumn[] {
  return [
    { key: "name", header: "Full name", required: true, width: 26, description: "The student's full name.", accepted: "2–120 characters." },
    { key: "email", header: "Login email", required: true, width: 32, description: "Email used to sign in. Must be unique across all accounts.", accepted: "A valid email address." },
    { key: "institutionalId", header: "Student ID", required: true, width: 18, description: "Institutional student ID. Must be unique.", accepted: "Letters, numbers and . _ / - (max 40)." },
    { key: "admissionNumber", header: "Admission number", required: true, width: 20, description: "Admission number. Must be unique.", accepted: "Letters, numbers and . _ / - (max 40)." },
    { key: "admissionYear", header: "Admission year", required: true, width: 16, description: "Year of admission.", accepted: "A four-digit year from 1990 to next year, e.g. 2024." },
    { key: "department", header: "Department", required: false, width: 28, description: "Department the student belongs to.", accepted: "A department name or code from the dropdown.", list: { values: departments, strict: true } },
    { key: "batch", header: "Batch", required: false, width: 14, description: "Batch label.", accepted: "Free text (max 40), e.g. 2024-28. Dropdown lists existing batches.", list: { values: batches, strict: false } },
    { key: "division", header: "Division", required: false, width: 12, description: "Division label.", accepted: "Free text (max 40). Dropdown lists existing divisions.", list: { values: divisions, strict: false } },
    { key: "semester", header: "Semester", required: false, width: 12, description: "Current semester.", accepted: "A whole number from 1 to 12.", list: { values: Array.from({ length: 12 }, (_, i) => String(i + 1)), strict: true } },
    { key: "academicStatus", header: "Academic status", required: false, width: 18, description: "Academic standing.", accepted: `${academicLabels.join(", ")}. Defaults to Active.`, list: { values: academicLabels, strict: true } },
    { key: "accountStatus", header: "Account status", required: false, width: 20, description: "Invited sends a set-password email now. Pending activation creates the account without sending anything.", accepted: "Invited (default) or Pending activation.", list: { values: ["Invited", "Pending activation"], strict: true } },
    { key: "dateOfBirth", header: "Date of birth", required: false, width: 16, description: "Date of birth.", accepted: DATE_FORMAT },
    { key: "gender", header: "Gender", required: false, width: 18, description: "Gender.", accepted: genderLabels.join(", "), list: { values: genderLabels, strict: true } },
    { key: "personalEmail", header: "Personal email", required: false, width: 30, description: "Personal contact email (not used to sign in).", accepted: "A valid email address." },
    { key: "phone", header: "Phone", required: false, width: 18, description: "Student's phone number.", accepted: PHONE_FORMAT },
    { key: "admissionDate", header: "Admission date", required: false, width: 16, description: "Date of admission.", accepted: DATE_FORMAT },
    { key: "guardianName", header: "Guardian name", required: false, width: 24, description: "Guardian contact. If any guardian field is filled, name, relationship and phone are required.", accepted: "Text (max 120)." },
    { key: "guardianRelationship", header: "Guardian relationship", required: false, width: 22, description: "Relationship to the student.", accepted: "Text (max 60), e.g. Father." },
    { key: "guardianPhone", header: "Guardian phone", required: false, width: 18, description: "Guardian phone number.", accepted: PHONE_FORMAT },
    { key: "guardianEmail", header: "Guardian email", required: false, width: 28, description: "Guardian email.", accepted: "A valid email address." },
    { key: "emergencyName", header: "Emergency contact name", required: false, width: 24, description: "Emergency contact. If any emergency field is filled, name, relationship and phone are required.", accepted: "Text (max 120)." },
    { key: "emergencyRelationship", header: "Emergency relationship", required: false, width: 22, description: "Relationship to the student.", accepted: "Text (max 60)." },
    { key: "emergencyPhone", header: "Emergency phone", required: false, width: 18, description: "Emergency contact phone.", accepted: PHONE_FORMAT },
    { key: "emergencyEmail", header: "Emergency email", required: false, width: 28, description: "Emergency contact email.", accepted: "A valid email address." },
  ];
}

async function references() {
  const [departments, batchRows, divisionRows] = await Promise.all([
    prisma.department.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    prisma.studentProfile.findMany({ where: { batch: { not: null } }, select: { batch: true }, distinct: ["batch"], orderBy: { batch: "asc" }, take: 200 }),
    prisma.studentProfile.findMany({ where: { division: { not: null } }, select: { division: true }, distinct: ["division"], orderBy: { division: "asc" }, take: 200 }),
  ]);
  return {
    departments,
    batches: batchRows.flatMap((b) => (b.batch ? [b.batch] : [])),
    divisions: divisionRows.flatMap((d) => (d.division ? [d.division] : [])),
  };
}

export async function buildStudentTemplate(actor: Actor): Promise<Buffer> {
  await authorizeModule(actor, MODULE, "CREATE");
  const ref = await references();
  const dept = ref.departments[0]?.name ?? "";
  return buildTemplate({
    columns: columns(ref.departments.map((d) => d.name), ref.batches, ref.divisions),
    examples: [
      {
        name: "Ananya Rao (example)", email: "ananya.rao@example.edu", institutionalId: "STU-2024-001", admissionNumber: "ADM-2024-001", admissionYear: 2024,
        department: dept, batch: "2024-28", division: "A", semester: 3, academicStatus: "Active", accountStatus: "Invited",
        dateOfBirth: "2005-08-15", gender: "Female", personalEmail: "ananya.family@example.com", phone: "+91 98765 43210", admissionDate: "2024-07-20",
        guardianName: "Suresh Rao", guardianRelationship: "Father", guardianPhone: "+91 98765 00001", guardianEmail: "suresh.rao@example.com",
        emergencyName: "Lata Rao", emergencyRelationship: "Mother", emergencyPhone: "+91 98765 00002",
      },
      { name: "Karan Mehta (example)", email: "karan.mehta@example.edu", institutionalId: "STU-2024-002", admissionNumber: "ADM-2024-002", admissionYear: 2024, department: dept, batch: "2024-28", division: "B", semester: 3, accountStatus: "Pending activation" },
      { name: "Sara Khan (example)", email: "sara.khan@example.edu", institutionalId: "STU-2023-044", admissionNumber: "ADM-2023-044", admissionYear: 2023, academicStatus: "On leave" },
    ],
    notes: [
      "1. Replace the three grey example rows with your data (delete them if unused). Keep the header row as it is.",
      "2. Columns marked * are required. Extra columns are ignored.",
      "3. Existing students are never changed: a row whose login email, Student ID or admission number already exists is rejected.",
      "4. Upload the file on Students → Bulk add. You will see a preview with every problem before anything is created.",
      "5. Dates must be typed as YYYY-MM-DD. Guardian and emergency contacts are optional but must be complete when started.",
    ],
  });
}

type Parsed = ValidatedRow<CreateStudentInput>;
const headerOf = (cols: TemplateColumn[], key: string) => cols.find((c) => c.key === key)?.header ?? key;

async function validate(actor: Actor, file: Buffer): Promise<Parsed[]> {
  const ref = await references();
  const cols = columns([], [], []);
  const sheetRows = await readSheet(file, cols);

  const dept = lookup(ref.departments.flatMap((d) => [[d.name, d.id], [d.code, d.id]] as [string, string][]));
  const academicOf = lookup(ACADEMIC_STATUSES.flatMap((s) => [[ACADEMIC_STATUS_LABELS[s], s], [s, s]] as [string, AcademicStatus][]));
  const genderOf = lookup(GENDERS.flatMap((g) => [[GENDER_LABELS[g], g], [g, g]] as [string, Gender][]));
  const actorCtx = withStudentIdentity(actor);

  const rows: Parsed[] = sheetRows.map(({ row, cells }) => {
    const errors: ImportFieldError[] = [];
    const add = (key: string, message: string) => errors.push({ field: headerOf(cols, key), message });
    const value = (key: string) => cells[key] ?? "";

    for (const c of cols) if (c.required && isBlank(cells[c.key])) add(c.key, "Required");
    for (const key of ["dateOfBirth", "admissionDate"]) {
      if (!isBlank(cells[key]) && !isIsoDate(value(key))) add(key, `Enter the date as ${DATE_FORMAT}`);
    }

    let departmentId: string | null = null;
    if (!isBlank(cells.department)) {
      departmentId = dept(value("department")) ?? null;
      if (!departmentId) add("department", `Department "${value("department")}" not found`);
    }
    if (!can(actorCtx, "student:write", { departmentId: departmentId ?? undefined })) {
      add("department", "You can only add students to departments within your access");
    }

    let academicStatus: AcademicStatus | undefined;
    if (!isBlank(cells.academicStatus)) {
      academicStatus = academicOf(value("academicStatus"));
      if (!academicStatus) add("academicStatus", `Use one of: ${academicLabels.join(", ")}`);
    }
    let gender: Gender | null = null;
    if (!isBlank(cells.gender)) {
      gender = genderOf(value("gender")) ?? null;
      if (!gender) add("gender", `Use one of: ${genderLabels.join(", ")}`);
    }
    let accountStatus: "INVITED" | "PENDING_ACTIVATION" = "INVITED";
    if (!isBlank(cells.accountStatus)) {
      const mapped = ACCOUNT_STATUSES[value("accountStatus").trim().toLowerCase() as keyof typeof ACCOUNT_STATUSES];
      if (mapped) accountStatus = mapped;
      else add("accountStatus", `Use "Invited" or "Pending activation"`);
    }

    let input: CreateStudentInput | null = null;
    if (errors.length === 0) {
      const parsed = createStudentSchema.safeParse({
        name: cells.name,
        email: cells.email,
        institutionalId: cells.institutionalId,
        admissionNumber: cells.admissionNumber,
        admissionYear: cells.admissionYear,
        departmentId,
        batch: cells.batch,
        division: cells.division,
        semester: cells.semester,
        academicStatus,
        accountStatus,
        dateOfBirth: cells.dateOfBirth,
        gender,
        personalEmail: cells.personalEmail,
        phone: cells.phone,
        admissionDate: cells.admissionDate,
        guardian: { name: cells.guardianName, relationship: cells.guardianRelationship, phone: cells.guardianPhone, email: cells.guardianEmail },
        emergency: { name: cells.emergencyName, relationship: cells.emergencyRelationship, phone: cells.emergencyPhone, email: cells.emergencyEmail },
      });
      if (parsed.success) input = parsed.data;
      else errors.push(...zodErrors(parsed.error.issues, cols));
    }
    return { row, label: cells.email || cells.name || `Row ${row}`, cells, errors, input };
  });

  markFileDuplicates(rows, { header: headerOf(cols, "email"), value: (r) => r.input?.email ?? null });
  markFileDuplicates(rows, { header: headerOf(cols, "institutionalId"), value: (r) => r.input?.institutionalId ?? null });
  markFileDuplicates(rows, { header: headerOf(cols, "admissionNumber"), value: (r) => r.input?.admissionNumber ?? null });

  const inputs = rows.flatMap((r) => (r.input ? [r.input] : []));
  if (inputs.length) {
    const [users, profiles, students] = await Promise.all([
      prisma.user.findMany({ where: { email: { in: inputs.map((i) => i.email) } }, select: { email: true } }),
      prisma.userProfile.findMany({ where: { institutionalId: { in: inputs.map((i) => i.institutionalId) } }, select: { institutionalId: true } }),
      prisma.studentProfile.findMany({ where: { admissionNumber: { in: inputs.map((i) => i.admissionNumber) } }, select: { admissionNumber: true } }),
    ]);
    const emails = new Set(users.map((u) => u.email.toLowerCase()));
    const ids = new Set(profiles.flatMap((p) => (p.institutionalId ? [p.institutionalId.toLowerCase()] : [])));
    const admissions = new Set(students.map((s) => s.admissionNumber.toLowerCase()));
    for (const r of rows) {
      if (!r.input) continue;
      if (emails.has(r.input.email.toLowerCase())) r.errors.push({ field: headerOf(cols, "email"), message: "A user with this login email already exists" });
      if (ids.has(r.input.institutionalId.toLowerCase())) r.errors.push({ field: headerOf(cols, "institutionalId"), message: "This Student ID is already assigned" });
      if (admissions.has(r.input.admissionNumber.toLowerCase())) r.errors.push({ field: headerOf(cols, "admissionNumber"), message: "This admission number is already assigned" });
      if (r.errors.length) r.input = null;
    }
  }
  return rows;
}

export async function previewStudentImport(actor: Actor, file: Buffer): Promise<ImportPreview> {
  await authorizeModule(actor, MODULE, "CREATE");
  return toPreview(columns([], [], []), await validate(actor, file));
}

export async function commitStudentImport(actor: Actor, file: Buffer, rowNumbers: number[]): Promise<ImportCommitResult> {
  await authorizeModule(actor, MODULE, "CREATE");
  const rows = await validate(actor, file);
  return commitRows(rows, rowNumbers, (input) => createStudent(actor, input));
}
