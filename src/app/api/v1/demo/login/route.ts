import { NextResponse } from "next/server";
import { z } from "zod";
import { signInDemoUser } from "@/lib/auth/demo-switch";
import { handle, parse, readJson } from "@/lib/errors/http";

const bodySchema = z.object({ email: z.string().email() });

/** Demo walkthrough sign-in (public). Only the fixed list of fictional demo accounts can be signed in. */
export const POST = handle(async (request: Request) => {
  const { email } = parse(bodySchema, await readJson(request));
  const cookies = await signInDemoUser(email);
  const response = NextResponse.json({ data: { signedIn: true } });
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
});
