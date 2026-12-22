import { cookies } from "next/headers";
import { ADMIN_COOKIE } from "@/lib/adminAuth";
import { json } from "@/lib/interviewServer";

export async function POST() {
  (await cookies()).delete(ADMIN_COOKIE);
  return json({ ok: true });
}
