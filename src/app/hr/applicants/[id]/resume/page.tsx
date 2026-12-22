import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BRAND } from "@/components/Logo";
import { loadApplicants } from "@/lib/hrData";
import { HrNav } from "../../../HrNav";

export const metadata: Metadata = { title: `Resume — ${BRAND}` };

export default function ResumePage({ params }: PageProps<"/hr/applicants/[id]/resume">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#f6f7fb]" />}>
      <Resume params={params} />
    </Suspense>
  );
}

async function Resume({ params }: { params: PageProps<"/hr/applicants/[id]/resume">["params"] }) {
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f]{32}$/.test(id)) notFound();
  const all = await loadApplicants();
  const a = all.ok ? all.rows.find((x) => x.id === id) : undefined;
  if (!a || !a.hasResume) notFound();
  const file = `/api/admin/applications/${id}/resume`;
  const isPdf = (a.resumeFile ?? "").toLowerCase().endsWith(".pdf");
  let text = "";
  if (!isPdf) {
    const base = process.env.INTERVIEW_SERVICE_URL?.replace(/\/$/, "");
    const key = process.env.INTERVIEW_SERVICE_KEY;
    const r = base && key ? await fetch(`${base}/api/applications/${id}/resume?as_text=true`, { headers: { "X-Internal-Key": key }, cache: "no-store" }).catch(() => null) : null;
    text = r?.ok ? await r.text() : "";
  }
  return (
    <div className="flex min-h-dvh flex-col bg-[#f6f7fb]">
      <HrNav active="/hr/applicants" />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 py-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href="/hr/applicants" className="text-sm font-medium text-brand-700 hover:underline">← Back to applicants</Link>
            <h1 className="mt-1 text-2xl font-bold">{a.name}</h1>
            <p className="text-sm text-ink/55">{a.jobTitle} · {a.resumeFile}</p>
          </div>
          <a href={`${file}?download=1`} className="rounded-full bg-ink px-5 py-2 text-sm font-semibold text-white hover:bg-ink/85">Download</a>
        </div>
        {isPdf ? (
          <iframe src={file} title={`${a.name} resume`} className="h-[calc(100dvh-12rem)] min-h-[600px] w-full rounded-2xl border border-ink/10 bg-white" />
        ) : (
          <article className="whitespace-pre-wrap rounded-2xl border border-ink/10 bg-white p-8 text-[15px] leading-relaxed shadow-sm">{text || "No readable text in this resume."}</article>
        )}
      </main>
    </div>
  );
}
