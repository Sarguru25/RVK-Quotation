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
  const items = await Item.find({ status: { $ne: "inactive" } })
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
    row.getCell(6).value = tax.tax_name;
    row.getCell(7).value = tax.tax_option;
    row.getCell(8).value = tax.tax_id;
  });

  // Total counts for cell references
  const totalItemCount = Math.max(items.length, 1);
  const totalTaxCount = taxOptions.length;
  const itemValidationFormula = `'Item Reference'!$E$2:$E$${totalItemCount + 1}`;
  const taxValidationFormula = `'Item Reference'!$G$2:$G$${totalTaxCount + 1}`;

  // Register Defined Names (Named Ranges) for broad compatibility
  wb.definedNames.add(`'Item Reference'!$E$2:$E$${totalItemCount + 1}`, "ZohoItemList");
  wb.definedNames.add(`'Item Reference'!$G$2:$G$${totalTaxCount + 1}`, "ZohoTaxList");

  // Setup Quotation Items Layout
  wsItems.columns = [
    { key: "item_details", width: 55 },
    { key: "quantity", width: 15 },
    { key: "rate", width: 18 },
    { key: "tax", width: 26 },
    { key: "amount", width: 20 }
  ];

  // Row 1: Instruction banner
  wsItems.addRow([
    "INSTRUCTIONS: Select items from the dropdown in 'Item Details'. Enter Quantity and Rate. Amount calculates automatically. Do not remove the (item_id) in parentheses."
  ]);
  wsItems.mergeCells("A1:E1");
  const banner = wsItems.getCell("A1");
  banner.font = { name: "Arial", size: 9, bold: true, color: { argb: "FF334155" } };
  banner.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  banner.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsItems.getRow(1).height = 24;

  // Row 2: Table Header
  wsItems.addRow(["Item Details", "Quantity", "Rate", "Tax", "Amount"]);
  const headerRow = wsItems.getRow(2);
  headerRow.height = 30;

  headerRow.eachCell((cell, colNumber) => {
    cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }; // Deep Navy Blue
    cell.alignment = { vertical: "middle", horizontal: colNumber === 1 ? "left" : "right" };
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
    to: "E2"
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
    row.height = 22;

    const cellA = row.getCell(1);
    const cellB = row.getCell(2);
    const cellC = row.getCell(3);
    const cellD = row.getCell(4);
    const cellE = row.getCell(5);

    // Column A: Item Details dropdown
    cellA.dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [itemValidationFormula],
      showErrorMessage: false,
      errorTitle: "Invalid Item Selection",
      error: "Please select an item from the dropdown list."
    };
    cellA.alignment = { vertical: "middle", horizontal: "left" };

    // Column B: Quantity (Numeric, right aligned)
    cellB.numFmt = "#,##0.##";
    cellB.alignment = { vertical: "middle", horizontal: "right" };

    // Column C: Rate (Currency/Numeric, right aligned)
    cellC.numFmt = "#,##0.00";
    cellC.alignment = { vertical: "middle", horizontal: "right" };

    // Column D: Tax dropdown
    cellD.dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [taxValidationFormula],
      showErrorMessage: false
    };
    cellD.alignment = { vertical: "middle", horizontal: "right" };

    // Column E: Amount (Automatic calculation formula)
    cellE.value = { formula: `IF(OR(ISBLANK(B${r}),ISBLANK(C${r})),"",B${r}*C${r})` };
    cellE.numFmt = "#,##0.00";
    cellE.alignment = { vertical: "middle", horizontal: "right" };

    // Apply fonts and light borders
    [cellA, cellB, cellC, cellD, cellE].forEach(c => {
      c.font = { name: "Arial", size: 10 };
      c.border = borderStyle;
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return {
    buffer,
    filename: "QuoteFlow_Quotation_Items_Template.xlsx",
    itemCount: items.length,
    taxCount: taxes.length
  };
}
