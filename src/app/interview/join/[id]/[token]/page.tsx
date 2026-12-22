import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinClient } from "./JoinClient";

// The link contains a secret token: keep it out of search engines and out of Referer headers.
export const metadata: Metadata = { title: "Join your AI interview", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function JoinPage({ params }: PageProps<"/interview/join/[id]/[token]">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <Join params={params} />
    </Suspense>
  );
}

async function Join({ params }: { params: PageProps<"/interview/join/[id]/[token]">["params"] }) {
  const { id, token } = await params;
  return <JoinClient id={id} token={token} />;
}
