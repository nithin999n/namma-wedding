import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Not env("DATABASE_URL"): that throws when the variable is missing, which would break
    // `prisma generate` (npm postinstall) on a machine without a database URL. Generate does not
    // need one; migrate / seed / the app still fail clearly if it is not set.
    url: process.env.DATABASE_URL,
  },
});
