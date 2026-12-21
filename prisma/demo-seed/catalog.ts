import { CODE_PREFIX } from "./config";

// ---- institutional structure ----
export const SCHOOLS = [
  { code: `${CODE_PREFIX}SOET`, name: "School of Engineering and Technology" },
  { code: `${CODE_PREFIX}SOM`, name: "School of Management Studies" },
] as const;

export type DeptKey = "CSE" | "ECE" | "ME" | "MGT";
export const DEPARTMENTS: { key: DeptKey; school: string; code: string; name: string; semesters: number; subjectPrefix: string }[] = [
  { key: "CSE", school: `${CODE_PREFIX}SOET`, code: `${CODE_PREFIX}CSE`, name: "Computer Science and Engineering", semesters: 8, subjectPrefix: "CS" },
  { key: "ECE", school: `${CODE_PREFIX}SOET`, code: `${CODE_PREFIX}ECE`, name: "Electronics and Communication Engineering", semesters: 8, subjectPrefix: "EC" },
  { key: "ME", school: `${CODE_PREFIX}SOET`, code: `${CODE_PREFIX}ME`, name: "Mechanical Engineering", semesters: 8, subjectPrefix: "ME" },
  { key: "MGT", school: `${CODE_PREFIX}SOM`, code: `${CODE_PREFIX}MGT`, name: "Management Studies", semesters: 4, subjectPrefix: "MB" },
];

export type ProgramKey = "BTCSE" | "BTAIML" | "MCA" | "BTECE" | "BTME" | "MBA";
export const PROGRAMS: { key: ProgramKey; dept: DeptKey; code: string; name: string; years: number }[] = [
  { key: "BTCSE", dept: "CSE", code: `${CODE_PREFIX}BTCSE`, name: "B.Tech Computer Science and Engineering", years: 4 },
  { key: "BTAIML", dept: "CSE", code: `${CODE_PREFIX}BTAIML`, name: "B.Tech CSE (Artificial Intelligence and Machine Learning)", years: 4 },
  { key: "MCA", dept: "CSE", code: `${CODE_PREFIX}MCA`, name: "Master of Computer Applications", years: 2 },
  { key: "BTECE", dept: "ECE", code: `${CODE_PREFIX}BTECE`, name: "B.Tech Electronics and Communication Engineering", years: 4 },
  { key: "BTME", dept: "ME", code: `${CODE_PREFIX}BTME`, name: "B.Tech Mechanical Engineering", years: 4 },
  { key: "MBA", dept: "MGT", code: `${CODE_PREFIX}MBA`, name: "Master of Business Administration", years: 2 },
];

/** Current academic year is 2026-27, first (odd) semester. */
export const CURRENT_START_YEAR = 2026;

export interface Cohort {
  key: string;
  program: ProgramKey;
  admissionYear: number;
  section: string;
  count: number;
  /** Semester the cohort is in now; null once graduated. */
  currentSemester: number | null;
}
const cur = (admissionYear: number) => (CURRENT_START_YEAR - admissionYear) * 2 + 1;
const cohort = (program: ProgramKey, admissionYear: number, section: string, count: number, graduated = false): Cohort => ({
  key: `${program}-${admissionYear}-${section}`,
  program,
  admissionYear,
  section,
  count,
  currentSemester: graduated ? null : cur(admissionYear),
});
export const COHORTS: Cohort[] = [
  cohort("BTCSE", 2022, "A", 8, true),
  cohort("BTCSE", 2023, "A", 10),
  cohort("BTCSE", 2024, "A", 12),
  cohort("BTCSE", 2024, "B", 12),
  cohort("BTCSE", 2025, "A", 12),
  cohort("BTAIML", 2024, "A", 10),
  cohort("MCA", 2025, "A", 8),
  cohort("BTECE", 2024, "A", 12),
  cohort("BTECE", 2025, "A", 10),
  cohort("BTME", 2024, "A", 10),
  cohort("BTME", 2025, "A", 8),
  cohort("MBA", 2025, "A", 10),
  cohort("MBA", 2026, "A", 8),
];

export const academicYearLabel = (startYear: number) => `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
/** Academic year in which semester `n` of a cohort admitted in `admissionYear` is taught. */
export const academicYearOf = (admissionYear: number, semester: number) => academicYearLabel(admissionYear + Math.floor((semester - 1) / 2));
/** Semesters that have published results: completed ones taught from 2024-25 onwards. */
export function resultSemesters(c: Cohort): number[] {
  const last = c.currentSemester === null ? (c.program === "BTCSE" ? 8 : 4) : c.currentSemester - 1;
  const out: number[] = [];
  for (let s = 1; s <= last; s++) if (admissionYearStart(c, s) >= 2024) out.push(s);
  return out;
}
const admissionYearStart = (c: Cohort, s: number) => c.admissionYear + Math.floor((s - 1) / 2);

// ---- subjects: "*" marks a common engineering subject; every department owns its own copy ----
const COMMON_SUBJECTS: Record<string, string> = { "1:0": "Engineering Mathematics I", "1:3": "Communication Skills", "2:0": "Engineering Mathematics II", "8:3": "Entrepreneurship and Ethics" };
type SemList = string[][];

export const SUBJECTS: Record<"CSE" | "ECE" | "ME" | "MGT" | "MCA", SemList> = {
  CSE: [
    ["*", "Programming in C", "Digital Logic Design", "*"],
    ["*", "Data Structures", "Object Oriented Programming", "Discrete Mathematics"],
    ["Design and Analysis of Algorithms", "Database Management Systems", "Computer Organization", "Probability and Statistics"],
    ["Operating Systems", "Computer Networks", "Software Engineering", "Theory of Computation"],
    ["Machine Learning", "Compiler Design", "Web Technologies", "Cloud Computing"],
    ["Artificial Intelligence", "Information Security", "Data Mining", "Mobile Application Development"],
    ["Deep Learning", "Distributed Systems", "Big Data Analytics", "Professional Elective I"],
    ["Project Work", "Internet of Things", "Professional Elective II", "*"],
  ],
  ECE: [
    ["*", "Basic Electrical Engineering", "Engineering Physics", "*"],
    ["*", "Electronic Devices and Circuits", "Network Analysis", "Programming for Engineers"],
    ["Analog Circuits", "Digital Electronics", "Signals and Systems", "Electromagnetic Theory"],
    ["Analog Communication", "Microprocessors and Microcontrollers", "Linear Integrated Circuits", "Control Systems"],
    ["Digital Communication", "VLSI Design", "Digital Signal Processing", "Antenna and Wave Propagation"],
    ["Embedded Systems", "Microwave Engineering", "Wireless Communication", "Information Theory and Coding"],
    ["Optical Communication", "Satellite Communication", "Radar Systems", "Professional Elective I"],
    ["Project Work", "IoT and Sensor Networks", "Professional Elective II", "*"],
  ],
  ME: [
    ["*", "Engineering Mechanics", "Engineering Graphics", "*"],
    ["*", "Material Science", "Basic Thermodynamics", "Workshop Technology"],
    ["Strength of Materials", "Fluid Mechanics", "Manufacturing Processes", "Applied Thermodynamics"],
    ["Kinematics of Machinery", "Heat and Mass Transfer", "Machine Drawing", "Metrology and Measurements"],
    ["Dynamics of Machinery", "Design of Machine Elements", "Turbomachinery", "Industrial Engineering"],
    ["Refrigeration and Air Conditioning", "CAD/CAM", "Finite Element Methods", "Automobile Engineering"],
    ["Mechatronics", "Power Plant Engineering", "Operations Research", "Professional Elective I"],
    ["Project Work", "Robotics", "Professional Elective II", "*"],
  ],
  MGT: [
    ["Management Principles and Practice", "Managerial Economics", "Financial Accounting", "Organisational Behaviour"],
    ["Marketing Management", "Financial Management", "Operations Management", "Business Statistics"],
    ["Human Resource Management", "Business Analytics", "Strategic Management", "Corporate Law"],
    ["Project Report", "Entrepreneurship Development", "International Business", "Elective Specialisation"],
  ],
  MCA: [
    ["Mathematical Foundations of Computing", "Advanced Programming in Python", "Computer Organization and Architecture", "Database Systems"],
    ["Data Structures and Algorithms", "Operating Systems Concepts", "Software Engineering Practices", "Computer Networks"],
    ["Machine Learning Fundamentals", "Cloud and DevOps", "Full Stack Development", "Research Methodology"],
    ["Dissertation", "Elective I", "Elective II", "Cyber Security Essentials"],
  ],
};

export interface SubjectDef {
  /** Stable key, e.g. CS-3-1. */
  key: string;
  code: string;
  name: string;
  semester: number;
  credits: number;
  category: "THEORY" | "PRACTICAL" | "THEORY_PRACTICAL" | "PROJECT" | "ELECTIVE";
  /** Department that owns the subject. */
  home: DeptKey;
  /** Departments that offer it (home plus any sharing departments). */
  offeredBy: DeptKey[];
  /** Subject group the code belongs to (engineering prefix or MC for MCA). */
  group: "CSE" | "ECE" | "ME" | "MGT" | "MCA";
}

const categoryOf = (name: string): SubjectDef["category"] =>
  /^Project|Dissertation|Project Report/.test(name) ? "PROJECT" : /Elective/.test(name) ? "ELECTIVE" : /Graphics|Workshop|Machine Drawing|CAD|Programming|Digital Electronics|Microprocessors|Embedded|VLSI|Mechatronics/.test(name) ? "THEORY_PRACTICAL" : "THEORY";

export function buildSubjects(): SubjectDef[] {
  const out: SubjectDef[] = [];
  for (const group of ["CSE", "ECE", "ME", "MGT", "MCA"] as const) {
    const prefix = group === "MCA" ? "MC" : DEPARTMENTS.find((d) => d.key === group)!.subjectPrefix;
    const home: DeptKey = group === "MCA" ? "CSE" : group;
    SUBJECTS[group].forEach((names, si) => {
      names.forEach((rawName, i) => {
        const semester = si + 1;
        // Common engineering subjects are owned by each department (marks import resolves subjects by owning department).
        const name = rawName === "*" ? COMMON_SUBJECTS[`${semester}:${i}`] : rawName;
        out.push({ key: `${prefix}-${semester}-${i + 1}`, code: `${prefix}${semester}0${i + 1}`, name, semester, credits: /Project|Dissertation/.test(name) ? 6 : i === 3 ? 3 : 4, category: categoryOf(name), home, offeredBy: [home], group });
      });
    });
  }
  return out;
}

// ---- people ----
export interface StaffDef {
  local: string;
  name: string;
  role: "ADMINISTRATOR" | "HOD_DEAN" | "FACULTY" | "MENTOR" | "EXAMINATION_STAFF" | "EVENTS_COORDINATOR" | "PLACEMENT_STAFF" | "ACADEMIC_COORDINATOR";
  dept?: DeptKey;
  institutionalId: string;
  note: string;
}
const s = (local: string, name: string, role: StaffDef["role"], institutionalId: string, note: string, dept?: DeptKey): StaffDef => ({ local, name, role, dept, institutionalId, note });

export const STAFF: StaffDef[] = [
  s("admin", "Aditi Kulkarni", "ADMINISTRATOR", "DEMO-EMP-001", "System administrator: users, access control, audit and governance"),
  s("admin.registrar", "Manoj Tripathi", "ADMINISTRATOR", "DEMO-EMP-002", "Second administrator (registrar office)"),
  s("hod.cse", "Dr. Suresh Iyer", "HOD_DEAN", "DEMO-EMP-010", "Head of Computer Science and Engineering", "CSE"),
  s("dean.engg", "Dr. Vasudevan Nair", "HOD_DEAN", "DEMO-EMP-011", "Dean, School of Engineering and Technology (department scope: CSE)", "CSE"),
  s("hod.ece", "Dr. Anjali Deshmukh", "HOD_DEAN", "DEMO-EMP-012", "Head of Electronics and Communication", "ECE"),
  s("hod.me", "Dr. Prakash Menon", "HOD_DEAN", "DEMO-EMP-013", "Head of Mechanical Engineering", "ME"),
  s("hod.mgt", "Dr. Rashmi Agarwal", "HOD_DEAN", "DEMO-EMP-014", "Head of Management Studies", "MGT"),
  s("faculty1.cse", "Dr. Meenakshi Raman", "FACULTY", "DEMO-EMP-020", "CSE faculty (attendance, recognition, reporting)", "CSE"),
  s("faculty2.cse", "Prof. Anil Deshpande", "FACULTY", "DEMO-EMP-021", "CSE faculty", "CSE"),
  s("faculty3.cse", "Dr. Farhan Qureshi", "FACULTY", "DEMO-EMP-022", "CSE faculty", "CSE"),
  s("faculty4.cse", "Prof. Lakshmi Narayanan", "FACULTY", "DEMO-EMP-023", "CSE faculty", "CSE"),
  s("faculty5.cse", "Dr. Pradeep Joshi", "FACULTY", "DEMO-EMP-024", "CSE faculty", "CSE"),
  s("faculty1.ece", "Dr. Sunita Banerjee", "FACULTY", "DEMO-EMP-030", "ECE faculty", "ECE"),
  s("faculty2.ece", "Prof. Harish Rao", "FACULTY", "DEMO-EMP-031", "ECE faculty", "ECE"),
  s("faculty3.ece", "Dr. Naveen Kulkarni", "FACULTY", "DEMO-EMP-032", "ECE faculty", "ECE"),
  s("faculty1.me", "Dr. Rajiv Malhotra", "FACULTY", "DEMO-EMP-040", "ME faculty", "ME"),
  s("faculty2.me", "Prof. Shalini Pillai", "FACULTY", "DEMO-EMP-041", "ME faculty", "ME"),
  s("faculty3.me", "Dr. Gurpreet Bedi", "FACULTY", "DEMO-EMP-042", "ME faculty", "ME"),
  s("faculty1.mgt", "Dr. Kavita Mehrotra", "FACULTY", "DEMO-EMP-050", "Management faculty", "MGT"),
  s("faculty2.mgt", "Prof. Arvind Subramanian", "FACULTY", "DEMO-EMP-051", "Management faculty", "MGT"),
  s("faculty3.mgt", "Dr. Tanvi Oberoi", "FACULTY", "DEMO-EMP-052", "Management faculty", "MGT"),
  s("mentor1.cse", "Prof. Deepa Venkatesh", "MENTOR", "DEMO-EMP-060", "Mentor for CSE and AI/ML mentees", "CSE"),
  s("mentor2.cse", "Dr. Imran Sheikh", "MENTOR", "DEMO-EMP-061", "Mentor for CSE mentees", "CSE"),
  s("mentor3.cse", "Prof. Rekha Hegde", "MENTOR", "DEMO-EMP-062", "Mentor for CSE and MCA mentees", "CSE"),
  s("mentor4.cse", "Prof. Sanjay Kapoor", "MENTOR", "DEMO-EMP-063", "Mentor for senior CSE mentees", "CSE"),
  s("mentor1.ece", "Prof. Nandini Rao", "MENTOR", "DEMO-EMP-064", "Mentor for ECE mentees", "ECE"),
  s("mentor2.ece", "Dr. Vivek Tiwari", "MENTOR", "DEMO-EMP-065", "Mentor for ECE mentees", "ECE"),
  s("mentor1.me", "Prof. Ashok Naik", "MENTOR", "DEMO-EMP-066", "Mentor for ME mentees", "ME"),
  s("mentor2.me", "Prof. Pooja Bhatia", "MENTOR", "DEMO-EMP-067", "Mentor for ME mentees", "ME"),
  s("mentor1.mgt", "Dr. Charu Saxena", "MENTOR", "DEMO-EMP-068", "Mentor for MBA mentees", "MGT"),
  s("mentor2.mgt", "Prof. Rahul Dutta", "MENTOR", "DEMO-EMP-069", "Mentor for MBA mentees", "MGT"),
  s("exam.cse", "Ramesh Pawar", "EXAMINATION_STAFF", "DEMO-EMP-070", "Examination staff, Computer Science (department-scoped marks and results)", "CSE"),
  s("exam.ece", "Kritika Sood", "EXAMINATION_STAFF", "DEMO-EMP-071", "Examination staff, Electronics", "ECE"),
  s("exam.me", "Dinesh Yadav", "EXAMINATION_STAFF", "DEMO-EMP-072", "Examination staff, Mechanical", "ME"),
  s("exam.mgt", "Farah Khan", "EXAMINATION_STAFF", "DEMO-EMP-073", "Examination staff, Management", "MGT"),
  s("coordinator.cse", "Dr. Leela Chandran", "ACADEMIC_COORDINATOR", "DEMO-EMP-080", "Academic coordinator, Computer Science (calendar, lecture planning)", "CSE"),
  s("coordinator.ece", "Prof. Mohan Reddy", "ACADEMIC_COORDINATOR", "DEMO-EMP-081", "Academic coordinator, Electronics", "ECE"),
  s("placement1", "Neha Kapadia", "PLACEMENT_STAFF", "DEMO-EMP-090", "Placement officer (records offers, verifies placement records)"),
  s("placement2", "Sameer Joshi", "PLACEMENT_STAFF", "DEMO-EMP-091", "Placement officer"),
  s("events1", "Aditya Rao", "EVENTS_COORDINATOR", "DEMO-EMP-095", "Events coordinator (events, participation, achievements)"),
  s("events2", "Sana Mirza", "EVENTS_COORDINATOR", "DEMO-EMP-096", "Events coordinator"),
  // Joined during the second half of 2026 (see timeline.ts); they teach the upcoming semester and add to the recent-accounts trend.
  s("faculty7.cse", "Dr. Sandeep Kulshreshtha", "FACULTY", "DEMO-EMP-026", "CSE faculty", "CSE"),
  s("faculty8.cse", "Prof. Nisha Thakkar", "FACULTY", "DEMO-EMP-027", "CSE faculty", "CSE"),
  s("faculty6.cse", "Prof. Ayesha Siddiqui", "FACULTY", "DEMO-EMP-025", "CSE faculty, joined November 2026", "CSE"),
  s("faculty4.ece", "Dr. Ritu Saxena", "FACULTY", "DEMO-EMP-033", "ECE faculty, joined September 2026", "ECE"),
  s("faculty4.me", "Prof. Karthik Subramaniam", "FACULTY", "DEMO-EMP-043", "ME faculty, joined October 2026", "ME"),
  s("faculty4.mgt", "Dr. Neelam Bansal", "FACULTY", "DEMO-EMP-053", "Management faculty, joined November 2026", "MGT"),
  s("placement3", "Pooja Anand", "PLACEMENT_STAFF", "DEMO-EMP-092", "Placement officer, joined December 2026"),
  s("events3", "Rohit Menon", "EVENTS_COORDINATOR", "DEMO-EMP-097", "Events coordinator, joined August 2026"),
];

const FIRST_F = ["Aanya", "Diya", "Ishita", "Kavya", "Meera", "Naina", "Pooja", "Riya", "Saanvi", "Tanvi", "Anjali", "Bhavna", "Charvi", "Disha", "Esha", "Gauri", "Harini", "Jhanvi", "Kritika", "Lavanya", "Mansi", "Nisha", "Pranavi", "Rhea", "Sneha", "Trisha", "Vaishnavi", "Yamini", "Zoya", "Aditi"];
const FIRST_M = ["Aarav", "Arjun", "Dev", "Ishaan", "Karan", "Madhav", "Nikhil", "Rohan", "Siddharth", "Varun", "Aditya", "Bharat", "Chirag", "Dhruv", "Eshan", "Gaurav", "Harsh", "Jatin", "Kunal", "Lakshay", "Manav", "Naveen", "Pranav", "Rahul", "Sahil", "Tarun", "Utkarsh", "Vikram", "Yash", "Zayan"];
const LAST = ["Sharma", "Verma", "Iyer", "Nair", "Reddy", "Patel", "Gupta", "Menon", "Joshi", "Kulkarni", "Bose", "Chatterjee", "Pillai", "Rao", "Mehta", "Shah", "Kapoor", "Malhotra", "Singh", "Khan", "Das", "Naidu", "Hegde", "Bhat", "Desai", "Jain", "Agarwal", "Banerjee", "Chauhan", "Thakur"];

export function personName(index: number): { name: string; female: boolean } {
  const female = index % 2 === 0;
  const first = (female ? FIRST_F : FIRST_M)[Math.floor(index / 2) % 30];
  const last = LAST[(index * 7 + Math.floor(index / 30) * 3) % 30];
  return { name: `${first} ${last}`, female };
}

export type PersonaKey = "high" | "average" | "atrisk" | "placement" | "pending" | "events" | "recognition" | "conduct";
export interface Persona {
  key: PersonaKey;
  title: string;
  name: string;
  female: boolean;
  cohort: string;
  /** 1-based position inside the cohort. */
  seq: number;
  ability: number;
  attendance: number;
}
export const PERSONAS: Persona[] = [
  { key: "high", title: "High-performing student", name: "Aarav Sharma", female: false, cohort: "BTCSE-2023-A", seq: 1, ability: 93, attendance: 0.96 },
  { key: "average", title: "Average-performing student", name: "Rohan Verma", female: false, cohort: "BTCSE-2024-A", seq: 2, ability: 62, attendance: 0.84 },
  { key: "atrisk", title: "At-risk student", name: "Kabir Rathore", female: false, cohort: "BTECE-2024-A", seq: 3, ability: 36, attendance: 0.46 },
  { key: "placement", title: "Placement-success student", name: "Ishita Nair", female: true, cohort: "BTCSE-2022-A", seq: 1, ability: 86, attendance: 0.93 },
  { key: "pending", title: "Student with pending verification", name: "Meera Iyer", female: true, cohort: "BTCSE-2024-B", seq: 2, ability: 71, attendance: 0.88 },
  { key: "events", title: "Active event participant", name: "Siddharth Menon", female: false, cohort: "BTAIML-2024-A", seq: 3, ability: 74, attendance: 0.85 },
  { key: "recognition", title: "Student with recognition history", name: "Ananya Reddy", female: true, cohort: "BTCSE-2025-A", seq: 1, ability: 89, attendance: 0.94 },
  { key: "conduct", title: "Student in the conduct workflow", name: "Vikram Chauhan", female: false, cohort: "BTME-2024-A", seq: 2, ability: 58, attendance: 0.79 },
];

export interface StudentDef {
  cohort: Cohort;
  seq: number;
  name: string;
  female: boolean;
  ability: number;
  attendance: number;
  institutionalId: string;
  admissionNumber: string;
  emailLocal: string;
  persona?: PersonaKey;
}

export function buildStudents(rngFor: (seed: string) => () => number): StudentDef[] {
  const out: StudentDef[] = [];
  const names = new Set(PERSONAS.map((p) => p.name));
  const emails = new Set<string>();
  let counter = 0;
  for (const c of COHORTS) {
    const prog = c.program;
    for (let seq = 1; seq <= c.count; seq++) {
      const persona = PERSONAS.find((p) => p.cohort === c.key && p.seq === seq);
      const rand = rngFor(`${c.key}-${seq}`);
      let name: string;
      let female: boolean;
      if (persona) ({ name, female } = persona);
      else {
        do {
          ({ name, female } = personName(counter++));
        } while (names.has(name));
        names.add(name);
      }
      const u = rand();
      const ability = persona ? persona.ability : Math.round(u < 0.15 ? 82 + rand() * 13 : u < 0.65 ? 58 + rand() * 20 : u < 0.88 ? 45 + rand() * 13 : 30 + rand() * 15);
      const attendance = persona ? persona.attendance : Math.min(0.98, Math.max(0.45, 0.6 + (ability / 100) * 0.36 + (rand() - 0.5) * 0.16));
      const yy = String(c.admissionYear % 100).padStart(2, "0");
      const n = String(seq).padStart(2, "0");
      let local = name.toLowerCase().replace(/[^a-z ]/g, "").trim().replace(/\s+/g, ".");
      for (let k = 2; emails.has(local); k++) local = `${name.toLowerCase().replace(/[^a-z ]/g, "").trim().replace(/\s+/g, ".")}${k}`;
      emails.add(local);
      out.push({
        cohort: c,
        seq,
        name,
        female,
        ability,
        attendance,
        institutionalId: `DS${yy}-${prog}-${c.section}${n}`,
        admissionNumber: `ADM${c.admissionYear}${prog}${c.section}${n}`,
        emailLocal: local,
        persona: persona?.key,
      });
    }
  }
  return out;
}

export const studentOf = (all: StudentDef[], key: PersonaKey) => all.find((s) => s.persona === key)!;
