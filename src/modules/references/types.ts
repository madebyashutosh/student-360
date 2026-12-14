/** Platform-wide References model: contextual relationships of one entity, rendered by `EntityReferences`. */

export type ReferenceTone = "success" | "pending" | "warning" | "error" | "info" | "neutral";

export interface ReferenceItem {
  id: string;
  label: string;
  sublabel?: string;
  /** Detail page. Omitted when the target is unavailable or the viewer may not open it. */
  href?: string;
  badge?: { tone: ReferenceTone; text: string };
  /** The related record is archived, inactive or deleted: shown, but never linked as if current. */
  unavailable?: boolean;
}

export interface ReferenceGroup {
  key: string;
  label: string;
  description?: string;
  /** Total related records, which can exceed the number of listed items. */
  count: number;
  items: ReferenceItem[];
  /** Page listing every related record, when one exists and the viewer may open it. */
  viewAllHref?: string;
  emptyText: string;
}

export interface EntityReferenceSet {
  entity: { type: string; label: string; href?: string };
  groups: ReferenceGroup[];
}

export const REFERENCE_ENTITY_TYPES = ["user", "student", "subject", "lecture-plan-version", "structure", "role", "module", "permission"] as const;
export type ReferenceEntityType = (typeof REFERENCE_ENTITY_TYPES)[number];

export const REFERENCE_LIST_LIMIT = 25;
