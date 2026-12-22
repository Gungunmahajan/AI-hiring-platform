import { adminProxy } from "@/lib/adminProxy";

// Holiday that applies to every role
export async function POST(request: Request) {
  return adminProxy(request, "POST", "/api/admin/blocked-dates");
}
