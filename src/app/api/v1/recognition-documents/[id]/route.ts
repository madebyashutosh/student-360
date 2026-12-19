import { NextResponse } from "next/server";
import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getDocumentUrl, removeDocument } from "@/modules/recognition";

// Authorizes on every request, then redirects to a short-lived signed URL; storage URLs are never exposed or stored.
export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/recognition-documents/[id]">) => {
  const actor = await requireActor();
  const url = await getDocumentUrl(actor, (await ctx.params).id);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } });
});

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/recognition-documents/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await removeDocument(actor, id);
  return ok({ id });
});
