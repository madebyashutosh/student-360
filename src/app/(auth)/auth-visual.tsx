import { GraduationCap, ShieldCheck, Users } from "lucide-react";

/** Flat SVG illustration drawn with theme tokens only (no gradients, per the design system). */
function CampusIllustration() {
  return (
    <svg viewBox="0 0 480 260" role="img" aria-label="Campus buildings and a student path" className="w-full max-w-md">
      <rect x="0" y="210" width="480" height="2" className="fill-border" />
      <g className="fill-card stroke-border" strokeWidth="1.5">
        <rect x="150" y="80" width="180" height="130" rx="4" />
        <rect x="205" y="40" width="70" height="40" rx="4" />
        <rect x="40" y="130" width="90" height="80" rx="4" />
        <rect x="350" y="120" width="90" height="90" rx="4" />
      </g>
      <g className="fill-muted">
        {[170, 215, 260, 300].map((x) => (
          <rect key={x} x={x} y="100" width="20" height="28" rx="2" />
        ))}
        {[170, 215, 260, 300].map((x) => (
          <rect key={`b${x}`} x={x} y="145" width="20" height="28" rx="2" />
        ))}
        <rect x="60" y="150" width="20" height="24" rx="2" />
        <rect x="95" y="150" width="20" height="24" rx="2" />
        <rect x="370" y="140" width="20" height="24" rx="2" />
        <rect x="405" y="140" width="20" height="24" rx="2" />
      </g>
      <rect x="226" y="165" width="28" height="45" rx="2" className="fill-primary" />
      <path d="M 240 40 L 240 18" className="stroke-primary" strokeWidth="2" />
      <path d="M 240 18 L 262 24 L 240 30 Z" className="fill-informational" />
      <circle cx="90" cy="198" r="6" className="fill-informational" />
      <circle cx="240" cy="204" r="6" className="fill-informational" />
      <circle cx="400" cy="198" r="6" className="fill-informational" />
      <path d="M90 198 Q165 232 240 204 T400 198" className="fill-none stroke-informational" strokeWidth="2" strokeDasharray="5 5" />
    </svg>
  );
}

export function BrandingPanel() {
  return (
    <div className="hidden flex-col justify-between border-r bg-sidebar p-10 lg:flex">
      <div className="flex items-center gap-2 font-semibold">
        <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <GraduationCap className="size-5" aria-hidden />
        </span>
        <span className="text-lg">Student 360</span>
      </div>
      <div className="space-y-8">
        <div className="space-y-3">
          <h1 className="text-4xl font-bold tracking-tight text-balance">One student. One unified journey.</h1>
          <p className="max-w-md text-muted-foreground">
            A single, verified profile from admission to graduation, shared securely between students, faculty,
            mentors and institutional staff.
          </p>
        </div>
        <CampusIllustration />
        <ul className="grid gap-3 text-sm text-muted-foreground">
          <li className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-informational" aria-hidden /> Role-based, audited access to every record
          </li>
          <li className="flex items-center gap-2">
            <Users className="size-4 text-informational" aria-hidden /> Built for students, faculty, mentors and staff
          </li>
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">Student 360 · NIRMAN Staff Hackathon MVP</p>
    </div>
  );
}
