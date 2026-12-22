"use client";

import { ChevronDown, Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { MotionButton } from "@/components/shared/motion-button";
import { FormMessage } from "@/components/shared/form-message";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn } from "@/lib/auth/client";
import type { DemoPersona } from "@/lib/auth/demo-switch";

const BANNERS = {
  expired: "Your session has expired. Please sign in again.",
  disabled: "This account is not active. Contact your administrator.",
} as const;

export function LoginForm({
  callbackUrl,
  reason,
  resetDone,
  demo,
}: {
  callbackUrl: string | null;
  reason: "expired" | "disabled" | null;
  resetDone: boolean;
  demo: { personas: readonly DemoPersona[] };
}) {
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [pending, setPending] = useState(false);
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");

    const errors: typeof fieldErrors = {};
    if (!email || !/^\S+@\S+\.\S+$/.test(email))
      errors.email = "Enter a valid institutional email address.";
    if (!password) errors.password = "Enter your password.";
    setFieldErrors(errors);
    setError(null);
    if (errors.email || errors.password) return;

    await signInWith(email, password);
  }

  async function demoSignIn(email: string) {
    setError(null);
    setPending(true);
    const response = await fetch("/api/v1/demo/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (!response.ok) {
      setPending(false);
      setError("Could not sign in as that demo account. The demo data may not be seeded.");
      return;
    }
    window.location.assign(`/auth/continue${callbackUrl ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`);
  }

  async function signInWith(email: string, password: string) {
    setError(null);
    setPending(true);
    const { error: signInError } = await signIn.email({
      email,
      password,
      rememberMe: remember,
    });
    if (signInError) {
      setPending(false);
      // Same message for unknown email, wrong password and inactive accounts.
      setError("Invalid email or password, or the account is not active.");
      return;
    }
    // The server decides the destination from the user's real roles.
    const target = `/auth/continue${callbackUrl ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`;
    window.location.assign(target);
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">Welcome back</h2>
        <p className="text-sm text-muted-foreground">
          Use your institutional email to access your workspace.
        </p>
      </div>

      {reason && (
        <Alert variant="warning">
          <AlertDescription>{BANNERS[reason]}</AlertDescription>
        </Alert>
      )}
      {resetDone && !reason && (
        <Alert variant="success">
          <AlertDescription>
            Password updated. Sign in with your new password.
          </AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Institutional email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="name@institution.edu"
            disabled={pending}
            aria-invalid={!!fieldErrors.email}
            aria-describedby={fieldErrors.email ? "email-error" : undefined}
            autoFocus
          />
          <FormMessage id="email-error">{fieldErrors.email}</FormMessage>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-informational hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              disabled={pending}
              className="pr-9"
              aria-invalid={!!fieldErrors.password}
              aria-describedby={
                fieldErrors.password ? "password-error" : undefined
              }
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
              disabled={pending}
            >
              {show ? <EyeOff /> : <Eye />}
            </Button>
          </div>
          <FormMessage id="password-error">{fieldErrors.password}</FormMessage>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="remember"
            checked={remember}
            onCheckedChange={(v) => setRemember(v === true)}
            disabled={pending}
          />
          <Label htmlFor="remember" className="font-normal">
            Keep me signed in on this device
          </Label>
        </div>
        <MotionButton
          type="submit"
          className="w-full"
          size="lg"
          disabled={pending}
          ambient
          error={error}
        >
          {pending && <Loader2 className="animate-spin" />}
          {pending ? "Signing in…" : "Sign in"}
        </MotionButton>
      </form>

      {(
        <div className="flex items-center justify-center gap-2 border-t pt-4 text-xs text-muted-foreground">
          <span>Evaluator walkthrough</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm" disabled={pending}>
                Sign in as a demo role
                <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-72 w-72 overflow-y-auto">
              {demo.personas.map((p) => (
                <DropdownMenuItem
                  key={p.email}
                  onSelect={() => demoSignIn(p.email)}
                  className="flex-col items-start gap-0"
                >
                  <span className="text-sm font-medium">{p.label}</span>
                  <span className="text-xs text-muted-foreground">{p.description}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}
