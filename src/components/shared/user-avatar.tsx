"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters.map((p) => p[0]).join("").slice(0, 2).toUpperCase() || "?";
}

/** The one avatar used everywhere. Falls back to initials when there is no photo or it fails to load. */
export function UserAvatar({
  name,
  image,
  thumb = false,
  className,
}: {
  name: string;
  image?: string | null;
  /** Request the 128 px thumbnail; use for small avatars in lists. */
  thumb?: boolean;
  className?: string;
}) {
  const src = image && thumb ? `${image}${image.includes("?") ? "&" : "?"}size=thumb` : image;
  return (
    <Avatar className={cn("size-8", className)}>
      {src && <AvatarImage src={src} alt="" />}
      <AvatarFallback className="bg-muted text-[0.6875rem] font-medium text-muted-foreground">
        {initialsOf(name)}
      </AvatarFallback>
    </Avatar>
  );
}
