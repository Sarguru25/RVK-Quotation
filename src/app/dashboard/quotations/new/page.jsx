"use client";

import { useEffect, useState, useRef } from "react";
import { RefreshCcw, Plus, X, Trash2, Edit, FileText, Search, ChevronRight, AlertCircle, ListPlus, DownloadCloud, UploadCloud, FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import toast from "react-hot-toast";
import DataTable from "@/app/components/DataTable";
import ExcelImportPreviewModal from "@/app/components/quotations/ExcelImportPreviewModal";

const STATUS_STYLES = {
  draft: "bg-amber-100 text-amber-700 border border-amber-200",
  sent: "bg-blue-100 text-blue-700 border border-blue-200",
  accepted: "bg-emerald-100 text-emerald-700 border border-emerald-200",
  declined: "bg-red-100 text-red-700 border border-red-200",
  expired: "bg-slate-100 text-slate-600 border border-slate-200",
};

function InputField({ label, ...props }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1.5">{label}</label>
      <input
        {...props}
        className="input-field w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 bg-slate-50 focus:bg-white"
      />
    </div>
  );
}

function TextAreaField({ label, ...props }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1.5">{label}</label>
      <textarea
        {...props}
        className="input-field w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 bg-slate-50 focus:bg-white resize-none"
        rows={3}
      />
    </div>
  );
}

import { useSession } from "next-auth/react";
import { PERMISSIONS, hasPermission } from "@/lib/rbac/permissions";

function SearchableSelect({ options, value, onChange, onInputChange, placeholder, className, footerAction, displayValueOverride }) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedOption = options.find(o => o.value === value);
  const displayValue = isOpen ? query : (displayValueOverride !== undefined ? displayValueOverride : (selectedOption ? selectedOption.label : ""));

  const filtered = options.filter(o => (o.label || "").toLowerCase().includes((query || "").toLowerCase()));

  return (
    <div className="relative w-full" ref={wrapperRef}>
      <input
        type="text"
        className={className || "w-full border border-gray-300 rounded-md text-sm px-3 py-2 text-gray-700 bg-white focus:border-blue-500 outline-none"}
        placeholder={placeholder}
        value={displayValue}
        onChange={e => {
          setQuery(e.target.value);
          if (onInputChange) onInputChange(e.target.value);
          if (!isOpen) setIsOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            setIsOpen(false);
          }
        }}
        onClick={() => {
          if (!isOpen) {
            setQuery(displayValueOverride !== undefined ? displayValueOverride : (selectedOption ? selectedOption.label : ""));
            setIsOpen(true);
          }
        }}
      />
      {isOpen && (
        <div className="absolute z-[100] w-full max-h-[320px] mt-1 bg-white border border-gray-300 rounded-md shadow-lg overflow-auto divide-y divide-gray-100">
          {filtered.length > 0 ? filtered.map((o, idx) => (
            <div
              key={`${o.value}-${idx}`}
              className="px-3 py-2 text-sm cursor-pointer hover:bg-blue-50 text-gray-700 text-left flex items-center justify-between"
              onClick={() => {
                onChange(o.value);
                setQuery("");
                setIsOpen(false);
              }}
            >
              <div>
                <div className="font-medium text-gray-800">{o.label}</div>
                {o.isItem && (
                  <div className="text-xs text-gray-500 mt-0.5">Rate: ₹{parseFloat(o.rate || 0).toFixed(2)}</div>
                )}
              </div>
              {o.isItem && (
                <div className="text-right">
                  <div className="text-xs text-gray-500 font-normal">Available for Sale</div>
                  <div className="text-xs font-semibold text-gray-800 mt-0.5">{o.availableForSale} {o.unit}</div>
                </div>
              )}
            </div>
          )) : (
            <div className="px-3 py-2 text-sm text-gray-500 text-left">No results found</div>
          )}
          {footerAction && (
            <div 
              className="px-3 py-2 text-sm font-semibold text-blue-600 cursor-pointer hover:bg-blue-50 border-t border-gray-100"
              onClick={() => {
                setIsOpen(false);
                footerAction.onClick();
              }}
            >
              {footerAction.label}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function NewQuotationPage() {
  const { data: session } = useSession();
  const userPermissions = session?.user?.permissions || [];
  const canCreate = hasPermission(userPermissions, PERMISSIONS.QUOTATION.CREATE);
  const canEdit = hasPermission(userPermissions, PERMISSIONS.QUOTATION.EDIT);
  const canDelete = hasPermission(userPermissions, PERMISSIONS.QUOTATION.DELETE);
  const canApprove = hasPermission(userPermissions, PERMISSIONS.QUOTATION.APPROVE);
  const canSubmit = hasPermission(userPermissions, PERMISSIONS.QUOTATION.SUBMIT);

  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  // Excel Bulk Import States
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const fileInputRef = useRef(null);

  function showToast(message, type = "success") {
    if (type === "error") {
      toast.error(message);
    } else {
      toast.success(message);
    }
  }



  const searchParams = useSearchParams();
  const router = useRouter();
  
  const editId = searchParams.get('edit');
  const cloneId = searchParams.get('clone');
  const targetId = editId || cloneId;
  const isClone = !!cloneId;
  const { data: customersData } = useQuery({
    queryKey: ['customers-list'],
    queryFn: async () => {
      const res = await fetch(`/api/zoho/customers?limit=1000`);
      if (!res.ok) throw new Error("Failed to fetch customers");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: usersData } = useQuery({
    queryKey: ['users-list'],
    queryFn: async () => {
      const res = await fetch(`/api/users`);
      if (!res.ok) throw new Error("Failed to fetch users");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: itemsData } = useQuery({
    queryKey: ['items-all', 'active'],
    queryFn: async () => {
      const res = await fetch(`/api/zoho/items?limit=5000&excludeInactive=true`);
      if (!res.ok) throw new Error("Failed to fetch items");
      const json = await res.json();
      return json.data ? json.data : json;
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: taxesData } = useQuery({
    queryKey: ['taxes-list'],
    queryFn: async () => {
      const res = await fetch(`/api/zoho/taxes?limit=100`);
      if (!res.ok) throw new Error("Failed to fetch taxes");
      const json = await res.json();
      return json.data ? json.data : json;
    },
    staleTime: 5 * 60 * 1000,
  });

  const customers = customersData?.data || [];
  const users = usersData || [];
  const items = (itemsData || []).filter((item) => {
    const status = String(item.status || item.rawZohoData?.status || "").toLowerCase();
    return status !== "inactive";
  });
  const taxes = taxesData || [];

  const initialFormState = {
    customer_id: "",
    customer_name: "",
    estimate_number: "",
    reference_number: "",
    subject: "",
    date: new Date().toISOString().split("T")[0],
    expiry_date: "",
    notes: "We thank you for your enquiry and look forward for your confirmation of order.",
    terms: ` Price: Quoted in SGD, DAP Singapore.

(Quoted prices are based on current raw material costs and prevailing exchange rates. Should raw material prices increase by more than 7%, or currency exchange rates fluctuate by more than 3% from the base rates at the time of quotation, the Seller reserves the right to revise the quoted prices accordingly.)

Delivery: 6 to 8 Weeks from the date of approval of GAD.

Payment: 30% Advance and balance before dispatch.

Warranty: 12 months from the date of Installation or 18 months from the date of Supply, whichever is earlier.

Technical Submittals: 
1. GAD
2. MTC

Note: 
1. Please contact us before issuing PO in case of changes to the specifications or quantity.
2. Any additional documents will be charged separately.


This is a computer-generated document and hence no signature is required.
`,
    discount_value: 0,
    discount_type: "percent",
    shipping_charges: 0,
    adjustment: 0,
    line_items: [{ item_id: "", name: "", description: "", quantity: 1, rate: 0, tax_id: "" }],
    salesperson: "",
    estimated_margin: "",
    epc_customer: "",
    project: "",
    end_user: "",
    market_segment: "",
  };

  const [form, setForm] = useState(initialFormState);

  useEffect(() => {
    if (!targetId) return;
    setEditingId(isClone ? null : targetId);
    async function fetchQuote() {
      try {
        const res = await fetch(`/api/zoho/quotes/${targetId}`);
        const fullQuote = await res.json();
        
        let fetchDiscountVal = fullQuote.discount || 0;
        let fetchDiscountType = fullQuote.discount_type || "amount";
        if (fullQuote.discount_percent && fullQuote.discount_percent > 0) {
          fetchDiscountVal = fullQuote.discount_percent;
          fetchDiscountType = "percent";
        }
        
        setForm({
          customer_id: fullQuote.customer_id || "",
          customer_name: fullQuote.customer_name || "",
          currency_code: fullQuote.currency_code || fullQuote.rawZohoData?.currency_code || "INR",
          estimate_number: isClone ? "" : (fullQuote.estimate_number || ""),
          reference_number: isClone ? "" : (fullQuote.reference_number || ""),
          subject: fullQuote.subject || fullQuote.subject_content || "",
          date: isClone ? new Date().toISOString().split("T")[0] : (fullQuote.date || new Date().toISOString().split("T")[0]),
          expiry_date: fullQuote.expiry_date || "",
          notes: fullQuote.notes || "We thank you for your enquiry and look forward for your confirmation of order.",
          terms: fullQuote.terms || "",
          discount_value: fetchDiscountVal,
          discount_type: fetchDiscountType,
          shipping_charges: fullQuote.shipping_charge || 0,
          adjustment: fullQuote.adjustment || 0,
          default_tax_id: "",
          salesperson: fullQuote.custom_fields?.find(f => f.label === "Salesperson")?.value || "",
          epc_customer: fullQuote.custom_fields?.find(f => f.label === "EPC/ Customer")?.value || "",
          project: fullQuote.custom_fields?.find(f => f.label === "Project")?.value || "",
          end_user: fullQuote.custom_fields?.find(f => f.label === "End User")?.value || "",
          market_segment: fullQuote.custom_fields?.find(f => f.label === "Market Segment")?.value || "",
          estimated_margin: fullQuote.custom_fields?.find(f => f.label === "Estimated Margin (%)")?.value || "",
          line_items: (fullQuote.line_items || []).map(item => ({
            item_id: item.item_id || "",
            name: item.name || "",
            description: item.description || "",
            quantity: item.quantity || 1,
            rate: item.rate || 0,
            tax_id: item.tax_id || ""
          }))
        });
      } catch (err) {
        showToast("Error loading quotation data", "error");
      }
    }
    fetchQuote();
  }, [targetId, isClone]);
    
  const [dropdownOpen, setDropdownOpen] = useState(false);





  // Helper to get tax percentage from tax_id
  function getTaxPercentage(taxId) {
    if (!taxId) return 0;
    const tax = taxes.find(t => (t.zoho_tax_id || t.tax_id || t._id) === taxId);
    return tax ? tax.tax_percentage : 0;
  }

  useEffect(() => {

    // Check for pending items from Actuators conversion
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("new") === "true") {
      const pendingItems = localStorage.getItem("pending_quotation_items");
      const prefillCustomerId = urlParams.get("customerId");

      if (pendingItems) {
        try {
          const items = JSON.parse(pendingItems);
          setForm(prev => ({
            ...prev,
            line_items: items,
            customer_id: prefillCustomerId || prev.customer_id
          }));
          if (canCreate) {
            
          }
          localStorage.removeItem("pending_quotation_items");
          window.history.replaceState({}, '', '/dashboard/quotations');
        } catch (e) {
          console.error("Failed to load pending quotation items:", e);
        }
      } else if (prefillCustomerId) {
        setForm(prev => ({
          ...prev,
          customer_id: prefillCustomerId
        }));
        if (canCreate) {
          
        }
        window.history.replaceState({}, '', '/dashboard/quotations');
      } else if (canCreate) {
        
        window.history.replaceState({}, '', '/dashboard/quotations');
      }
    }
  }, [canCreate]);

  useEffect(() => {
    if (form.customer_id && !form.customer_name && customers.length > 0) {
      const cust = customers.find(c => (c.zoho_customer_id || c._id) === form.customer_id);
      if (cust) {
        setForm(prev => ({ ...prev, customer_name: cust.customer_name || cust.contact_name || "" }));
      }
    }
  }, [customers, form.customer_id, form.customer_name]);

  const formatDate = (date) => {
    if (!date) return "—";
    const dateStr = date.split("T")[0];
    const [y, m, d] = dateStr.split("-");
    return `${d}/${m}/${y}`;
  };

  const formatCurrency = (amount, code = "INR") =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: code }).format(amount || 0);

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function handleItemChange(index, field, value) {
    const updated = [...form.line_items];
    updated[index][field] = (field === "quantity" || field === "rate") ? Number(value) : value;
    setForm((prev) => ({ ...prev, line_items: updated }));
  }

  function addRow() {
    setForm((prev) => ({
      ...prev,
      line_items: [...prev.line_items, { item_id: "", name: "", description: "", quantity: 1, rate: 0, tax_id: prev.default_tax_id || "" }],
    }));
  }

  function removeRow(index) {
    setForm((prev) => ({
      ...prev,
      line_items: prev.line_items.filter((_, i) => i !== index),
    }));
  }

  // Excel Bulk Import Handlers
  async function handleDownloadTemplate() {
    try {
      setDownloadingTemplate(true);
      toast.loading("Generating Excel template with all Zoho Books items...", { id: "excel-template" });
      const res = await fetch("/api/quotations/excel/template");
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to download template");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "QuoteFlow_Quotation_Items_Template.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Excel template downloaded!", { id: "excel-template" });
    } catch (err) {
      console.error("Template download error:", err);
      toast.error(err.message || "Failed to download template", { id: "excel-template" });
    } finally {
      setDownloadingTemplate(false);
    }
  }

  async function handleFileSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input value so re-uploading the same file works
    e.target.value = "";

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      toast.error("Please upload an Excel (.xlsx) file.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      setUploadingExcel(true);
      toast.loading("Reading and validating Excel file...", { id: "excel-upload" });

      const res = await fetch("/api/quotations/excel/parse", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to parse Excel file");
      }

      toast.success(`Parsed ${data.summary.totalRows} items successfully!`, { id: "excel-upload" });
      setPreviewData(data);
      setIsPreviewOpen(true);
    } catch (err) {
      console.error("Excel parse error:", err);
      toast.error(err.message || "Failed to parse Excel file", { id: "excel-upload" });
    } finally {
      setUploadingExcel(false);
    }
  }

  function handleConfirmImport(validatedItems) {
    if (!validatedItems || validatedItems.length === 0) return;

    const newItems = validatedItems.map((item) => ({
      item_id: item.item_id || "",
      name: item.name || "",
      description: item.description || "",
      quantity: Number(item.quantity) || 1,
      rate: Number(item.rate) || 0,
      tax_id: item.tax_id || form.default_tax_id || "",
    }));

    setForm((prev) => {
      // If current line_items only has 1 blank row with 0 rate, replace it
      const isOnlyBlankRow =
        prev.line_items.length === 1 &&
        !prev.line_items[0].item_id &&
        !prev.line_items[0].name &&
        Number(prev.line_items[0].rate) === 0;

      const updatedLineItems = isOnlyBlankRow
        ? newItems
        : [...prev.line_items, ...newItems];

      return {
        ...prev,
        line_items: updatedLineItems,
      };
    });

    setIsPreviewOpen(false);
    setPreviewData(null);
    toast.success(`Imported ${newItems.length} items into quotation!`);
  }

  // Computed totals
  const subTotal = form.line_items.reduce((acc, item) => acc + item.quantity * item.rate, 0);
  const discountVal = parseFloat(form.discount_value) || 0;
  const discountAmount = form.discount_type === "percent" ? (subTotal * discountVal) / 100 : discountVal;
  const afterDiscount = subTotal - discountAmount;
  const taxTotal = form.line_items.reduce((acc, item) => {
    const lineAmount = item.quantity * item.rate;
    const taxPct = getTaxPercentage(item.tax_id);
    const lineTax = (lineAmount * taxPct) / 100;
    return acc + lineTax;
  }, 0);
  const shippingCharges = parseFloat(form.shipping_charges) || 0;
  const adjustment = parseFloat(form.adjustment) || 0;
  const total = afterDiscount + taxTotal + shippingCharges + adjustment;

  async function handleSaveQuotation(actionType = 'draft') {
    if (!form.customer_id) {
      showToast("Please select a customer before saving the quotation.", "error");
      return;
    }

    const rawItems = form.line_items || [];
    if (rawItems.length === 0) {
      showToast("Quotation must contain at least one line item.", "error");
      return;
    }

    // Validate that line items are not empty
    for (let i = 0; i < rawItems.length; i++) {
      const it = rawItems[i];
      const hasId = Boolean(it.item_id && String(it.item_id).trim());
      const hasName = Boolean(it.name && String(it.name).trim());
      const hasDesc = Boolean(it.description && String(it.description).trim());

      if (!hasId && !hasDesc && !hasName) {
        showToast(`Item #${i + 1}: Select an item or give a description to create the invoice/quotation.`, "error");
        return;
      }
    }

    try {
      setSaving(true);
      const url = editingId ? `/api/zoho/quotes/${editingId}` : "/api/zoho/quotes/create";
      const method = editingId ? "PUT" : "POST";

      const isSubmit = actionType !== 'draft';

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, actionType, isSubmit }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        const errorMsg = data.error || (typeof data === "string" ? data : "Failed to save quotation");
        showToast(errorMsg, "error");
        return;
      }
      showToast(`Quotation ${editingId ? "updated" : "created"} successfully!`);
      
      setEditingId(null);
      setForm(initialFormState);
      window.fetch('/api/sync/quotations', { method: 'POST', keepalive: true }).catch(() => {});
      router.push("/dashboard/quotations");
    } catch (err) {
      console.error(err);
      showToast("Something went wrong while saving the quotation", "error");
    } finally {
      setSaving(false);
    }
  }

  async function deleteQuotation(id) {
    if (!window.confirm("Delete this quotation? This cannot be undone.")) return;
    try {
      const res = await fetch(`/api/zoho/quotes/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        showToast(data.error || "Failed to delete", "error");
        return;
      }
      showToast("Quotation deleted successfully");
      fetchQuotes();
    } catch (err) {
      showToast("Failed to delete quotation", "error");
    }
  }

  return (
    <div className="bg-gray-50 w-full min-h-screen relative">
          <div className="w-full min-h-full relative">
            <div className="flex justify-between items-center px-4 md:px-8 py-4 border-b border-gray-200 sticky top-0 bg-white z-10 shadow-sm">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-gray-600" />
                <h2 className="text-xl font-semibold text-gray-800 tracking-tight">
                  {editingId ? "Edit Estimate" : "New Estimate"}
                </h2>
              </div>
              <button
                onClick={() => router.push('/dashboard/quotations')}
                className="p-1.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
              >
                <X size={24} />
              </button>
            </div>

            <div className="max-w-[1200px] mx-auto py-8 px-6 pb-40">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-y-6 gap-x-8 mb-12">
                <div className="md:col-span-3 flex items-center md:justify-end">
                  <label className="text-sm font-medium text-red-500">Customer Name*</label>
                </div>
                <div className="md:col-span-6 flex items-center">
                  <SearchableSelect
                    options={customers.map((c) => {
                      const name = c.customer_name || c.contact_name || "";
                      return {
                        value: c.zoho_customer_id || c._id,
                        label: name + (c.company_name && c.company_name !== name ? ` (${c.company_name})` : "")
                      };
                    })}
                    value={form.customer_id}
                    onChange={(val) => {
                      const selected = customers.find((c) => (c.zoho_customer_id || c._id) === val);
                      const gstNo = (selected?.gst_no || selected?.rawZohoData?.gst_no || "").trim();
                      const gst18Tax = taxes.find(t => t.tax_name === "GST18" || (t.tax_name?.includes("GST") && !t.tax_name?.includes("IGST") && t.tax_percentage === 18));
                      const igst18Tax = taxes.find(t => t.tax_name === "IGST18" || (t.tax_name?.includes("IGST") && t.tax_percentage === 18));
                      const defaultTaxId = gstNo.startsWith("33")
                        ? (gst18Tax ? (gst18Tax.zoho_tax_id || gst18Tax.tax_id || gst18Tax._id) : "")
                        : (igst18Tax ? (igst18Tax.zoho_tax_id || igst18Tax.tax_id || igst18Tax._id) : "");

                      setForm((prev) => ({
                        ...prev,
                        customer_id: val,
                        customer_name: selected?.customer_name || selected?.contact_name || "",
                        currency_code: selected?.currency_code || selected?.rawZohoData?.currency_code || "INR",
                        default_tax_id: defaultTaxId,
                        line_items: prev.line_items.map(item => ({
                          ...item,
                          tax_id: defaultTaxId
                        }))
                      }));
                    }}
                    placeholder="Select or add a customer"
                    className="w-full border border-gray-300 rounded-l-md text-sm px-3 py-2 text-gray-700 bg-white focus:border-blue-500 outline-none"
                  />
                  <button className="bg-blue-500 hover:bg-blue-600 p-2 rounded-r-md text-white transition-colors">
                    <Search size={18} />
                  </button>
                </div>
                <div className="md:col-span-3"></div>

                <div className="md:col-span-3 flex items-center md:justify-end">
                  <label className="text-sm font-medium text-red-500">Estimate#*</label>
                </div>
                <div className="md:col-span-6 flex gap-3">
                  <input type="text" value="Default Transaction Series" readOnly className="w-1/2 border border-gray-300 rounded-md text-sm px-3 py-2 bg-gray-50 text-gray-500 outline-none" />
                  <input type="text" value={form.estimate_number || ""} onChange={(e) => setForm({ ...form, estimate_number: e.target.value })} className="w-1/2 border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500" placeholder="e.g. EST-0001" />
                </div>
                <div className="md:col-span-3"></div>

                <div className="md:col-span-3 flex items-center md:justify-end"><label className="text-sm font-medium text-gray-700">Reference#</label></div>
                <div className="md:col-span-6"><input type="text" name="reference_number" value={form.reference_number} onChange={handleChange} className="w-full border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500" /></div>
                <div className="md:col-span-3"></div>

                {/* <div className="md:col-span-3"></div> */}

                <div className="md:col-span-3 flex items-center md:justify-end"><label className="text-sm font-medium text-red-500">Estimate Date*</label></div>
                <div className="md:col-span-6 flex gap-6 items-center">
                  <input type="date" name="date" value={form.date} onChange={handleChange} className="flex-1 border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500" />
                  <label className="text-sm font-medium text-gray-700 whitespace-nowrap">Expiry Date</label>
                  <input type="date" name="expiry_date" value={form.expiry_date} onChange={handleChange} className="flex-1 border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500" />
                </div>
                <div className="md:col-span-3"></div>

                <div className="md:col-span-12 border-t border-gray-100 my-4"></div>

                <div className="md:col-span-3 flex items-center md:justify-end"><label className="text-sm font-medium text-red-500">Salesperson*</label></div>
                <div className="md:col-span-6">
                  <select name="salesperson" value={form.salesperson || ""} onChange={handleChange} className="w-full border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500 bg-white">
                    <option value="">Select or Add Salesperson</option>
                    <option value="Gowtham N">Gowtham N</option>
                    <option value="Deepak R S">Deepak R S</option>
                    <option value="Srinath S">Srinath S</option>
                    <option value="Abdul Hafeez">Abdul Hafeez</option>
                    <option value="Santhiya">Santhiya</option>
                    <option value="Bharani Shree">Bharani Shree</option>

                    {/* {users.map(u => (
                      <option key={u._id} value={u._id}>{u.name}</option>
                    ))} */}
                  </select>
                </div>
                <div className="md:col-span-3"></div>

                <div className="md:col-span-12 border-t border-gray-100 my-4"></div>

                <div className="md:col-span-3 flex items-center md:justify-end"><label className="text-sm font-medium text-gray-700">EPC/ Customer</label></div>
                <div className="md:col-span-3">
                  <input type="text" name="epc_customer" value={form.epc_customer || ""} onChange={handleChange} className="w-full border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500" />
                </div>
                <div className="md:col-span-2 flex items-center md:justify-end"><label className="text-sm font-medium text-gray-700">Project</label></div>
                <div className="md:col-span-4">
                  <input type="text" name="project" value={form.project || ""} onChange={handleChange} className="w-full border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500" />
                </div>

                <div className="md:col-span-3 flex items-center md:justify-end"><label className="text-sm font-medium text-gray-700">End User</label></div>
                <div className="md:col-span-3">
                  <input type="text" name="end_user" value={form.end_user || ""} onChange={handleChange} className="w-full border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500" />
                </div>
                <div className="md:col-span-2 flex items-center md:justify-end"><label className="text-sm font-medium text-red-500">Market Segment *</label></div>
                <div className="md:col-span-4">
                  <select name="market_segment" value={form.market_segment || ""} onChange={handleChange} className="w-full border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500 bg-white">
                    <option value="">Select Market Segment</option>
                    <option value="Oil & Gas">Oil & Gas</option>
                    <option value="Marine & Offshore">Marine & Offshore</option>
                    <option value="Water & Waste Water Treatment">Water & Waste Water Treatment</option>
                    <option value="General Industry">General Industry</option>
                    <option value="HVAC">HVAC</option>
                    <option value="Chemical & Petrochemical">Chemical & Petrochemical</option>
                    <option value="Pharmaceutical">Pharmaceutical</option>
                    <option value="Mining and Cement / Steel">Mining and Cement / Steel</option>
                    <option value="Energy">Energy</option>
                    <option value="Fire Fighting">Fire Fighting</option>
                    <option value="Food & Pharma">Food & Pharma</option>
                    <option value="Paper / Pulp / Sugar">Paper / Pulp / Sugar</option>
                    <option value="Building Solutions">Building Solutions</option>
                    <option value="Textile">Textile</option>
                  </select>
                </div>

                <div className="md:col-span-3 flex items-center md:justify-end"><label className="text-sm font-medium text-red-500">Estimated Margin *</label></div>
                <div className="md:col-span-3">
                  <div className="flex items-center border border-gray-300 rounded-md bg-white">
                    <input type="text" name="estimated_margin" value={form.estimated_margin || ""} onChange={handleChange} className="w-full border-none rounded-l-md text-sm px-3 py-2 outline-none focus:ring-0" />
                    <span className="bg-gray-50 text-gray-500 px-3 py-2 border-l border-gray-300 text-sm">%</span>
                  </div>
                </div>
                <div className="md:col-span-6"></div>

                <div className="md:col-span-12 border-t border-gray-100 my-4"></div>

                <div className="md:col-span-3 flex items-center md:justify-end"><label className="text-sm font-medium text-gray-700">Subject</label></div>
                <div className="md:col-span-6"><input type="text" name="subject" value={form.subject} onChange={handleChange} placeholder="Let your customer know what this Estimate is for" className="w-full border border-gray-300 rounded-md text-sm px-3 py-2 outline-none focus:border-blue-500" /></div>
                <div className="md:col-span-3"></div>
              </div>

              {/* Quotation Items Header & Excel Bulk Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                <div>
                  <h3 className="text-base font-semibold text-gray-800 flex items-center gap-2">
                    Quotation Items
                    <span className="text-xs font-normal text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                      {form.line_items.length} {form.line_items.length === 1 ? "item" : "items"}
                    </span>
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Add items manually below or use Excel to import in bulk
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    disabled={downloadingTemplate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 hover:text-blue-600 transition-colors shadow-xs disabled:opacity-60 cursor-pointer"
                    title="Download Excel template containing all Zoho Books items"
                  >
                    <DownloadCloud size={14} className={downloadingTemplate ? "animate-bounce text-blue-600" : "text-gray-500"} />
                    {downloadingTemplate ? "Generating..." : "Download Excel Template"}
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingExcel}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 active:scale-[0.98] transition-all shadow-xs disabled:opacity-60 cursor-pointer"
                    title="Upload completed Excel template to import multiple items"
                  >
                    <UploadCloud size={14} className={uploadingExcel ? "animate-spin" : ""} />
                    {uploadingExcel ? "Reading Excel..." : "Import Excel File"}
                  </button>

                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileSelected}
                    accept=".xlsx, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="hidden"
                  />
                </div>
              </div>

              <div className="mb-6 bg-white border border-gray-200 rounded-lg shadow-sm overflow-visible">
                <table className="w-full text-left">
                  <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3.5 font-medium w-14 text-center rounded-tl-lg">S.No</th>
                      <th className="px-5 py-3.5 font-medium">Item Details</th>
                      <th className="px-5 py-3.5 font-medium w-32 text-right">Quantity</th>
                      <th className="px-5 py-3.5 font-medium w-40 text-right">Rate</th>
                      <th className="px-5 py-3.5 font-medium w-40 text-right">Tax</th>
                      <th className="px-5 py-3.5 font-medium w-32 text-right">Amount</th>
                      <th className="px-3 py-3.5 w-12 rounded-tr-lg"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {form.line_items.map((item, index) => {
                      const lineAmount = item.quantity * item.rate;
                      const lineTaxPct = getTaxPercentage(item.tax_id);
                      const lineTax = (lineAmount * lineTaxPct) / 100;
                      return (
                        <tr key={index} className="hover:bg-gray-50 transition-colors group">
                          <td className="px-4 py-3 align-top text-center text-sm font-medium text-gray-500 pt-4">
                            {index + 1}
                          </td>
                          <td className="px-5 py-3 align-top">
                            <SearchableSelect
                              options={items.map(zohoItem => {
                                const rawData = zohoItem.rawZohoData || zohoItem;
                                const availableForSale = rawData.available_for_sale ?? zohoItem.available_stock ?? 0;
                                return {
                                  value: zohoItem.zoho_item_id || zohoItem.item_id || zohoItem._id,
                                  label: zohoItem.name,
                                  rate: zohoItem.rate || zohoItem.purchase_rate || 0,
                                  availableForSale: availableForSale,
                                  unit: zohoItem.unit || rawData.unit || "pcs",
                                  isItem: true
                                };
                              })}
                              value={item.item_id || ""}
                              displayValueOverride={item.name}
                              onInputChange={(val) => {
                                handleItemChange(index, "name", val);
                                if (item.item_id) {
                                  handleItemChange(index, "item_id", "");
                                }
                              }}
                              onChange={(val) => {
                                const selectedItem = items.find(i => (i.zoho_item_id || i.item_id || i._id) === val);
                                const updated = [...form.line_items];
                                if (selectedItem) {
                                  updated[index] = {
                                    ...updated[index],
                                    item_id: val,
                                    name: selectedItem.name,
                                    description: selectedItem.description || selectedItem.purchase_description || "",
                                    rate: selectedItem.rate || selectedItem.purchase_rate || 0,
                                    tax_id: form.default_tax_id || updated[index].tax_id || ""
                                  };
                                } else {
                                  updated[index] = { ...updated[index], item_id: "", name: "", description: "", rate: 0 };
                                }
                                setForm(prev => ({ ...prev, line_items: updated }));
                              }}
                              placeholder="Select or type an item name..."
                              className="w-full bg-white border border-gray-200 rounded px-2 py-1.5 text-sm outline-none text-gray-800 font-medium focus:border-blue-500 mb-1"
                              footerAction={{
                                label: "Add new item +",
                                onClick: () => window.open('/dashboard/items/new', '_blank')
                              }}
                            />
                            <textarea
                              value={item.description || ""}
                              onChange={e => handleItemChange(index, "description", e.target.value)}
                              placeholder="Item description..."
                              className="w-full text-xs text-gray-500 bg-transparent border-0 focus:ring-0 outline-none resize-y-none mt-1"
                              rows={4}
                            />
                          </td>
                          <td className="px-5 py-3 align-top">
                            <input type="number" min="1" value={item.quantity} onChange={e => handleItemChange(index, "quantity", e.target.value)} className="w-full text-right bg-transparent border border-gray-200 rounded px-2 py-1 outline-none text-sm focus:border-blue-500" />
                          </td>
                          <td className="px-5 py-3 align-top">
                            <input type="number" min="0" step="any" value={item.rate} onChange={e => handleItemChange(index, "rate", e.target.value)} className="w-full text-right bg-transparent border border-gray-200 rounded px-2 py-1 outline-none text-sm focus:border-blue-500" />
                          </td>
                          <td className="px-5 py-3 align-top">
                            <select
                              value={item.tax_id || ""}
                              onChange={e => handleItemChange(index, "tax_id", e.target.value)}
                              className="w-full bg-transparent border border-gray-200 rounded px-2 py-1 outline-none text-sm text-gray-700 focus:border-blue-500"
                            >
                              <option value="">No Tax</option>
                              {taxes.map(t => {
                                const tid = t.zoho_tax_id || t.tax_id || t._id;
                                return (
                                  <option key={tid} value={tid}>{t.tax_name} ({t.tax_percentage}%)</option>
                                );
                              })}
                            </select>
                            {lineTax > 0 && <div className="text-xs text-green-600 mt-1 text-right">+{formatCurrency(lineTax, form.currency_code || "INR")}</div>}
                          </td>
                          <td className="px-5 py-3 align-top text-right text-sm text-gray-800 font-semibold pt-4">
                            {formatCurrency(lineAmount, form.currency_code || "INR")}
                          </td>
                          <td className="px-3 py-3 align-top text-center pt-4">
                            <button onClick={() => removeRow(index)} className="text-gray-400 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100">
                              <X size={18} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="bg-gray-50 px-5 py-3 border-t border-gray-200 flex items-center justify-between">
                  <button onClick={addRow} className="text-blue-600 hover:text-blue-800 hover:underline text-sm flex items-center font-medium transition-colors">
                    <Plus size={15} className="mr-1" /> Add New Row
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs text-gray-500 hover:text-blue-600 flex items-center gap-1.5 font-medium transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet size={13} className="text-gray-400" />
                    Or import items from Excel
                  </button>
                </div>
              </div>

              <div className="flex flex-col md:flex-row justify-between mt-8">
                <div className="w-full md:w-1/2 pr-8 space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Customer Notes</label>
                    <textarea value={form.notes} onChange={handleChange} name="notes" rows={4} className="w-full border border-gray-300 rounded-md p-3 text-sm outline-none focus:border-blue-500 text-gray-700 shadow-sm" placeholder="We thank you for your enquiry and look forward for your confirmation of order."></textarea>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Terms & Conditions</label>
                    <textarea value={form.terms} onChange={handleChange} name="terms" rows={5} className="w-full border border-gray-300 rounded-md p-3 text-sm outline-none focus:border-blue-500 text-gray-700 shadow-sm" placeholder="All our transactions are governed by TruFlow Solutions Pvt Ltd's General Terms and Conditions for Sale..."></textarea>
                  </div>
                </div>

                <div className="w-full md:w-[400px] bg-gray-50 p-6 rounded-lg border border-gray-200 shadow-sm h-fit">
                  <div className="flex justify-between items-center mb-5 text-sm">
                    <span className="font-semibold text-gray-700">Sub Total</span>
                    <span className="font-semibold text-gray-900">{formatCurrency(subTotal, form.currency_code || "INR")}</span>
                  </div>
                  <div className="flex justify-between items-center mb-5 text-sm">
                    <span className="text-gray-600">Discount</span>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center border border-gray-300 rounded overflow-hidden bg-white">
                        <input type="number" min="0" step="any" value={form.discount_value ?? ""} onChange={e => setForm(prev => ({ ...prev, discount_value: e.target.value }))} className="w-20 text-right px-2 py-1.5 text-sm outline-none" placeholder="0" />
                        <select
                          value={form.discount_type}
                          onChange={e => setForm(prev => ({ ...prev, discount_type: e.target.value }))}
                          className="bg-gray-100 text-gray-600 px-1 py-1.5 border-l border-gray-300 font-medium text-sm outline-none cursor-pointer"
                        >
                          <option value="percent">%</option>
                          <option value="amount">$</option>
                        </select>
                      </div>
                      <span className="text-red-500 font-medium w-24 text-right">-{formatCurrency(discountAmount, form.currency_code || "INR")}</span>
                    </div>
                  </div>
                  {taxTotal > 0 && (
                    <div className="flex justify-between items-center mb-5 text-sm">
                      <span className="text-gray-600">Tax</span>
                      <span className="text-green-600 font-medium">+{formatCurrency(taxTotal, form.currency_code || "INR")}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center mb-5 text-sm">
                    <span className="text-gray-600">Shipping Charges</span>
                    <div className="flex items-center gap-3">
                      <input type="number" step="any" value={form.shipping_charges || ""} onChange={e => setForm(prev => ({ ...prev, shipping_charges: e.target.value }))} className="w-24 border border-gray-300 rounded text-right px-3 py-1.5 text-sm outline-none bg-white" placeholder="0.00" />
                      <span className="text-gray-900 font-medium w-20 text-right">{formatCurrency(shippingCharges, form.currency_code || "INR")}</span>
                    </div>
                  </div>
                  <div className="flex justify-between items-center mb-5 text-sm">
                    <span className="text-gray-600">Adjustment</span>
                    <div className="flex items-center gap-3">
                      <input type="number" step="any" value={form.adjustment} onChange={e => setForm(prev => ({ ...prev, adjustment: e.target.value }))} className="w-24 border border-gray-300 rounded text-right px-3 py-1.5 text-sm outline-none bg-white" placeholder="0.00" />
                      <span className="text-gray-900 font-medium w-20 text-right">{formatCurrency(adjustment, form.currency_code || "INR")}</span>
                    </div>
                  </div>
                  <div className="flex justify-between items-center pt-5 border-t border-gray-200 mt-2">
                    <span className="text-base font-bold text-gray-900">Total ({form.currency_code || "INR"})</span>
                    <span className="text-xl font-bold text-gray-900">{formatCurrency(total, form.currency_code || "INR")}</span>
                  </div>
                </div>
              </div>

            </div>

            <div className="fixed bottom-0 left-0 md:left-64 right-0 bg-white border-t border-gray-200 px-4 md:px-8 py-4 flex justify-between items-center z-[60] shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
              <div className="flex gap-3 relative">
                <button onClick={() => handleSaveQuotation('draft')} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-md text-sm font-medium transition-colors shadow-sm">
                  {saving ? "Saving..." : "Save as Draft"}
                </button>
                {(canApprove || canSubmit) && (
                  <div className="relative">
                    <button
                      onClick={() => setDropdownOpen(!dropdownOpen)}
                      className="bg-gray-100 border border-gray-300 text-gray-800 hover:bg-gray-200 px-5 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-2"
                    >
                      Save and Send
                      <span className="text-xs text-gray-500">▼</span>
                    </button>

                    {dropdownOpen && (
                      <>
                        <div className="fixed inset-0 z-[65]" onClick={() => setDropdownOpen(false)}></div>
                        <div className="absolute bottom-full left-0 mb-1 bg-white border border-gray-200 rounded-md shadow-lg py-1 min-w-[160px] z-[70]">
                          {canApprove && (
                            <button
                              onClick={() => { setDropdownOpen(false); handleSaveQuotation('approve'); }}
                              className="w-full text-left px-4 py-2 text-sm font-medium text-white bg-blue-500 hover:bg-blue-600 border-b border-gray-100"
                            >
                              Save and Approve
                            </button>
                          )}
                          {canSubmit && (
                            <button
                              onClick={() => { setDropdownOpen(false); handleSaveQuotation('submit'); }}
                              className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                            >
                              Save and Submit
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
                <button onClick={() => router.push('/dashboard/quotations')} className="bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 px-5 py-2 rounded-md text-sm font-medium transition-colors">
                  Cancel
                </button>
              </div>
              <div className="text-sm text-gray-500 flex items-center gap-2">
                PDF Template: <span className="font-medium text-gray-800">Truflow Final</span> <a href="#" className="text-blue-600 hover:underline">Change</a>
              </div>
            </div>

            {/* Excel Bulk Import Preview Modal */}
            <ExcelImportPreviewModal
              isOpen={isPreviewOpen}
              onClose={() => {
                setIsPreviewOpen(false);
                setPreviewData(null);
              }}
              data={previewData}
              currencyCode={form.currency_code || "INR"}
              onConfirmImport={handleConfirmImport}
              onReupload={() => fileInputRef.current?.click()}
            />

          </div>
        </div>
  );
}