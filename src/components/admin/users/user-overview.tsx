import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  History,
  ImageIcon,
  KeyRound,
  Mail,
  PauseCircle,
  ShieldCheck,
  TriangleAlert,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { CountUp } from "@/components/academic-operations/overview/count-up";
import { Rise } from "@/components/academic-operations/overview/motion";
import { DonutChart, TrendChart } from "@/components/admin/users/overview-charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_META } from "@/modules/access";
import type { UserOverview } from "@/modules/users";
import { cn, formatDateTime } from "@/lib/utils";

const USERS = "/admin/users?tab=users";

// Role colours come from the shared chart tokens (globals.css), so they follow the theme.
const ROLE_COLOR: Record<string, string> = {
  STUDENT: "var(--chart-3)",
  ADMINISTRATOR: "var(--chart-7)",
  FACULTY: "var(--chart-6)",
  MENTOR: "var(--chart-5)",
  EXAMINATION_STAFF: "var(--chart-8)",
  EVENTS_COORDINATOR: "var(--chart-4)",
  PLACEMENT_STAFF: "var(--chart-2)",
  HOD_DEAN: "var(--chart-9)",
  ACADEMIC_COORDINATOR: "var(--chart-1)",
};

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : null);

function relativeTime(date: Date): string {
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, size] of steps) if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  return "just now";
}

const ACTIVITY_ICON: Record<string, LucideIcon> = {
  USER_CREATED: UserPlus,
  USER_STATUS_CHANGED: PauseCircle,
  USER_ROLES_CHANGED: ShieldCheck,
  USER_UPDATED: UserCog,
  USER_INVITATION_SENT: Mail,
  USER_PASSWORD_RESET_REQUESTED: KeyRound,
  USER_SESSIONS_REVOKED: KeyRound,
  USER_PHOTO_UPLOADED: ImageIcon,
  USER_PHOTO_REPLACED: ImageIcon,
  USER_PHOTO_REMOVED: ImageIcon,
};

function Panel({ title, description, action, className, children }: { title: string; description?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <Card className={cn("gap-0 border-border/70 py-0 transition-colors hover:border-foreground/20", className)}>
      <CardHeader className="py-3">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
        {description && <CardDescription className="text-xs">{description}</CardDescription>}
        {action}
      </CardHeader>
      <CardContent className="p-4">{children}</CardContent>
    </Card>
  );
}

function Kpi({ icon: Icon, label, value, hint, href, tone }: { icon: LucideIcon; label: string; value: number; hint: string; href: string; tone: string }) {
  return (
    <Link href={href} className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Card className="h-full gap-0 border-border/70 py-0 transition-colors hover:border-foreground/20 hover:bg-muted/30">
        <CardContent className="flex items-start gap-3 p-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg" style={{ background: `color-mix(in oklab, ${tone} 18%, transparent)`, color: tone }}>
            <Icon className="size-[18px]" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <p className="text-2xl font-semibold tabular-nums leading-tight"><CountUp value={value} /></p>
            <p className="truncate text-xs text-muted-foreground">{hint}</p>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

function Ring({ label, value, detail, color }: { label: string; value: number | null; detail: string; color: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-3">
      <div className="relative size-16 shrink-0" role="img" aria-label={`${label}: ${value === null ? "not applicable" : `${value}%`}`}>
        <svg viewBox="0 0 64 64" className="size-full -rotate-90">
          <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" stroke="var(--muted)" />
          {value !== null && value > 0 && (
            <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" stroke={color} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className="ops-ring" style={{ "--ring-length": c } as React.CSSProperties} />
          )}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums">{value === null ? "—" : `${value}%`}</span>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </div>
    </div>
  );
}

export function UserOverviewDashboard({ data }: { data: UserOverview }) {
  const { total, status, students, incompleteProfiles } = data;
  const staff = Math.max(total - students.accounts, 0);
  const unlinked = students.accounts - students.linked;
  const inactiveTotal = status.suspended + status.inactive;

  const statusSlices = [
    { key: "active", label: "Active", value: status.active, color: "var(--chart-active)", href: `${USERS}&status=ACTIVE` },
    { key: "pending", label: "Pending", value: status.pending, color: "var(--chart-pending)", href: `${USERS}&status=INVITED,PENDING_ACTIVATION` },
    { key: "inactive", label: "Inactive", value: status.inactive, color: "var(--chart-inactive)", href: `${USERS}&status=DEACTIVATED` },
    { key: "suspended", label: "Suspended", value: status.suspended, color: "var(--chart-suspended)", href: `${USERS}&status=SUSPENDED` },
  ];
  const roleSlices = data.roles.map((r) => ({
    key: r.role,
    label: ROLE_META[r.role].label,
    value: r.count,
    color: ROLE_COLOR[r.role],
    href: `${USERS}&role=${r.role}`,
  }));
  const trendTotal = data.trend.reduce((n, m) => n + m.count, 0);
  const trend = data.trend.map((m) => ({
    label: new Date(`${m.key}-01T00:00:00Z`).toLocaleDateString("en", { month: "short", year: "2-digit", timeZone: "UTC" }),
    count: m.count,
  }));

  const attention = [
    { label: "Accounts pending activation", count: status.pending, href: `${USERS}&status=INVITED,PENDING_ACTIVATION`, icon: Mail },
    { label: "Student accounts without a student record", count: unlinked, href: `${USERS}&role=STUDENT`, icon: Users },
    { label: "Accounts with incomplete profiles", count: incompleteProfiles, href: `${USERS}&incomplete=1`, icon: UserCog },
    { label: "Suspended accounts", count: status.suspended, href: `${USERS}&status=SUSPENDED`, icon: PauseCircle },
  ].filter((i) => i.count > 0);

  return (
    <div className="space-y-4">
      <Rise index={0}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Users} label="Total accounts" value={total} hint={`${students.accounts.toLocaleString()} student · ${staff.toLocaleString()} staff`} href={USERS} tone="var(--chart-3)" />
        <Kpi icon={UserCheck} label="Active accounts" value={status.active} hint={total ? `${pct(status.active, total)}% of all accounts` : "No accounts yet"} href={`${USERS}&status=ACTIVE`} tone="var(--chart-active)" />
        <Kpi icon={Mail} label="Pending activation" value={status.pending} hint="Invited, not yet signed in" href={`${USERS}&status=INVITED,PENDING_ACTIVATION`} tone="var(--chart-pending)" />
        <Kpi icon={PauseCircle} label="Suspended / inactive" value={inactiveTotal} hint={`${status.suspended} suspended · ${status.inactive} inactive`} href={`${USERS}&status=SUSPENDED,DEACTIVATED`} tone="var(--chart-suspended)" />
      </div>
      </Rise>

      <Rise index={1}>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Account status" description="Sign-in state of every account">
          <DonutChart slices={statusSlices} centerValue={total} centerLabel="accounts" label="Account status distribution" emptyText="No accounts yet" />
        </Panel>
        <Panel title="Users by role" description="Accounts holding each role; an account can hold several">
          <DonutChart slices={roleSlices} centerValue={total} centerLabel="accounts" percentBase={total} label="Users by role" emptyText="No roles assigned" detailedLegend />
        </Panel>
      </div>
      </Rise>

      <Rise index={2}>
      <div className="grid gap-4 lg:grid-cols-5">
        <Panel title="Account health" description="Activation is not profile verification" className="lg:col-span-2">
          <div className="space-y-4">
            <Ring label="Active accounts" value={pct(status.active, total)} detail={`${status.active} of ${total} accounts`} color="var(--chart-active)" />
            <Ring label="Student records linked" value={pct(students.linked, students.accounts)} detail={students.accounts ? `${students.linked} of ${students.accounts} student accounts` : "No student accounts"} color="var(--chart-3)" />
            <Ring label="Profiles complete" value={pct(total - incompleteProfiles, total)} detail={`${incompleteProfiles} need a role or department`} color="var(--chart-6)" />
          </div>
        </Panel>
        <Panel title="New accounts" description="Created per month, last 6 months" className="lg:col-span-3">
          {trendTotal === 0 ? <p className="py-16 text-center text-sm text-muted-foreground">No accounts created in this period.</p> : <TrendChart data={trend} />}
        </Panel>
      </div>
      </Rise>

      <Rise index={3}>
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="gap-0 border-border/70 py-0 lg:col-span-3">
          <CardHeader className="py-3">
            <CardTitle className="text-sm font-semibold">Recent administrative activity</CardTitle>
          </CardHeader>
          {data.activity.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">No account changes recorded yet.</p>
          ) : (
            <ul className="divide-y">
              {data.activity.map((e) => {
                const Icon = ACTIVITY_ICON[e.action] ?? History;
                return (
                  <li key={e.id} className="flex items-start gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-muted/30">
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted/70 text-muted-foreground"><Icon className="size-4" aria-hidden /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{e.summary}</p>
                      <p className="truncate text-xs text-muted-foreground">{e.actorLabel ? `by ${e.actorLabel}` : "System"}</p>
                    </div>
                    <time dateTime={e.createdAt.toISOString()} title={formatDateTime(e.createdAt)} className="shrink-0 text-xs text-muted-foreground">{relativeTime(e.createdAt)}</time>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/admin/users?tab=history" className="flex items-center gap-1 border-t px-4 py-2 text-xs font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            View full history <ArrowRight className="size-3" aria-hidden />
          </Link>
        </Card>

        <Card className="gap-0 border-warning/25 bg-warning/[0.04] py-0 lg:col-span-2">
          <CardHeader className="py-3">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold"><TriangleAlert className="size-4 text-warning" aria-hidden /> Attention required</CardTitle>
          </CardHeader>
          {attention.length === 0 ? (
            <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-success" aria-hidden /> Nothing needs attention.</p>
          ) : (
            <ul className="divide-y">
              {attention.map((i) => (
                <li key={i.label}>
                  <Link href={i.href} className="flex items-center gap-3 px-4 py-2.5 text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
                    <i.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1">{i.label}</span>
                    <span className="rounded-md bg-warning/10 px-1.5 py-0.5 text-xs font-medium tabular-nums text-warning">{i.count}</span>
                    <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      </Rise>
    </div>
  );
}
