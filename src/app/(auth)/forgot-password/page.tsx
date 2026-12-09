"use client";

import { ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { MotionButton } from "@/components/shared/motion-button";
import { FormMessage } from "@/components/shared/form-message";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";

export default function ForgotPasswordPage() {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(
      new FormData(event.currentTarget).get("email") ?? "",
    ).trim();
    if (!/^\S+@\S+\.\S+$/.test(email))
      return setError("Enter a valid email address.");
    setError(null);
    setPending(true);
    await authClient.requestPasswordReset({
      email,
      redirectTo: "/reset-password",
    });
    setPending(false);
    // Identical outcome whether or not the account exists.
    setSent(true);
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">
          Reset your password
        </h2>
        <p className="text-sm text-muted-foreground">
          Enter your institutional email and we will send a reset link if an
          active account exists.
        </p>
      </div>
      {sent ? (
        <Alert variant="success">
          <AlertDescription>
            If an account exists for that email, a reset link has been sent. It
            expires in 1 hour.
          </AlertDescription>
        </Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Institutional email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              disabled={pending}
              autoFocus
            />
            <FormMessage>{error}</FormMessage>
          </div>
          <MotionButton
            type="submit"
            className="w-full"
            size="lg"
            disabled={pending}
            ambient
          >
            {pending && <Loader2 className="animate-spin" />}
            Send reset link
          </MotionButton>
        </form>
      )}
      <Link
        href="/login"
        className="inline-flex items-center gap-1 text-sm text-informational hover:underline"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> Back to sign in
      </Link>
    </div>
  );
}
