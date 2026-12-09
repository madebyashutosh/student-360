"use client";

import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useState } from "react";
import { MotionButton } from "@/components/shared/motion-button";
import { FormMessage } from "@/components/shared/form-message";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";

const MIN_LENGTH = 8;

function PasswordInput({
  id,
  name,
  disabled,
  autoFocus,
}: {
  id: string;
  name: string;
  disabled: boolean;
  autoFocus?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type={show ? "text" : "password"}
        autoComplete="new-password"
        disabled={disabled}
        autoFocus={autoFocus}
        className="pr-9"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        // Inset inside the 32px input so hover/focus states stay within its border box.
        className="absolute top-0.5 right-0.5 size-7"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        disabled={disabled}
      >
        {show ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirm = String(form.get("confirm") ?? "");
    setFormError(null);
    if (password.length < MIN_LENGTH)
      return setError(`Use at least ${MIN_LENGTH} characters.`);
    if (password !== confirm) return setError("Passwords do not match.");
    setError(null);
    setPending(true);
    const { error: resetError } = await authClient.resetPassword({
      newPassword: password,
      token,
    });
    if (resetError) {
      setPending(false);
      return setFormError(
        "This link is invalid or has expired. Request a new one.",
      );
    }
    window.location.assign("/login?reset=done");
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">Set your password</h2>
        <p className="text-sm text-muted-foreground">
          Choose a password of at least {MIN_LENGTH} characters.
        </p>
      </div>
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="password">New password</Label>
          <PasswordInput
            id="password"
            name="password"
            disabled={pending}
            autoFocus
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm">Confirm password</Label>
          <PasswordInput id="confirm" name="confirm" disabled={pending} />
          <FormMessage>{error}</FormMessage>
        </div>
        <MotionButton
          type="submit"
          className="w-full"
          size="lg"
          disabled={pending}
          ambient
          error={formError}
        >
          {pending && <Loader2 className="animate-spin" />}
          Save password
        </MotionButton>
      </form>
    </div>
  );
}
