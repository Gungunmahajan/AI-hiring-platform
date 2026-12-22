import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getInterview } from "@/lib/interviewStore";
import { getPosition } from "@/lib/positions";
import { roundSetup } from "@/lib/survey";
import { RoomClient } from "./RoomClient";

export const metadata: Metadata = { title: "AI interview room — AI Recruit", robots: { index: false } };

export default function RoomPage({ params }: PageProps<"/interview/room/[id]">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0f0d14]" />}>
      <Room params={params} />
    </Suspense>
  );
}

async function Room({ params }: { params: PageProps<"/interview/room/[id]">["params"] }) {
  const { id } = await params;
  // A round HR set up as a survey form opens the written form, not the video room.
  const iv = await getInterview(id).catch(() => null);
  if (iv && !iv.mode && iv.status !== "completed") {
    const form = iv.survey || roundSetup((await getPosition(iv.jobId).catch(() => null))?.config, iv.round).mode === "form";
    if (form) redirect(`/interview/survey/${id}`);
  }
  return <RoomClient id={id} />;
}
