import type { Metadata } from "next";
import { Suspense } from "react";
import { SurveyClient } from "./SurveyClient";

export const metadata: Metadata = { title: "Survey form — AI Recruit", robots: { index: false } };

export default function SurveyPage({ params }: PageProps<"/interview/survey/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <Survey params={params} />
    </Suspense>
  );
}

async function Survey({ params }: { params: PageProps<"/interview/survey/[id]">["params"] }) {
  const { id } = await params;
  return <SurveyClient id={id} />;
}
