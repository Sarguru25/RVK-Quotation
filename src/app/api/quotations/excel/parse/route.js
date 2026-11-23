import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/rbac/auth";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { parseAndValidateQuotationExcel } from "@/lib/excel/quotationParser";

export const maxDuration = 60; // Allow sufficient time for large workbooks

export async function POST(req) {
  try {
    // 1. Authorization check
    try {
      await requirePermission(PERMISSIONS.QUOTATION.CREATE);
    } catch {
      await requirePermission(PERMISSIONS.QUOTATION.EDIT);
    }

    // 2. Read multipart form data
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { success: false, error: "Please upload an Excel (.xlsx) file." },
        { status: 400 }
      );
    }

    // Validate file extension
    const fileName = file.name || "";
    if (!fileName.toLowerCase().endsWith(".xlsx")) {
      return NextResponse.json(
        { success: false, error: "Unsupported file format. Please upload an Excel .xlsx workbook." },
        { status: 400 }
      );
    }

    // Validate file size (10 MB maximum limit)
    const MAX_SIZE = 10 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { success: false, error: "File exceeds the 10MB limit. Please upload a smaller workbook." },
        { status: 400 }
      );
    }

    // Convert file to Buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (!buffer || buffer.length === 0) {
      return NextResponse.json(
        { success: false, error: "The uploaded file is empty. Please select a valid Excel file." },
        { status: 400 }
      );
    }

    // 3. Parse and validate rows
    const result = await parseAndValidateQuotationExcel(buffer);

    if (result.summary.totalRows === 0) {
      return NextResponse.json({
        success: false,
        error: "No item rows detected in the Excel file. Please enter at least one item and re-upload.",
        summary: result.summary,
        rows: []
      }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      summary: result.summary,
      rows: result.rows
    });
  } catch (error) {
    if (error.message?.includes("Forbidden") || error.message?.includes("Unauthorized")) {
      return NextResponse.json({ success: false, error: error.message }, { status: 403 });
    }
    console.error("[API] POST Excel Parse Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to parse and validate Excel file." },
      { status: 500 }
    );
  }
}

