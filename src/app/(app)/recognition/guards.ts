import { redirect } from "next/navigation";
import type { Actor } from "@/lib/permissions/types";
import { denyAccess, requireModulePage } from "@/modules/access";
import { getCapabilities, type RecognitionCapabilities } from "@/modules/recognition";

export type RecognitionPageContext = { actor: Actor; caps: RecognitionCapabilities };

/** Pages for anyone who may read recognition (staff within scope, and students for their own). */
export async function requireRecognitionPage(): Promise<RecognitionPageContext> {
  const actor = await requireModulePage("recognition-conduct", "VIEW");
  const caps = await getCapabilities(actor);
  if (!caps.read) return denyAccess();
  return { actor, caps };
}

/** Institution-level pages. Students are sent to their own recognition. */
export async function requireOverviewPage(): Promise<RecognitionPageContext> {
  const ctx = await requireRecognitionPage();
  if (ctx.caps.student) redirect("/recognition/records");
  return ctx;
}

export async function requireRecordPage(): Promise<RecognitionPageContext> {
  const ctx = await requireRecognitionPage();
  if (!ctx.caps.record) return denyAccess();
  return ctx;
}

export async function requireConfigurePage(): Promise<RecognitionPageContext> {
  const ctx = await requireRecognitionPage();
  if (!ctx.caps.configure) return denyAccess();
  return ctx;
}
