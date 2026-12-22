import { connection } from "next/server";
import { hrScope } from "@/lib/hrAuth";
import { serviceFetch } from "@/lib/interviewService";
import { json } from "@/lib/interviewServer";

// GET /api/hr/me → who is signed in (for the HR header)
export async function GET() {
  await connection();
  const s = await hrScope();
  if (!s) return json({ signedIn: false });
  if (s.admin) return json({ signedIn: true, admin: true, name: "Platform admin", company: "All companies" });
  const r = await serviceFetch<{ name: string; company: { name: string } }>("GET", `/api/hr/accounts/${s.userId}`).catch(() => null);
  return json({ signedIn: true, admin: false, name: r?.ok ? r.data.name : "HR", company: r?.ok ? r.data.company.name : "" });
}
