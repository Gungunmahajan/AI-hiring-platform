import type { Metadata } from "next";
import { Suspense } from "react";
import { LiveViewer } from "./LiveViewer";

export const metadata: Metadata = { title: "Live interview — HR" };

export default function LivePage({ params }: PageProps<"/hr/interviews/[id]/live">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0b1526]" />}>
      <Live params={params} />
    </Suspense>
  );
}

async function Live({ params }: { params: PageProps<"/hr/interviews/[id]/live">["params"] }) {
  const { id } = await params;
  return <LiveViewer id={id} />;
}
