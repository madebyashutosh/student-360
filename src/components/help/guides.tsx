import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MODULE_BY_KEY } from "@/modules/access/registry";
import { ACTION_LABELS, ACTIONS, LEVEL_LABELS, ROLE_META, type ModuleAction } from "@/modules/access/shared";
import type { ModuleLiveInfo, RoleAccessTable } from "@/modules/help";
import type { ModuleGuideContent, RoleGuideContent } from "@/modules/help/types";
import { Callout, FaqList, H2, Steps, TroubleshootingList } from "./blocks";
import { HelpLink } from "./copy-link";
import { Screenshot } from "./screenshot";
import { ActionChips } from "./permission-ui";

const MODULE_NOT_BUILT = "This module is registered but does not have pages yet.";

export function ModuleStatusBadge({ moduleKey }: { moduleKey: string }) {
  return MODULE_BY_KEY.get(moduleKey)?.implemented ? null : <StatusBadge status="info">Not yet available</StatusBadge>;
}

function WorkflowList({ workflows }: { workflows: RoleGuideContent["workflows"] }) {
  return (
    <div className="space-y-4">
      {workflows.map((w) => {
        const built = !w.moduleKey || MODULE_BY_KEY.get(w.moduleKey)?.implemented;
        return (
          <section key={w.title} className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">{w.title}</h3>
              {w.moduleKey && !built && <StatusBadge status="info">Not yet available</StatusBadge>}
            </div>
            {w.steps && built ? (
              <>
                <Steps items={w.steps} />
                {w.screenshot && <Screenshot {...w.screenshot} />}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {MODULE_NOT_BUILT} {w.planned ?? "Step-by-step instructions will be added when it is released."}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Written role guidance combined with the role's live module access and scope. */
export function RoleGuideView({ content, access, role }: { content: RoleGuideContent; access: RoleAccessTable; role: keyof typeof ROLE_META }) {
  return (
    <div className="space-y-6">
      <p className="text-sm leading-relaxed">{content.overview}</p>

      <H2>Responsibilities</H2>
      <ul className="list-disc space-y-1.5 pl-5 text-sm marker:text-muted-foreground">
        {content.responsibilities.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>

      <H2>Available modules and actions</H2>
      <p className="text-sm text-muted-foreground">
        Read live from the stored permissions for {ROLE_META[role].label}, so this table always matches what the role can do today.
      </p>
      {access.rows.length === 0 ? (
        <p className="rounded-lg border px-4 py-6 text-sm text-muted-foreground">This role has no enabled modules.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-48">Module</TableHead>
                <TableHead>Level</TableHead>
                <TableHead>Actions</TableHead>
                <TableHead className="min-w-40">Data scope</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {access.rows.map((row) => (
                <TableRow key={row.key}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5 font-medium">
                      {row.name}
                      {!row.implemented && <StatusBadge status="info">Not yet available</StatusBadge>}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">{LEVEL_LABELS[row.level]}</TableCell>
                  <TableCell>
                    <ActionChips state={(a) => (row.actions.includes(a) ? "granted" : MODULE_BY_KEY.get(row.key)?.actions.includes(a) ? "missing" : "na")} />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{row.scope ?? "Not record-scoped"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {access.disabledCount > 0 && (
        <p className="text-xs text-muted-foreground">{access.disabledCount} module(s) are currently disabled and are not listed.</p>
      )}

      <H2>Restricted areas</H2>
      <ul className="list-disc space-y-1.5 pl-5 text-sm marker:text-muted-foreground">
        {content.restrictions.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {access.restricted.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Modules this role cannot open</p>
          <div className="flex flex-wrap gap-1.5">
            {access.restricted.map((m) => (
              <Badge key={m.key} variant="outline">
                {m.name}
              </Badge>
            ))}
          </div>
        </div>
      )}

      <H2>Step-by-step workflows</H2>
      <WorkflowList workflows={content.workflows} />

      <H2>Common questions</H2>
      <FaqList items={content.faqs} />

      <H2>Troubleshooting</H2>
      <TroubleshootingList items={content.troubleshooting} />
    </div>
  );
}

export function roleGuideToc(): { id: string; text: string }[] {
  return ["Responsibilities", "Available modules and actions", "Restricted areas", "Step-by-step workflows", "Common questions", "Troubleshooting"].map(
    (text) => ({ id: text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), text }),
  );
}

const ACTION_MEANING: Record<ModuleAction, string> = {
  VIEW: "Open the module and read its records",
  CREATE: "Add new records",
  EDIT: "Change existing records",
  DELETE: "Remove records",
  EXPORT: "Download data",
  APPROVE: "Approve or verify records",
  MANAGE: "Configure the module and administer its data",
};

export function ModuleGuideView({
  content,
  live,
  moduleKey,
}: {
  content: ModuleGuideContent;
  live: ModuleLiveInfo;
  moduleKey: string;
}) {
  const def = MODULE_BY_KEY.get(moduleKey);
  const { access } = live;
  return (
    <div className="space-y-6">
      {!access.implemented && (
        <Callout variant="info" title="Not yet available">
          {MODULE_NOT_BUILT} This guide describes the intended behaviour and rules, and will gain step-by-step instructions when the module is released.
        </Callout>
      )}
      <p className="text-sm leading-relaxed">{content.summary}</p>
      {def && (
        <div className="flex flex-wrap items-center gap-2">
          {access.implemented && <HelpLink path={def.route} label={def.name} prefix="Open" />}
          <Badge variant="outline">{moduleKey}</Badge>
        </div>
      )}

      <H2>Who uses it</H2>
      <p className="text-sm">{content.audience}</p>
      {live.rolesWithAccess && (
        <p className="text-sm text-muted-foreground">
          Roles with access right now:{" "}
          {live.rolesWithAccess.length ? live.rolesWithAccess.map((r) => ROLE_META[r].label).join(", ") : "none"}.
        </p>
      )}

      <H2>Required permissions</H2>
      <p className="text-sm text-muted-foreground">
        Actions this module offers. Those you hold today are highlighted; the rest need an administrator to extend your role.
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableBody>
            {ACTIONS.filter((a) => access.available.includes(a)).map((a) => (
              <TableRow key={a}>
                <TableCell className="w-40 font-medium">{ACTION_LABELS[a]}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{ACTION_MEANING[a]}</TableCell>
                <TableCell className="w-36 text-right">
                  {access.granted.includes(a) ? <StatusBadge status="success">You have this</StatusBadge> : <StatusBadge status="neutral">Not in your role</StatusBadge>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Module permissions do not grant access to every student record. Department, assigned-student and own-record scope still apply.
      </p>

      {content.sensitive && (
        <Callout variant="warning" title="Sensitive area">
          Access here is restricted by role and scope, and sensitive access is recorded in the audit log.
        </Callout>
      )}

      {content.usage && access.implemented && (
        <>
          <H2>How to use it</H2>
          <div className="space-y-4">
            {content.usage.map((u) => (
              <section key={u.title} className="space-y-3 rounded-lg border bg-card p-4">
                <h3 className="text-sm font-semibold">{u.title}</h3>
                <Steps items={u.steps} />
                {u.screenshot && <Screenshot {...u.screenshot} />}
              </section>
            ))}
          </div>
        </>
      )}

      <H2>Business rules</H2>
      <ul className="list-disc space-y-1.5 pl-5 text-sm marker:text-muted-foreground">
        {content.rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>

      <H2>Common errors</H2>
      <TroubleshootingList items={content.errors} />
    </div>
  );
}

export function moduleGuideToc(content: ModuleGuideContent, implemented: boolean) {
  const items = ["Who uses it", "Required permissions", ...(content.usage && implemented ? ["How to use it"] : []), "Business rules", "Common errors"];
  return items.map((text) => ({ id: text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), text }));
}

export function GuideLink({ href, title, description, badge }: { href: string; title: string; description: string; badge?: React.ReactNode }) {
  return (
    <Link href={href} className="block rounded-lg border bg-card p-4 hover:bg-muted/40">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{title}</span>
        {badge}
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{description}</p>
    </Link>
  );
}
