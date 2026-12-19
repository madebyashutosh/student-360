import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EntityReferences } from "@/components/shared/entity-references";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { StudentProfileActions } from "@/components/students/student-profile-actions";
import { StudentTimeline } from "@/components/students/student-timeline";
import { StudentAcademicSection } from "@/components/academics/student-academic-section";
import { StudentAttendanceSection } from "@/components/attendance/student-attendance-section";
import { StudentEventsSection } from "@/components/events/student-events-section";
import { StudentPlacementsSection } from "@/components/placements/student-placements-section";
import { StudentRecognitionSection } from "@/components/recognition/student-recognition-section";
import { StudentMentoringSection } from "@/components/mentoring/student-mentoring-section";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { countAwaitingMyResponse } from "@/modules/conduct";
import { AppError } from "@/lib/errors/app-error";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { getNavigation, requireModulePage, denyAccess } from "@/modules/access";
import {
  ACADEMIC_STATUS_BADGE,
  ACADEMIC_STATUS_LABELS,
  GENDER_LABELS,
  getStudentFilterOptions,
  getStudentProfile,
  getStudentTimeline,
} from "@/modules/students";
import { getStudentReferences } from "@/modules/references";
import { VERIFICATION_STATES, VERIFICATION_STATE_LABELS, getRecordProvenance } from "@/modules/verification";
import { STATUS_BADGE, STATUS_LABELS } from "@/modules/users";

export const metadata: Metadata = { title: "Student · Student 360" };

/** Sections owned by other modules appear only when that module is implemented and the viewer can open it. */
const MODULE_SECTIONS = [
  { id: "academics", label: "Academic Records", module: "academics" },
  { id: "attendance", label: "Attendance", module: "attendance" },
  { id: "mentoring", label: "Mentoring", module: "mentoring" },
  { id: "events", label: "Events & Achievements", module: "events" },
  { id: "placement", label: "Placement", module: "placements" },
  { id: "recognition", label: "Recognition", module: "recognition-conduct" },
] as const;

function Field({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("truncate text-sm", mono && "font-mono")}>{children || "—"}</dd>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card">
      <h2 className="border-b px-4 py-2.5 text-sm font-semibold">{title}</h2>
      <div className="p-4">{children}</div>
    </section>
  );
}

export default async function StudentProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string } & Record<string, string | undefined>>;
}) {
  const actor = await requireModulePage("students", "VIEW");
  const { id } = await params;
  const { tab: requestedTab, ...sectionFilters } = await searchParams;

  const student = await getStudentProfile(actor, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    if (err instanceof AppError && err.status === 403) return denyAccess();
    throw err;
  });
  if (!student) notFound();

  const [nav, options] = await Promise.all([getNavigation(actor), getStudentFilterOptions(actor).catch(() => null)]);
  const reachable = new Set(nav.map((m) => m.key));
  const moduleSections = MODULE_SECTIONS.filter((s) => reachable.has(s.module));
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "personal", label: "Personal Information" },
    ...(student.contactsVisible ? [{ id: "contacts", label: "Guardian & Emergency" }] : []),
    ...moduleSections,
    { id: "references", label: "References" },
    { id: "timeline", label: "Activity Timeline" },
  ];
  const tab = tabs.some((t) => t.id === requestedTab) ? (requestedTab as string) : "overview";
  const timeline = tab === "timeline" ? await getStudentTimeline(actor, id) : [];
  const references = tab === "references" ? await getStudentReferences(actor, id) : null;
  const governance = tab === "overview" ? await getRecordProvenance(actor, id).catch(() => null) : null;
  const isSelf = actor.userId === id;
  // Only the student themselves, and only for a matter the institution has formally asked them to answer. Nothing else about conduct appears on a profile.
  const awaitingResponse = isSelf && actor.roles.every((r) => r === "STUDENT") ? await countAwaitingMyResponse(actor) : 0;

  return (
    <>
      <PageHeader
        title={student.name}
        breadcrumbs={isSelf && actor.roles.every((r) => r === "STUDENT") ? [{ label: "My profile" }] : [{ label: "Students", href: "/students" }, { label: student.name }]}
      />

      <div className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:flex-row sm:items-start">
        <UserAvatar name={student.name} image={student.image} className="size-20 text-xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold">{student.name}</h2>
            <StatusBadge status={ACADEMIC_STATUS_BADGE[student.academicStatus]}>
              {ACADEMIC_STATUS_LABELS[student.academicStatus]}
            </StatusBadge>
            <StatusBadge status={STATUS_BADGE[student.accountStatus]}>Account: {STATUS_LABELS[student.accountStatus]}</StatusBadge>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
            <Field label="Institutional ID" mono>{student.institutionalId}</Field>
            <Field label="Admission number" mono>{student.admissionNumber}</Field>
            <Field label="Department">{student.department?.name}</Field>
            <Field label="Program">{student.program?.name}</Field>
            <Field label="Section">{student.section ? `Section ${student.section} · ${student.admissionYear}` : null}</Field>
            <Field label="Semester">{student.semester}</Field>
          </dl>
        </div>
        {options && <StudentProfileActions student={{
            ...student,
            department: student.department ? { id: student.department.id } : null,
            admissionDate: student.admissionDate?.toISOString() ?? null,
            dateOfBirth: student.dateOfBirth?.toISOString() ?? null,
          }} options={options} isSelf={isSelf} />}
      </div>

      {awaitingResponse > 0 && (
        <Alert variant="warning">
          <AlertTitle>A response is requested from you</AlertTitle>
          <AlertDescription>The institution has asked for your response to a matter. <Link href="/conduct/my-cases" className="font-medium underline">Open it</Link></AlertDescription>
        </Alert>
      )}

      <nav aria-label="Student profile sections" className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--border)]">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={`/students/${id}?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "shrink-0 border-b-2 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring",
              tab === t.id ? "border-informational text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Admission">
            <dl className="grid grid-cols-2 gap-4">
              <Field label="Admission year">{student.admissionYear}</Field>
              <Field label="Admission date">{student.admissionDate ? formatDate(student.admissionDate) : null}</Field>
              <Field label="School">{student.school?.name}</Field>
              <Field label="Department">{student.department?.name}</Field>
              <Field label="Academic status">{ACADEMIC_STATUS_LABELS[student.academicStatus]}</Field>
              <Field label="Record created">{formatDate(student.createdAt)}</Field>
            </dl>
          </Panel>
          {governance && (governance.provenance || governance.verification.length > 0) && (
            <Panel title="Record governance">
              {governance.provenance && (
                <dl className="grid grid-cols-2 gap-4">
                  <Field label="Record source">{governance.provenance.sourceLabel}</Field>
                  <Field label="Created by">{governance.provenance.createdBy ?? "Not recorded"}</Field>
                  <Field label="Created">{formatDateTime(governance.provenance.createdAt)}</Field>
                  <Field label="Last updated">{governance.provenance.updatedBy ? `${formatDateTime(governance.provenance.updatedAt)} · ${governance.provenance.updatedBy}` : formatDateTime(governance.provenance.updatedAt)}</Field>
                </dl>
              )}
              {governance.verification.length > 0 && (
                <div className={cn("space-y-1", governance.provenance && "mt-4 border-t pt-3")}>
                  <h3 className="text-xs font-medium text-muted-foreground">Verification status of submitted records</h3>
                  <ul className="space-y-1 text-sm">
                    {governance.verification.map((v) => (
                      <li key={v.module} className="flex flex-wrap justify-between gap-x-4">
                        <span>{v.label}</span>
                        <span className="text-muted-foreground">
                          {VERIFICATION_STATES.filter((s) => v.counts[s] > 0).map((s) => `${v.counts[s]} ${VERIFICATION_STATE_LABELS[s].toLowerCase()}`).join(" · ") || "No records"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Panel>
          )}
          <Panel title="Account">
            <dl className="grid grid-cols-2 gap-4">
              <Field label="Login email">{student.email}</Field>
              <Field label="Account status">{STATUS_LABELS[student.accountStatus]}</Field>
              <Field label="Last sign-in">{student.lastLoginAt ? formatDateTime(student.lastLoginAt) : "Never"}</Field>
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">Account status and academic status are independent. Deactivating login never removes academic records.</p>
          </Panel>
        </div>
      )}

      {tab === "personal" && (
        <Panel title="Personal information">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Full name">{student.name}</Field>
            <Field label="Date of birth">{student.dateOfBirth ? formatDate(student.dateOfBirth) : null}</Field>
            <Field label="Gender">{student.gender ? GENDER_LABELS[student.gender] : null}</Field>
            <Field label="Phone">{student.phone}</Field>
            <Field label="Personal email (contact only)">{student.personalEmail}</Field>
            <Field label="Login email (sign-in)">{student.email}</Field>
          </dl>
        </Panel>
      )}

      {tab === "contacts" && student.contactsVisible && (
        <div className="grid gap-4 lg:grid-cols-2">
          {([["Guardian", student.guardian], ["Emergency contact", student.emergency]] as const).map(([title, c]) => (
            <Panel key={title} title={title}>
              {c ? (
                <dl className="grid grid-cols-2 gap-4">
                  <Field label="Name">{c.name}</Field>
                  <Field label="Relationship">{c.relationship}</Field>
                  <Field label="Contact number">{c.phone}</Field>
                  {title === "Guardian" && <Field label="Email">{c.email}</Field>}
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">Not added yet.</p>
              )}
            </Panel>
          ))}
        </div>
      )}

      {moduleSections.map(
        (s) =>
          tab === s.id &&
          (s.id === "academics" ? (
            <StudentAcademicSection key={s.id} actor={actor} studentId={id} />
          ) : s.id === "attendance" ? (
            <StudentAttendanceSection key={s.id} actor={actor} studentId={id} />
          ) : s.id === "mentoring" ? (
            <StudentMentoringSection key={s.id} actor={actor} studentId={id} studentName={student.name} institutionalId={student.institutionalId} />
          ) : s.id === "events" ? (
            <StudentEventsSection key={s.id} actor={actor} studentId={id} studentName={student.name} institutionalId={student.institutionalId} filters={sectionFilters} />
          ) : s.id === "placement" ? (
            <StudentPlacementsSection key={s.id} actor={actor} studentId={id} studentName={student.name} institutionalId={student.institutionalId} />
          ) : s.id === "recognition" ? (
            <StudentRecognitionSection key={s.id} actor={actor} studentId={id} studentName={student.name} institutionalId={student.institutionalId} />
          ) : null),
      )}

      {references && <EntityReferences groups={references.groups} />}

      {tab === "timeline" && (
        <Panel title="Activity timeline">
          <StudentTimeline events={timeline} />
        </Panel>
      )}
    </>
  );
}
