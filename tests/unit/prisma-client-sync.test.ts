import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";

// Regression: a Prisma client generated before the governance migration lacks `source`, so the placements
// verification overview failed with "Unknown field `source` for select statement on model `PlacementRecord`".
// Fields that verification and governance select must exist in the generated client, not only in the schema files.
describe("generated Prisma client matches the schema", () => {
  const schemaFields = (file: string, model: string) => {
    const body = new RegExp(`model ${model} \\{([\\s\\S]*?)\\n\\}`).exec(readFileSync(`prisma/models/${file}`, "utf8"))?.[1] ?? "";
    return body.split("\n").map((l) => l.trim().split(/\s+/)[0]).filter((n) => /^[a-z]\w*$/.test(n));
  };

  it("exposes `source` on the models the verification queries select it from", () => {
    expect(Object.keys(Prisma.PlacementRecordScalarFieldEnum)).toContain("source");
    expect(Object.keys(Prisma.StudentProfileScalarFieldEnum)).toContain("source");
  });

  it("exposes every scalar PlacementRecord field declared in the schema", () => {
    const generated = Object.keys(Prisma.PlacementRecordScalarFieldEnum);
    const relations = ["student", "documents", "events"];
    for (const field of schemaFields("placements.prisma", "PlacementRecord").filter((f) => !relations.includes(f))) expect(generated).toContain(field);
  });
});
