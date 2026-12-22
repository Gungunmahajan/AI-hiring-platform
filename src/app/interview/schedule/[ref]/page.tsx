import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadApplication } from "@/lib/application";
import { ScheduleClient } from "./ScheduleClient";
import { Header } from "./Header";

export const metadata: Metadata = {
  title: "Schedule Your Interview",
  description: "Choose a convenient date and time for your AI interview.",
  robots: { index: false }, // a personal link
};

// /interview/schedule/<signed application reference>. The candidate, job and screening result are read from the
// stored application; nothing about them is taken from the URL.
export default function SchedulePage(props: PageProps<"/interview/schedule/[ref]">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f7f5ff]" />}>
      <Content params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ params, searchParams }: { params: PageProps<"/interview/schedule/[ref]">["params"]; searchParams: PageProps<"/interview/schedule/[ref]">["searchParams"] }) {
  await connection();
  const { ref } = await params;
  const { change } = await searchParams;
  const r = await loadApplication(ref);
  if (!r.ok) {
    return (
      <div className="min-h-screen bg-[#f7f5ff]">
        <Header />
        <main className="mx-auto max-w-md px-4 py-24 text-center">
          <h1 className="text-xl font-bold text-ink">We can&apos;t open this page</h1>
          <p className="mt-2 text-sm text-ink/60">{r.error}</p>
        </main>
      </div>
    );
  }
  return <ScheduleClient reference={ref} view={r.view} startChanging={change === "1"} />;
}
