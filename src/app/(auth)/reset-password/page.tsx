import type { Metadata } from "next";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { isAccountTokenValid } from "@/lib/auth/tokens";
import { ResetPasswordForm } from "./reset-form";

export const metadata: Metadata = { title: "Set password · Student 360" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  const valid = !!token && !error && (await isAccountTokenValid(token));

  if (!valid || !token) {
    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold tracking-tight">Link expired or invalid</h2>
        <Alert variant="destructive">
          <AlertDescription>
            This password link is invalid or has expired. Request a new one to continue.
          </AlertDescription>
        </Alert>
        <Button asChild className="w-full">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    );
  }
  return <ResetPasswordForm token={token} />;
}
