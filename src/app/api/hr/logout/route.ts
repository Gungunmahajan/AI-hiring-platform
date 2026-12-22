import { cookies } from "next/headers";
import { ADMIN_COOKIE } from "@/lib/adminAuth";
import { HR_COOKIE } from "@/lib/hrAuth";
import { json } from "@/lib/interviewServer";

export async function POST() {
  const jar = await cookies();
  jar.delete(HR_COOKIE);
  jar.delete(ADMIN_COOKIE);
  return json({ ok: true });
}
