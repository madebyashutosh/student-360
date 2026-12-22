import { ChevronDown, FileText } from "lucide-react";
import Link from "next/link";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { ACADEMIC_STATUS_LABELS, type StudentProfileView } from "@/modules/students";
import { STATUS_LABELS } from "@/modules/users";
import { VERIFICATION_STATES, VERIFICATION_STATE_LABELS, type getRecordProvenance } from "@/modules/verification";
import { Section } from "./section";

type Governance = Awaited<ReturnType<typeof getRecordProvenance>> | null;

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="space-y-1.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group border-b">
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-md py-2.5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}

/** Everything else on the record, grouped and collapsed so it is complete without competing with the story above. */
export function CompleteRecord({ student, governance, showConduct }: { student: StudentProfileView; governance: Governance; showConduct: boolean }) {
  return (
    <Section id="record" icon={FileText} title="Record details" note="Admission, account and verification">
      <div className="grid gap-x-10 md:grid-cols-2">
        <div>
          <Group title="Admission">
            <Rows rows={[["Admission number", <span key="n" className="font-mono">{student.admissionNumber}</span>], ["Admission year", student.admissionYear], ["Admission date", student.admissionDate ? formatDate(student.admissionDate) : null], ["School", student.school?.name], ["Department", student.department?.name], ["Academic status", ACADEMIC_STATUS_LABELS[student.academicStatus]]]} />
          </Group>
        </div>
        <div>
          <Group title="Account">
            <Rows rows={[["Login email", student.email], ["Account status", STATUS_LABELS[student.accountStatus]], ["Last sign-in", student.lastLoginAt ? formatDateTime(student.lastLoginAt) : "Never"], ["Record created", formatDate(student.createdAt)]]} />
            <p className="mt-2 text-xs text-muted-foreground">Account and academic status are independent.</p>
          </Group>
          {governance && (governance.provenance || governance.verification.length > 0) && (
            <Group title="Record governance">
              {governance.provenance && <Rows rows={[["Source", governance.provenance.sourceLabel], ["Created by", governance.provenance.createdBy ?? "Not recorded"], ["Created", formatDateTime(governance.provenance.createdAt)], ["Last updated", formatDateTime(governance.provenance.updatedAt)]]} />}
              {governance.verification.length > 0 && (
                <ul className={cn("space-y-1 text-sm", governance.provenance && "mt-3 border-t pt-3")}>
                  {governance.verification.map((v) => (
                    <li key={v.module} className="flex justify-between gap-3">
                      <span>{v.label}</span>
                      <span className="text-right text-muted-foreground">{VERIFICATION_STATES.filter((s) => v.counts[s] > 0).map((s) => `${v.counts[s]} ${VERIFICATION_STATE_LABELS[s].toLowerCase()}`).join(" · ") || "None"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Group>
          )}
          <Group title="Related records">
            <ul className="space-y-1 text-sm">
              <li><Link href={`/students/${student.id}?tab=personal`} className="text-informational hover:underline">Personal and family details</Link></li>
              {showConduct && <li><Link href="/conduct" className="text-informational hover:underline">Conduct register</Link> <span className="text-xs text-muted-foreground">restricted, every access audited</span></li>}
            </ul>
          </Group>
        </div>
      </div>
    </Section>
  );
}
