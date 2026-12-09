"use client";

import { Loader2, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/api/client";
import { ROOM_KINDS, ROOM_KIND_LABELS, type RoomKindValue, type RoomView } from "@/modules/academic-operations/shared";
import { Section, apiMessage } from "./ops-ui";

const NONE = "__none__";

export function RoomsPanel({ rooms, departments, canManage }: { rooms: RoomView[]; departments: { id: string; name: string }[]; canManage: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<RoomView | "new" | null>(null);
  const [draft, setDraft] = useState({ code: "", name: "", kind: "CLASSROOM" as RoomKindValue, departmentId: NONE, isActive: true });
  const [busy, setBusy] = useState(false);

  function open(room: RoomView | "new") {
    setEditing(room);
    setDraft(room === "new" ? { code: "", name: "", kind: "CLASSROOM", departmentId: NONE, isActive: true } : { code: room.code, name: room.name, kind: room.kind, departmentId: room.departmentId ?? NONE, isActive: room.isActive });
  }

  async function save() {
    setBusy(true);
    try {
      const body = { code: draft.code, name: draft.name, kind: draft.kind, departmentId: draft.departmentId === NONE ? null : draft.departmentId, isActive: draft.isActive };
      if (editing === "new") await apiRequest("/api/v1/academic-operations/rooms", "POST", body);
      else if (editing) await apiRequest(`/api/v1/academic-operations/rooms/${editing.id}`, "PUT", body);
      toast.success("Room saved");
      setEditing(null);
      router.refresh();
    } catch (err) {
      toast.error(apiMessage(err, "The room could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Rooms and labs" actions={canManage && <Button size="sm" variant="outline" onClick={() => open("new")}><Plus /> Add room</Button>}>
      {rooms.length === 0 ? (
        <div className="p-4"><EmptyState icon={Plus} title="No rooms yet" description="Rooms are optional. Add classrooms and labs so the timetable can avoid double-booking them." /></div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead className="w-16 text-right">Edit</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rooms.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.code}</TableCell>
                  <TableCell>{r.name}</TableCell>
                  <TableCell>{ROOM_KIND_LABELS[r.kind]}</TableCell>
                  <TableCell>{departments.find((d) => d.id === r.departmentId)?.name ?? "Shared"}</TableCell>
                  <TableCell>{r.isActive ? <StatusBadge status="success">Active</StatusBadge> : <StatusBadge status="neutral">Inactive</StatusBadge>}</TableCell>
                  {canManage && <TableCell className="text-right"><Button variant="ghost" size="icon-xs" aria-label={`Edit ${r.code}`} onClick={() => open(r)}><Pencil /></Button></TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={!!editing} onOpenChange={(v) => !busy && !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Add room" : "Edit room"}</DialogTitle>
            <DialogDescription>Classrooms host Theory; laboratories host Practical sessions.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="rm-code">Code</Label><Input id="rm-code" value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} className="font-mono" /></div>
            <div className="space-y-1.5"><Label htmlFor="rm-name">Name</Label><Input id="rm-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-kind">Kind</Label>
              <Select value={draft.kind} onValueChange={(v) => setDraft({ ...draft, kind: v === "LAB" ? "LAB" : "CLASSROOM" })}>
                <SelectTrigger id="rm-kind" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{ROOM_KINDS.map((k) => <SelectItem key={k} value={k}>{ROOM_KIND_LABELS[k]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-dept">Department</Label>
              <Select value={draft.departmentId} onValueChange={(v) => setDraft({ ...draft, departmentId: v })}>
                <SelectTrigger id="rm-dept" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Shared</SelectItem>
                  {departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2 sm:col-span-2">
              <Switch id="rm-active" checked={draft.isActive} onCheckedChange={(v) => setDraft({ ...draft, isActive: v })} />
              <Label htmlFor="rm-active">Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy || !draft.code.trim() || draft.name.trim().length < 2}>{busy && <Loader2 className="animate-spin" />} Save room</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
