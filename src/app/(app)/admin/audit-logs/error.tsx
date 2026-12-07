"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function AuditLogsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertTitle>Audit logs could not be loaded</AlertTitle>
      <AlertDescription>
        <p>Something went wrong while reading the audit trail. Try again, or contact the platform maintainer if it persists.</p>
        <Button size="sm" variant="outline" className="mt-2" onClick={reset}>
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  );
}
