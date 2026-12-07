"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function HelpError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertTitle>This help page could not be loaded</AlertTitle>
      <AlertDescription>
        <p>Something went wrong. Try again, and contact an administrator if it persists.</p>
        <Button size="sm" variant="outline" className="mt-2" onClick={reset}>Try again</Button>
      </AlertDescription>
    </Alert>
  );
}
