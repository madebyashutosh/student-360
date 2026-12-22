import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EntityReferences } from "@/components/shared/entity-references";
import { DownloadProfileButton } from "@/components/students/download-profile-button";
import { StudentProfileActions } from "@/components/students/student-profile-actions";
import { StudentTimeline } from "@/components/students/student-timeline";
import { AcademicReport } from "@/components/students/overview/academic-report";
import { CareerJourney, EngagementVisuals, MentoringGlance } from "@/components/students/overview/tab-visuals";
import { PersonalFamily } from "@/components/students/overview/personal-family";
import { profileTabs, resolveTab } from "@/components/students/overview/profile-tabs";
import { Group } from "@/components/students/overview/complete-record";
import { Suspense } from "react";
import { StudentEventsSection } from "@/components/events/student-events-section";
import { StudentPlacementsSection } from "@/components/placements/student-placements-section";
import { loadAcademic } from "@/components/students/overview/loaders";
import { StudentHero } from "@/components/students/overview/student-hero";
import { ProfileNav } from "@/components/students/overview/profile-nav";
import { CompleteRecord } from "@/components/students/overview/complete-record";
import { StudentDossier } from "@/components/students/overview/student-dossier";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { StudentRecognitionSection } from "@/components/recognition/student-recognition-section";
import { StudentMentoringSection } from "@/components/mentoring/student-mentoring-section";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { countAwaitingMyResponse } from "@/modules/conduct";
import { AppError } from "@/lib/errors/app-error";
import { getNavigation, requireModulePage, denyAccess } from "@/modules/access";
import {
  getStudentFilterOptions,
  getStudentProfile,
  getStudentTimeline,
} from "@/modules/students";
import { getStudentReferences } from "@/modules/references";
import { getRecordProvenance } from "@/modules/verification";

export const metadata: Metadata = { title: "Student · Student 360" };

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
  const tabs = profileTabs(reachable);
  const tab = resolveTab(requestedTab, tabs);
  const [timeline, references] = await Promise.all([tab === "more" ? getStudentTimeline(actor, id) : [], tab === "more" ? getStudentReferences(actor, id) : null]);
  const [governance, academic] = await Promise.all([
    getRecordProvenance(actor, id).catch(() => null),
    reachable.has("academics") ? loadAcademic(actor, id) : null,
  ]);
  const pendingVerification = governance && governance.verification.length > 0 ? governance.verification.reduce((n, v) => n + v.counts.PENDING, 0) : null;
  const isSelf = actor.userId === id;
  // Only the student themselves, and only for a matter the institution has formally asked them to answer. Nothing else about conduct appears on a profile.
  const awaitingResponse = isSelf && actor.roles.every((r) => r === "STUDENT") ? await countAwaitingMyResponse(actor) : 0;
  const skeleton = <div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-lg bg-muted/50 motion-reduce:animate-none" />;

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          {isSelf && actor.roles.every((r) => r === "STUDENT") ? (
            <BreadcrumbItem><BreadcrumbPage>My profile</BreadcrumbPage></BreadcrumbItem>
          ) : (
            <>
              <BreadcrumbItem><BreadcrumbLink asChild><Link href="/students">Students</Link></BreadcrumbLink></BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem><BreadcrumbPage>{student.name}</BreadcrumbPage></BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>

      <StudentHero
        student={student}
        semestersCompleted={academic ? academic.overview.semestersCompleted : null}
        pendingVerification={pendingVerification}
        actions={<div className="flex items-center gap-2"><DownloadProfileButton studentId={id} />{options && <StudentProfileActions student={{
            ...student,
            department: student.department ? { id: student.department.id } : null,
            admissionDate: student.admissionDate?.toISOString() ?? null,
            dateOfBirth: student.dateOfBirth?.toISOString() ?? null,
          }} options={options} isSelf={isSelf} />}</div>}
      />

      {awaitingResponse > 0 && (
        <Alert variant="warning">
          <AlertTitle>A response is requested from you</AlertTitle>
          <AlertDescription>The institution has asked for your response to a matter. <Link href="/conduct/my-cases" className="font-medium underline">Open it</Link></AlertDescription>
        </Alert>
      )}

      <ProfileNav studentId={id} tabs={tabs} active={tab} />

      <div key={tab} className="ops-rise min-w-0 space-y-8">
        {tab === "overview" && (
          <StudentDossier
            actor={actor}
            student={{ id, admissionDate: student.admissionDate, admissionYear: student.admissionYear }}
            modules={reachable}
          />
        )}

        {tab === "personal" && <PersonalFamily student={student} />}

        {tab === "academics" && (
          <>
            <Suspense fallback={skeleton}><AcademicReport actor={actor} id={id} semester={sectionFilters.sem} modules={reachable} /></Suspense>
          </>
        )}

        {tab === "mentoring" && (
          <>
            <Suspense fallback={skeleton}><MentoringGlance actor={actor} id={id} /></Suspense>
            <StudentMentoringSection actor={actor} studentId={id} studentName={student.name} institutionalId={student.institutionalId} />
          </>
        )}

        {tab === "engagement" && (
          <>
            <Suspense fallback={skeleton}><EngagementVisuals actor={actor} id={id} /></Suspense>
            {reachable.has("events") && (
              <section id="events" aria-labelledby="events-h" className="scroll-mt-20 space-y-3">
                <h2 id="events-h" className="text-lg font-semibold tracking-tight">Events and achievements</h2>
                <StudentEventsSection actor={actor} studentId={id} studentName={student.name} institutionalId={student.institutionalId} filters={sectionFilters} />
              </section>
            )}
            {reachable.has("recognition-conduct") && (
              <section id="recognition" aria-labelledby="recognition-h" className="scroll-mt-20 space-y-3">
                <h2 id="recognition-h" className="text-lg font-semibold tracking-tight">Recognition</h2>
                <StudentRecognitionSection actor={actor} studentId={id} studentName={student.name} institutionalId={student.institutionalId} />
              </section>
            )}
          </>
        )}

        {tab === "placement" && (
          <>
            <Suspense fallback={skeleton}><CareerJourney actor={actor} id={id} /></Suspense>
            <StudentPlacementsSection actor={actor} studentId={id} studentName={student.name} institutionalId={student.institutionalId} />
          </>
        )}

        {tab === "more" && (
          <>
            <CompleteRecord student={student} governance={governance} showConduct={reachable.has("conduct")} />
            <section id="references" aria-labelledby="references-h" className="scroll-mt-20 border-t pt-6">
              <h2 id="references-h" className="mb-2 text-lg font-semibold tracking-tight">References and activity</h2>
              <Group title="Institutional references">{references && <EntityReferences groups={references.groups} />}</Group>
              <Group title="Activity timeline"><StudentTimeline events={timeline} /></Group>
            </section>
          </>
        )}
      </div>
    </>
  );
}
