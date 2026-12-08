import { BadgeCheck, Camera, GraduationCap, KeyRound, Pencil, UserPlus } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime } from "@/lib/utils";
import type { TimelineEvent, TimelineKind } from "@/modules/students/shared";

const ICONS: Record<TimelineKind, typeof Pencil> = {
  admission: UserPlus,
  profile: Pencil,
  status: GraduationCap,
  photo: Camera,
  account: KeyRound,
  contacts: BadgeCheck,
};

export function StudentTimeline({ events }: { events: TimelineEvent[] }) {
  if (events.length === 0) {
    return <EmptyState icon={GraduationCap} title="No activity yet" description="Profile changes and status updates will appear here." />;
  }
  return (
    <ol className="space-y-0">
      {events.map((e) => {
        const Icon = ICONS[e.kind];
        return (
          <li key={e.id} className="relative flex gap-3 pb-5 last:pb-0">
            <span aria-hidden className="absolute top-7 bottom-0 left-3.5 w-px bg-border last:hidden" />
            <span className="z-10 flex size-7 shrink-0 items-center justify-center rounded-md border bg-card text-muted-foreground">
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">{e.title}</p>
                {e.verification && (
                  <StatusBadge status={e.verification === "verified" ? "success" : "pending"}>
                    {e.verification === "verified" ? "Verified" : "Pending verification"}
                  </StatusBadge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">{e.description}</p>
              <p className="text-xs text-muted-foreground">
                <time dateTime={new Date(e.at).toISOString()}>{formatDateTime(e.at)}</time>
                {e.actor ? ` · by ${e.actor}` : ""}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
