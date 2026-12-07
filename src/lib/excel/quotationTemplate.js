import ExcelJS from "exceljs";
import dbConnect from "../db.js";
import Item from "../../models/Item.js";
import Tax from "../../models/Tax.js";

/**
 * Generates an Excel workbook template for bulk quotation item import.
 * - Worksheet 1: "Quotation Items" with dropdown validations, formulas, formatting, freeze pane
 * - Worksheet 2: "Item Reference" (hidden) with all available Zoho Books items and taxes
 */
export async function generateQuotationItemsTemplate() {
  await dbConnect();

  // Fetch all active items from DB, sorted alphabetically by name
  const items = await Item.find({
    status: { $not: /^inactive$/i },
    "rawZohoData.status": { $not: /^inactive$/i },
  })
    .sort({ name: 1 })
    .lean();

  // Fetch all active taxes
  const taxes = await Tax.find({ status: { $regex: /^active$/i } })
    .sort({ tax_percentage: -1 })
    .lean();

  const wb = new ExcelJS.Workbook();
  wb.creator = "QuoteFlow - RVK Flowtech";
  wb.lastModifiedBy = "QuoteFlow System";
  wb.created = new Date();
  wb.modified = new Date();

  // 1. Worksheet 1: Quotation Items (the sheet users fill in)
  const wsItems = wb.addWorksheet("Quotation Items", {
    views: [{ state: "frozen", xSplit: 0, ySplit: 2 }],
    properties: { tabColor: { argb: "FF2563EB" } }
  });

  // 2. Worksheet 2: Item Reference (hidden reference table for data validations)
  const wsRef = wb.addWorksheet("Item Reference", {
    state: "hidden"
  });

  // Setup Item Reference columns
  wsRef.columns = [
    { header: "Item Name", key: "name", width: 40 },
    { header: "Item ID", key: "item_id", width: 28 },
    { header: "Description", key: "description", width: 50 },
    { header: "SKU", key: "sku", width: 20 },
    { header: "Rate", key: "rate", width: 15 },
    { header: "Dropdown Option", key: "dropdown", width: 60 },
    { header: "Tax Name", key: "tax_name", width: 25 },
    { header: "Tax Option", key: "tax_option", width: 30 },
    { header: "Tax ID", key: "tax_id", width: 28 }
  ];

  // Add Item Reference data rows
  const itemRows = items.map(item => ({
    name: item.name || "",
    // Store item_id explicitly as text to prevent Excel precision loss or scientific notation
    item_id: String(item.zoho_item_id || ""),
    description: item.description || item.rawZohoData?.description || "",
    sku: item.sku || "",
    rate: Number(item.rate) || 0,
    dropdown: `${(item.name || "Item").trim()} (${String(item.zoho_item_id || "").trim()})`
  }));
  wsRef.addRows(itemRows);

  // Format Item ID column explicitly as text
  const itemIdCol = wsRef.getColumn(2);
  itemIdCol.numFmt = "@";

  // Add Tax Reference options
  const taxOptions = [
    { tax_name: "No Tax", tax_option: "No Tax (0%)", tax_id: "" },
    ...taxes.map(t => ({
      tax_name: t.tax_name || "",
      tax_option: `${t.tax_name || ""} (${t.tax_percentage ?? 0}%)`,
      tax_id: String(t.zoho_tax_id || "")
    }))
  ];

  taxOptions.forEach((tax, idx) => {
    const row = wsRef.getRow(idx + 2);
    row.getCell(7).value = tax.tax_name;
    row.getCell(8).value = tax.tax_option;
    row.getCell(9).value = tax.tax_id;
  });

  // Total counts for cell references
  const totalItemCount = Math.max(items.length, 1);
  const totalTaxCount = taxOptions.length;
  const itemValidationFormula = `'Item Reference'!$F$2:$F$${totalItemCount + 1}`;
  const taxValidationFormula = `'Item Reference'!$H$2:$H$${totalTaxCount + 1}`;

  // Register Defined Names (Named Ranges) for broad compatibility
  wb.definedNames.add(`'Item Reference'!$F$2:$F$${totalItemCount + 1}`, "ZohoItemList");
  wb.definedNames.add(`'Item Reference'!$H$2:$H$${totalTaxCount + 1}`, "ZohoTaxList");

  // Setup Quotation Items Layout
  wsItems.columns = [
    { key: "sno", width: 8 },
    { key: "item_details", width: 48 },
    { key: "zoho_description", width: 40 },
    { key: "quotation_description", width: 42 },
    { key: "quantity", width: 14 },
    { key: "rate", width: 16 },
    { key: "tax", width: 24 },
    { key: "amount", width: 18 }
  ];

  // Row 1: Instruction banner
  wsItems.addRow([
    "INSTRUCTIONS: Select items from 'Item Details'. 'Zoho Description' auto-fills (read-only). Enter custom text in 'Quotation Description' to override, or leave blank to use Zoho Description. Enter Quantity and Rate. Do not remove (item_id)."
  ]);
  wsItems.mergeCells("A1:H1");
  const banner = wsItems.getCell("A1");
  banner.font = { name: "Arial", size: 9, bold: true, color: { argb: "FF334155" } };
  banner.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  banner.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsItems.getRow(1).height = 24;

  // Row 2: Table Header
  wsItems.addRow([
    "S.No",
    "Item Details",
    "Zoho Description",
    "Quotation Description",
    "Quantity",
    "Rate",
    "Tax",
    "Amount"
  ]);
  const headerRow = wsItems.getRow(2);
  headerRow.height = 30;

  headerRow.eachCell((cell, colNumber) => {
    cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }; // Deep Navy Blue
    const horizontalAlign = colNumber === 1 ? "center" : colNumber <= 4 ? "left" : "right";
    cell.alignment = { vertical: "middle", horizontal: horizontalAlign };
    cell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "medium", color: { argb: "FF0F172A" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } }
    };
  });

  // Enable AutoFilter on header row
  wsItems.autoFilter = {
    from: "A2",
    to: "H2"
  };

  // Add 300 empty entry rows with pre-applied validation, formatting, and formulas
  const ROW_COUNT = 300;
  const borderStyle = {
    top: { style: "thin", color: { argb: "FFE2E8F0" } },
    left: { style: "thin", color: { argb: "FFE2E8F0" } },
    bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
    right: { style: "thin", color: { argb: "FFE2E8F0" } }
  };

  for (let r = 3; r <= ROW_COUNT + 2; r++) {
    const row = wsItems.getRow(r);
    row.height = 24;

    const cellA = row.getCell(1); // S.No
    const cellB = row.getCell(2); // Item Details
    const cellC = row.getCell(3); // Zoho Description (auto-lookup, protected)
    const cellD = row.getCell(4); // Quotation Description (editable)
    const cellE = row.getCell(5); // Quantity
    const cellF = row.getCell(6); // Rate
    const cellG = row.getCell(7); // Tax
    const cellH = row.getCell(8); // Amount

    // Apply default fonts and light borders first
    [cellA, cellB, cellC, cellD, cellE, cellF, cellG, cellH].forEach(c => {
      c.font = { name: "Arial", size: 10 };
      c.border = borderStyle;
    });

    // Column A: S.No (1..300, read-only)
    cellA.value = r - 2;
    cellA.alignment = { vertical: "middle", horizontal: "center" };
    cellA.font = { name: "Arial", size: 9, color: { argb: "FF64748B" } };
    cellA.protection = { locked: true };

    // Column B: Item Details dropdown (editable)
    cellB.dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [itemValidationFormula],
      showErrorMessage: false,
      errorTitle: "Invalid Item Selection",
      error: "Please select an item from the dropdown list."
    };
    cellB.alignment = { vertical: "middle", horizontal: "left" };
    cellB.protection = { locked: false };

    // Column C: Zoho Description (auto-lookup by Item ID, protected)
    const idExtractExpr = `SUBSTITUTE(TRIM(RIGHT(SUBSTITUTE(TRIM(B${r}),"(",REPT(" ",100)),100)),")","")`;
    const lookupExpr = `INDEX('Item Reference'!$C$2:$C$${totalItemCount + 1},MATCH(${idExtractExpr},'Item Reference'!$B$2:$B$${totalItemCount + 1},0))`;
    cellC.value = {
      formula: `IF(B${r}="","",IFERROR(IF(${lookupExpr}="","",${lookupExpr}),""))`
    };
    cellC.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cellC.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    cellC.font = { name: "Arial", size: 9, color: { argb: "FF475569" } };
    cellC.protection = { locked: true };

    // Column D: Quotation Description (editable override)
    cellD.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cellD.protection = { locked: false };

    // Column E: Quantity (Numeric, right aligned, editable)
    cellE.numFmt = "#,##0.##";
    cellE.alignment = { vertical: "middle", horizontal: "right" };
    cellE.protection = { locked: false };

    // Column F: Rate (Currency/Numeric, right aligned, editable)
    cellF.numFmt = "#,##0.00";
    cellF.alignment = { vertical: "middle", horizontal: "right" };
    cellF.protection = { locked: false };

    // Column G: Tax dropdown (editable)
    cellG.dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [taxValidationFormula],
      showErrorMessage: false
    };
    cellG.alignment = { vertical: "middle", horizontal: "right" };
    cellG.protection = { locked: false };

    // Column H: Amount (Automatic calculation formula, read-only)
    cellH.value = { formula: `IF(OR(ISBLANK(E${r}),ISBLANK(F${r})),"",E${r}*F${r})` };
    cellH.numFmt = "#,##0.00";
    cellH.alignment = { vertical: "middle", horizontal: "right" };
    cellH.protection = { locked: true };
  }

  // Protect worksheet so Zoho Description, S.No, Amount, and headers cannot be accidentally edited
  await wsItems.protect("", {
    selectLockedCells: true,
    selectUnlockedCells: true,
    formatCells: true,
    formatColumns: true,
    formatRows: true,
    insertRows: true,
    deleteRows: true,
    sort: true,
    autoFilter: true
  });

  const buffer = await wb.xlsx.writeBuffer();
  return {
    buffer,
    filename: "QuoteFlow_Quotation_Items_Template.xlsx",
    itemCount: items.length,
    taxCount: taxes.length
  };
}
