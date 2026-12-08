"use client";

import { Camera, MoreHorizontal, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { USER_ACTIONS, availableActions, useUserAction } from "@/components/admin/users/user-actions";
import { ProfilePhotoUploader } from "@/components/profile/photo-uploader";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiRequest } from "@/lib/api/client";
import {
  ACADEMIC_STATUSES,
  ACADEMIC_STATUS_LABELS,
  type AcademicStatus,
  type StudentFilterOptions,
} from "@/modules/students/shared";
import type { AccountStatus } from "@/modules/users/shared";
import { StudentFormSheet, type EditableStudent } from "./student-form-sheet";

export function StudentProfileActions({
  student,
  options,
  isSelf,
}: {
  student: EditableStudent & { accountStatus: AccountStatus; can: { edit: boolean; account: boolean; photo: boolean; manageContacts: boolean } };
  options: StudentFilterOptions;
  isSelf: boolean;
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [statusTo, setStatusTo] = useState<AcademicStatus | null>(null);
  const [pending, setPending] = useState(false);
  const { request, dialog } = useUserAction();

  const target = { id: student.id, name: student.name, email: student.email, status: student.accountStatus };
  const accountActions = student.can.account
    ? availableActions(target).filter((a) => !(isSelf && ["suspend", "deactivate", "revoke_sessions"].includes(a)))
    : [];

  async function applyStatus() {
    if (!statusTo) return;
    setPending(true);
    try {
      await apiRequest(`/api/v1/students/${student.id}/status`, "PATCH", { academicStatus: statusTo });
      toast.success("Academic status updated");
      setStatusTo(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the status");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {student.can.photo && (
        <Button variant="outline" size="sm" onClick={() => setPhotoOpen(true)}>
          <Camera /> Photo
        </Button>
      )}
      {student.can.edit && (
        <Button size="sm" onClick={() => setEditOpen(true)}>
          <Pencil /> Edit
        </Button>
      )}
      {(student.can.edit || accountActions.length > 0) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="size-8" aria-label="More actions">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>More actions</DropdownMenuLabel>
            {student.can.edit && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Change academic status</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {ACADEMIC_STATUSES.filter((a) => a !== student.academicStatus).map((a) => (
                    <DropdownMenuItem key={a} onSelect={() => setStatusTo(a)}>{ACADEMIC_STATUS_LABELS[a]}</DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {accountActions.length > 0 && student.can.edit && <DropdownMenuSeparator />}
            {accountActions.map((a) => (
              <DropdownMenuItem key={a} variant={USER_ACTIONS[a].destructive ? "destructive" : "default"} onSelect={() => request(target, a)}>
                {USER_ACTIONS[a].label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <Dialog open={photoOpen} onOpenChange={setPhotoOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Profile photo</DialogTitle>
            <DialogDescription>Upload, replace or remove the photograph for {student.name}.</DialogDescription>
          </DialogHeader>
          <ProfilePhotoUploader userId={student.id} name={student.name} image={student.image} />
        </DialogContent>
      </Dialog>

      {student.can.edit && <StudentFormSheet key={String(editOpen)} open={editOpen} onOpenChange={setEditOpen} options={options} student={student} />}
      {dialog}
      <ConfirmDialog
        open={!!statusTo}
        onOpenChange={(v) => !v && setStatusTo(null)}
        title="Change academic status?"
        description={
          statusTo
            ? `${student.name} will change from ${ACADEMIC_STATUS_LABELS[student.academicStatus]} to ${ACADEMIC_STATUS_LABELS[statusTo]}. Login access and all academic records are unaffected.`
            : ""
        }
        confirmLabel="Change status"
        pending={pending}
        onConfirm={applyStatus}
      />
    </div>
  );
}
