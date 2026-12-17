"use client";

import { CalendarDays, ChevronDown, Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { OverviewCan } from "./overview-sections";

const ENTITIES = [["schools", "School"], ["departments", "Department"], ["programs", "Program"], ["sections", "Section"]] as const;

/** Header actions. Each entry appears only when the actor holds the permission the target page checks. */
export function QuickActions({ can }: { can: OverviewCan }) {
  const hasCalendar = can.calendarCreate || can.calendarView;
  if (!can.create && !hasCalendar) return null;
  return (
    <div className="flex items-center gap-2">
      {can.calendarView && (
        <Button size="sm" variant="outline" asChild><Link href="/academic-operations/calendar"><CalendarDays /> Semester calendars</Link></Button>
      )}
      {(can.create || can.calendarCreate) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm"><Plus /> Add <ChevronDown /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {can.create && (
              <>
                <DropdownMenuLabel>Institutional structure</DropdownMenuLabel>
                {ENTITIES.map(([kind, label]) => (
                  <DropdownMenuItem key={kind} asChild><Link href={`/admin/structure?tab=hierarchy&kind=${kind}&new=1`}>{label}</Link></DropdownMenuItem>
                ))}
              </>
            )}
            {can.create && can.calendarCreate && <DropdownMenuSeparator />}
            {can.calendarCreate && (
              <>
                <DropdownMenuLabel>Academic</DropdownMenuLabel>
                <DropdownMenuItem asChild><Link href="/academic-operations/calendar?new=1">Academic year (first semester calendar)</Link></DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
