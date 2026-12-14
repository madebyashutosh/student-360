import { redirect } from "next/navigation";

// Modules & Permissions moved into Access Control.
export default function ModulesRedirect() {
  redirect("/admin/access?tab=permissions");
}
