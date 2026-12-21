import { saveThreshold, thresholdSchema } from "@/modules/attendance";
import type { Actor } from "@/lib/permissions/types";
import type { Structure } from "./structure";
import { attempt, created, existing, prisma } from "./runtime";

export async function seedThresholds(admin: Actor, structure: Structure): Promise<void> {
  // Department-level thresholds only: an institution-wide row would be shared with (and change) non-demo data.
  const wanted = [
    { level: "DEPARTMENT", departmentId: structure.deptId.CSE, minPercent: 75, note: "Computer Science: institutional minimum" },
    { level: "DEPARTMENT", departmentId: structure.deptId.ECE, minPercent: 80, note: "Electronics: laboratory-heavy programme" },
    { level: "DEPARTMENT", departmentId: structure.deptId.ME, minPercent: 75, note: "Mechanical: workshop sessions included" },
    { level: "PROGRAM", programId: structure.programId.MBA, minPercent: 80, note: "MBA: case-discussion programme" },
  ] as const;
  for (const w of wanted) {
    const present = await prisma.attendanceThreshold.count({ where: { level: w.level, departmentId: "departmentId" in w ? w.departmentId : null, programId: "programId" in w ? w.programId : null, effectiveTo: null } });
    if (present) existing("attendance thresholds");
    else await attempt(`threshold ${w.level}`, async () => {
      await saveThreshold(admin, thresholdSchema.parse(w));
      created("attendance thresholds");
    });
  }
}

// Attendance sessions are taken in the lectures they belong to: see teaching-simulation.ts.
