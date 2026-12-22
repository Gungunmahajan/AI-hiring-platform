import { connection } from "next/server";

// GET /api/ping → tiny response used to measure round-trip time and detect reconnection.
export async function GET() {
  await connection(); // never prerender/cache: each ping must hit the server
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
