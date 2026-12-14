"use client";

import { HelpHint } from "@/components/shared/help-hint";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ProfilePhotoUploader, uploadPhoto } from "@/components/profile/photo-uploader";
import { DatePicker } from "@/components/shared/date-picker";
import { FormMessage } from "@/components/shared/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import {
  ACADEMIC_STATUSES,
  ACADEMIC_STATUS_LABELS,
  GENDERS,
  GENDER_LABELS,
  type AcademicStatus,
  type Gender,
  type StudentFilterOptions,
} from "@/modules/students/shared";

const NONE = "none";

/** What the form edits; mirrors the profile API response. Dates arrive as ISO strings. */
export interface EditableStudent {
  id: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
  institutionalId: string | null;
  department: { id: string } | null;
  admissionNumber: string;
  admissionYear: number;
  admissionDate: string | null;
  dateOfBirth: string | null;
  gender: Gender | null;
  personalEmail: string | null;
  program: { id: string; name: string } | null;
  sectionId: string | null;
  section: string | null;
  semester: number | null;
  academicStatus: AcademicStatus;
  contactsVisible: boolean;
  guardian: { name: string; relationship: string; phone: string; email: string | null } | null;
  emergency: { name: string; relationship: string; phone: string; email: string | null } | null;
  can: { manageContacts: boolean };
}

const toIso = (d?: Date) =>
  d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null;
const fromIso = (v: string | null | undefined) => (v ? new Date(`${v.slice(0, 10)}T00:00:00`) : undefined);

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="border-b pb-1.5">
        <h3 className="text-sm font-semibold">{title}</h3>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

export function StudentFormSheet({
  open,
  onOpenChange,
  options,
  student,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: StudentFilterOptions;
  student?: EditableStudent;
}) {
  const router = useRouter();
  const editing = !!student;
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);

  const [name, setName] = useState(student?.name ?? "");
  const [dob, setDob] = useState<Date | undefined>(fromIso(student?.dateOfBirth));
  const [admissionDate, setAdmissionDate] = useState<Date | undefined>(fromIso(student?.admissionDate));
  const [gender, setGender] = useState<string>(student?.gender ?? NONE);
  const [departmentId, setDepartmentId] = useState(student?.department?.id ?? NONE);
  const initialSchool = options.departments.find((d) => d.id === student?.department?.id)?.schoolId ?? NONE;
  const [schoolId, setSchoolId] = useState<string>(initialSchool);
  const [academicStatus, setAcademicStatus] = useState<AcademicStatus>(student?.academicStatus ?? "ACTIVE");
  const [accountStatus, setAccountStatus] = useState<"INVITED" | "PENDING_ACTIVATION">("INVITED");

  const [programId, setProgramId] = useState(student?.program?.id ?? NONE);
  const [sectionId, setSectionId] = useState(student?.sectionId ?? NONE);
  const [year, setYear] = useState(String(student?.admissionYear ?? new Date().getFullYear()));
  const [semester, setSemester] = useState(student?.semester ? String(student.semester) : NONE);

  const { structure } = options;
  const departments = useMemo(
    () =>
      options.departments.filter(
        (d) => (schoolId === NONE || d.schoolId === schoolId) && (structure.departments.find((x) => x.id === d.id)?.isActive !== false || d.id === student?.department?.id),
      ),
    [options.departments, schoolId, structure.departments, student?.department?.id],
  );
  // New assignments only offer active entries; the value already on the record stays selectable.
  const programChoices = useMemo(
    () => structure.programs.filter((p) => p.departmentId === departmentId && (p.isActive || p.id === student?.program?.id)),
    [structure.programs, departmentId, student?.program?.id],
  );
  // A section only fits the student's admission year: same label in another is a different section.
  const sectionChoices = useMemo(
    () => structure.sections.filter((d) => d.programId === programId && String(d.admissionYear) === year.trim() && (d.isActive || d.id === student?.sectionId)),
    [structure.sections, programId, year, student?.sectionId],
  );
  const semesterChoices = useMemo(
    () => structure.semesters.filter((m) => m.departmentId === departmentId && (m.isActive || m.number === student?.semester)),
    [structure.semesters, departmentId, student?.semester],
  );
  const orphan = (value: string, known: string[]) => (value !== NONE && !known.includes(value) ? [value] : []);
  const showContacts = !editing || student.contactsVisible;
  const contactsEditable = !editing || student.can.manageContacts;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (k: string) => String(form.get(k) ?? "").trim();
    const contact = (prefix: string) => ({
      name: text(`${prefix}Name`),
      relationship: text(`${prefix}Relationship`),
      phone: text(`${prefix}Phone`),
      email: text(`${prefix}Email`),
    });
    const body = {
      name,
      dateOfBirth: toIso(dob),
      gender: gender === NONE ? null : gender,
      personalEmail: text("personalEmail"),
      phone: text("phone"),
      admissionNumber: text("admissionNumber"),
      institutionalId: text("institutionalId"),
      admissionYear: text("admissionYear"),
      admissionDate: toIso(admissionDate),
      departmentId: departmentId === NONE ? null : departmentId,
      programId: programId === NONE ? null : programId,
      sectionId: sectionId === NONE ? null : sectionId,
      semester: semester === NONE ? "" : semester,
      academicStatus,
      ...(showContacts && contactsEditable ? { guardian: contact("guardian"), emergency: contact("emergency") } : {}),
      ...(editing ? {} : { email: text("email"), accountStatus }),
    };
    setPending(true);
    setErrors({});
    setFormError(null);
    try {
      if (editing) {
        await apiRequest(`/api/v1/students/${student.id}`, "PATCH", body);
        toast.success("Student updated");
      } else {
        const created = await apiRequest<{ id: string }>("/api/v1/students", "POST", body);
        if (photo) {
          try {
            await uploadPhoto(created.id, photo);
          } catch {
            toast.warning("Student created, but the photo could not be uploaded. Add it from the profile.");
          }
        }
        toast.success(accountStatus === "INVITED" ? "Student created and invitation sent" : "Student created");
      }
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrors(err.fieldErrors);
        if (Object.keys(err.fieldErrors).length === 0) setFormError(err.message);
        else setFormError("Please fix the highlighted fields.");
      } else setFormError("Something went wrong");
    } finally {
      setPending(false);
    }
  }

  const field = (id: string, label: string, props: React.ComponentProps<typeof Input> = {}, error = errors[id]) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} disabled={pending} aria-invalid={!!error} {...props} />
      <FormMessage>{error}</FormMessage>
    </div>
  );

  const contactFields = (prefix: "guardian" | "emergency", value: EditableStudent["guardian"] | undefined, withEmail: boolean) => (
    <>
      {field(`${prefix}Name`, "Name", { defaultValue: value?.name ?? "", disabled: pending || !contactsEditable }, errors[`${prefix}.name`])}
      {field(`${prefix}Relationship`, "Relationship", { defaultValue: value?.relationship ?? "", placeholder: "e.g. Mother", disabled: pending || !contactsEditable }, errors[`${prefix}.relationship`])}
      {field(`${prefix}Phone`, "Contact number", { type: "tel", defaultValue: value?.phone ?? "", disabled: pending || !contactsEditable }, errors[`${prefix}.phone`])}
      {withEmail && field(`${prefix}Email`, "Email (optional)", { type: "email", defaultValue: value?.email ?? "", disabled: pending || !contactsEditable }, errors[`${prefix}.email`])}
    </>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>{editing ? "Edit student" : "Add student"}</SheetTitle>
          <SheetDescription>
            {editing
              ? "Update admission and personal details. Login access is managed separately."
              : "Only the starred fields are needed now. Everything else can be added later from the student profile."}{" "}
            <HelpHint to="structureAssignment" label="Department, program, section and semester help" />
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-1 flex-col gap-6 px-4">
          {formError && <FormMessage>{formError}</FormMessage>}

          <Section title="A. Basic information">
            <div className="sm:col-span-2">
              {editing ? (
                <p className="text-xs text-muted-foreground">Change the photograph from the student profile.</p>
              ) : (
                <ProfilePhotoUploader name={name} onPendingChange={setPhoto} disabled={pending} />
              )}
            </div>
            <div className="sm:col-span-2">
              {field("name", "Full name *", { value: name, onChange: (e) => setName(e.target.value), autoComplete: "off" })}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dob">Date of birth</Label>
              <DatePicker id="dob" value={dob} onChange={setDob} disabled={pending} className="w-full" invalid={!!errors.dateOfBirth} />
              <FormMessage>{errors.dateOfBirth}</FormMessage>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gender">Gender</Label>
              <Select value={gender} onValueChange={setGender} disabled={pending}>
                <SelectTrigger id="gender" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not specified</SelectItem>
                  {GENDERS.map((g) => <SelectItem key={g} value={g}>{GENDER_LABELS[g]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {field("personalEmail", "Personal email", { type: "email", defaultValue: student?.personalEmail ?? "", placeholder: "For contact only, not for sign-in" })}
            {field("phone", "Phone number", { type: "tel", defaultValue: student?.phone ?? "" })}
          </Section>

          <Section title="B. Admission information">
            {field("admissionNumber", "Admission number *", { defaultValue: student?.admissionNumber, className: "font-mono" })}
            {field("institutionalId", "Institutional student ID *", { defaultValue: student?.institutionalId ?? "", className: "font-mono" })}
            {field("admissionYear", "Admission year *", { type: "number", inputMode: "numeric", value: year, onChange: (e) => { setYear(e.target.value); setSectionId(NONE); } })}
            <div className="space-y-1.5">
              <Label htmlFor="admissionDate">Admission date</Label>
              <DatePicker id="admissionDate" value={admissionDate} onChange={setAdmissionDate} disabled={pending} className="w-full" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="school">School</Label>
              <Select
                value={schoolId}
                onValueChange={(v) => {
                  setSchoolId(v);
                  const current = options.departments.find((d) => d.id === departmentId);
                  if (v !== NONE && current?.schoolId !== v) setDepartmentId(NONE);
                }}
                disabled={pending}
              >
                <SelectTrigger id="school" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Any school</SelectItem>
                  {options.schools.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="department">Department</Label>
              <Select
                value={departmentId}
                onValueChange={(v) => {
                  setDepartmentId(v);
                  setProgramId(NONE);
                  setSectionId(NONE);
                  setSemester(NONE);
                  const d = options.departments.find((x) => x.id === v);
                  if (d?.schoolId) setSchoolId(d.schoolId);
                }}
                disabled={pending}
              >
                <SelectTrigger id="department" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not assigned</SelectItem>
                  {departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <FormMessage>{errors.departmentId}</FormMessage>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="program">Program</Label>
              <Select
                value={programId}
                onValueChange={(v) => {
                  setProgramId(v);
                  setSectionId(NONE);
                }}
                disabled={pending || departmentId === NONE}
              >
                <SelectTrigger id="program" className="w-full"><SelectValue placeholder="Choose a department first" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not assigned</SelectItem>
                  {programChoices.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.isActive ? "" : " (inactive)"}</SelectItem>)}
                </SelectContent>
              </Select>
              <FormMessage>{errors.programId}</FormMessage>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="section">Section</Label>
              <Select value={sectionId} onValueChange={setSectionId} disabled={pending || programId === NONE}>
                <SelectTrigger id="section" className="w-full"><SelectValue placeholder="Choose a program first" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not assigned</SelectItem>
                  {sectionChoices.map((d) => <SelectItem key={d.id} value={d.id}>Section {d.name}{d.isActive ? "" : " (inactive)"}</SelectItem>)}
                </SelectContent>
              </Select>
              <FormMessage>{errors.sectionId ?? errors.section}</FormMessage>
              {programId !== NONE && sectionChoices.length === 0 && <p className="text-xs text-muted-foreground">No section exists for this program and admission year. Create one under Administration → Institutional Structure.</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="semester">Current semester</Label>
              <Select value={semester} onValueChange={setSemester} disabled={pending || departmentId === NONE}>
                <SelectTrigger id="semester" className="w-full"><SelectValue placeholder="Choose a department first" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not assigned</SelectItem>
                  {orphan(semester, semesterChoices.map((m) => String(m.number))).map((v) => <SelectItem key={v} value={v}>Semester {v} (current)</SelectItem>)}
                  {semesterChoices.map((m) => <SelectItem key={m.id} value={String(m.number)}>{m.name}{m.isActive ? "" : " (inactive)"}</SelectItem>)}
                </SelectContent>
              </Select>
              <FormMessage>{errors.semester}</FormMessage>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="academicStatus">Academic status</Label>
              <Select value={academicStatus} onValueChange={(v) => setAcademicStatus(v as AcademicStatus)} disabled={pending}>
                <SelectTrigger id="academicStatus" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ACADEMIC_STATUSES.map((s) => <SelectItem key={s} value={s}>{ACADEMIC_STATUS_LABELS[s]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </Section>

          {showContacts && (
            <>
              <Section title="C. Guardian information" description={contactsEditable ? "Optional. Add now or later." : "You can view but not change these details."}>
                {contactFields("guardian", student?.guardian, true)}
              </Section>
              <Section title="D. Emergency contact" description="Optional. Add now or later.">
                {contactFields("emergency", student?.emergency, false)}
              </Section>
            </>
          )}

          {!editing && (
            <Section title="E. Account information" description="The login email is used only to sign in. It is separate from the personal email above.">
              <div className="sm:col-span-2">
                {field("email", "Login email (institutional) *", { type: "email", autoComplete: "off" })}
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="accountStatus">Account status</Label>
                <Select value={accountStatus} onValueChange={(v) => setAccountStatus(v as typeof accountStatus)} disabled={pending}>
                  <SelectTrigger id="accountStatus" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INVITED">Invited: email a link to set a password now</SelectItem>
                    <SelectItem value="PENDING_ACTIVATION">Pending activation: no email yet</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </Section>
          )}

          <SheetFooter className="mt-auto flex-row justify-end gap-2 px-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {editing ? "Save changes" : "Create student"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
