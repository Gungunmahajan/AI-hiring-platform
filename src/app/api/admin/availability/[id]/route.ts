import { adminProxy } from "@/lib/adminProxy";

const path = (id: string) => `/api/admin/availability/${encodeURIComponent(id)}`;

export async function PUT(request: Request, ctx: RouteContext<"/api/admin/availability/[id]">) {
  return adminProxy(request, "PUT", path((await ctx.params).id), { withJob: true });
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/availability/[id]">) {
  return adminProxy(request, "DELETE", path((await ctx.params).id));
}
