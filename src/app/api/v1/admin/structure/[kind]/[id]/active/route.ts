import { z } from "zod";
import { requireActor } from "@/lib/auth/session";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { STRUCTURE_KINDS, activeSchema, setStructureActive } from "@/modules/institution";

const paramsSchema = z.object({ kind: z.enum(STRUCTURE_KINDS), id: z.string().uuid() });

export const PUT = handle(async (request: Request, ctx: RouteContext<"/api/v1/admin/structure/[kind]/[id]/active">) => {
  const actor = await requireActor();
  const { kind, id } = parse(paramsSchema, await ctx.params);
  const { isActive } = parse(activeSchema, await readJson(request));
  return ok(await setStructureActive(actor, kind, id, isActive));
});
