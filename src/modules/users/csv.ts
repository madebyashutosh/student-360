import { ROLE_META } from "@/modules/access/shared";
import { STATUS_LABELS, type UserRow } from "./shared";

/** Prevents spreadsheet formula injection and escapes CSV special characters. */
export function csvCell(value: string | null | undefined): string {
  let text = value ?? "";
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function usersToCsv(rows: UserRow[]): string {
  const header = ["Name", "Email", "User ID", "Roles", "Department", "Batch", "Division", "Status", "Last login", "Created"];
  const lines = rows.map((u) =>
    [
      u.name,
      u.email,
      u.institutionalId,
      u.roles.map((r) => ROLE_META[r].label).join("; "),
      u.department?.name,
      u.batch,
      u.division,
      STATUS_LABELS[u.status],
      u.lastLoginAt?.toISOString(),
      u.createdAt.toISOString(),
    ]
      .map((c) => csvCell(c))
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}
