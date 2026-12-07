"use client";

import { useState } from "react";
import {
  X,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileSpreadsheet,
  ArrowRight,
  Search,
  Filter,
  UploadCloud,
  Check,
  AlertCircle
} from "lucide-react";

export default function ExcelImportPreviewModal({
  isOpen,
  onClose,
  data,
  currencyCode = "INR",
  onConfirmImport,
  onReupload
}) {
  const [filterStatus, setFilterStatus] = useState("all"); // 'all' | 'valid' | 'warning' | 'invalid'
  const [searchQuery, setSearchQuery] = useState("");

  if (!isOpen || !data) return null;

  const { summary = {}, rows = [] } = data;
  const {
    totalRows = 0,
    validRows = 0,
    invalidRows = 0,
    warningRows = 0,
    totalAmount = 0,
    totalTax = 0
  } = summary;

  const formatCurrency = (amt) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currencyCode || "INR"
    }).format(amt || 0);

  const formatTaxLabel = (row) => {
    if (!row.tax_name || row.tax_name === "No Tax") return "No Tax";
    const name = String(row.tax_name).trim();
    const pct = row.tax_percentage;
    // If tax name already has percentage like "(9%)", use it as is
    if (/\(\s*\d+(\.\d+)?%\s*\)$/.test(name)) {
      return name;
    }
    if (pct !== undefined && pct !== null) {
      return `${name} (${pct}%)`;
    }
    return name;
  };

  // Filter rows by status and search query
  const filteredRows = rows.filter((r) => {
    // Status filter
    if (filterStatus === "valid" && r.status !== "valid") return false;
    if (filterStatus === "warning" && r.status !== "warning") return false;
    if (filterStatus === "invalid" && r.status !== "invalid") return false;

    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = (r.name || "").toLowerCase().includes(q);
      const matchId = (r.item_id || "").toLowerCase().includes(q);
      const matchRow = String(r.rowNumber).includes(q);
      const matchRaw = (r.rawItem || "").toLowerCase().includes(q);
      return matchName || matchId || matchRow || matchRaw;
    }

    return true;
  });

  // Valid rows eligible for import (both 'valid' and 'warning' status)
  const importableRows = rows.filter((r) => r.status === "valid" || r.status === "warning");
  const canImport = importableRows.length > 0;

  function handleImport() {
    if (!canImport) return;
    onConfirmImport(importableRows);
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 sm:p-6 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
              <FileSpreadsheet size={22} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-800">
                Excel Bulk Import Preview
              </h3>
              <p className="text-xs text-slate-500">
                Review items, quantities, and rates before populating the quotation form
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Summary Statistics Cards */}
        <div className="px-6 py-4 bg-white border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 flex flex-col">
            <span className="text-xs text-slate-500 font-medium">Total Rows</span>
            <span className="text-xl font-bold text-slate-800 mt-1">{totalRows}</span>
          </div>

          <div className="bg-emerald-50 border border-emerald-200/80 rounded-xl p-3 flex flex-col">
            <span className="text-xs text-emerald-700 font-medium flex items-center gap-1">
              <CheckCircle2 size={13} /> Matched Items
            </span>
            <span className="text-xl font-bold text-emerald-800 mt-1">{validRows}</span>
          </div>

          <div className={`rounded-xl p-3 flex flex-col border ${
            invalidRows > 0 ? "bg-red-50 border-red-200/80" : "bg-slate-50 border-slate-200/80"
          }`}>
            <span className={`text-xs font-medium flex items-center gap-1 ${
              invalidRows > 0 ? "text-red-700" : "text-slate-500"
            }`}>
              <XCircle size={13} /> Invalid Rows
            </span>
            <span className={`text-xl font-bold mt-1 ${
              invalidRows > 0 ? "text-red-800" : "text-slate-800"
            }`}>
              {invalidRows}
            </span>
          </div>

          <div className="bg-blue-50 border border-blue-200/80 rounded-xl p-3 flex flex-col justify-between">
            <div>
              <span className="text-xs text-blue-700 font-medium">Total Amount</span>
              <div className="text-lg font-bold text-blue-900 mt-1 truncate">
                {formatCurrency(totalAmount)}
              </div>
            </div>
            {totalTax > 0 && (
              <span className="text-[11px] text-emerald-600 font-semibold mt-1 truncate">
                + Tax: {formatCurrency(totalTax)}
              </span>
            )}
          </div>
        </div>

        {/* Warning / Error Callout Banner if there are invalid rows */}
        {invalidRows > 0 && (
          <div className="mx-6 mt-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3 text-xs text-amber-800">
            <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <span className="font-semibold">
                {invalidRows} {invalidRows === 1 ? "row contains an error" : "rows contain errors"} and cannot be imported.
              </span>{" "}
              {canImport ? (
                <span>
                  You can click <strong>&quot;Import Valid Items Only ({importableRows.length})&quot;</strong> below to proceed without the invalid rows, or cancel and correct the Excel file.
                </span>
              ) : (
                <span>
                  All rows contain errors. Please correct the Excel file and upload again.
                </span>
              )}
            </div>
          </div>
        )}

        {invalidRows === 0 && warningRows === 0 && (
          <div className="mx-6 mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2.5 text-xs text-emerald-800">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>
              All <strong>{totalRows}</strong> items matched successfully with valid Zoho Books Item IDs and rates.
            </span>
          </div>
        )}

        {/* Search & Status Filter Bar */}
        <div className="px-6 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-slate-100">
          <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
            <button
              type="button"
              onClick={() => setFilterStatus("all")}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                filterStatus === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              All ({totalRows})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus("valid")}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                filterStatus === "valid"
                  ? "bg-emerald-600 text-white"
                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              Valid ({validRows})
            </button>
            {warningRows > 0 && (
              <button
                type="button"
                onClick={() => setFilterStatus("warning")}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  filterStatus === "warning"
                    ? "bg-amber-600 text-white"
                    : "bg-amber-50 text-amber-700 hover:bg-amber-100"
                }`}
              >
                Warnings ({warningRows})
              </button>
            )}
            {invalidRows > 0 && (
              <button
                type="button"
                onClick={() => setFilterStatus("invalid")}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  filterStatus === "invalid"
                    ? "bg-red-600 text-white"
                    : "bg-red-50 text-red-700 hover:bg-red-100"
                }`}
              >
                Errors ({invalidRows})
              </button>
            )}
          </div>

          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search items or ID..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>
        </div>

        {/* Preview Table */}
        <div className="flex-1 overflow-y-auto px-6 py-2 min-h-[240px]">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider sticky top-0 border-b border-slate-200 z-10">
              <tr>
                <th className="py-2.5 px-3 w-14 font-semibold text-center">Row</th>
                <th className="py-2.5 px-3 w-24 font-semibold text-center">Status</th>
                <th className="py-2.5 px-3 font-semibold">Item Name & Zoho ID</th>
                <th className="py-2.5 px-3 w-20 font-semibold text-right">Qty</th>
                <th className="py-2.5 px-3 w-24 font-semibold text-right">Rate</th>
                <th className="py-2.5 px-3 w-36 font-semibold text-right">Tax</th>
                <th className="py-2.5 px-3 w-28 font-semibold text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length > 0 ? (
                filteredRows.map((row) => {
                  const isValid = row.status === "valid";
                  const isWarning = row.status === "warning";
                  const isInvalid = row.status === "invalid";

                  return (
                    <tr
                      key={row.rowNumber}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isInvalid ? "bg-red-50/30" : isWarning ? "bg-amber-50/20" : ""
                      }`}
                    >
                      {/* Row Number */}
                      <td className="py-3 px-3 text-center text-slate-400 font-mono font-medium">
                        #{row.rowNumber}
                      </td>

                      {/* Status Badge */}
                      <td className="py-3 px-3 text-center">
                        {isValid && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 text-emerald-800">
                            <CheckCircle2 size={11} /> Valid
                          </span>
                        )}
                        {isWarning && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800">
                            <AlertTriangle size={11} /> Warning
                          </span>
                        )}
                        {isInvalid && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-100 text-red-800">
                            <XCircle size={11} /> Error
                          </span>
                        )}
                      </td>

                      {/* Item Details & Validation Messages */}
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{row.name}</div>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500 font-mono">
                          {row.item_id ? (
                            <span>ID: {row.item_id}</span>
                          ) : (
                            <span className="text-red-500">No Item ID</span>
                          )}
                          {row.sku && <span>• SKU: {row.sku}</span>}
                        </div>

                        {row.description && (
                          <div className="mt-1.5 text-[11px] text-slate-600 bg-slate-50 border border-slate-200/70 rounded-md px-2 py-1">
                            <span className={`inline-block font-semibold mr-1.5 ${row.isCustomDescription ? "text-blue-600" : "text-slate-500"}`}>
                              {row.isCustomDescription ? "[Custom]" : "[Zoho]"}
                            </span>
                            <span className="whitespace-pre-line line-clamp-2">{row.description}</span>
                          </div>
                        )}

                        {/* Error Messages */}
                        {row.errors?.length > 0 && (
                          <div className="mt-1.5 space-y-0.5">
                            {row.errors.map((err, idx) => (
                              <div
                                key={idx}
                                className="text-[11px] text-red-600 flex items-center gap-1 font-medium"
                              >
                                <span>• {err}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Warning Messages */}
                        {row.warnings?.length > 0 && (
                          <div className="mt-1 space-y-0.5">
                            {row.warnings.map((warn, idx) => (
                              <div
                                key={idx}
                                className="text-[11px] text-amber-600 flex items-center gap-1"
                              >
                                <span>• {warn}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Quantity */}
                      <td className="py-3 px-3 text-right font-medium text-slate-700">
                        {row.quantity}
                      </td>

                      {/* Rate */}
                      <td className="py-3 px-3 text-right font-mono text-slate-700">
                        {formatCurrency(row.rate)}
                      </td>

                      {/* Tax */}
                      <td className="py-3 px-3 text-right">
                        <div className="font-medium text-slate-700 whitespace-nowrap">
                          {formatTaxLabel(row)}
                        </div>
                        {((row.tax_amount !== undefined ? row.tax_amount : (row.amount * (row.tax_percentage || 0)) / 100) > 0) && (
                          <div className="text-[11px] text-emerald-600 font-semibold mt-0.5 whitespace-nowrap">
                            +{formatCurrency(row.tax_amount !== undefined ? row.tax_amount : (row.amount * (row.tax_percentage || 0)) / 100)}
                          </div>
                        )}
                      </td>

                      {/* Amount */}
                      <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900">
                        {formatCurrency(row.amount)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No rows match the selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {onReupload && (
              <button
                type="button"
                onClick={onReupload}
                className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1.5 px-3 py-2 rounded-lg hover:bg-blue-50 transition-colors"
              >
                <UploadCloud size={14} /> Upload Different File
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-100 transition-colors shadow-xs"
            >
              Cancel Import
            </button>

            <button
              type="button"
              onClick={handleImport}
              disabled={!canImport}
              className={`px-4 py-2 text-xs font-semibold text-white rounded-xl transition-all shadow-sm flex items-center gap-1.5 ${
                canImport
                  ? "bg-blue-600 hover:bg-blue-700 active:scale-[0.98] shadow-blue-200"
                  : "bg-slate-300 cursor-not-allowed opacity-70"
              }`}
            >
              <Check size={14} />
              {invalidRows > 0
                ? `Import Valid Items Only (${importableRows.length})`
                : `Import All Items (${importableRows.length})`}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

