import { requireModulePage } from "@/modules/access";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function StructureLayout({ children }: { children: React.ReactNode }) {
  await requireModulePage("institution-structure", "VIEW");
  return children;
}
