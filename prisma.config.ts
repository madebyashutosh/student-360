import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma CLI (migrate, db push) must use the DIRECT connection, not the pooler.
export default defineConfig({
  // Directory: loads schema.prisma plus every prisma/models/*.prisma file.
  schema: "prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
