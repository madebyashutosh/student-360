"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FormMessage } from "@/components/shared/form-message";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { ROLES, ROLE_META, type Role } from "@/modules/access/shared";
import type { DepartmentOption, UserRow } from "@/modules/users/shared";

const NO_DEPARTMENT = "none";

/** Add-user and edit-user form in a side drawer; both call the same validated API. */
export function UserFormSheet({
  open,
  onOpenChange,
  departments,
  user,
  canAssignAdministrator,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  departments: DepartmentOption[];
  user?: UserRow;
  canAssignAdministrator: boolean;
}) {
  const router = useRouter();
  const editing = !!user;
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [roles, setRoles] = useState<Role[]>(user?.roles ?? []);
  const [departmentId, setDepartmentId] = useState(user?.department?.id ?? NO_DEPARTMENT);
  const [status, setStatus] = useState<"INVITED" | "PENDING_ACTIVATION">("INVITED");

  const isStudent = !!user?.isStudentRecord;
  // Students get their role and academic data from the Student directory.
  const assignable = ROLES.filter((r) => r !== "STUDENT" && (r !== "ADMINISTRATOR" || canAssignAdministrator || user?.roles.includes(r)));

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (k: string) => String(form.get(k) ?? "");
    const body = {
      name: text("name"),
      ...(editing ? {} : { email: text("email"), status }),
      ...(isStudent ? {} : { roles }),
      institutionalId: text("institutionalId"),
      departmentId: departmentId === NO_DEPARTMENT ? null : departmentId,
      batch: text("batch"),
      division: text("division"),
      phone: text("phone"),
    };
    setPending(true);
    setErrors({});
    setFormError(null);
    try {
      if (editing) {
        await apiRequest(`/api/v1/admin/users/${user.id}`, "PATCH", body);
        toast.success("User updated");
      } else {
        await apiRequest("/api/v1/admin/users", "POST", body);
        toast.success(status === "INVITED" ? "User created and invitation sent" : "User created");
      }
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrors(err.fieldErrors);
        if (Object.keys(err.fieldErrors).length === 0) setFormError(err.message);
      } else setFormError("Something went wrong");
    } finally {
      setPending(false);
    }
  }

  const field = (id: string, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} disabled={pending} aria-invalid={!!errors[id]} {...props} />
      <FormMessage>{errors[id]}</FormMessage>
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{editing ? (isStudent ? "Edit student account" : "Edit user") : "Add staff user"}</SheetTitle>
          <SheetDescription>
            {isStudent
              ? "Account details only. Edit admission and academic details from the student profile."
              : editing
              ? "Update profile details and role assignments."
              : "No password is set here. The user receives a secure link to choose their own."}
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-1 flex-col gap-4 px-4">
          {formError && <FormMessage>{formError}</FormMessage>}
          {field("name", "Full name", { defaultValue: user?.name, autoComplete: "off" })}
          {field("email", "Institutional email", {
            type: "email",
            defaultValue: user?.email,
            disabled: editing || pending,
            autoComplete: "off",
          })}

          {!isStudent && (
            <>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Roles</legend>
            <div className="grid gap-2 rounded-md border p-3">
              {assignable.map((role) => (
                <div key={role} className="flex items-center gap-2">
                  <Checkbox
                    id={`role-${role}`}
                    checked={roles.includes(role)}
                    disabled={pending}
                    onCheckedChange={(v) =>
                      setRoles((cur) => (v === true ? [...new Set([...cur, role])] : cur.filter((r) => r !== role)))
                    }
                  />
                  <Label htmlFor={`role-${role}`} className="font-normal">
                    {ROLE_META[role].label}
                  </Label>
                </div>
              ))}
            </div>
            <FormMessage>{errors.roles}</FormMessage>
          </fieldset>

          {field("institutionalId", "Institutional ID", {
            defaultValue: user?.institutionalId ?? "",
            className: "font-mono",
            placeholder: roles.includes("STUDENT") ? "Required for students" : "Optional",
          })}

          <div className="space-y-1.5">
            <Label htmlFor="department">Department / School</Label>
            <Select value={departmentId} onValueChange={setDepartmentId} disabled={pending}>
              <SelectTrigger id="department" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_DEPARTMENT}>None</SelectItem>
                {departments.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage>{errors.departmentId}</FormMessage>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {field("batch", "Batch", { defaultValue: user?.batch ?? "", placeholder: "e.g. 2024" })}
            {field("division", "Division", { defaultValue: user?.division ?? "", placeholder: "e.g. A" })}
          </div>
            </>
          )}
          {field("phone", "Phone (optional)", { type: "tel", defaultValue: user?.phone ?? "" })}

          {!editing && (
            <div className="space-y-1.5">
              <Label htmlFor="status">Account status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as typeof status)} disabled={pending}>
                <SelectTrigger id="status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INVITED">Invited (send invitation now)</SelectItem>
                  <SelectItem value="PENDING_ACTIVATION">Pending activation (no email yet)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <SheetFooter className="mt-auto px-0">
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {editing ? "Save changes" : "Create user"}
            </Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
