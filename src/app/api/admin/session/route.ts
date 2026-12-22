import { connection } from "next/server";
import { adminConfigured, requireAdmin } from "@/lib/adminAuth";
import { json } from "@/lib/interviewServer";

// GET /api/admin/session → { configured, signedIn }
export async function GET() {
  await connection();
  return json({ configured: adminConfigured(), signedIn: (await requireAdmin()) === null, secured: adminConfigured() });
}
