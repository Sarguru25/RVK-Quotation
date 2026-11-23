import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/rbac/auth";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { generateQuotationItemsTemplate } from "@/lib/excel/quotationTemplate";

export async function GET(req) {
  try {
    // 1. Authorization check
    try {
      await requirePermission(PERMISSIONS.QUOTATION.CREATE);
    } catch {
      await requirePermission(PERMISSIONS.QUOTATION.VIEW);
    }

    // 2. Generate Excel template
    const { buffer, filename } = await generateQuotationItemsTemplate();

    // 3. Return file download response
    return new Response(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Pragma": "no-cache"
      }
    });
  } catch (error) {
    if (error.message?.includes("Forbidden") || error.message?.includes("Unauthorized")) {
      return NextResponse.json({ success: false, error: error.message }, { status: 403 });
    }
    console.error("[API] GET Excel Template Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to generate Excel template." },
      { status: 500 }
    );
  }
}

