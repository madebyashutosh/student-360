"use client";

import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

export default function AcademicOperationsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState
      icon={TriangleAlert}
      title="Academic operations could not be loaded"
      description="Something went wrong while loading this page. Try again; if it keeps happening, contact your administrator."
      action={<Button variant="outline" onClick={reset}>Try again</Button>}
    />
  );
}
