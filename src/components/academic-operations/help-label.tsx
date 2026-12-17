"use client";

import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** The two pace measures are different formulas on different records; each always carries its own explanation. */
export const SCHEDULE_PACE_HELP = "Lecture-based: required lectures completed compared with the required lectures due by the schedule up to today. Extra classes are not counted.";
export const SYLLABUS_PACE_HELP = "Subtopic-based: syllabus subtopics covered compared with the subtopics planned by today. It is a separate measure and never combined with Schedule pace. Subtopics taught in extra classes count here.";

/** A label with a short explanation on hover or focus. */
export function HelpLabel({ label, help, className }: { label: string; help: string; className?: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={`inline-flex cursor-help items-center gap-1 ${className ?? ""}`} tabIndex={0}>
            {label}
            <Info className="size-3 text-muted-foreground" aria-hidden />
            <span className="sr-only">: {help}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-72 text-xs">{help}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
