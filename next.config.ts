import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  distDir: process.env.NEXT_DIST_DIR || ".next", // a test build can use its own folder (NEXT_DIST_DIR=.next-build) without touching the running dev server
  devIndicators: false, // hides the round "N" Next.js badge at the bottom-left in dev
  cacheComponents: true,
  partialPrefetching: true,
  // Only the scheduling page is exposed for now ("/" opens a demo application). The job pages still exist in the
  // code and come back when the job form is wired in: remove these redirects then.
  async redirects() {
    return [
      { source: "/jobs", destination: "/", permanent: false },
      { source: "/jobs/:id/apply", destination: "/", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
