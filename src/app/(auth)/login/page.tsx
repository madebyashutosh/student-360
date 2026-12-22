import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { sanitizeCallbackUrl } from "@/lib/auth/callback-url";
import { demoLoginOptions } from "@/lib/auth/demo-switch";
import { resolveActor } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Student 360" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    callbackUrl?: string;
    reason?: string;
    reset?: string;
  }>;
}) {
  const params = await searchParams;
  const callbackUrl = sanitizeCallbackUrl(params.callbackUrl);
  const reason =
    params.reason === "expired" || params.reason === "disabled"
      ? params.reason
      : null;

  // A signed-in user opening /login goes straight to their destination.
  if (!reason) {
    const result = await resolveActor();
    if (result.state === "ok") {
      redirect(
        `/auth/continue${callbackUrl ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`,
      );
    }
  }

  return (
    <LoginForm
      callbackUrl={callbackUrl}
      reason={reason}
      resetDone={params.reset === "done"}
      demo={demoLoginOptions()}
    />
  );
}
