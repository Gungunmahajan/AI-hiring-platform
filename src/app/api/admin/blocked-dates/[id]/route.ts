import { adminProxy } from "@/lib/adminProxy";

export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/blocked-dates/[id]">) {
  return adminProxy(request, "DELETE", `/api/admin/blocked-dates/${encodeURIComponent((await ctx.params).id)}`);
}
