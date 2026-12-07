import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/rbac/auth";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { getItems as getItemsFromDB } from "@/lib/db-queries/getItems";

export async function GET(req) {
  try {
    await requirePermission(PERMISSIONS.PRODUCT.VIEW);
    
    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get('page')) || 1;
    const limit = parseInt(searchParams.get('limit')) || 20;
    const search = searchParams.get('search') || '';
    const status = searchParams.get('status') || undefined;
    const excludeInactive = searchParams.get('excludeInactive') === 'true';
    
    const result = await getItemsFromDB({ page, limit, search, status, excludeInactive });
    return NextResponse.json(result);
  } catch (error) {
    if (error.message?.includes("Forbidden") || error.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ data: [], pagination: { total: 0 } }, { status: 500 });
  }
}