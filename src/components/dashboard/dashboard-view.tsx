import Link from "next/link";
import { ActionCentre } from "@/components/dashboard/action-centre";
import { Greeting } from "@/components/dashboard/greeting";
import { MetricsStrip } from "@/components/dashboard/metrics-strip";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { WidgetCard } from "@/components/dashboard/widgets";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { DashboardData } from "@/modules/dashboard/shared";

const ALERT_VARIANT = { success: "success", warning: "warning", error: "destructive", info: "info", neutral: "info" } as const;

/** Renders any role's dashboard from its prepared data: header, metrics, action centre, then the role's widgets. */
export function DashboardView({ data }: { data: DashboardData }) {
  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <Greeting name={data.name} />
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Badge variant="secondary">{data.roleLabel}</Badge>
          {data.context.map((c) => (
            <span key={c} className="after:ml-1.5 after:content-['·'] last:after:content-none">
              {c}
            </span>
          ))}
          <span>{data.academicPeriod}</span>
        </div>
      </header>

      {data.notices?.map((n) => (
        <Alert key={n.text} variant={ALERT_VARIANT[n.tone]}>
          <AlertDescription>
            {n.text}{" "}
            {n.href && (
              <Link href={n.href} className="font-medium underline underline-offset-2">
                Review
              </Link>
            )}
          </AlertDescription>
        </Alert>
      ))}

      <MetricsStrip metrics={data.metrics} />

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ActionCentre items={data.actions} />
        </div>
        <QuickActions actions={data.quickActions} />
      </div>

      {data.widgets.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-6">
          {data.widgets.map((w) => (
            <WidgetCard key={w.key} widget={w} />
          ))}
        </div>
      )}
    </div>
  );
}
