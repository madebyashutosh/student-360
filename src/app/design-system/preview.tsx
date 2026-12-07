"use client";

import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Info,
  Inbox,
  Loader2,
  ArrowUpDown,
  Copy,
  X,
  RefreshCw,
  Search,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { FormMessage } from "@/components/shared/form-message";
import { StatusBadge, type Status } from "@/components/shared/status-badge";
import { ThemeToggleGroup, useMounted } from "@/components/shared/theme-switcher";
import { useTheme } from "next-themes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-16">
      <Card>
        <CardHeader>
          <CardTitle id={`${id}-h`}>
            {title}
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-4">{children}</CardContent>
      </Card>
    </section>
  );
}

const SWATCHES: { name: string; bg: string; fg: string }[] = [
  { name: "background", bg: "bg-background", fg: "text-foreground" },
  { name: "foreground", bg: "bg-foreground", fg: "text-background" },
  { name: "header", bg: "bg-header", fg: "text-foreground" },
  { name: "card", bg: "bg-card", fg: "text-card-foreground" },
  { name: "elevated", bg: "bg-elevated", fg: "text-foreground" },
  { name: "primary", bg: "bg-primary", fg: "text-primary-foreground" },
  { name: "secondary", bg: "bg-secondary", fg: "text-secondary-foreground" },
  { name: "muted", bg: "bg-muted", fg: "text-muted-foreground" },
  { name: "accent", bg: "bg-accent", fg: "text-accent-foreground" },
  { name: "destructive", bg: "bg-destructive", fg: "text-destructive-foreground" },
  { name: "success", bg: "bg-success", fg: "text-success-foreground" },
  { name: "warning", bg: "bg-warning", fg: "text-warning-foreground" },
  { name: "informational", bg: "bg-informational", fg: "text-informational-foreground" },
  { name: "border", bg: "bg-border", fg: "text-foreground" },
  { name: "input", bg: "bg-input", fg: "text-background" },
  { name: "ring", bg: "bg-ring", fg: "text-primary-foreground" },
  { name: "sidebar", bg: "bg-sidebar", fg: "text-sidebar-foreground" },
  { name: "chart-1", bg: "bg-chart-1", fg: "text-primary-foreground" },
  { name: "chart-2", bg: "bg-chart-2", fg: "text-primary-foreground" },
  { name: "chart-3", bg: "bg-chart-3", fg: "text-primary-foreground" },
];

const STUDENTS: {
  id: string;
  name: string;
  batch: string;
  dept: string;
  attendance: number;
  status: Status;
  verification: string;
}[] = [
  { id: "S360-0001", name: "Aarav Sharma", batch: "2024", dept: "Computer Science", attendance: 92, status: "success", verification: "Verified" },
  { id: "S360-0002", name: "Meera Iyer", batch: "2024", dept: "Mechanical", attendance: 74, status: "warning", verification: "Pending" },
  { id: "S360-0003", name: "Rohan Das", batch: "2023", dept: "Electronics", attendance: 58, status: "error", verification: "Rejected" },
];

export function DesignSystemPreview() {
  const { theme: rawTheme, resolvedTheme: rawResolved } = useTheme();
  const mounted = useMounted();
  const theme = mounted ? rawTheme : undefined;
  const resolvedTheme = mounted ? rawResolved : undefined;
  const [date, setDate] = useState<Date | undefined>();
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState(true);
  const [query, setQuery] = useState("");
  const [email, setEmail] = useState("not-an-email");

  function simulateLoading() {
    setLoading(true);
    setTimeout(() => setLoading(false), 1500);
  }

  return (
    <div className="space-y-4">
      <Section id="theme" title="Theme" description="Light, Dark or System. The choice persists across reloads.">
        <div className="flex flex-wrap items-center gap-3">
          <ThemeToggleGroup />
          <p className="text-sm text-muted-foreground">
            Selected: <span className="font-medium text-foreground" data-testid="theme-selected">{theme ?? "…"}</span>
            {" · "}Resolved: <span className="font-medium text-foreground" data-testid="theme-resolved">{resolvedTheme ?? "…"}</span>
          </p>
        </div>
      </Section>

      <Section id="typography" title="Typography">
        <div className="space-y-2">
          <h1 className="text-xl font-semibold">Page title</h1>
          <h2 className="text-lg font-semibold">Section heading</h2>
          <h3 className="text-sm font-semibold">Subheading</h3>
          <p className="text-sm">Body text for primary content and descriptions.</p>
          <p className="text-sm text-muted-foreground">Muted text for secondary information.</p>
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Small label</p>
          <Label>Form label</Label>
          <p className="font-mono text-sm">S360-2024-00123 · monospace identifier</p>
        </div>
      </Section>

      <Section id="colors" title="Color tokens" description="Rendered from the live CSS variables; switch theme to compare.">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {SWATCHES.map((s) => (
            <div key={s.name} className={`${s.bg} ${s.fg} flex h-16 items-end rounded-md border p-2 text-xs font-medium`}>
              {s.name}
            </div>
          ))}
        </div>
      </Section>

      <Section id="shape" title="Shape" description="Subtle rounding from one radius token: controls and badges 3px, cards/tables/menus 4px, dialogs 6px.">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex h-10 w-28 items-center justify-center rounded-md border bg-elevated">3px · controls</div>
          <div className="flex h-10 w-28 items-center justify-center rounded-lg border bg-elevated">4px · cards</div>
          <div className="flex h-10 w-28 items-center justify-center rounded-xl border bg-elevated">6px · dialogs</div>
        </div>
      </Section>

      <Section id="buttons" title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button>Default</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="link">Link</Button>
          <Button disabled>Disabled</Button>
          <Button onClick={simulateLoading} disabled={loading}>
            {loading && <Loader2 className="animate-spin" />}
            {loading ? "Saving…" : "Click to load"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs">Extra small</Button>
          <Button size="sm">Small</Button>
          <Button>Default</Button>
          <Button size="lg">Large</Button>
          <Button size="icon" aria-label="Search"><Search /></Button>
        </div>
      </Section>

      <Section id="forms" title="Form controls">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ds-name">Full name</Label>
            <Input id="ds-name" placeholder="e.g. Aarav Sharma" />
            <p className="text-xs text-muted-foreground">Helper text appears below the field.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ds-search">Search</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
              <Input id="ds-search" className="pl-8" placeholder="Search students" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ds-email">Email (validation)</Label>
            <Input id="ds-email" aria-invalid={!/^\S+@\S+\.\S+$/.test(email)} value={email} onChange={(e) => setEmail(e.target.value)} />
            <FormMessage>{/^\S+@\S+\.\S+$/.test(email) ? null : "Enter a valid email address."}</FormMessage>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ds-disabled">Disabled</Label>
            <Input id="ds-disabled" disabled defaultValue="Read-only value" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ds-dept">Department</Label>
            <Select>
              <SelectTrigger id="ds-dept" className="w-full"><SelectValue placeholder="Select department" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="cs">Computer Science</SelectItem>
                <SelectItem value="me">Mechanical</SelectItem>
                <SelectItem value="ec">Electronics</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ds-date">Admission date</Label>
            <DatePicker id="ds-date" value={date} onChange={setDate} className="w-full" />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="ds-notes">Notes</Label>
            <Textarea id="ds-notes" placeholder="Add remarks" />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="ds-check" defaultChecked />
            <Label htmlFor="ds-check">Send notifications</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="ds-switch" />
            <Label htmlFor="ds-switch">Active</Label>
          </div>
          <RadioGroup defaultValue="full" aria-label="Enrollment type" className="flex gap-4">
            <div className="flex items-center gap-2"><RadioGroupItem value="full" id="r1" /><Label htmlFor="r1">Full-time</Label></div>
            <div className="flex items-center gap-2"><RadioGroupItem value="part" id="r2" /><Label htmlFor="r2">Part-time</Label></div>
          </RadioGroup>
        </div>
      </Section>

      <Section id="navigation" title="Navigation">
        <p className="text-sm text-muted-foreground">
          The sidebar and breadcrumbs on this page are live. Below: tabs, dropdown menu and pagination.
        </p>
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="academics">Academics</TabsTrigger>
            <TabsTrigger value="attendance">Attendance</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="text-sm">Overview tab content.</TabsContent>
          <TabsContent value="academics" className="text-sm">Academics tab content.</TabsContent>
          <TabsContent value="attendance" className="text-sm">Attendance tab content.</TabsContent>
        </Tabs>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">Actions <ChevronDown /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>Student</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => toast("View profile selected")}>View profile</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toast("Edit selected")}>Edit</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Pagination className="justify-start">
          <PaginationContent>
            <PaginationItem><PaginationPrevious href="#navigation" /></PaginationItem>
            <PaginationItem><PaginationLink href="#navigation" isActive>1</PaginationLink></PaginationItem>
            <PaginationItem><PaginationLink href="#navigation">2</PaginationLink></PaginationItem>
            <PaginationItem><PaginationNext href="#navigation" /></PaginationItem>
          </PaginationContent>
        </Pagination>
      </Section>

      <Section id="profile" title="Student profile (example)" description="Composition of the production components as a detail page: header, overview panels, tabs, banner.">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-semibold">Aarav Sharma</h2>
              <StatusBadge status="success">Verified</StatusBadge>
            </div>
            <div className="flex items-center gap-2">
              <Tooltip>
                <TooltipTrigger asChild><Button variant="outline" size="icon" aria-label="Refresh profile"><RefreshCw /></Button></TooltipTrigger>
                <TooltipContent>Refresh profile</TooltipContent>
              </Tooltip>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="outline">Actions <ChevronDown /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem>Request verification</DropdownMenuItem>
                  <DropdownMenuItem>Export profile</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem>Suspend</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button>Edit profile</Button>
            </div>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Student overview</CardTitle></CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
                  <div><dt className="text-xs font-semibold text-muted-foreground">Student ID</dt><dd className="mt-0.5 flex items-center gap-1.5 font-mono text-xs">S360-0001 <Copy aria-hidden className="size-3.5 text-muted-foreground" /></dd></div>
                  <div><dt className="text-xs font-semibold text-muted-foreground">Status</dt><dd className="mt-0.5"><StatusBadge status="success">Active</StatusBadge></dd></div>
                  <div><dt className="text-xs font-semibold text-muted-foreground">Department</dt><dd className="mt-0.5">Computer Science</dd></div>
                  <div><dt className="text-xs font-semibold text-muted-foreground">Batch</dt><dd className="mt-0.5">2024</dd></div>
                </dl>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="grid-cols-[1fr_auto]"><CardTitle>Eligibility</CardTitle><CardAction><Button variant="outline" size="sm">Review</Button></CardAction></CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
                  <div><dt className="text-xs font-semibold text-muted-foreground">Attendance</dt><dd className="mt-0.5 tabular-nums">92%</dd></div>
                  <div><dt className="text-xs font-semibold text-muted-foreground">Placement</dt><dd className="mt-0.5"><StatusBadge status="pending">Pending</StatusBadge></dd></div>
                  <div><dt className="text-xs font-semibold text-muted-foreground">Conduct</dt><dd className="mt-0.5"><StatusBadge status="neutral">No records</StatusBadge></dd></div>
                  <div><dt className="text-xs font-semibold text-muted-foreground">Documents</dt><dd className="mt-0.5"><StatusBadge status="info">2 in review</StatusBadge></dd></div>
                </dl>
              </CardContent>
            </Card>
          </div>
          <Tabs defaultValue="academics">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="academics">Academics</TabsTrigger>
              <TabsTrigger value="attendance">Attendance</TabsTrigger>
              <TabsTrigger value="events">Events</TabsTrigger>
              <TabsTrigger value="audit">Audit</TabsTrigger>
            </TabsList>
            <TabsContent value="academics">
              {banner && (
                <Alert variant="info" className="pr-10">
                  <Info /><AlertTitle>Marks import</AlertTitle>
                  <AlertDescription>Semester 3 marks were imported on 12 Aug.</AlertDescription>
                  <button type="button" aria-label="Dismiss" onClick={() => setBanner(false)} className="absolute top-2.5 right-2.5 rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"><X className="size-4" /></button>
                </Alert>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </Section>

      <Section id="data" title="Data display" description="Sample data — illustrative only, not connected to the database.">
        <div className="rounded-lg border">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <div className="relative w-full max-w-xs">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Find students" placeholder="Find students" className="pl-8" />
            </div>
            <Select defaultValue="all">
              <SelectTrigger aria-label="Verification filter" className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="verified">Verified</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>
            <div className="ml-auto flex items-center gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="Refresh"><RefreshCw /></Button>
                </TooltipTrigger>
                <TooltipContent>Refresh</TooltipContent>
              </Tooltip>
              <Button size="sm">Add student</Button>
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8"><Checkbox aria-label="Select all" /></TableHead>
                <TableHead aria-sort="ascending">
                  <button type="button" className="inline-flex items-center gap-1 hover:text-foreground">Student ID <ArrowUpDown className="size-3" /></button>
                </TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Attendance</TableHead>
                <TableHead>Verification</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {STUDENTS.map((s, i) => (
                <TableRow key={s.id} data-state={i === 0 ? "selected" : undefined}>
                  <TableCell className="w-8"><Checkbox aria-label={`Select ${s.name}`} defaultChecked={i === 0} /></TableCell>
                  <TableCell className="font-mono text-xs">{s.id}</TableCell>
                  <TableCell>
                    <span className="underline decoration-muted-foreground/60 underline-offset-2">{s.name}</span>
                  </TableCell>
                  <TableCell>{s.batch}</TableCell>
                  <TableCell>{s.dept}</TableCell>
                  <TableCell className="w-40">
                    <div className="flex items-center gap-2">
                      <Progress value={s.attendance} aria-label={`Attendance ${s.attendance}%`} />
                      <span className="text-xs tabular-nums">{s.attendance}%</span>
                    </div>
                  </TableCell>
                  <TableCell><StatusBadge status={s.status}>{s.verification}</StatusBadge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
            <span>1 of {STUDENTS.length} selected</span>
            <Pagination className="mx-0 w-auto justify-end">
              <PaginationContent>
                <PaginationItem><PaginationPrevious href="#data" /></PaginationItem>
                <PaginationItem><PaginationLink href="#data" isActive>1</PaginationLink></PaginationItem>
                <PaginationItem><PaginationLink href="#data">2</PaginationLink></PaginationItem>
                <PaginationItem><PaginationNext href="#data" /></PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        </div>
        <div className="rounded-lg border">
          <div className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">Semantic status</div>
          <dl className="grid gap-px bg-border text-sm sm:grid-cols-3">
            {(
              [
                ["success", "Verified"],
                ["pending", "Pending verification"],
                ["warning", "At risk"],
                ["error", "Rejected"],
                ["neutral", "Suspended"],
                ["info", "In review"],
              ] as [Status, string][]
            ).map(([st, label]) => (
              <div key={st} className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                <span className="text-xs text-muted-foreground">{st}</span>
                <StatusBadge status={st}>{label}</StatusBadge>
              </div>
            ))}
          </dl>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <EmptyState icon={Inbox} title="No records yet" description="Records you add will appear here." action={<Button size="sm">Add record</Button>} />
          <div className="space-y-2 rounded-lg border p-4" aria-label="Loading skeleton">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </Section>

      <Section id="feedback" title="Feedback and overlays">
        <div className="grid gap-2 md:grid-cols-2">
          <Alert variant="info"><Info /><AlertTitle>Information</AlertTitle><AlertDescription>Marks import is scheduled for tonight.</AlertDescription></Alert>
          <Alert variant="success"><CheckCircle2 /><AlertTitle>Success</AlertTitle><AlertDescription>Profile verified.</AlertDescription></Alert>
          <Alert variant="warning"><TriangleAlert /><AlertTitle>Warning</AlertTitle><AlertDescription>Attendance is below the threshold.</AlertDescription></Alert>
          <Alert variant="destructive"><AlertCircle /><AlertTitle>Error</AlertTitle><AlertDescription>Upload failed. Try again.</AlertDescription></Alert>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tooltip>
            <TooltipTrigger asChild><Button variant="outline">Tooltip</Button></TooltipTrigger>
            <TooltipContent>Helpful hint</TooltipContent>
          </Tooltip>
          <Popover>
            <PopoverTrigger asChild><Button variant="outline">Popover</Button></PopoverTrigger>
            <PopoverContent className="text-sm">Popover content with supporting details.</PopoverContent>
          </Popover>
          <Dialog>
            <DialogTrigger asChild><Button variant="outline">Open dialog</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Edit profile</DialogTitle>
                <DialogDescription>Make changes to the student profile.</DialogDescription>
              </DialogHeader>
              <Input aria-label="Name" placeholder="Name" />
              <DialogFooter>
                <Button onClick={() => toast.success("Saved")}>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="destructive">Delete…</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this record?</AlertDialogTitle>
                <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => toast.error("Record deleted (demo)")}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Button variant="secondary" onClick={() => toast.success("Profile verified", { description: "S360-0001 is now verified." })}>Success toast</Button>
          <Button variant="secondary" onClick={() => toast.info("Import scheduled", { description: "Marks import runs tonight at 22:00." })}>Info toast</Button>
          <Button variant="secondary" onClick={() => toast.warning("Attendance below threshold", { description: "3 students need review." })}>Warning toast</Button>
          <Button variant="secondary" onClick={() => toast.error("Upload failed", { description: "File exceeds the 5 MB limit." })}>Error toast</Button>
        </div>
      </Section>

      <Section id="states" title="Interaction states" description="Tab through these to see the theme-aware focus ring.">
        <div className="flex flex-wrap items-center gap-2">
          <Button>Default</Button>
          <Button className="bg-primary/90">Hover (use pointer)</Button>
          <Button className="ring-2 ring-ring">Focus-visible</Button>
          <Button className="translate-y-px">Active</Button>
          <Button disabled>Disabled</Button>
          <Input aria-invalid className="w-48" defaultValue="Invalid" aria-label="Invalid example" />
        </div>
      </Section>
    </div>
  );
}
