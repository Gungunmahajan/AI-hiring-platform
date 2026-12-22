import type { Metadata } from "next";
import { Suspense } from "react";
import { getJob, jobs } from "@/lib/jobs";
import { getPosition } from "@/lib/positions";
import { BookingClient, type BookingJob } from "./BookingClient";

export const metadata: Metadata = {
  title: "Schedule Your AI Interview",
  description: "Choose a convenient date and time for your AI-powered interview.",
};

// Standalone scheduling page (no site navbar/footer): /interview/book?jobId=<job>&name=<name>&email=<email>
export default function BookPage(props: PageProps<"/interview/book">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <Booking searchParams={props.searchParams} />
    </Suspense>
  );
}

const pick = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function Booking({ searchParams }: { searchParams: PageProps<"/interview/book">["searchParams"] }) {
  const sp = await searchParams;
  const toBookingJob = (j: NonNullable<ReturnType<typeof getJob>>): BookingJob => ({
    id: j.id,
    title: j.title,
    summary: j.summary,
    skills: j.requiredSkills,
    team: j.team,
  });
  const id = pick(sp.jobId);
  const job = getJob(id);
  // a role HR made on /hr/positions is not in the built-in list: read it from the interview service (open roles only)
  const pos = !job && id ? await getPosition(id) : null;
  const hrJob: BookingJob | null = pos && pos.status === "open" ? { id: pos.id, title: pos.title, summary: pos.summary, skills: pos.requiredSkills, team: pos.team } : null;

  return (
    <BookingClient
      job={job ? toBookingJob(job) : hrJob}
      jobs={[...jobs.map(toBookingJob), ...(hrJob ? [hrJob] : [])]}
      name={pick(sp.name).slice(0, 80)}
      email={pick(sp.email).slice(0, 120)}
      company={process.env.NEXT_PUBLIC_COMPANY_NAME ?? ""}
    />
  );
}
