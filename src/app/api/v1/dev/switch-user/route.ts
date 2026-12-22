import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/auth/session";
import { switchDemoUser } from "@/lib/auth/demo-switch";
import { handle, parse, readJson } from "@/lib/errors/http";

const bodySchema = z.object({ email: z.string().email() });

/** Development only. Signs the caller in as another seeded demo account through the real authentication flow. */
export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  const { email } = parse(bodySchema, await readJson(request));
  const cookies = await switchDemoUser(request.headers, actor.email, email);
  const response = NextResponse.json({ data: { switched: true } });
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
});
