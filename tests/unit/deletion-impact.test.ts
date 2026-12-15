import { describe, expect, it } from "vitest";
import {
  assertDeletionConfirmed,
  buildDeletionPreview,
  cascadeAuditChanges,
  type DeletionTarget,
} from "@/lib/deletion";

const target = (cascade: DeletionTarget["cascade"], blockers: DeletionTarget["blockers"] = []): DeletionTarget => ({ type: "subject", id: "s1", name: "CS101", cascade, blockers });
const outcome = (fn: () => void) => {
  try {
    fn();
    return null;
  } catch (e) {
    return e as { status: number; details?: { reason?: string; preview?: { totalAffectedRecords: number } } };
  }
};

describe("deletion impact preview", () => {
  it("reports no confirmation for a record without dependants and hides empty categories", () => {
    const p = buildDeletionPreview(target([{ resourceType: "topic", label: "Topics", ids: [] }]));
    expect(p.impact).toEqual([]);
    expect(p.totalAffectedRecords).toBe(0);
    expect(p.requiresAcknowledgement).toBe(false);
  });

  it("counts several resource types and their total", () => {
    const p = buildDeletionPreview(target([
      { resourceType: "offering", label: "Offerings", ids: ["a", "b"] },
      { resourceType: "topic", label: "Topics", ids: ["t1", "t2", "t3"] },
    ]));
    expect(p.impact.map((r) => [r.resourceType, r.count])).toEqual([["offering", 2], ["topic", 3]]);
    expect(p.totalAffectedRecords).toBe(5);
    expect(p.requiresAcknowledgement).toBe(true);
  });

  it("does not double-count a record reached through two relationship paths", () => {
    const p = buildDeletionPreview(target([
      { resourceType: "entry", label: "Entries", ids: ["e1", "e2"] },
      { resourceType: "entry", label: "Entries", ids: ["e2", "e3"] },
    ]));
    expect(p.impact).toEqual([{ resourceType: "entry", label: "Entries", count: 3 }]);
    expect(p.totalAffectedRecords).toBe(3);
  });

  it("keeps restrictive dependencies out of the cascade impact", () => {
    const p = buildDeletionPreview(target([], [{ label: "Results", count: 4 }, { label: "Lectures", count: 0 }]));
    expect(p.blockers).toEqual([{ label: "Results", count: 4 }]);
    expect(p.impact).toEqual([]);
    expect(p.totalAffectedRecords).toBe(0);
  });

  it("changes the token when any affected record changes, even if the count does not", () => {
    const a = buildDeletionPreview(target([{ resourceType: "topic", label: "Topics", ids: ["t1", "t2"] }])).impactToken;
    const same = buildDeletionPreview(target([{ resourceType: "topic", label: "Topics", ids: ["t2", "t1"] }])).impactToken;
    const swapped = buildDeletionPreview(target([{ resourceType: "topic", label: "Topics", ids: ["t1", "t3"] }])).impactToken;
    expect(same).toBe(a);
    expect(swapped).not.toBe(a);
  });

  it("audits types and counts only", () => {
    const changes = cascadeAuditChanges(target([{ resourceType: "topic", label: "Topics", ids: ["secret-id-1", "secret-id-2"] }]));
    expect(changes).toEqual({ cascade: { topic: 2 }, totalAffectedRecords: 2 });
  });
});

describe("deletion confirmation", () => {
  const withDependants = target([{ resourceType: "topic", label: "Topics", ids: ["t1", "t2"] }]);
  const token = buildDeletionPreview(withDependants).impactToken;
  const good = { acknowledged: true as const, confirmation: "DELETE" as const, impactToken: token };

  it("needs no confirmation without dependants", () => {
    expect(outcome(() => assertDeletionConfirmed(target([]), undefined))).toBeNull();
  });

  it("refuses a missing confirmation and returns the current impact", () => {
    const err = outcome(() => assertDeletionConfirmed(withDependants, undefined));
    expect(err).toMatchObject({ status: 409, details: { reason: "CONFIRMATION_REQUIRED", preview: { totalAffectedRecords: 2 } } });
  });

  it("rejects an unacknowledged or wrongly typed confirmation", () => {
    for (const bad of [{ ...good, acknowledged: false }, { ...good, confirmation: "delete" }, { ...good, confirmation: " DELETE" }, { ...good, confirmation: "DELETE " }, { ...good, confirmation: "DEL" }, { ...good, confirmation: "" }]) {
      expect(outcome(() => assertDeletionConfirmed(withDependants, bad as never))).toMatchObject({ status: 400 });
    }
  });

  it("accepts the exact confirmation for the current impact", () => {
    expect(outcome(() => assertDeletionConfirmed(withDependants, good))).toBeNull();
  });

  it("refuses a confirmation made for an earlier impact and returns the new one", () => {
    const grown = target([{ resourceType: "topic", label: "Topics", ids: ["t1", "t2", "t3"] }]);
    const err = outcome(() => assertDeletionConfirmed(grown, good));
    expect(err).toMatchObject({ status: 409, details: { reason: "IMPACT_CHANGED", preview: { totalAffectedRecords: 3 } } });
  });
});
