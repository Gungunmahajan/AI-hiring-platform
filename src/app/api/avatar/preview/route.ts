import { previewImage } from "@/lib/tavus";

// GET /api/avatar/preview → { image } the interviewer's face (a public Tavus image URL; no key is exposed).
export async function GET() {
  return Response.json({ image: await previewImage() }, { headers: { "cache-control": "public, max-age=600" } });
}
