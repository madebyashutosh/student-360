import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma CLI (migrate, db push) must use the DIRECT connection, not the pooler.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
