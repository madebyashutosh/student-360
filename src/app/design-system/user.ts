import { getSession } from "@/lib/auth/session";

/** The preview page is public; show the account menu only when a session exists. */
export async function getOptionalUser() {
  const session = await getSession();
  return session ? { name: session.user.name, email: session.user.email } : null;
}
