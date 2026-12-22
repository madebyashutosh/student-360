import { UserRound } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { GENDER_LABELS, type StudentProfileView } from "@/modules/students";
import { Section } from "./section";

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="space-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v || <span className="text-muted-foreground">Not recorded</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children}
    </div>
  );
}

/** The student, their guardian and their emergency contact, kept visibly separate. Contacts follow existing visibility. */
export function PersonalFamily({ student }: { student: StudentProfileView }) {
  const contact = (c: StudentProfileView["guardian"]) => (c ? <Rows rows={[["Name", c.name], ["Relationship", c.relationship], ["Phone", c.phone], ["Email", c.email]].filter(([k]) => k !== "Email" || c.email) as [string, string][]} /> : <p className="text-sm text-muted-foreground">Not added yet.</p>);
  return (
    <Section id="personal" icon={UserRound} title="Personal and family" note="Contact details are shown only to those authorised to see them">
      <div className={`grid gap-x-10 gap-y-8 ${student.contactsVisible ? "lg:grid-cols-3" : "max-w-xl"}`}>
        <Block title="Student" note="Sign-in uses the institutional login email, not the personal one">
          <Rows rows={[["Full name", student.name], ["Date of birth", student.dateOfBirth ? formatDate(student.dateOfBirth) : null], ["Gender", student.gender ? GENDER_LABELS[student.gender] : null], ["Phone", student.phone], ["Personal email", student.personalEmail], ["Login email", student.email]]} />
        </Block>
        {student.contactsVisible && (
          <>
            <Block title="Guardian">{contact(student.guardian)}</Block>
            <Block title="Emergency contact">{contact(student.emergency)}</Block>
          </>
        )}
      </div>
    </Section>
  );
}
