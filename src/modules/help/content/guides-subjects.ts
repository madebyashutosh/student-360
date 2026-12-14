import type { GuideContent } from "../types";

export const SUBJECT_GUIDES: GuideContent[] = [
  {
    slug: "subject-management",
    category: "academic-operations",
    title: "Subject Management and lecture plan versions",
    description: "The universal subject catalogue, where subjects are offered, and how lecture plans are versioned.",
    keywords: ["subject", "catalogue", "offering", "lecture plan", "version", "publish", "archive", "references"],
    rule: { kind: "module", moduleKey: "subject-management" },
    related: ["guide:ao-plans"],
    blocks: [
      { type: "h2", text: "What it does" },
      { type: "p", text: "Each subject exists once for the whole institution. Where it is taught is recorded separately as an offering, so the same subject can be reused across departments, programs, batches and semesters without copies." },
      { type: "route", route: "/subjects", label: "Academic Operations → Subject Management" },
      { type: "h2", text: "Tabs" },
      { type: "list", items: [
        "Overview: counts and subjects needing attention, such as possible duplicates.",
        "Subject Catalogue: search, filter, create, edit, archive and delete subjects.",
        "Subject Offerings: where each subject is taught.",
        "Lecture Plans: plans and their versions.",
        "References: what a subject is connected to.",
        "History: audited changes (visible to editors).",
      ] },
      { type: "h2", text: "Archive or delete a subject" },
      { type: "p", text: "Before archiving or deleting, the dialog lists what uses the subject. A subject in use can only be archived; deleting is available when nothing refers to it." },
      { type: "h2", text: "Lecture plan versions" },
      { type: "p", text: "A subject can have many plan versions: one draft, at most one published, and any number archived. Only drafts are editable. Publishing asks for a change summary, keeps the content as it was, and archives the previously published version. To change a published plan, create a new version from it." },
      { type: "callout", variant: "info", text: "Division plans in Academic Operations copy the published version when created; later versions do not change them." },
    ],
  },
];
