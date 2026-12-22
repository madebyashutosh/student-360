/** Everything the profile PDF prints. Plain data: the renderer never queries anything. */
export interface ReportSubject {
  code: string;
  name: string;
  credits: number;
  /** "78 / 100" */
  marks: string;
  grade: string;
  /** Attempt number when the paper was retaken. */
  attempt: number;
}

export interface ReportSemester {
  semester: number;
  academicYear: string | null;
  sgpa: number | null;
  credits: number;
  creditsEarned: number;
  backlogs: number;
  subjects: ReportSubject[];
}

export interface ReportEntry {
  title: string;
  /** Category, level, position, in the order they should read. */
  detail: string[];
  date: Date | null;
  verified: boolean;
}

export interface ProfileReportData {
  generatedAt: Date;
  generatedBy: string;
  student: {
    name: string;
    institutionalId: string | null;
    admissionNumber: string;
    email: string;
    school: string | null;
    department: string | null;
    program: string | null;
    batch: string;
    division: string | null;
    semester: number | null;
    academicStatus: string;
    admissionDate: Date | null;
    expectedGraduationYear: number | null;
  };
  photo: Buffer | null;
  academics: {
    cgpa: number | null;
    latestSgpa: number | null;
    activeBacklogs: number;
    standing: string | null;
    semestersCompleted: number;
    semesters: ReportSemester[];
  } | null;
  attendance: {
    overallPercent: number | null;
    attended: number;
    conducted: number;
    semester: number | null;
    semesterPercent: number | null;
    threshold: number | null;
    eligibility: string | null;
    subjects: { code: string; name: string; attended: number; conducted: number; percent: number | null; eligibility: string }[];
  } | null;
  achievements: { verified: ReportEntry[]; pending: ReportEntry[] } | null;
  participation: ReportEntry[] | null;
  recognition: ReportEntry[] | null;
  placements: ReportEntry[] | null;
}
