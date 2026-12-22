import { connection } from "next/server";
import { adminProxy } from "@/lib/adminProxy";

export async function GET(request: Request) {
  await connection();
  return adminProxy(request, "GET", "/api/admin/availability");
}

export async function POST(request: Request) {
  return adminProxy(request, "POST", "/api/admin/availability", { withJob: true });
}
