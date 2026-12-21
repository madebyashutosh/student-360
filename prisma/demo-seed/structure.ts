import { createDepartment, createProgram, createSchool, createSection, createSemesters, programSchema, schoolSchema, departmentSchema, sectionSchema, semesterSchema } from "@/modules/institution";
import type { Actor } from "@/lib/permissions/types";
import { COHORTS, DEPARTMENTS, PROGRAMS, SCHOOLS } from "./catalog";
import { created, existing, prisma } from "./runtime";

export interface Structure {
  schoolId: Record<string, string>;
  deptId: Record<string, string>;
  programId: Record<string, string>;
  sectionId: Record<string, string>;
}

/** Structure goes through the institution services so it is validated and audited like administrator-entered data. */
export async function seedStructure(admin: Actor): Promise<Structure> {
  const s: Structure = { schoolId: {}, deptId: {}, programId: {}, sectionId: {} };

  for (const sc of SCHOOLS) {
    const row = await prisma.school.findUnique({ where: { code: sc.code } });
    if (row) existing("schools");
    else created("schools");
    s.schoolId[sc.code] = row?.id ?? (await createSchool(admin, schoolSchema.parse({ code: sc.code, name: sc.name }))).id;
  }
  for (const d of DEPARTMENTS) {
    const row = await prisma.department.findUnique({ where: { code: d.code } });
    if (row) existing("departments");
    else created("departments");
    const id = row?.id ?? (await createDepartment(admin, departmentSchema.parse({ schoolId: s.schoolId[d.school], code: d.code, name: d.name }))).id;
    s.deptId[d.key] = id;
    const have = await prisma.semester.count({ where: { departmentId: id } });
    if (have < d.semesters) {
      for (let n = 1; n <= d.semesters; n++) {
        if (await prisma.semester.findUnique({ where: { departmentId_number: { departmentId: id, number: n } } })) continue;
        await createSemesters(admin, semesterSchema.parse({ departmentId: id, number: n, name: `Semester ${n}` }));
        created("semesters");
      }
    } else existing("semesters", have);
  }
  for (const p of PROGRAMS) {
    const row = await prisma.program.findFirst({ where: { departmentId: s.deptId[p.dept], code: p.code } });
    if (row) existing("programs");
    else created("programs");
    s.programId[p.key] = row?.id ?? (await createProgram(admin, programSchema.parse({ departmentId: s.deptId[p.dept], code: p.code, name: p.name }))).id;
  }
  for (const c of COHORTS) {
    const programId = s.programId[c.program];
    const years = PROGRAMS.find((p) => p.key === c.program)!.years;
    const row = await prisma.section.findUnique({ where: { programId_admissionYear_name: { programId, admissionYear: c.admissionYear, name: c.section } } });
    if (row) existing("sections");
    else created("sections");
    s.sectionId[c.key] = row?.id ?? (await createSection(admin, sectionSchema.parse({ programId, name: c.section, admissionYear: c.admissionYear, expectedGraduationYear: c.admissionYear + years }))).id;
  }
  return s;
}
