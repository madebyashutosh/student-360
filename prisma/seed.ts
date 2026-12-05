import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

// Dev seed: idempotent. Creates one administrator via Better Auth's own API so
// password hashing and account records match what Better Auth expects.
async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to seed.");
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

  try {
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      const { betterAuth } = await import("better-auth");
      const { prismaAdapter } = await import("better-auth/adapters/prisma");
      const auth = betterAuth({
        secret: process.env.BETTER_AUTH_SECRET,
        baseURL: process.env.BETTER_AUTH_URL,
        database: prismaAdapter(prisma, { provider: "postgresql" }),
        emailAndPassword: { enabled: true },
      });
      await auth.api.signUpEmail({
        body: { email, password, name: "Administrator" },
      });
      user = await prisma.user.findUniqueOrThrow({ where: { email } });
    }
    await prisma.userRole.upsert({
      where: { userId_role: { userId: user.id, role: "ADMINISTRATOR" } },
      create: { userId: user.id, role: "ADMINISTRATOR" },
      update: {},
    });
    console.log(`Seeded administrator ${email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
