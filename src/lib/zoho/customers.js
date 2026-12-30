import { zohoFetch } from "./client";

let cachedCurrencies = null;
let currenciesFetchedAt = 0;

/**
 * Fetch all currencies configured in Zoho Books (cached for 10 minutes)
 */
export async function getCurrencies() {
  const now = Date.now();
  if (cachedCurrencies && now - currenciesFetchedAt < 10 * 60 * 1000) {
    return cachedCurrencies;
  }
  try {
    const data = await zohoFetch("/settings/currencies");
    const list = data.currencies || [];
    cachedCurrencies = list;
    currenciesFetchedAt = now;
    return list;
  } catch (err) {
    console.warn("Failed to fetch Zoho currencies:", err.message);
    return cachedCurrencies || [];
  }
}

/**
 * Resolve a currency_code (e.g. "USD", "SGD") to its Zoho currency_id
 */
export async function getCurrencyIdByCode(currencyCode) {
  if (!currencyCode) return null;
  const code = String(currencyCode).trim().toUpperCase();
  const currencies = await getCurrencies();
  const match = currencies.find(
    (c) => String(c.currency_code || "").trim().toUpperCase() === code
  );
  return match?.currency_id || null;
}

/**
 * Get all customers (contacts)
 */
export async function getCustomers(params = {}) {
  let allContacts = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const data = await zohoFetch("/contacts", { params: { ...params, page, per_page: 200 } });
    allContacts = allContacts.concat(data.contacts || []);
    
    if (data.page_context && data.page_context.has_more_page) {
      page++;
    } else {
      hasMore = false;
    }
  }

  return allContacts;
}

/**
 * Get a specific customer by ID
 */
export async function getCustomerById(id) {
  const data = await zohoFetch(`/contacts/${id}`);
  return data.contact;
}


/**
 * Create a new customer
 */
export async function createCustomer(customerData) {
  const data = await zohoFetch("/contacts", {
    method: "POST",
    body: customerData,
  });
  return data;
}

/**
 * Update an existing customer
 */
export async function updateCustomer(id, customerData) {
  const data = await zohoFetch(`/contacts/${id}`, {
    method: "PUT",
    body: customerData,
  });
  return data;
}

/**
 * Delete a customer
 */
export async function deleteCustomer(id) {
  const data = await zohoFetch(`/contacts/${id}`, {
    method: "DELETE",
  });
  return data;
}