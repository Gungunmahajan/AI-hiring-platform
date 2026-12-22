import type { Metadata } from "next";
import { DM_Sans, Inter_Tight, Instrument_Serif, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { Tracker } from "@/components/Tracker";

const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"] });
const dmSans = DM_Sans({ variable: "--font-dm", subsets: ["latin"] });
const instrument = Instrument_Serif({ variable: "--font-instrument", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "AI Recruit — Smarter hiring",
  description:
    "AI Recruit screens resumes against the real role, runs adaptive AI interviews and explains every score with evidence — from job post to final hire.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${dmSans.variable} ${interTight.variable} ${instrument.variable} ${mono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        <Suspense fallback={null}><Tracker /></Suspense>
      </body>
    </html>
  );
}
