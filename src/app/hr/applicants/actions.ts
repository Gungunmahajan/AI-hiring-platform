"use server";
// HR actions from the applicants dashboard: shortlist a resume in the review band, invite to the HR round,
// and the final Select / Reject. Saved in the interview service DB (applications table).
import { revalidatePath } from "next/cache";
import { hrScope } from "@/lib/hrAuth";
import { serviceFetch } from "@/lib/interviewService";
import { inviteToHrRound } from "@/lib/interviewServer";

async function allowed() {
  return Boolean(await hrScope());
}

export async function hrAction(form: FormData) {
  if (!(await allowed())) return;
  const id = String(form.get("id") ?? "");
  const action = String(form.get("action") ?? "");
  if (!/^[0-9a-f]{32}$/.test(id)) return;
  try {
    if (action === "shortlist") await serviceFetch("POST", `/api/applications/${id}/shortlist`, {});
    else if (action === "invite") await inviteToHrRound(id);
    else if (action === "selected" || action === "rejected") await serviceFetch("POST", `/api/applications/${id}/decision`, { decision: action });
  } catch (e) {
    console.error("[hr] action failed", e);
  }
  revalidatePath("/hr/applicants");
}
