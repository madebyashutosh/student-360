import "dotenv/config";
import { prisma } from "@/lib/db/prisma";
import { getAuth } from "@/lib/auth/auth";
import { DEMO_PERSONAS, demoPassword } from "@/lib/auth/demo-switch";

/**
 * Re-aligns the credential password of the allow-listed demo personas (the ones the public walkthrough can sign in as)
 * with the password the server-side demo login uses. Touches only `Account.password` of existing credential accounts
 * for those emails: no users are created, and no profiles, roles or other data are modified.
 *
 *   npm run db:demo:fix-passwords              # dry run, changes nothing
 *   npm run db:demo:fix-passwords -- --confirm # apply in one transaction
 */
async function main() {
  const confirm = process.argv.includes("--confirm");
  const emails = DEMO_PERSONAS.map((p) => p.email);
  const ctx = await getAuth().$context;
  const password = demoPassword();

  console.log(`Database host: ${new URL(process.env.DATABASE_URL ?? "postgres://unset").hostname}`);
  console.log(confirm ? "Mode: APPLY" : "Mode: dry run (pass --confirm to apply)");

  const users = await prisma.user.findMany({
    where: { email: { in: emails } },
    select: { email: true, accounts: { where: { providerId: "credential" }, select: { id: true, password: true } } },
  });
  const byEmail = new Map(users.map((u) => [u.email, u]));

  const toUpdate: { email: string; accountId: string }[] = [];
  for (const email of emails) {
    const account = byEmail.get(email)?.accounts[0];
    if (!account) {
      console.log(`  missing   ${email} (not created; seed the demo data)`);
      continue;
    }
    const matches = account.password ? await ctx.password.verify({ hash: account.password, password }) : false;
    if (matches) console.log(`  ok        ${email}`);
    else {
      console.log(`  mismatch  ${email}`);
      toUpdate.push({ email, accountId: account.id });
    }
  }

  if (!toUpdate.length) return console.log("Nothing to update.");
  if (!confirm) return console.log(`${toUpdate.length} account(s) would be updated.`);

  const hash = await ctx.password.hash(password);
  await prisma.$transaction(async (tx) => {
    for (const { accountId } of toUpdate) await tx.account.update({ where: { id: accountId }, data: { password: hash } });
  });
  console.log(`Updated ${toUpdate.length} account(s):`);
  for (const { email } of toUpdate) console.log(`  updated   ${email}`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
