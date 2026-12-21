import { CURRENT_START_YEAR, STAFF, buildStudents, type StudentDef } from "./catalog";
import { email } from "./config";
import { joinedOn } from "./timeline";
import { created, existing, hashSeed, prisma, rng } from "./runtime";

/**
 * Account creation dates. The registration charts read `User.createdAt`, so the demo accounts are dated across the
 * institution's history instead of the day the seed ran: staff on their joining dates, students inside the admission
 * window of their batch. Dates are derived from the account only, so every run produces the same values. Only demo
 * accounts are touched; sessions, audit entries and relationships refer to ids and are unaffected.
 */
const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const avoidFirst = (value: string) => (value.endsWith("-01") ? `${value.slice(0, 8)}03` : value);

function atWorkingHour(day: string, seed: string): Date {
  const r = rng(hashSeed(seed));
  const minutes = 9 * 60 + Math.floor(r() * 9 * 60);
  return new Date(Date.parse(`${day}T00:00:00Z`) + (minutes - 330) * 60000);
}

/** Accounts of a batch are created between mid-June and the start of teaching, most of them in July around the admission dates. */
function studentCreatedDay(def: StudentDef): string {
  const r = rng(hashSeed(`created-${def.institutionalId}`));
  const u = r();
  const year = def.cohort.admissionYear;
  // Every account exists before the first class of the batch (attendance rosters need the whole section); the newest batch is
  // onboarded through June and July, ahead of the semester that starts on 3 August.
  const [from, span] = year === CURRENT_START_YEAR ? (u < 0.4 ? [Date.UTC(year, 5, 22), 14] : u < 0.8 ? [Date.UTC(year, 6, 6), 15] : [Date.UTC(year, 6, 21), 11]) : u < 0.2 ? [Date.UTC(year, 5, 15), 15] : u < 0.82 ? [Date.UTC(year, 6, 2), 23] : [Date.UTC(year, 6, 25), 8];
  return avoidFirst(iso(new Date(from + Math.floor(r() * span) * DAY)));
}

export async function seedUserDates(): Promise<void> {
  const now = Date.now();
  const clamp = (d: Date) => new Date(Math.min(d.getTime(), now - 2 * 3600000));
  const students = buildStudents((seed) => rng(hashSeed(seed)));
  const dated: { email: string; at: Date }[] = [
    ...STAFF.map((s) => ({ email: email(s.local), at: atWorkingHour(avoidFirst(joinedOn(s.local)), `joined-${s.local}`) })),
    ...students.map((s) => ({ email: email(s.emailLocal), at: atWorkingHour(studentCreatedDay(s), `time-${s.institutionalId}`) })),
  ];

  for (const { email: address, at } of dated) {
    const createdAt = clamp(at);
    const user = await prisma.user.findUnique({ where: { email: address }, select: { id: true, createdAt: true } });
    if (!user) continue;
    if (user.createdAt.getTime() === createdAt.getTime()) {
      existing("account dates");
      continue;
    }
    const activatedAt = clamp(new Date(createdAt.getTime() + (1 + (hashSeed(address) % 3)) * DAY));
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { createdAt } }),
      prisma.account.updateMany({ where: { userId: user.id }, data: { createdAt } }),
      prisma.userProfile.updateMany({ where: { userId: user.id }, data: { createdAt, activatedAt } }),
      prisma.studentProfile.updateMany({ where: { userId: user.id }, data: { createdAt } }),
    ]);
    created("account dates");
  }
}
