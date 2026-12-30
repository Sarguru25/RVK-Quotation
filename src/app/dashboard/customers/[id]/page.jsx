import { getCustomerById } from "@/lib/zoho/customers";
import dbConnect from "@/lib/db";
import Customer from "@/models/Customer";
import CustomerView from "./CustomerView";

function hasAnyAddressValue(addr) {
  if (!addr || typeof addr !== "object") return false;
  return ["attention", "address", "street2", "city", "state", "zip", "country", "phone"].some(
    (k) => addr[k] && String(addr[k]).trim() !== ""
  );
}

async function getCustomer(id) {
  try {
    await dbConnect();
    let dbCustomer = await Customer.findOne({
      $or: [
        { zoho_customer_id: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    }).lean();

    if (!dbCustomer) {
      throw new Error("Customer not found in database");
    }

    // Hydrate full customer details (billing_address, shipping_address, contact_persons, tags) from Zoho if missing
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

    // Always prefer rawZohoData to maintain compatibility with existing Zoho-based frontend components,
    // but merge with the main document so we have the MongoDB _id and other local fields
    const merged = {
      ...(dbCustomer.rawZohoData || {}),
      ...dbCustomer,
    };
    
    // Serialize to remove ObjectIds and Dates for Next.js Client Components
    return JSON.parse(JSON.stringify(merged));
  } catch (error) {
    console.error("Customer Fetch Error:", error);
    throw new Error("Failed to fetch customer");
  }
}

export default async function CustomerDetailsPage({ params }) {
  const { id } = await params;
  const customer = await getCustomer(id);

  return <CustomerView customer={customer} customerId={id} />;
}