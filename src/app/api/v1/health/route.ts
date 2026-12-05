import { ok, handle } from "@/lib/errors/http";

export const GET = handle(async () =>
  ok({ status: "ok", timestamp: new Date().toISOString() }),
);
