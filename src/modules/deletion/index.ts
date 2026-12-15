import type { DeletionPreview, DeletionResourceType } from "@/lib/deletion";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { previewPlanDeletion, previewSessionRemoval } from "@/modules/academic-operations";
import { STRUCTURE_DELETION_TYPE, STRUCTURE_KINDS, previewStructureDeletion } from "@/modules/institution";
import { previewDraftDeletion, previewSubjectDeletion } from "@/modules/subjects";

/**
 * One entry point for the deletion-impact preview. Each resource type is authorized and counted by the module
 * that owns it (the same code path its delete uses), so the preview cannot drift from the actual deletion.
 */
export async function previewDeletion(actor: Actor, type: DeletionResourceType, id: string, parentId?: string): Promise<DeletionPreview> {
  const kind = STRUCTURE_KINDS.find((k) => STRUCTURE_DELETION_TYPE[k] === type);
  if (kind) return previewStructureDeletion(actor, kind, id);
  switch (type) {
    case "subject":
      return previewSubjectDeletion(actor, id);
    case "lecture_plan_version":
      return previewDraftDeletion(actor, id);
    case "lecture_plan":
      return previewPlanDeletion(actor, id);
    case "planned_session":
      if (!parentId) throw AppError.validation("parentId (the plan id) is required for a planned session");
      return previewSessionRemoval(actor, parentId, id);
    default:
      throw AppError.validation("Unsupported resource type");
  }
}
