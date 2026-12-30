import { NextResponse } from "next/server";
import axios from "axios";
import { getZohoAccessToken } from "@/lib/zoho";
import { getCustomerById, getCurrencyIdByCode } from "@/lib/zoho/customers";
import dbConnect from "@/lib/db";
import Customer from "@/models/Customer";
import Tax from "@/models/Tax";
import { syncCustomers } from "@/lib/zoho-sync/syncCustomers";

const ZOHO_ORGANIZATION_ID = process.env.ZOHO_ORGANIZATION_ID;

function hasAnyAddressValue(addr) {
  if (!addr || typeof addr !== "object") return false;
  return ["attention", "address", "street2", "city", "state", "zip", "country", "phone"].some(
    (k) => addr[k] && String(addr[k]).trim() !== ""
  );
}

export async function GET(req, context) {
  try {
    const { id } = await context.params;
    await dbConnect();

    let dbCustomer = await Customer.findOne({
      $or: [
        { zoho_customer_id: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    }).lean();

    if (!dbCustomer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    // Zoho's list sync omits billing_address, shipping_address, contact_persons, and tags.
    // Self-heal by fetching full contact details from Zoho when missing.
    const needsFullFetch =
      dbCustomer.zoho_customer_id &&
      (!hasAnyAddressValue(dbCustomer.billing_address) ||
        !hasAnyAddressValue(dbCustomer.shipping_address) ||
        !dbCustomer.rawZohoData?.billing_address);

    if (needsFullFetch) {
      try {
        const fullContact = await getCustomerById(dbCustomer.zoho_customer_id);
        if (fullContact) {
          const updated = await Customer.findByIdAndUpdate(
            dbCustomer._id,
            {
              $set: {
                customer_name: fullContact.contact_name || dbCustomer.customer_name,
                company_name: fullContact.company_name || dbCustomer.company_name,
                email: fullContact.email ?? dbCustomer.email,
                phone: fullContact.phone ?? dbCustomer.phone,
                mobile: fullContact.mobile ?? dbCustomer.mobile,
                gst_no: fullContact.gst_no ?? dbCustomer.gst_no,
                tax_id: fullContact.tax_id ?? dbCustomer.tax_id,
                tax_name: fullContact.tax_name ?? dbCustomer.tax_name,
                tax_percentage: fullContact.tax_percentage ?? dbCustomer.tax_percentage,
                billing_address: fullContact.billing_address || dbCustomer.billing_address,
                shipping_address: fullContact.shipping_address || dbCustomer.shipping_address,
                contact_persons: fullContact.contact_persons || dbCustomer.contact_persons || [],
                currency_code: fullContact.currency_code || dbCustomer.currency_code,
                payment_terms: fullContact.payment_terms ?? dbCustomer.payment_terms,
                notes: fullContact.notes ?? dbCustomer.notes,
                tags: fullContact.tags || dbCustomer.tags || [],
                rawZohoData: fullContact,
              }
            },
            { returnDocument: 'after' }
          ).lean();
          if (updated) dbCustomer = updated;
        }
      } catch (zohoErr) {
        console.warn("Could not hydrate full customer from Zoho:", zohoErr.message);
      }
    }

    return NextResponse.json({
      ...(dbCustomer.rawZohoData || {}),
      ...dbCustomer,
    });
  } catch (error) {
    console.error("GET Customer Error:", error.message);
    return NextResponse.json(
      { error: "Failed to fetch customer" },
      { status: 500 }
    );
  }
}

export async function PUT(req, context) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    await dbConnect();

    // 1. Find the customer in DB
    const dbCustomer = await Customer.findOne({
      $or: [
        { zoho_customer_id: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    });

    if (!dbCustomer) {
      return NextResponse.json({ success: false, error: "Customer not found in local DB" }, { status: 404 });
    }

    const realZohoId = dbCustomer.zoho_customer_id;
    let zohoResponseData = body;

    // Resolve tax_id if Mongo ObjectId was sent
    let taxId = body.tax_id || undefined;
    if (taxId && /^[0-9a-fA-F]{24}$/.test(taxId)) {
      const taxDoc = await Tax.findById(taxId).lean();
      if (taxDoc?.zoho_tax_id) {
        taxId = taxDoc.zoho_tax_id;
      }
    }

    // 2. Try to update in Zoho if it's linked
    let tags = [];
    if (Array.isArray(body.tags) && body.tags.length > 0) {
      tags = body.tags.filter(t => t && t.tag_id && t.tag_option_id);
    }
    if (body.job_number_tag_option_id && !tags.some(t => t.tag_id === "2315070000000000333")) {
      tags.push({
        tag_id: body.job_number_tag_id || "2315070000000000333",
        tag_option_id: body.job_number_tag_option_id,
      });
    }
    if (body.market_segment_tag_option_id && !tags.some(t => t.tag_id === "2315070000000000335")) {
      tags.push({
        tag_id: body.market_segment_tag_id || "2315070000000000335",
        tag_option_id: body.market_segment_tag_option_id,
      });
    }

    const requestedCurrency = body.currency_code || dbCustomer.currency_code || "SGD";
    const currencyId = await getCurrencyIdByCode(requestedCurrency);

    if (realZohoId) {
      try {
        const accessToken = await getZohoAccessToken();
        const customerPayload = {
          contact_name: body.contact_name,
          company_name: body.company_name || body.contact_name,
          customer_sub_type: body.customer_sub_type || "business",
          email: body.email,
          phone: body.phone,
          mobile: body.mobile,
          salutation: body.salutation,
          first_name: body.first_name,
          last_name: body.last_name,
          notes: body.remarks ?? body.notes ?? "",
          language_code: body.language_code || "en",
          currency_code: requestedCurrency,
          ...(currencyId ? { currency_id: currencyId } : {}),
          payment_terms: parseInt(body.payment_terms) || 15,
          payment_terms_label: body.payment_terms == "100" ? "100% Advance" : body.payment_terms == "15" ? "Due on Receipt" : `Net ${body.payment_terms}`,
          is_portal_enabled: body.enable_portal ?? body.is_portal_enabled ?? false,
          billing_address: body.billing_address,
          shipping_address: body.shipping_address,
          tax_id: taxId || undefined,
          company_id: body.company_id || undefined,
          ...(Array.isArray(body.contact_persons)
            ? { contact_persons: body.contact_persons.filter(cp => cp.email || cp.first_name || cp.last_name) }
            : {}),
          ...(body.registration_no !== undefined
            ? {
                custom_fields: [
                  {
                    customfield_id: "2315070000000071093",
                    value: body.registration_no || ""
                  }
                ]
              }
            : {}),
          ...(tags.length > 0 ? { tags } : {}),
        };

        const response = await axios.put(
          `https://www.zohoapis.com/books/v3/contacts/${realZohoId}`,
          customerPayload,
          {
            headers: {
              Authorization: `Zoho-oauthtoken ${accessToken}`,
            },
            params: {
              organization_id: ZOHO_ORGANIZATION_ID,
            },
          }
        );
        zohoResponseData = response.data.contact;
      } catch (zohoError) {
        const zohoErrMsg = zohoError.response?.data?.message || zohoError.message;
        console.warn("Could not sync update with Zoho API:", zohoError.response?.data || zohoError.message);
        return NextResponse.json(
          { success: false, error: `Zoho Books update failed: ${zohoErrMsg}` },
          { status: zohoError.response?.status || 500 }
        );
      }
    }

    // 3. Update MongoDB cache
    const updatedCustomer = await Customer.findByIdAndUpdate(
      dbCustomer._id,
      {
        $set: {
          customer_name: zohoResponseData?.contact_name || body.contact_name || body.customer_name,
          company_name: zohoResponseData?.company_name || body.company_name || body.contact_name,
          email: zohoResponseData?.email ?? body.email,
          phone: zohoResponseData?.phone ?? body.phone,
          mobile: zohoResponseData?.mobile ?? body.mobile,
          currency_code: zohoResponseData?.currency_code || requestedCurrency,
          payment_terms: zohoResponseData?.payment_terms ?? (parseInt(body.payment_terms) || dbCustomer.payment_terms),
          notes: zohoResponseData?.notes ?? body.remarks ?? body.notes ?? dbCustomer.notes,
          billing_address: zohoResponseData?.billing_address || body.billing_address,
          shipping_address: zohoResponseData?.shipping_address || body.shipping_address,
          contact_persons: zohoResponseData?.contact_persons || body.contact_persons || dbCustomer.contact_persons || [],
          tax_id: taxId || zohoResponseData?.tax_id || dbCustomer.tax_id,
          tags: tags.length > 0 ? tags : (zohoResponseData?.tags || dbCustomer.tags || []),
          last_modified_time: new Date(),
          rawZohoData: { ...(dbCustomer.rawZohoData || {}), ...zohoResponseData }
        }
      },
      { returnDocument: 'after' }
    );

    const response = NextResponse.json({
      success: true,
      data: updatedCustomer,
    });
    
    syncCustomers('auto').catch(e => console.error("Auto-sync error:", e));
    
    return response;
  } catch (error) {
    console.error("PUT Customer Error:", error.message);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

export async function DELETE(req, context) {
  try {
    const { id } = await context.params;
    await dbConnect();

    // 1. Find the customer in DB
    const dbCustomer = await Customer.findOne({
      $or: [
        { zoho_customer_id: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    });

    if (!dbCustomer) {
      return NextResponse.json({ success: false, error: "Customer not found in local DB" }, { status: 404 });
    }

    const realZohoId = dbCustomer.zoho_customer_id;

    // 2. Try to delete from Zoho
    if (realZohoId) {
      try {
        const accessToken = await getZohoAccessToken();
        await axios.delete(
          `https://www.zohoapis.com/books/v3/contacts/${realZohoId}`,
          {
            headers: {
              Authorization: `Zoho-oauthtoken ${accessToken}`,
            },
            params: {
              organization_id: ZOHO_ORGANIZATION_ID,
            },
          }
        );
      } catch (zohoError) {
        console.warn("Could not delete from Zoho API:", zohoError.response?.data || zohoError.message);
      }
    }

    // 3. Delete from MongoDB
    await Customer.findByIdAndDelete(dbCustomer._id);

    const response = NextResponse.json({
      success: true,
      data: { message: "Deleted successfully" },
    });
    
    syncCustomers('auto').catch(e => console.error("Auto-sync error:", e));
    
    return response;
  } catch (error) {
    console.error("DELETE Customer Error:", error.message);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
