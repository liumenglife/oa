import { NextResponse, type NextRequest } from "next/server";
import { authenticateExternalApiRequest } from "@/lib/integrations/auth";
import { getExternalWorkflowStatus } from "@/lib/integrations/workflows";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  const serviceClient = createSupabaseServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json(
      { ok: false, error: "服务端未配置 SUPABASE_SERVICE_ROLE_KEY，无法启用开放接口" },
      { status: 503 },
    );
  }

  const auth = await authenticateExternalApiRequest(serviceClient, request.headers);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  const result = await getExternalWorkflowStatus(serviceClient, auth.client, id);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, data: result.data }, { status: 200 });
}
