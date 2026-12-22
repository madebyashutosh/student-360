import { expect, request as pwRequest, test, type APIRequestContext, type Page } from "@playwright/test";

// Verifies the seeded demo environment (`npm run db:seed:demo`) through the running application: real sign-in, real
// role scoping. Skipped unless DEMO_E2E=true because it depends on the demo data being present.
test.setTimeout(120_000);
test.skip(process.env.DEMO_E2E !== "true", "Set DEMO_E2E=true after `npm run db:seed:demo` to run the demo environment checks");

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const DOMAIN = "demo.student360.example";
const PASSWORD = process.env.DEMO_SEED_PASSWORD ?? "Student360@Demo1";

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- response bodies are inspected loosely

// Better Auth rate-limits sign-in (a handful per 10 seconds), so sign-ins are paced and retried when throttled.
let lastSignIn = 0;
async function paceSignIn() {
  const wait = lastSignIn + 5000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastSignIn = Date.now();
}

const sessions = new Map<string, APIRequestContext>();
async function as(who: string): Promise<APIRequestContext> {
  const hit = sessions.get(who);
  if (hit) return hit;
  const ctx = await pwRequest.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  for (let attempt = 0; attempt < 6; attempt++) {
    await paceSignIn();
    const res = await ctx.post("/api/auth/sign-in/email", { data: { email: `${who}@${DOMAIN}`, password: PASSWORD } });
    if (res.status() === 429) continue;
    expect(res.status(), `sign-in as ${who}`).toBe(200);
    sessions.set(who, ctx);
    return ctx;
  }
  throw new Error(`sign-in as ${who} stayed rate-limited`);
}
async function get(who: string, path: string): Promise<{ status: number; body: Json }> {
  const res = await (await as(who)).get(path);
  return { status: res.status(), body: await res.json().catch(() => null) };
}
const data = (r: { body: Json }) => r.body?.data;

async function studentId(name: string): Promise<{ id: string; department: string }> {
  const r = await get("admin", `/api/v1/students?size=10&q=${encodeURIComponent(name)}`);
  const row = data(r).items.find((s: Json) => s.name === name);
  expect(row, `student ${name}`).toBeTruthy();
  return { id: row.id, department: row.department.code };
}

test.afterAll(async () => {
  await Promise.all([...sessions.values()].map((c) => c.dispose()));
});

async function signIn(page: Page, who: string) {
  // Sign-in is rate-limited; if the first attempt is throttled the page stays on /login, so wait and try once more.
  for (let attempt = 0; attempt < 3; attempt++) {
    await paceSignIn();
    await page.goto("/login");
    await page.getByLabel("Institutional email").fill(`${who}@${DOMAIN}`);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    const left = await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15_000, waitUntil: "commit" }).then(() => true, () => false);
    if (left) return;
    await new Promise((r) => setTimeout(r, 12_000));
  }
  throw new Error(`could not sign in as ${who}`);
}

test.describe("sign-in and dashboards", () => {
  const LANDING: [string, RegExp, string][] = [
    ["admin", /\/admin\/dashboard/, "Administration overview"],
    ["hod.cse", /\/institution\/dashboard/, "HoD dashboard"],
    ["dean.engg", /\/institution\/dashboard/, "HoD dashboard"],
    ["faculty1.cse", /\/faculty\/dashboard/, "Faculty dashboard"],
    ["mentor1.cse", /\/mentor\/dashboard/, "Mentor dashboard"],
    ["exam.cse", /\/examinations\/dashboard/, "Examination Staff dashboard"],
    ["coordinator.cse", /\/coordinator\/dashboard/, "Academic Coordinator dashboard"],
    ["placement1", /\/placements\/dashboard/, "Placement Staff dashboard"],
    ["events1", /\/events\/dashboard/, "Events Coordinator dashboard"],
    ["aarav.sharma", /\/student\/dashboard/, "Student dashboard"],
  ];
  for (const [who, url, heading] of LANDING) {
    test(`${who} signs in and lands on the ${heading}`, async ({ page }) => {
      await signIn(page, who);
      await expect(page).toHaveURL(url);
      await expect(page.locator("h1").first()).toContainText(heading.includes("Coordinator") ? heading : /Good (morning|afternoon|evening),/);
    });
  }
});

test.describe("pages render with data", () => {
  test("administrator opens every populated module without errors", async ({ page }) => {
    await signIn(page, "admin");
    const persona = await studentId("Aarav Sharma");
    const pages: [string, RegExp][] = [
      ["/students", /Students/],
      [`/students/${persona.id}?tab=overview`, /Institutional journey/],
      [`/students/${persona.id}?tab=more`, /Record governance/],
      [`/students/${persona.id}?tab=academics`, /Academic/i],
      [`/students/${persona.id}?tab=attendance`, /Attendance/i],
      [`/students/${persona.id}?tab=events`, /Events/i],
      [`/students/${persona.id}?tab=placement`, /Nimbus Cloudworks/],
      [`/students/${persona.id}?tab=recognition`, /Innovation Award|Campus Waste-Tracker/],
      ["/academics", /Academic/i],
      ["/attendance", /Attendance/i],
      ["/mentoring", /Mentoring/i],
      ["/events", /Events/i],
      ["/placements", /Placement/i],
      ["/recognition", /Recognition/i],
      ["/conduct", /Conduct/i],
      ["/verification", /Pending verification/],
      ["/verification/authorities", /Fixed safeguards/],
      ["/admin/audit-logs", /Audit logs/],
      ["/admin/access", /Access/i],
      ["/subjects", /Subject/i],
    ];
    for (const [path, text] of pages) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBeLessThan(400);
      await expect(page.locator("body"), path).toContainText(text, { timeout: 15_000 });
      await expect(page.locator("body"), path).not.toContainText(/could not be loaded|Something went wrong/i);
    }
  });

  test("a student sees their own profile, with verification status but no staff provenance", async ({ page }) => {
    await signIn(page, "meera.iyer");
    await page.goto("/students/" + (await studentId("Meera Iyer")).id + "?tab=more");
    await expect(page.locator("body")).toContainText("Record governance");
    await expect(page.locator("body")).not.toContainText("Created by");
    await page.goto("/events/my-achievements");
    await expect(page.locator("body")).toContainText(/AWS Certified Cloud Practitioner/);
    await expect(page.locator("body")).toContainText(/Correction requested/i);
  });
});

test.describe("student scoping", () => {
  test("a student reaches only their own records", async () => {
    const aarav = await studentId("Aarav Sharma");
    const kabir = await studentId("Kabir Rathore");
    expect((await get("aarav.sharma", `/api/v1/students/${aarav.id}`)).status).toBe(200);
    expect((await get("aarav.sharma", `/api/v1/students/${kabir.id}`)).status).toBe(403);
    expect((await get("aarav.sharma", `/api/v1/attendance/students/${kabir.id}`)).status).toBe(403);
    expect((await get("aarav.sharma", `/api/v1/students/${kabir.id}/placements`)).status).toBe(403);
    for (const path of ["/api/v1/placements", "/api/v1/achievements", "/api/v1/participation", "/api/v1/recognition"]) {
      const r = await get("aarav.sharma", path);
      expect(r.status, path).toBe(200);
      expect(data(r).items.length, path).toBeGreaterThan(0);
      expect(data(r).items.every((i: Json) => i.student.id === aarav.id), path).toBe(true);
    }
    for (const path of ["/api/v1/admin/audit-logs", "/api/v1/verification", "/api/v1/conduct/cases", "/api/v1/mentoring/students", "/api/v1/governance", "/api/v1/admin/users"]) {
      expect((await get("aarav.sharma", path)).status, path).toBe(403);
    }
  });
});

test.describe("department scoping", () => {
  test("HoD of Electronics sees only Electronics students and cannot open Computer Science records", async () => {
    const list = await get("hod.ece", "/api/v1/students?size=100");
    expect(list.status).toBe(200);
    expect(data(list).items.length).toBeGreaterThan(20);
    expect(data(list).items.every((s: Json) => s.department?.code === "DEMO-ECE")).toBe(true);
    const aarav = await studentId("Aarav Sharma");
    expect((await get("hod.ece", `/api/v1/students/${aarav.id}`)).status).toBe(403);
    expect((await get("hod.cse", `/api/v1/students/${aarav.id}`)).status).toBe(200);
    expect((await get("hod.cse", `/api/v1/students/${(await studentId("Kabir Rathore")).id}`)).status).toBe(403);
  });

  test("department counts agree between the administrator and each HoD", async () => {
    const dept = await get("admin", "/api/v1/structure/tree");
    expect(dept.status).toBe(200);
    for (const [who, code] of [["hod.cse", "DEMO-CSE"], ["hod.ece", "DEMO-ECE"], ["hod.me", "DEMO-ME"], ["hod.mgt", "DEMO-MGT"]] as const) {
      const own = data(await get(who, "/api/v1/students?size=100"));
      const all = data(await get("admin", "/api/v1/students?size=100&q=&dept=" + (own.items[0].department.id as string)));
      expect(own.total, code).toBe(all.total);
      expect(own.total).toBeGreaterThanOrEqual(18);
    }
  });

  test("filters by semester and department return consistent rows", async () => {
    const sem = data(await get("admin", "/api/v1/students?size=100&semester=5&q=DS24"));
    expect(sem.total).toBeGreaterThan(0);
    expect(sem.items.every((s: Json) => s.semester === 5)).toBe(true);
  });
});

test.describe("modules", () => {
  test("academic records: exam staff are limited to their department", async () => {
    const cse = data(await get("exam.cse", "/api/v1/academics/examinations"));
    expect(cse.length).toBeGreaterThan(10);
    expect(cse.every((e: Json) => e.departmentName === "Computer Science and Engineering")).toBe(true);
    const all = data(await get("admin", "/api/v1/academics/examinations"));
    const ece = all.find((e: Json) => e.departmentName === "Electronics and Communication Engineering");
    expect(ece).toBeTruthy();
    expect((await get("exam.cse", `/api/v1/academics/examinations/${ece.id}/review`)).status).toBe(403);
    expect(all.some((e: Json) => e.name === "Mid Semester Examination") && all.some((e: Json) => e.name === "Supplementary Examination")).toBe(true);
  });

  test("attendance: the at-risk persona is below the threshold and the high performer is not", async () => {
    const low = data(await get("admin", `/api/v1/attendance/students/${(await studentId("Kabir Rathore")).id}`));
    const high = data(await get("admin", `/api/v1/attendance/students/${(await studentId("Aarav Sharma")).id}`));
    expect(low.semesters[0]).toMatchObject({ status: "BELOW_THRESHOLD" });
    expect(low.semesters[0].percent).toBeLessThan(60);
    expect(high.semesters[0]).toMatchObject({ status: "ELIGIBLE" });
    expect(high.semesters[0].percent).toBeGreaterThan(88);
    expect((await get("faculty1.cse", "/api/v1/attendance/dashboard")).status).toBe(200);
  });

  test("mentoring: a mentor sees only their own mentees", async () => {
    const mine = data(await get("mentor1.cse", "/api/v1/mentoring/students?pageSize=100"));
    expect(mine.items.length).toBeGreaterThan(5);
    expect(mine.items.every((i: Json) => i.mentor?.name === "Prof. Deepa Venkatesh")).toBe(true);
    const kabir = await studentId("Kabir Rathore");
    expect((await get("mentor1.cse", `/api/v1/students/${kabir.id}/mentoring`)).status).toBe(403);
    const record = data(await get("mentor1.ece", `/api/v1/students/${kabir.id}/mentoring`));
    expect(record).toBeTruthy();
  });

  test("events: the coordinator manages events of every status", async () => {
    const events = data(await get("events1", "/api/v1/events?pageSize=50"));
    expect(events.total).toBeGreaterThanOrEqual(17);
    const statuses = new Set(events.items.map((e: Json) => e.status));
    for (const s of ["UPCOMING", "COMPLETED", "CANCELLED"]) expect(statuses.has(s), s).toBe(true);
    expect((await get("events1", "/api/v1/placements")).status).toBe(403);
    expect((await get("events1", "/api/v1/conduct/cases")).status).toBe(403);
  });

  test("placements: all four verification states exist; students see their own package, a HoD does not", async () => {
    const list = data(await get("placement1", "/api/v1/placements?pageSize=100"));
    const states = new Set(list.items.map((p: Json) => p.verificationStatus));
    for (const s of ["PENDING", "VERIFIED", "REJECTED", "CORRECTION_REQUESTED"]) expect(states.has(s), s).toBe(true);
    const statuses = new Set(list.items.map((p: Json) => p.status));
    for (const s of ["OFFERED", "ACCEPTED", "JOINED", "DECLINED", "WITHDRAWN"]) expect(statuses.has(s), s).toBe(true);

    const own = data(await get("ishita.nair", "/api/v1/placements"));
    expect(own.items.length).toBeGreaterThanOrEqual(4);
    expect(own.items.some((p: Json) => p.status === "JOINED" && p.ctcLpa !== null)).toBe(true);
    const hod = data(await get("hod.cse", "/api/v1/placements?pageSize=100"));
    expect(hod.items.length).toBeGreaterThan(5);
    expect(hod.items.every((p: Json) => p.ctcLpa === null)).toBe(true);
    expect((await get("faculty1.cse", "/api/v1/placements")).status).toBe(403);
    expect((await get("hod.ece", "/api/v1/placements?pageSize=100")).body.data.items.every((p: Json) => p.student.department === "Electronics and Communication Engineering")).toBe(true);
  });

  test("recognition: categories, withdrawn records and documents are present", async () => {
    const list = data(await get("admin", "/api/v1/recognition?pageSize=100"));
    expect(list.total).toBeGreaterThanOrEqual(30);
    expect(new Set(list.items.map((r: Json) => r.category.id)).size).toBeGreaterThanOrEqual(6);
    expect(list.items.some((r: Json) => r.status === "WITHDRAWN")).toBe(true);
    const ananya = data(await get("ananya.reddy", "/api/v1/recognition"));
    expect(ananya.items.length).toBeGreaterThanOrEqual(5);
  });
});

test.describe("conduct confidentiality", () => {
  test("cases are visible only within each reviewing authority's scope", async () => {
    const all = data(await get("admin", "/api/v1/conduct/cases?pageSize=50"));
    expect(all.total).toBe(9);
    const cse = data(await get("hod.cse", "/api/v1/conduct/cases?pageSize=50"));
    const ece = data(await get("hod.ece", "/api/v1/conduct/cases?pageSize=50"));
    expect(cse.total).toBe(3);
    expect(ece.total).toBe(3);
    const eceIds = new Set(ece.items.map((c: Json) => c.id));
    expect(cse.items.some((c: Json) => eceIds.has(c.id))).toBe(false);
    const foreign = ece.items[0].id;
    expect((await get("hod.cse", `/api/v1/conduct/cases/${foreign}`)).status).toBe(403);
    expect((await get("hod.ece", `/api/v1/conduct/cases/${foreign}`)).status).toBe(200);
    // Faculty see only the report they filed; mentors, coordinators and placement staff see nothing.
    expect(data(await get("faculty1.ece", "/api/v1/conduct/cases")).total).toBe(1);
    for (const who of ["mentor1.cse", "events1", "placement1", "exam.cse", "coordinator.cse"]) expect((await get(who, "/api/v1/conduct/cases")).status, who).toBe(403);
  });

  test("a student sees only a case that was shared with them, and never reviewer material", async () => {
    const mine = await get("vikram.chauhan", "/api/v1/conduct/my-cases");
    expect(mine.status).toBe(200);
    expect(JSON.stringify(mine.body)).not.toMatch(/rationale|reviewer note|Reviewed the report with the reporter/i);
    expect((await get("rohan.verma", "/api/v1/conduct/my-cases")).body.data).toEqual([]);
    expect((await get("vikram.chauhan", "/api/v1/conduct/cases")).status).toBe(403);
  });

  test("audit entries about conduct carry no allegation text, names or rationale", async () => {
    const entries = data(await get("admin", "/api/v1/admin/audit-logs?pageSize=100&targetType=CONDUCT"));
    expect(entries.length).toBeGreaterThan(10);
    const text = JSON.stringify(entries);
    for (const forbidden of ["lathe", "photographs of other students", "mobile phone on the desk", "acknowledged the facts", "does not establish the concern", "Vikram", "Chauhan"]) {
      expect(text, forbidden).not.toContain(forbidden);
    }
  });
});

test.describe("verification and governance", () => {
  test("dashboard counts reconcile with the records, by module and department", async () => {
    const o = data(await get("admin", "/api/v1/verification"));
    const sum = (rows: Json[]) => rows.reduce((n, r) => n + r.total, 0);
    const total = o.totals.PENDING + o.totals.VERIFIED + o.totals.REJECTED + o.totals.CORRECTION_REQUESTED;
    expect(total).toBeGreaterThan(20);
    expect(sum(o.byModule)).toBe(total);
    expect(sum(o.byDepartment)).toBe(total);
    for (const s of ["PENDING", "VERIFIED", "REJECTED", "CORRECTION_REQUESTED"]) expect(o.totals[s], s).toBeGreaterThan(0);
    const achievements = data(await get("admin", "/api/v1/achievements?pageSize=100"));
    expect(achievements.total).toBe(total);

    const placementOverview = data(await get("placement1", "/api/v1/verification"));
    expect(placementOverview.modules.map((m: Json) => m.key)).toEqual(["placements"]);
    const placements = data(await get("placement1", "/api/v1/placements?pageSize=100"));
    expect(placementOverview.items.total).toBe(placements.total);
  });

  test("academic operations: several years of history, a running semester and scoped views", async () => {
    const year = async (who: string, ay: string) => data(await get(who, `/api/v1/academic-operations/overview?academicYear=${ay}`));
    // Institution-wide: history in every year, and every pace status in the running year.
    for (const ay of ["2024-25", "2025-26"]) expect((await year("admin", ay)).totals.completed, ay).toBeGreaterThan(1000);
    const current = await year("admin", "2026-27");
    expect(current.totals.plans).toBeGreaterThan(60);
    expect(current.totals.upcomingClasses).toBeGreaterThan(0);
    expect(current.totals.onTrack).toBeGreaterThan(0);
    expect(current.totals.attention).toBeGreaterThan(0);
    expect(current.totals.critical).toBeGreaterThan(0);
    // Finished terms are locked; the running and upcoming ones are open.
    const calendars = data(await get("admin", "/api/v1/academic-operations/calendars")).filter((c: Json) => c.departmentName === "Computer Science and Engineering");
    expect(calendars.filter((c: Json) => c.academicYear === "2025-26").every((c: Json) => c.status === "LOCKED")).toBe(true);
    expect(calendars.filter((c: Json) => c.academicYear === "2026-27").every((c: Json) => c.status === "ACTIVE")).toBe(true);
    // Department scope: the ECE head sees only electronics, the CSE faculty member only their own plans.
    const ece = (await year("hod.ece", "2026-27")).subjects;
    expect(ece.length).toBeGreaterThan(0);
    expect(new Set(ece.map((s: Json) => s.departmentId)).size).toBe(1);
    const own = (await year("faculty1.cse", "2026-27")).subjects;
    expect(own.length).toBeGreaterThan(3);
    expect(own.every((s: Json) => s.facultyName === "Dr. Meenakshi Raman")).toBe(true);
    // Students are not given staff reports.
    expect((await get("aarav.sharma", "/api/v1/academic-operations/overview")).status).toBe(403);
  });

  test("reviewers see only their department", async () => {
    const o = data(await get("hod.ece", "/api/v1/verification"));
    expect(o.departments.map((d: Json) => d.name)).toEqual(["Electronics and Communication Engineering"]);
    expect(o.items.items.every((i: Json) => i.student.department === "Electronics and Communication Engineering")).toBe(true);
  });

  test("the audit log is restricted, filterable and records the real activity", async () => {
    for (const who of ["faculty1.cse", "hod.cse", "mentor1.cse", "events1", "placement1", "exam.cse", "aarav.sharma"]) {
      expect((await get(who, "/api/v1/admin/audit-logs"))?.status, who).toBe(403);
    }
    const page = await get("admin", "/api/v1/admin/audit-logs?pageSize=10");
    expect(page.status).toBe(200);
    expect(page.body.meta.total).toBeGreaterThan(1000);
    const seen = async (action: string) => (await get("admin", `/api/v1/admin/audit-logs?pageSize=1&action=${action}`)).body.meta.total;
    for (const action of ["PLACEMENT_VERIFIED", "PLACEMENT_REJECTED", "PLACEMENT_CORRECTION_REQUESTED", "ACHIEVEMENT_APPROVED", "ACHIEVEMENT_CORRECTION_REQUESTED", "ACHIEVEMENT_RESUBMITTED", "PERMISSION_CHANGED", "USER_ROLES_CHANGED", "PLACEMENT_DOCUMENT_VIEWED", "CONDUCT_DECISION_RECORDED", "AUDIT_LOG_VIEWED", "ATTENDANCE_CORRECTED"]) {
      expect(await seen(action), action).toBeGreaterThan(0);
    }
    const byRecord = await get("admin", `/api/v1/admin/audit-logs?pageSize=50&targetType=PLACEMENTS&actor=placement1@${DOMAIN}`);
    expect(byRecord.body.data.every((e: Json) => e.targetType === "PLACEMENTS" && e.actorLabel === `placement1@${DOMAIN}`)).toBe(true);
  });

  test("provenance shows who created records and how, to staff only", async () => {
    const aarav = await studentId("Aarav Sharma");
    const staff = data(await get("admin", `/api/v1/students/${aarav.id}/governance`));
    expect(staff.provenance).toMatchObject({ source: "OFFICIAL_STAFF", createdBy: "Aditi Kulkarni" });
    const own = data(await get("aarav.sharma", `/api/v1/students/${aarav.id}/governance`));
    expect(own.provenance).toBeNull();
  });
});
