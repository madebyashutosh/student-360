import { prisma } from "@/lib/db/prisma";
import { commitRows, markFileDuplicates, toPreview, type ValidatedRow } from "@/lib/import/engine";
import { isBlank, lookup, zodErrors } from "@/lib/import/helpers";
import type { ImportCommitResult, ImportFieldError, ImportPreview } from "@/lib/import/types";
import { buildTemplate, readSheet, type TemplateColumn } from "@/lib/import/workbook";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule, ROLE_META, ROLES } from "@/modules/access";
import { loadStructure } from "@/modules/institution";
import { createUser } from "./service";
import { createUserSchema, type CreateUserInput } from "./schemas";
import type { Role } from "./shared";

const MODULE = "user-management";
const IMPORTABLE_ROLES = ROLES.filter((r) => r !== "STUDENT");
const STATUSES = { invited: "INVITED", "pending activation": "PENDING_ACTIVATION" } as const;

const roleLabels = IMPORTABLE_ROLES.map((r) => ROLE_META[r].label);

function columns(departments: string[], batches: string[], divisions: string[]): TemplateColumn[] {
  return [
    { key: "name", header: "Full name", required: true, width: 26, description: "The person's full name.", accepted: "2–120 characters." },
    { key: "email", header: "Email", required: true, width: 32, description: "Sign-in email. Must be unique across all accounts.", accepted: "A valid email address, e.g. name@college.edu." },
    {
      key: "roles",
      header: "Roles",
      required: true,
      width: 30,
      description: "One or more institutional roles. Students are imported from Students → Bulk add.",
      accepted: `${roleLabels.join(", ")}. Separate several roles with a comma.`,
      list: { values: roleLabels, strict: false },
    },
    { key: "institutionalId", header: "User ID", required: false, width: 18, description: "Employee / institutional ID. Must be unique when provided.", accepted: "Letters, numbers and . _ / - (max 40)." },
    {
      key: "department",
      header: "Department",
      required: false,
      width: 28,
      description: "Required for the HoD role.",
      accepted: "A department name or code from the dropdown.",
      list: { values: departments, strict: true },
    },
    { key: "batch", header: "Batch", required: false, width: 14, description: "Batch the person is attached to (e.g. a mentor's batch).", accepted: "Free text (max 40). Dropdown lists the configured batches.", list: { values: batches, strict: false } },
    { key: "division", header: "Division", required: false, width: 12, description: "Division the person is attached to.", accepted: "Free text (max 40). Dropdown lists the configured divisions.", list: { values: divisions, strict: false } },
    { key: "phone", header: "Phone", required: false, width: 18, description: "Contact number.", accepted: "7–20 digits; may start with + and include spaces, brackets or hyphens." },
    {
      key: "status",
      header: "Account status",
      required: false,
      width: 20,
      description: "Invited sends a set-password email now. Pending activation creates the account without sending anything.",
      accepted: "Invited (default) or Pending activation.",
      list: { values: ["Invited", "Pending activation"], strict: true },
    },
  ];
}

async function references() {
  const tree = await loadStructure({ includeInactive: false });
  const unique = (values: string[]) => [...new Set(values)];
  return {
    tree,
    departments: tree.departments,
    batches: unique(tree.batches.map((b) => b.name)),
    divisions: unique(tree.divisions.map((d) => d.name)),
  };
}

export async function buildUserTemplate(actor: Actor): Promise<Buffer> {
  await authorizeModule(actor, MODULE, "CREATE");
  const ref = await references();
  // Sample rows use whatever this institution has configured.
  const deptRow = ref.departments.find((d) => ref.tree.batches.some((b) => b.departmentId === d.id)) ?? ref.departments[0];
  const dept = deptRow?.name ?? "";
  const batch = ref.tree.batches.find((b) => b.departmentId === deptRow?.id);
  const division = ref.tree.divisions.find((d) => d.batchId === batch?.id);
  return buildTemplate({
    columns: columns(ref.departments.map((d) => d.name), ref.batches, ref.divisions),
    examples: [
      { name: "Asha Verma (example)", email: "asha.verma@example.edu", roles: "Faculty", institutionalId: "EMP-1001", department: dept, phone: "+91 98765 43210", status: "Invited" },
      { name: "Rahul Nair (example)", email: "rahul.nair@example.edu", roles: "Faculty, Mentor", institutionalId: "EMP-1002", department: dept, batch: batch?.name ?? "", division: division?.name ?? "", status: "Pending activation" },
      { name: "Meera Iyer (example)", email: "meera.iyer@example.edu", roles: "Examination Staff", status: "Invited" },
    ],
    notes: [
      "1. Replace the three grey example rows with your data (delete them if unused). Keep the header row as it is.",
      "2. Columns marked * are required. Extra columns are ignored.",
      "3. Existing accounts are never changed: a row whose email or User ID already exists is rejected.",
      "4. Upload the file on Users → Bulk add. You will see a preview with every problem before anything is created.",
      "5. Only administrators can create Administrator accounts.",
    ],
  });
}

type Parsed = ValidatedRow<CreateUserInput>;

async function validate(actor: Actor, file: Buffer): Promise<Parsed[]> {
  const ref = await references();
  const cols = columns([], [], []);
  const sheetRows = await readSheet(file, cols);

  const dept = lookup(ref.departments.flatMap((d) => [[d.name, d.id], [d.code, d.id]] as [string, string][]));
  // Earlier template versions used the longer labels; keep accepting them so existing sheets still import.
  const legacyLabels: [string, Role][] = [["Teacher / Faculty", "FACULTY"], ["HoD / Dean", "HOD_DEAN"], ["Head of Department / Dean", "HOD_DEAN"]];
  const roleOf = lookup([...IMPORTABLE_ROLES.flatMap((r) => [[ROLE_META[r].label, r], [r, r]] as [string, Role][]), ...legacyLabels]);
  const actorIsAdmin = actor.roles.includes("ADMINISTRATOR");

  const rows: Parsed[] = sheetRows.map(({ row, cells }) => {
    const errors: ImportFieldError[] = [];
    const add = (field: string, message: string) => errors.push({ field, message });
    const header = (key: string) => cols.find((c) => c.key === key)?.header ?? key;

    for (const c of cols) {
      if (c.required && isBlank(cells[c.key])) add(c.header, "Required");
    }

    const roles: Role[] = [];
    for (const part of (cells.roles ?? "").split(/[,;]/).map((s) => s.trim()).filter(Boolean)) {
      const role = roleOf(part);
      if (role) roles.push(role);
      else if (part.toLowerCase() === "student") add(header("roles"), "Students are imported from Students → Bulk add");
      else add(header("roles"), `Unknown role "${part}"`);
    }
    if (roles.includes("ADMINISTRATOR") && !actorIsAdmin) add(header("roles"), "Only administrators can create administrator accounts");

    let departmentId: string | null = null;
    if (!isBlank(cells.department)) {
      departmentId = dept(cells.department ?? "") ?? null;
      if (!departmentId) add(header("department"), `Department "${cells.department}" not found`);
    }

    let status: "INVITED" | "PENDING_ACTIVATION" = "INVITED";
    if (!isBlank(cells.status)) {
      const mapped = STATUSES[(cells.status ?? "").trim().toLowerCase() as keyof typeof STATUSES];
      if (mapped) status = mapped;
      else add(header("status"), `Use "Invited" or "Pending activation"`);
    }

    let input: CreateUserInput | null = null;
    if (errors.length === 0) {
      const parsed = createUserSchema.safeParse({
        name: cells.name,
        email: cells.email,
        roles,
        status,
        institutionalId: cells.institutionalId,
        departmentId,
        batch: cells.batch,
        division: cells.division,
        phone: cells.phone,
      });
      if (parsed.success) input = parsed.data;
      else errors.push(...zodErrors(parsed.error.issues, cols));
    }
    return { row, label: cells.email || cells.name || `Row ${row}`, cells, errors, input };
  });

  markFileDuplicates(rows, { header: headerOf(cols, "email"), value: (r) => r.input?.email ?? null });
  markFileDuplicates(rows, { header: headerOf(cols, "institutionalId"), value: (r) => r.input?.institutionalId ?? null });

  const emails = rows.flatMap((r) => (r.input ? [r.input.email] : []));
  const ids = rows.flatMap((r) => (r.input?.institutionalId ? [r.input.institutionalId] : []));
  const [existingEmails, existingIds] = await Promise.all([
    emails.length ? prisma.user.findMany({ where: { email: { in: emails } }, select: { email: true } }) : [],
    ids.length ? prisma.userProfile.findMany({ where: { institutionalId: { in: ids } }, select: { institutionalId: true } }) : [],
  ]);
  const emailSet = new Set(existingEmails.map((e) => e.email.toLowerCase()));
  const idSet = new Set(existingIds.flatMap((i) => (i.institutionalId ? [i.institutionalId.toLowerCase()] : [])));
  for (const r of rows) {
    if (!r.input) continue;
    if (emailSet.has(r.input.email.toLowerCase())) r.errors.push({ field: headerOf(cols, "email"), message: "A user with this email already exists" });
    if (r.input.institutionalId && idSet.has(r.input.institutionalId.toLowerCase())) {
      r.errors.push({ field: headerOf(cols, "institutionalId"), message: "This User ID is already assigned" });
    }
    if (r.errors.length) r.input = null;
  }
  return rows;
}

const headerOf = (cols: TemplateColumn[], key: string) => cols.find((c) => c.key === key)?.header ?? key;

export async function previewUserImport(actor: Actor, file: Buffer): Promise<ImportPreview> {
  await authorizeModule(actor, MODULE, "CREATE");
  return toPreview(columns([], [], []), await validate(actor, file));
}

export async function commitUserImport(actor: Actor, file: Buffer, rowNumbers: number[]): Promise<ImportCommitResult> {
  await authorizeModule(actor, MODULE, "CREATE");
  const rows = await validate(actor, file);
  return commitRows(rows, rowNumbers, (input) => createUser(actor, input));
}
