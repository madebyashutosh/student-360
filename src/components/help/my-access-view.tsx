import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ACTION_LABELS, ACTIONS } from "@/modules/access/shared";
import type { AccessRow, MyAccess } from "@/modules/help";
import { STATUS_BADGE, STATUS_LABELS } from "@/modules/users/shared";
import type { AccountStatus } from "@/modules/users/shared";
import { CopyLinkButton } from "./copy-link";
import { ActionCell, PermissionLegend, cellState } from "./permission-ui";

function ModuleName({ row }: { row: AccessRow }) {
  return (
    <div className="space-y-0.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {row.implemented && row.granted.includes("VIEW") ? (
          <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
            <Link href={row.route} className="min-w-0 truncate font-medium hover:underline" title={row.name}>
              {row.name}
            </Link>
            <span className="shrink-0">
              <CopyLinkButton path={row.route} label={row.name} />
            </span>
          </span>
        ) : (
          <span className="font-medium">{row.name}</span>
        )}
        {!row.implemented && <StatusBadge status="info">Not yet available</StatusBadge>}
      </div>
    </div>
  );
}

/** The signed-in user's effective permissions, rendered from live database-backed results. */
export function MyAccessView({ data }: { data: MyAccess }) {
  const accessible = data.rows.filter((r) => r.restriction === null);
  const restricted = data.rows.filter((r) => r.restriction !== null);
  const status = data.status as AccountStatus;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="border-b">
          <CardTitle>Account</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted-foreground">Signed in as</dt>
              <dd className="font-medium">{data.name || data.email}</dd>
              {data.name && <dd className="truncate text-muted-foreground">{data.email}</dd>}
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{data.roles.length === 1 ? "Role" : "Roles"}</dt>
              <dd className="mt-1 flex flex-wrap gap-1">
                {data.roles.length === 0 ? (
                  <span className="text-muted-foreground">No role assigned</span>
                ) : (
                  data.roles.map((r) => (
                    <Badge key={r.role} variant="outline">
                      {r.label}
                    </Badge>
                  ))
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Account status</dt>
              <dd className="mt-1">
                <StatusBadge status={STATUS_BADGE[status] ?? "neutral"}>{STATUS_LABELS[status] ?? data.status}</StatusBadge>
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Tabs defaultValue="accessible">
        <TabsList>
          <TabsTrigger value="accessible">Accessible ({accessible.length})</TabsTrigger>
          <TabsTrigger value="restricted">Restricted ({restricted.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="accessible" className="space-y-3 pt-4">
          <PermissionLegend />
          {accessible.length === 0 ? (
            <p className="rounded-lg border px-4 py-6 text-sm text-muted-foreground">
              Your role does not give you access to any module yet. Contact an administrator.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-56">Module</TableHead>
                    {ACTIONS.map((a) => (
                      <TableHead key={a} className="text-center">
                        {ACTION_LABELS[a]}
                      </TableHead>
                    ))}
                    <TableHead className="min-w-40">Data scope</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {accessible.map((row) => (
                    <TableRow key={row.key}>
                      <TableCell>
                        <ModuleName row={row} />
                      </TableCell>
                      {ACTIONS.map((a) => (
                        <TableCell key={a} className="text-center">
                          <ActionCell state={cellState(row, row.granted, a)} action={a} />
                        </TableCell>
                      ))}
                      <TableCell className="text-sm text-muted-foreground">{row.scope ?? "Not record-scoped"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Data scope limits which student records an action reaches, even where a permission is granted.
          </p>
        </TabsContent>

        <TabsContent value="restricted" className="space-y-3 pt-4">
          {restricted.length === 0 ? (
            <p className="rounded-lg border px-4 py-6 text-sm text-muted-foreground">Nothing is restricted: you can view every module.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {restricted.map((row) => (
                <li key={row.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{row.name}</p>
                    <p className="text-xs text-muted-foreground">{row.description}</p>
                  </div>
                  {row.restriction === "disabled" ? (
                    <StatusBadge status="neutral">Module disabled</StatusBadge>
                  ) : (
                    <StatusBadge status="warning">Not included in your role</StatusBadge>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            To request access, ask an administrator which role includes the module you need.
          </p>
        </TabsContent>
      </Tabs>
    </div>
  );
}
