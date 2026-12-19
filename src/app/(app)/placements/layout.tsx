import Link from "next/link";
import { PlacementsNav, type PlacementsNavLink } from "@/components/placements/placements-nav";
import { denyAccess, requireModulePage } from "@/modules/access";
import { countPendingReviews, getCapabilities } from "@/modules/placements";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function PlacementsLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("placements", "VIEW");
  const caps = await getCapabilities(actor);
  if (!caps.read) return denyAccess();
  const pending = caps.verify ? await countPendingReviews(actor).catch(() => undefined) : undefined;
  const links: PlacementsNavLink[] = caps.student
    ? [{ href: "/placements/records", label: "My placements" }]
    : [
        { href: "/placements", label: "Overview", exact: true },
        { href: "/placements/records", label: "Placed students" },
        ...(caps.record ? [{ href: "/placements/new", label: "Add placement" }] : []),
      ];
  return (
    <div className="space-y-4">
      <PlacementsNav links={links} />
      {pending ? <PendingNotice count={pending} /> : null}
      {children}
    </div>
  );
}

function PendingNotice({ count }: { count: number }) {
  return (
    <p className="text-xs text-muted-foreground">
      {count.toLocaleString()} placement record{count === 1 ? " is" : "s are"} waiting for verification.{" "}
      <Link href="/placements/records?verificationStatus=PENDING" className="text-informational hover:underline">Review them</Link>
    </p>
  );
}
