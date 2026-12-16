import { handle } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { buildTeachingTemplate } from "@/modules/subjects";

export const runtime = "nodejs";

export const GET = handle(async () => {
  await requireActor();
  const file = await buildTeachingTemplate();
  return new Response(new Uint8Array(file.body), {
    headers: { "Content-Type": file.contentType, "Content-Disposition": `attachment; filename="${file.fileName}"`, "Cache-Control": "no-store" },
  });
});
