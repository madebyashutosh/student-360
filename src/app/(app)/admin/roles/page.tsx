import { redirect } from "next/navigation";

// Roles moved into Access Control.
export default function RolesRedirect() {
  redirect("/admin/access?tab=roles");
}
