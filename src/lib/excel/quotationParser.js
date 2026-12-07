import ExcelJS from "exceljs";
import dbConnect from "../db.js";
import Item from "../../models/Item.js";
import Tax from "../../models/Tax.js";

/**
 * Extracts Zoho item_id from text.
 * Handles:
 * 1. "Item Name (item_id)" -> extracts item_id
 * 2. "Item (With) Other (Parentheses) (item_id)" -> extracts trailing item_id
 * 3. "item_id" directly -> extracts item_id
 */
export function extractItemId(str) {
  if (!str) return null;
  const trimmed = String(str).trim();
  // 1. Check for trailing (item_id)
  const match = trimmed.match(/\(([a-zA-Z0-9_\-]+)\)\s*$/);
  if (match) return match[1].trim();

  // 2. Check if the user pasted raw item_id (numeric or alphanumeric ID)
  if (/^[0-9a-zA-Z_\-]{5,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Safely extracts numeric value from Excel cell (handles numbers, formatted currency, formula objects)
 */
export function extractNumericValue(val) {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") return isNaN(val) ? null : val;
  if (typeof val === "object") {
    if ("result" in val && typeof val.result === "number") return val.result;
    if ("result" in val && typeof val.result === "string") {
      const parsed = parseFloat(val.result.replace(/[^0-9.-]/g, ""));
      return isNaN(parsed) ? null : parsed;
    }
    if ("text" in val) {
      const parsed = parseFloat(String(val.text).replace(/[^0-9.-]/g, ""));
      return isNaN(parsed) ? null : parsed;
    }
  }
  if (typeof val === "string") {
    const cleaned = val.replace(/[^0-9.-]/g, "");
    if (!cleaned) return null;
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? null : parsed;
  }
  return null;
}

/**
 * Safely extracts text value from Excel cell
 */
export function extractTextValue(val) {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val.trim();
  if (typeof val === "number") return String(val).trim();
  if (typeof val === "object") {
    if (val.text) return String(val.text).trim();
    if (val.result !== undefined) return String(val.result).trim();
    if (Array.isArray(val.richText)) {
      return val.richText.map(t => t.text || "").join("").trim();
    }
  }
  return String(val).trim();
}

/**
 * Matches tax string against active Zoho taxes
 */
export function matchTax(str, availableTaxes = []) {
  if (!str) return { tax_id: "", tax_name: "No Tax", tax_percentage: 0 };
  const trimmed = String(str).trim();
  if (!trimmed || /^(no tax|none|0%?|nil|exempt)$/i.test(trimmed)) {
    return { tax_id: "", tax_name: "No Tax", tax_percentage: 0 };
  }

  // 1. Exact match on dropdown option label: "Tax Name (X%)"
  const exactOption = availableTaxes.find(
    t => `${t.tax_name} (${t.tax_percentage}%)`.toLowerCase() === trimmed.toLowerCase()
  );
  if (exactOption) return exactOption;

  // 2. Exact match on tax_name
  const nameMatch = availableTaxes.find(t => t.tax_name.toLowerCase() === trimmed.toLowerCase());
  if (nameMatch) return nameMatch;

  // 3. Exact match on Zoho tax_id
  const idMatch = availableTaxes.find(t => t.zoho_tax_id === trimmed);
  if (idMatch) return idMatch;

  // 4. Normalized partial match (e.g. "GST" matching "GST :")
  const cleanTrimmed = trimmed.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
  const partial = availableTaxes.find(t => {
    const cleanName = (t.tax_name || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    return cleanName === cleanTrimmed || cleanName.includes(cleanTrimmed) || cleanTrimmed.includes(cleanName);
  });
  if (partial) return partial;

  return null;
}

/**
 * Parses and validates a quotation items Excel file buffer.
 *
 * @param {Buffer|ArrayBuffer} buffer - Uploaded Excel file buffer
 * @returns {Promise<{
 *   success: boolean,
 *   summary: { totalRows: number, validRows: number, invalidRows: number, warningRows: number, totalAmount: number },
 *   rows: Array<any>
 * }>}
 */
export async function parseAndValidateQuotationExcel(buffer) {
  await dbConnect();

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch (err) {
    throw new Error(`Failed to read Excel file: ${err.message || "Invalid or corrupt .xlsx file."}`);
  }

  // Get Quotation Items worksheet (fallback to first sheet)
  const sheet = workbook.getWorksheet("Quotation Items") || workbook.worksheets[0];
  if (!sheet) {
    throw new Error("No worksheets found in the uploaded Excel workbook.");
  }

  // Detect header row flexibly
  let headerRowNumber = -1;
  const colMap = { sno: 1, item: 2, zohoDesc: 3, quoteDesc: 4, qty: 5, rate: 6, tax: 7, amount: 8 };

  sheet.eachRow((row, rowNumber) => {
    if (headerRowNumber !== -1) return;
    let hasItemHeader = false;
    let hasQtyHeader = false;

    row.eachCell((cell) => {
      const val = extractTextValue(cell.value).toLowerCase();
      if (val === "item details" || val === "item" || val === "items" || val.startsWith("item detail")) {
        hasItemHeader = true;
      }
      if (val === "quantity" || val === "qty" || val.startsWith("quant")) {
        hasQtyHeader = true;
      }
    });

    if (hasItemHeader && hasQtyHeader) {
      headerRowNumber = rowNumber;
      colMap.sno = null;
      colMap.zohoDesc = null;
      colMap.quoteDesc = null;

      row.eachCell((cell, colIdx) => {
        const val = extractTextValue(cell.value).toLowerCase();
        if (val === "s.no" || val === "sno" || val === "s no" || val === "#") colMap.sno = colIdx;
        else if (val.includes("item")) colMap.item = colIdx;
        else if (val.includes("zoho description")) colMap.zohoDesc = colIdx;
        else if (val.includes("quotation description") || val.includes("custom description")) colMap.quoteDesc = colIdx;
        else if (val.includes("description") && !colMap.quoteDesc) colMap.quoteDesc = colIdx;
        else if (val.includes("qty") || val.includes("quantity")) colMap.qty = colIdx;
        else if (val.includes("rate") || val.includes("price")) colMap.rate = colIdx;
        else if (val.includes("tax")) colMap.tax = colIdx;
        else if (val.includes("amount") || val.includes("total")) colMap.amount = colIdx;
      });
    }
  });

  if (headerRowNumber === -1) {
    // Default to row 2 if header detection didn't trigger
    headerRowNumber = 2;
  }

  // Fetch all active items and taxes from DB into Map for rapid lookup
  const [dbItems, dbTaxes] = await Promise.all([
    Item.find({}).lean(),
    Tax.find({}).lean()
  ]);

  const itemMap = new Map();
  for (const it of dbItems) {
    if (it.zoho_item_id) {
      itemMap.set(String(it.zoho_item_id).trim(), it);
    }
  }

  const parsedRows = [];
  let totalAmount = 0;
  let totalTax = 0;
  let validCount = 0;
  let invalidCount = 0;
  let warningCount = 0;

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;

    const rawSno = colMap.sno ? extractTextValue(row.getCell(colMap.sno).value) : "";
    const rawItem = extractTextValue(row.getCell(colMap.item).value);
    const rawZohoDesc = colMap.zohoDesc ? extractTextValue(row.getCell(colMap.zohoDesc).value) : "";
    const rawQuoteDesc = colMap.quoteDesc ? extractTextValue(row.getCell(colMap.quoteDesc).value) : "";
    const rawQty = extractNumericValue(row.getCell(colMap.qty).value);
    const rawRate = extractNumericValue(row.getCell(colMap.rate).value);
    const rawTax = extractTextValue(row.getCell(colMap.tax).value);
    const excelAmount = extractNumericValue(row.getCell(colMap.amount).value);

    // Skip completely empty rows (ignore S.No and formula-only Zoho Description when Item is empty)
    if (!rawItem && !rawQuoteDesc && rawQty === null && rawRate === null && !rawTax) {
      return;
    }

    const errors = [];
    const warnings = [];

    // 1. Item ID Extraction & Validation
    const extractedId = extractItemId(rawItem);
    let matchedItem = null;

    if (!extractedId) {
      errors.push("Missing Zoho Item ID. Please select an item from the dropdown or include (item_id).");
    } else {
      matchedItem = itemMap.get(extractedId);
      const itemStatus = String(matchedItem?.status || matchedItem?.rawZohoData?.status || "").toLowerCase();
      if (!matchedItem) {
        errors.push(`Item ID '${extractedId}' was not found in Zoho Books.`);
      } else if (itemStatus === "inactive") {
        errors.push(`Item '${matchedItem.name}' is marked inactive in Zoho Books.`);
      }
    }

    // 2. Quantity Validation
    let qty = rawQty;
    if (qty === null || isNaN(qty)) {
      errors.push("Quantity must be a valid number.");
      qty = 0;
    } else if (qty <= 0) {
      errors.push("Quantity must be greater than zero.");
    }

    // 3. Rate Validation
    let rate = rawRate;
    if (rate === null || isNaN(rate)) {
      if (matchedItem && matchedItem.rate !== undefined) {
        rate = Number(matchedItem.rate) || 0;
        warnings.push(`Rate was blank; used default item rate (${rate.toFixed(2)}).`);
      } else {
        errors.push("Rate must be a non-negative number.");
        rate = 0;
      }
    } else if (rate < 0) {
      errors.push("Rate cannot be negative.");
    } else if (rate === 0) {
      warnings.push("Rate is 0.00.");
    }

    // 4. Tax Validation
    const matchedTax = matchTax(rawTax, dbTaxes);
    let taxId = "";
    let taxName = "No Tax";
    let taxPct = 0;

    if (matchedTax) {
      taxId = matchedTax.zoho_tax_id || "";
      taxName = matchedTax.tax_name || "No Tax";
      taxPct = typeof matchedTax.tax_percentage === "number"
        ? matchedTax.tax_percentage
        : (Number(matchedTax.tax_percentage) || 0);
    } else if (rawTax) {
      warnings.push(`Tax '${rawTax}' not recognized; set to No Tax.`);
    }

    // 5. Server-Side Line Amount & Tax Recalculation (never trust client/excel amount alone)
    const lineAmount = Math.round((qty * rate) * 100) / 100;
    const lineTaxAmount = Math.round(((lineAmount * taxPct) / 100) * 100) / 100;

    // Status classification
    const status = errors.length > 0 ? "invalid" : warnings.length > 0 ? "warning" : "valid";

    if (status === "invalid") {
      invalidCount++;
    } else {
      validCount++;
      if (status === "warning") warningCount++;
      totalAmount += lineAmount;
      totalTax += lineTaxAmount;
    }

    // Clean display name (if matched, use official Zoho name; else strip trailing ID)
    const displayName = matchedItem
      ? matchedItem.name
      : (rawItem.replace(/\s*\([a-zA-Z0-9_\-]+\)\s*$/, "") || rawItem || "Unknown Item");

    const zohoDescription = matchedItem
      ? (matchedItem.description || matchedItem.rawZohoData?.description || matchedItem.purchase_description || rawZohoDesc || "")
      : (rawZohoDesc || "");
    const customDescription = rawQuoteDesc ? rawQuoteDesc.trim() : "";
    const finalDescription = customDescription || zohoDescription || "";
    const isCustomDescription = Boolean(customDescription && customDescription !== zohoDescription);

    parsedRows.push({
      sno: rawSno || String(parsedRows.length + 1),
      rowNumber,
      rawItem,
      item_id: extractedId || "",
      name: displayName,
      sku: matchedItem?.sku || "",
      zoho_description: zohoDescription,
      custom_description: customDescription,
      description: finalDescription,
      isCustomDescription,
      quantity: qty,
      rate: rate,
      tax_id: taxId,
      tax_name: taxName,
      tax_percentage: taxPct,
      tax_amount: lineTaxAmount,
      amount: lineAmount,
      excelAmount: excelAmount,
      status,
      errors,
      warnings
    });
  });

  totalAmount = Math.round(totalAmount * 100) / 100;
  totalTax = Math.round(totalTax * 100) / 100;

  return {
    success: true,
    summary: {
      totalRows: parsedRows.length,
      validRows: validCount,
      invalidRows: invalidCount,
      warningRows: warningCount,
      totalAmount,
      totalTax,
      netTotal: Math.round((totalAmount + totalTax) * 100) / 100
    },
    rows: parsedRows
  };
}
