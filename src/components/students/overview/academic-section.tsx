import { BookOpenCheck } from "lucide-react";
import type { Actor } from "@/lib/permissions/types";
import { loadAcademic } from "./loaders";
import { AcademicSummary, SgpaChart, TranscriptTable } from "./report-card";
import { Quiet, Section } from "./section";

/** Overview chapter: the same report-card summary and transcript, linking each semester to its subject results. */
export async function AcademicSection({ actor, id }: { actor: Actor; id: string }) {
  const record = await loadAcademic(actor, id);
  const base = `/students/${id}?tab=academics`;
  if (!record || record.overview.semestersCompleted === 0) {
    return <Section id="academic" icon={BookOpenCheck} title="Academic profile" href={base} linkLabel="Open academics"><Quiet>{record ? "No results have been published yet." : "Academic records are not available to you."}</Quiet></Section>;
  }
  return (
    <Section id="academic" icon={BookOpenCheck} title="Academic profile" note="Published results only" href={base} linkLabel="Open academics">
      <div className="space-y-6">
        <AcademicSummary record={record} id={id} />
        <div className="grid gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <TranscriptTable record={record} href={(n) => `${base}&sem=${n}#subjects`} selected={null} />
          <SgpaChart record={record} />
        </div>
      </div>
    </Section>
  );
}
