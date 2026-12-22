import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

// Uses the pooled connection (DATABASE_URL). Created lazily on first use so that
// importing this module never requires env vars (e.g. during `next build`).
// Cached on globalThis to survive Next.js dev hot reloads.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function getClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });
    // Prisma's 5s default aborts large multi-row writes (plan snapshots, timetable generation) once each query
    // costs a network round trip to a remote database such as Supabase.
    globalForPrisma.prisma = new PrismaClient({ adapter, transactionOptions: { maxWait: 10_000, timeout: 60_000 } });
  }
  return globalForPrisma.prisma;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get: (_target, key) => Reflect.get(getClient(), key),
});
