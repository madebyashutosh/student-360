import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";

export default async function DashboardPage() {
  const session = await getSession();
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Overview of your Student 360 workspace."
        breadcrumbs={[{ label: "Dashboard" }]}
      />
      <Card>
        <CardHeader>
          <CardTitle>Welcome</CardTitle>
          <CardDescription>Signed in as {session?.user.email}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Modules will appear here as they are built.
        </CardContent>
      </Card>
    </>
  );
}
