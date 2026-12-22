import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { ProfileReportData, ReportEntry, ReportSemester } from "./types";

// A4, in points. Navy accents on white; Helvetica / Courier are built into every PDF reader, so nothing is fetched or embedded.
const W = 595.28;
const H = 841.89;
const MX = 48;
const CONTENT_W = W - MX * 2;
const HEADER_H = 62;
const FOOTER_H = 44;

const NAVY = rgb(0.106, 0.176, 0.353);
const INK = rgb(0.11, 0.12, 0.15);
const MUTED = rgb(0.4, 0.43, 0.49);
const RULE = rgb(0.82, 0.85, 0.9);
const TINT = rgb(0.95, 0.96, 0.98);

/** The built-in fonts use WinAnsi: keep Latin text and common punctuation, replace anything else. */
export const clean = (s: string): string =>
  s
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\u2192/g, "->")
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, "?")
    .trim();

const dateText = (d: Date | null): string => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
const num = (n: number | null, digits = 2): string => (n === null ? "-" : n.toFixed(digits));

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
  oblique: PDFFont;
  mono: PDFFont;
}

class Layout {
  readonly pages: PDFPage[] = [];
  page!: PDFPage;
  /** Distance from the top edge of the page to the next free line. */
  top = 0;

  constructor(readonly doc: PDFDocument, readonly f: Fonts) {
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([W, H]);
    this.pages.push(this.page);
    this.top = HEADER_H + 18;
  }

  ensure(height: number) {
    if (this.top + height > H - FOOTER_H) this.newPage();
  }

  wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
    const out: string[] = [];
    for (const paragraph of clean(text).split("\n")) {
      let line = "";
      for (const word of paragraph.split(" ")) {
        let w = word;
        // A single word wider than the line is broken so it can never run off the page.
        while (font.widthOfTextAtSize(w, size) > maxWidth) {
          let cut = w.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > maxWidth) cut--;
          if (line) {
            out.push(line);
            line = "";
          }
          out.push(w.slice(0, cut));
          w = w.slice(cut);
        }
        const next = line ? `${line} ${w}` : w;
        if (line && font.widthOfTextAtSize(next, size) > maxWidth) {
          out.push(line);
          line = w;
        } else line = next;
      }
      out.push(line);
    }
    return out.filter((l, i, all) => l !== "" || all.length === 1);
  }

  /** Draws one line whose baseline is `top` below the page top. */
  line(text: string, x: number, top: number, o: { size: number; font?: PDFFont; color?: ReturnType<typeof rgb>; align?: "left" | "right"; maxWidth?: number }) {
    const font = o.font ?? this.f.regular;
    let t = clean(text);
    if (o.maxWidth) {
      while (t.length > 1 && font.widthOfTextAtSize(t, o.size) > o.maxWidth) t = `${t.slice(0, -2).trimEnd()}…`;
    }
    const width = font.widthOfTextAtSize(t, o.size);
    this.page.drawText(t, { x: o.align === "right" ? x - width : x, y: H - top, size: o.size, font, color: o.color ?? INK });
  }

  rule(top: number, color = RULE, thickness = 0.6, x1 = MX, x2 = W - MX) {
    this.page.drawLine({ start: { x: x1, y: H - top }, end: { x: x2, y: H - top }, thickness, color });
  }

  rect(x: number, top: number, w: number, h: number, color: ReturnType<typeof rgb>) {
    this.page.drawRectangle({ x, y: H - top - h, width: w, height: h, color });
  }

  /** Keeps a title with at least some content below it. */
  section(title: string) {
    this.ensure(80);
    this.top += 10;
    this.line(title.toUpperCase(), MX, this.top + 9, { size: 10.5, font: this.f.bold, color: NAVY });
    this.rule(this.top + 16, NAVY, 1);
    this.top += 28;
  }

  /** Label / value pairs in a grid; long values wrap within their cell. */
  facts(pairs: [string, string | null][], columns = 3) {
    const items = pairs.filter((p): p is [string, string] => !!p[1]);
    const colW = CONTENT_W / columns;
    for (let i = 0; i < items.length; i += columns) {
      const row = items.slice(i, i + columns);
      const wrapped = row.map(([, v]) => this.wrap(v, this.f.regular, 9.5, colW - 12).slice(0, 3));
      const height = 11 + Math.max(...wrapped.map((l) => l.length)) * 12 + 6;
      this.ensure(height);
      row.forEach(([label], c) => {
        const x = MX + c * colW;
        this.line(label.toUpperCase(), x, this.top + 8, { size: 7, font: this.f.bold, color: MUTED });
        wrapped[c]!.forEach((t, n) => this.line(t, x, this.top + 21 + n * 12, { size: 9.5 }));
      });
      this.top += height;
    }
  }

  stats(items: { label: string; value: string }[]) {
    const gap = 8;
    const w = (CONTENT_W - gap * (items.length - 1)) / items.length;
    this.ensure(46);
    items.forEach((s, i) => {
      const x = MX + i * (w + gap);
      this.rect(x, this.top, w, 40, TINT);
      this.rect(x, this.top, 2.5, 40, NAVY);
      this.line(s.label.toUpperCase(), x + 10, this.top + 13, { size: 6.8, font: this.f.bold, color: MUTED, maxWidth: w - 14 });
      this.line(s.value, x + 10, this.top + 31, { size: 15, font: this.f.bold, color: NAVY, maxWidth: w - 14 });
    });
    this.top += 52;
  }

  /** A table whose header repeats after a page break and whose rows are never split. */
  table(columns: { label: string; width: number; align?: "right" }[], rows: string[][], opts: { minFirstRows?: number } = {}) {
    const total = columns.reduce((n, c) => n + c.width, 0);
    const widths = columns.map((c) => (c.width / total) * CONTENT_W);
    const header = () => {
      this.rect(MX, this.top, CONTENT_W, 17, TINT);
      let x = MX;
      columns.forEach((c, i) => {
        const w = widths[i]!;
        this.line(c.label.toUpperCase(), c.align === "right" ? x + w - 6 : x + 6, this.top + 11.5, { size: 7, font: this.f.bold, color: NAVY, align: c.align });
        x += w;
      });
      this.top += 17;
    };
    const measure = (row: string[]) => row.map((cell, i) => this.wrap(cell, this.f.regular, 8.8, widths[i]! - 12));
    const heightOf = (cells: string[][]) => Math.max(...cells.map((c) => c.length)) * 11 + 7;
    const first = rows.slice(0, opts.minFirstRows ?? 1).reduce((n, r) => n + heightOf(measure(r)), 0);
    this.ensure(17 + first);
    header();
    for (const row of rows) {
      const cells = measure(row);
      const h = heightOf(cells);
      if (this.top + h > H - FOOTER_H) {
        this.newPage();
        header();
      }
      let x = MX;
      cells.forEach((lines, i) => {
        const w = widths[i]!;
        lines.forEach((t, n) => this.line(t, columns[i]!.align === "right" ? x + w - 6 : x + 6, this.top + 12 + n * 11, { size: 8.8, align: columns[i]!.align }));
        x += w;
      });
      this.top += h;
      this.rule(this.top, RULE, 0.4);
    }
    this.top += 6;
  }

  /** One record: title, tag, then details. Kept together on a page. */
  entries(list: ReportEntry[]) {
    for (const e of list) {
      const tagW = 62;
      const title = this.wrap(e.title, this.f.bold, 9.6, CONTENT_W - tagW - 12).slice(0, 3);
      const detail = this.wrap([...(e.date ? [dateText(e.date)] : []), ...e.detail].join("  ·  "), this.f.regular, 8.6, CONTENT_W - 12).slice(0, 3);
      const height = title.length * 12 + detail.length * 11 + 12;
      this.ensure(height);
      title.forEach((t, n) => this.line(t, MX + 6, this.top + 11 + n * 12, { size: 9.6, font: this.f.bold }));
      const tagTop = this.top + 2;
      if (e.verified) {
        this.page.drawRectangle({ x: W - MX - tagW, y: H - tagTop - 13, width: tagW, height: 13, borderColor: NAVY, borderWidth: 0.7 });
        this.line("VERIFIED", W - MX - tagW / 2 - this.f.bold.widthOfTextAtSize("VERIFIED", 6.8) / 2, tagTop + 9.3, { size: 6.8, font: this.f.bold, color: NAVY });
      } else {
        this.page.drawRectangle({ x: W - MX - tagW, y: H - tagTop - 13, width: tagW, height: 13, color: TINT, borderColor: RULE, borderWidth: 0.7 });
        this.line("NOT VERIFIED", W - MX - tagW / 2 - this.f.bold.widthOfTextAtSize("NOT VERIFIED", 6.4) / 2, tagTop + 9.3, { size: 6.4, font: this.f.bold, color: MUTED });
      }
      detail.forEach((t, n) => this.line(t, MX + 6, this.top + 11 + title.length * 12 + n * 11, { size: 8.6, color: MUTED }));
      this.top += height;
      this.rule(this.top - 3, RULE, 0.4);
    }
    this.top += 4;
  }

  subheading(text: string, note?: string) {
    this.ensure(40);
    this.line(text, MX, this.top + 9, { size: 9.5, font: this.f.bold });
    if (note) this.line(note, W - MX, this.top + 9, { size: 8, font: this.f.oblique, color: MUTED, align: "right" });
    this.top += 18;
  }
}

function drawSemester(l: Layout, s: ReportSemester) {
  const firstRow = 28;
  l.ensure(24 + 17 + firstRow);
  l.rect(MX, l.top, CONTENT_W, 22, NAVY);
  const year = s.academicYear ? `   ${s.academicYear}` : "";
  l.line(`Semester ${s.semester}${year}`, MX + 8, l.top + 14.5, { size: 10, font: l.f.bold, color: rgb(1, 1, 1) });
  const summary = `SGPA ${num(s.sgpa)}   |   Credits ${s.creditsEarned} / ${s.credits}${s.backlogs ? `   |   Backlogs ${s.backlogs}` : ""}`;
  l.line(summary, W - MX - 8, l.top + 14.5, { size: 8.8, font: l.f.bold, color: rgb(1, 1, 1), align: "right" });
  l.top += 22;
  l.table(
    [
      { label: "Code", width: 62 },
      { label: "Subject", width: 230 },
      { label: "Credits", width: 46, align: "right" },
      { label: "Marks", width: 66, align: "right" },
      { label: "Grade", width: 44, align: "right" },
    ],
    s.subjects.map((r) => [r.code, r.attempt > 1 ? `${r.name} (attempt ${r.attempt})` : r.name, String(r.credits), r.marks, r.grade]),
  );
  l.top += 4;
}

/** Renders the report as a PDF (A4, header and footer on every page, "Page X of Y"). */
export async function renderProfilePdf(data: ProfileReportData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(clean(`Student profile - ${data.student.name}`));
  doc.setAuthor("Student 360");
  doc.setProducer("Student 360");
  doc.setCreationDate(data.generatedAt);
  const f: Fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    oblique: await doc.embedFont(StandardFonts.HelveticaOblique),
    mono: await doc.embedFont(StandardFonts.Courier),
  };
  const l = new Layout(doc, f);
  const s = data.student;

  // ---- Student information
  let photo: PDFImage | null = null;
  if (data.photo) photo = await doc.embedJpg(data.photo).catch(() => null);
  const textW = photo ? CONTENT_W - 92 : CONTENT_W;
  const nameLines = l.wrap(s.name, f.bold, 20, textW).slice(0, 2);
  const blockTop = l.top;
  nameLines.forEach((t, i) => l.line(t, MX, l.top + 18 + i * 24, { size: 20, font: f.bold, color: NAVY }));
  let y = l.top + 18 + (nameLines.length - 1) * 24 + 20;
  l.line([s.institutionalId, s.admissionNumber !== s.institutionalId ? `Adm. ${s.admissionNumber}` : null].filter(Boolean).join("   ·   "), MX, y, { size: 10.5, font: f.mono, color: INK, maxWidth: textW });
  y += 16;
  l.line(s.academicStatus, MX, y, { size: 9, font: f.bold, color: MUTED });
  if (photo) {
    const ph = 92;
    const scale = Math.min(72 / photo.width, ph / photo.height);
    const w = photo.width * scale;
    const h = photo.height * scale;
    l.page.drawRectangle({ x: W - MX - 74, y: H - blockTop - ph - 1, width: 74, height: ph + 2, borderColor: RULE, borderWidth: 0.7 });
    l.page.drawImage(photo, { x: W - MX - 74 + (74 - w) / 2, y: H - blockTop - ph + (ph - h) / 2, width: w, height: h });
  }
  l.top = Math.max(y + 12, blockTop + (photo ? 100 : 0));
  l.rule(l.top, RULE);
  l.top += 8;
  l.facts([
    ["Programme", s.program],
    ["Department", s.department],
    ["School", s.school],
    ["Batch", s.batch],
    ["Division", s.division],
    ["Current semester", s.semester ? `Semester ${s.semester}` : null],
    ["Admitted", dateText(s.admissionDate) || null],
  ]);
  l.facts([["Institutional email", s.email]], 1);
  l.ensure(34);
  l.rect(MX, l.top + 4, CONTENT_W, 24, TINT);
  l.line("Records tagged VERIFIED have been approved by the institution. Records marked NOT VERIFIED are still awaiting review.", MX + 8, l.top + 19, { size: 8, font: f.oblique, color: MUTED, maxWidth: CONTENT_W - 16 });
  l.top += 36;

  // ---- Academic summary
  if (data.academics) {
    const a = data.academics;
    l.section("Academic summary");
    l.stats([
      { label: "CGPA", value: num(a.cgpa) },
      { label: "Latest SGPA", value: num(a.latestSgpa) },
      { label: "Semesters completed", value: String(a.semestersCompleted) },
      { label: "Active backlogs", value: String(a.activeBacklogs) },
    ]);
    if (a.standing) l.line(`Academic standing: ${a.standing}`, MX, l.top + 4, { size: 8.8, font: f.oblique, color: MUTED });
    l.top += 14;
    for (const sem of a.semesters) drawSemester(l, sem);
    if (a.semesters.length) l.line("Only published results are listed.", MX, l.top + 6, { size: 8, font: f.oblique, color: MUTED });
    l.top += 10;
  }

  // ---- Attendance overview
  if (data.attendance) {
    const t = data.attendance;
    l.section("Attendance overview");
    l.stats([
      { label: "Overall attendance", value: t.overallPercent === null ? "-" : `${t.overallPercent.toFixed(1)}%` },
      { label: `Semester ${t.semester ?? ""}`.trim(), value: t.semesterPercent === null ? "-" : `${t.semesterPercent.toFixed(1)}%` },
      { label: "Required", value: t.threshold === null ? "-" : `${t.threshold}%` },
      { label: "Eligibility", value: t.eligibility ?? "-" },
    ]);
    l.line(`${t.attended} of ${t.conducted} marked classes attended across all semesters. Drafts and unsubmitted sessions are not counted.`, MX, l.top + 2, { size: 8.4, font: f.oblique, color: MUTED, maxWidth: CONTENT_W });
    l.top += 16;
    if (t.subjects.length) {
      l.subheading(`Subject-wise, semester ${t.semester}`);
      l.table(
        [
          { label: "Code", width: 62 },
          { label: "Subject", width: 230 },
          { label: "Attended", width: 62, align: "right" },
          { label: "%", width: 44, align: "right" },
          { label: "Status", width: 80, align: "right" },
        ],
        t.subjects.map((x) => [x.code, x.name, `${x.attended} / ${x.conducted}`, x.percent === null ? "-" : x.percent.toFixed(1), x.eligibility]),
      );
    }
  }

  // ---- Achievements & certifications
  if (data.achievements || data.participation) {
    l.section("Achievements & certifications");
    if (data.achievements?.verified.length) {
      l.subheading("Verified achievements", `${data.achievements.verified.length} record${data.achievements.verified.length === 1 ? "" : "s"}`);
      l.entries(data.achievements.verified);
    }
    if (data.participation?.length) {
      l.subheading("Event participation", `${data.participation.length} verified`);
      l.entries(data.participation);
    }
    if (data.achievements?.pending.length) {
      l.subheading("Awaiting verification", "not yet confirmed by the institution");
      l.entries(data.achievements.pending);
    }
  }

  // ---- Recognition
  if (data.recognition) {
    l.section("Recognition");
    l.entries(data.recognition);
  }

  // ---- Placement
  if (data.placements) {
    l.section("Placement");
    l.entries(data.placements);
  }

  // ---- Header and footer on every page, once the page count is known
  const total = l.pages.length;
  l.pages.forEach((page, i) => {
    l.page = page;
    l.line("STUDENT 360", MX, 34, { size: 11, font: f.bold, color: NAVY });
    l.line("Institutional student profile", MX, 46, { size: 7.8, color: MUTED });
    l.line(s.name, W - MX, 34, { size: 9.5, font: f.bold, align: "right", maxWidth: 300 });
    l.line(s.institutionalId ?? s.admissionNumber, W - MX, 46, { size: 8, font: f.mono, color: MUTED, align: "right" });
    l.rule(HEADER_H - 4, NAVY, 1.2);
    l.rule(H - FOOTER_H + 8, RULE, 0.6);
    l.line(`Generated ${dateText(data.generatedAt)} by ${data.generatedBy}`, MX, H - FOOTER_H + 22, { size: 7.8, color: MUTED, maxWidth: CONTENT_W - 90 });
    l.line(`Page ${i + 1} of ${total}`, W - MX, H - FOOTER_H + 22, { size: 7.8, color: MUTED, align: "right" });
    l.line("Confidential: contains personal records. Do not share without authorisation.", MX, H - FOOTER_H + 33, { size: 7, color: MUTED });
  });

  return doc.save();
}
