import { EventsNav, type EventsNavLink } from "@/components/events/events-nav";
import { denyAccess, requireModulePage } from "@/modules/access";
import { countOpenReviews, getCapabilities } from "@/modules/events";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function EventsLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("events", "VIEW");
  const caps = await getCapabilities(actor);
  if (!caps.student && !caps.read) return denyAccess();
  const pending = caps.verify ? await countOpenReviews(actor).catch(() => undefined) : undefined;
  const links: EventsNavLink[] = caps.student
    ? [
        { href: "/events/my-achievements", label: "My Achievements" },
        { href: "/events/submit", label: "Submit Achievement" },
        { href: "/events/my-participation", label: "My Participation" },
      ]
    : [
        { href: "/events", label: "Overview", exact: true },
        { href: "/events/list", label: "Events" },
        { href: "/events/participation", label: "Participation Records" },
        { href: "/events/achievements", label: "Achievement Records" },
        ...(caps.verify ? [{ href: "/events/queue", label: "Verification Queue", count: pending }] : []),
      ];
  return (
    <div className="space-y-4">
      <EventsNav links={links} />
      {children}
    </div>
  );
}
