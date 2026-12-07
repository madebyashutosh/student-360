import { Badge } from "@/components/ui/badge";
import { ROLE_META, type Role } from "@/modules/access/shared";

export function RoleBadges({ roles }: { roles: Role[] }) {
  if (roles.length === 0) return <span className="text-xs text-muted-foreground">No role</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {roles.map((r) => (
        <Badge key={r} variant="outline" className="font-normal">
          {ROLE_META[r].label}
        </Badge>
      ))}
    </div>
  );
}
