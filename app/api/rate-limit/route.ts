import { NextResponse } from "next/server";
import { getReelQuotaSnapshot, getUserReelQuotaWithAdmin } from "@/lib/reelQuota";
import { getServiceRoleClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getClientIp } from "@/lib/client-ip";

export async function GET(req: Request) {
  // Same trusted client IP as /api/generate, so the displayed quota matches enforcement.
  const ip = getClientIp(req);

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const admin = getServiceRoleClient();
    if (admin) {
      const snapshot = await getUserReelQuotaWithAdmin(admin, user.id);
      return NextResponse.json(snapshot);
    }
  }

  const snapshot = await getReelQuotaSnapshot(ip, user?.id ?? null, supabase);
  return NextResponse.json(snapshot);
}
