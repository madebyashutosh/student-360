import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getPhotoSignedUrl, PHOTO_RULES, removeProfilePhoto, setProfilePhoto } from "@/modules/users";

/** Reads the body but aborts as soon as it exceeds the limit, whatever Content-Length claims. */
async function readCapped(request: Request, limit: number): Promise<Buffer> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) throw AppError.validation("The photo must be 5 MB or smaller");
  if (!request.body) throw AppError.validation("No file received");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw AppError.validation("The photo must be 5 MB or smaller");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

// Redirects to a short-lived signed URL after authorization; storage URLs are never exposed.
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/users/[id]/photo">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const size = new URL(request.url).searchParams.get("size") === "thumb" ? "thumb" : "full";
  const url = await getPhotoSignedUrl(actor, id, size);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, max-age=60" } });
});

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/users/[id]/photo">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const bytes = await readCapped(request, PHOTO_RULES.maxBytes);
  return ok(await setProfilePhoto(actor, id, bytes));
});

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/users/[id]/photo">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await removeProfilePhoto(actor, id);
  return ok({ id });
});
