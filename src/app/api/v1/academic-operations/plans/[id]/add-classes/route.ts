import { z } from "zod";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { addClasses, plannedSessionSchema, previewAddClasses } from "@/modules/academic-operations";

const bodySchema = z.object({
  sessions: z.array(plannedSessionSchema).min(1).max(100),
  allowShift: z.boolean().default(false),
  preview: z.boolean().default(false),
});

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/plans/[id]/add-classes">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const body = parse(bodySchema, await readJson(request));
  return ok(body.preview ? await previewAddClasses(actor, id, body.sessions, body.allowShift) : await addClasses(actor, id, body.sessions, body.allowShift));
});
