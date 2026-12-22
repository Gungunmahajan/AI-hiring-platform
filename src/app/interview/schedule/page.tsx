import { redirect } from "next/navigation";
import { Suspense } from "react";

// The old Calendly embed was replaced by our own scheduling page (real availability, backend booking, email).
// Old links (/interview/schedule?jobId=…&name=…&email=…) keep working: they forward to /interview/book.
export default function SchedulePage(props: PageProps<"/interview/schedule">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <Forward searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Forward({ searchParams }: { searchParams: PageProps<"/interview/schedule">["searchParams"] }): Promise<null> {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const k of ["jobId", "name", "email"]) {
    const v = sp[k];
    if (typeof v === "string") q.set(k, v);
  }
  redirect(`/interview/book${q.size ? `?${q}` : ""}`);
  return null;
}
