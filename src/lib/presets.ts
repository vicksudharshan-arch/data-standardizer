// "Exported from…" presets: a standard keyword set per kind of data, plus the
// column names each tool typically uses in its exports. Static text only —
// no connections, no credentials.
import { DEFAULT_KEYWORDS, normalize, type KeywordRule } from "./standardizer";

type Columns = Record<string, string[]>;
export type Preset = { id: string; tool: string; entity: string; columns: Columns };

const preset = (tool: string, entity: string, columns: Columns): Preset => ({
  id: `${tool}-${entity}`.toLowerCase(),
  tool,
  entity,
  columns,
});

const REGION = { city: ["City"], state: ["State/Region"], country: ["Country/Region"] };

export const PRESETS: Preset[] = [
  preset("Shopify", "Products", {
    product_id: ["Handle"],
    sku: ["Variant SKU"],
    product_name: ["Title"],
    description: ["Body (HTML)"],
    price: ["Variant Price"],
    compare_at_price: ["Variant Compare At Price"],
    inventory_quantity: ["Variant Inventory Qty"],
    vendor: ["Vendor"],
    category: ["Product Category", "Type"],
    tags: ["Tags"],
    barcode: ["Variant Barcode"],
    status: ["Status"],
  }),
  preset("Shopify", "Orders", {
    order_id: ["Name"],
    order_date: ["Created at"],
    full_name: ["Billing Name", "Shipping Name"],
    email: ["Email"],
    status: ["Financial Status"],
    fulfillment_status: ["Fulfillment Status"],
    sku: ["Lineitem sku"],
    product_name: ["Lineitem name"],
    quantity: ["Lineitem quantity"],
    price: ["Lineitem price"],
    subtotal: ["Subtotal"],
    tax: ["Taxes"],
    shipping: ["Shipping"],
    total: ["Total"],
    currency: ["Currency"],
    city: ["Shipping City", "Billing City"],
    country: ["Shipping Country", "Billing Country"],
  }),
  preset("Shopify", "Customers", {
    customer_id: ["Customer ID"],
    first_name: ["First Name"],
    last_name: ["Last Name"],
    full_name: [],
    email: ["Email"],
    phone: ["Phone", "Default Address Phone"],
    company: ["Default Address Company"],
    address: ["Default Address Address1"],
    city: ["Default Address City"],
    state: ["Default Address Province Code"],
    postal_code: ["Default Address Zip"],
    country: ["Default Address Country Code"],
    total_spent: ["Total Spent"],
    order_count: ["Total Orders"],
    tags: ["Tags"],
    notes: ["Note"],
    created_at: [],
  }),
  preset("HubSpot", "Contacts", {
    contact_id: ["Record ID"],
    first_name: ["First Name"],
    last_name: ["Last Name"],
    full_name: [],
    email: ["Email"],
    phone: ["Phone Number", "Mobile Phone Number"],
    job_title: ["Job Title"],
    company: ["Company Name", "Associated Company"],
    ...REGION,
    lifecycle_stage: ["Lifecycle Stage"],
    owner: ["Contact owner"],
    created_at: ["Create Date"],
  }),
  preset("HubSpot", "Companies", {
    company_id: ["Record ID"],
    company: ["Company name"],
    domain: ["Company Domain Name", "Website URL"],
    industry: ["Industry"],
    phone: ["Phone Number"],
    employee_count: ["Number of Employees"],
    annual_revenue: ["Annual Revenue"],
    ...REGION,
    owner: ["Company owner"],
    created_at: ["Create Date"],
  }),
  preset("HubSpot", "Deals", {
    deal_id: ["Record ID"],
    deal_name: ["Deal Name"],
    amount: ["Amount"],
    stage: ["Deal Stage"],
    pipeline: ["Pipeline"],
    close_date: ["Close Date"],
    company: ["Associated Company"],
    owner: ["Deal owner"],
    created_at: ["Create Date"],
  }),
  preset("Salesforce", "Accounts", {
    company_id: ["Account ID"],
    company: ["Account Name"],
    domain: ["Website"],
    industry: ["Industry"],
    phone: ["Phone"],
    employee_count: ["Employees"],
    annual_revenue: ["Annual Revenue"],
    city: ["Billing City"],
    state: ["Billing State/Province"],
    country: ["Billing Country"],
    owner: ["Account Owner"],
    created_at: ["Created Date"],
  }),
  preset("Salesforce", "Contacts", {
    contact_id: ["Contact ID"],
    first_name: ["First Name"],
    last_name: ["Last Name"],
    full_name: [],
    email: ["Email"],
    phone: ["Phone", "Mobile"],
    job_title: ["Title"],
    company: ["Account Name"],
    city: ["Mailing City"],
    state: ["Mailing State/Province"],
    country: ["Mailing Country"],
    lead_source: ["Lead Source"],
    owner: ["Contact Owner"],
    created_at: ["Created Date"],
  }),
  preset("Salesforce", "Opportunities", {
    deal_id: ["Opportunity ID"],
    deal_name: ["Opportunity Name"],
    amount: ["Amount"],
    stage: ["Stage"],
    close_date: ["Close Date"],
    probability: ["Probability (%)"],
    company: ["Account Name"],
    owner: ["Opportunity Owner"],
    created_at: ["Created Date"],
  }),
  preset("QuickBooks", "Customers", {
    customer_id: [],
    full_name: ["Display Name", "Customer"],
    company: ["Company Name"],
    email: ["Main Email"],
    phone: ["Main Phone"],
    address: ["Billing Address", "Billing Street"],
    city: ["Billing City"],
    state: ["Billing State"],
    postal_code: ["Billing ZIP"],
    country: ["Billing Country"],
    balance_due: ["Open Balance"],
    notes: ["Notes"],
    created_at: [],
  }),
  preset("QuickBooks", "Invoices", {
    invoice_id: ["Invoice No", "Num"],
    full_name: ["Customer"],
    email: ["Customer Email"],
    invoice_date: ["Invoice Date"],
    due_date: ["Due Date"],
    amount: ["Amount"],
    balance_due: ["Open Balance"],
    status: ["Status"],
    currency: [],
    notes: ["Memo/Description", "Memo"],
  }),
  preset("Stripe", "Customers", {
    customer_id: ["id"],
    full_name: ["Name"],
    email: ["Email", "Customer Email"],
    phone: ["Phone"],
    company: [],
    address: ["Address Line1"],
    city: ["Address City"],
    state: ["Address State"],
    postal_code: ["Address Zip"],
    country: ["Address Country"],
    notes: ["Description"],
    created_at: ["Created (UTC)"],
  }),
  preset("Stripe", "Payments", {
    payment_id: ["id"],
    amount: ["Amount"],
    currency: ["Currency"],
    status: ["Status"],
    customer_id: ["Customer ID"],
    email: ["Customer Email"],
    notes: ["Description"],
    payment_method: ["Card Brand"],
    fee: ["Fee"],
    created_at: ["Created date (UTC)", "Created (UTC)"],
  }),
];

export const GENERIC_PRESET = "generic";
export const OTHER_PRESET = "other";
export const GENERAL_OPTIONS = [
  { id: GENERIC_PRESET, label: "Google Sheets / Excel (generic)" },
  { id: OTHER_PRESET, label: "Other" },
];

export const PRESET_TOOLS = [...new Set(PRESETS.map((p) => p.tool))];
export const presetLabel = (id: string) => {
  const p = PRESETS.find((x) => x.id === id);
  return p ? `${p.tool} · ${p.entity}` : (GENERAL_OPTIONS.find((o) => o.id === id)?.label ?? id);
};

// Everyday alternatives for keywords the default vocabulary doesn't cover.
const EXTRA_SYNONYMS: Columns = {
  customer_id: ["customer number", "customer no", "cust id", "client id"],
  company_id: ["account id", "company number"],
  deal_id: ["opportunity id"],
  order_id: ["order number", "order no"],
  invoice_id: ["invoice number", "invoice no", "invoice #"],
  payment_id: ["charge id", "transaction id"],
  product_id: ["item id"],
  sku: ["item code", "product code", "stock code", "item number"],
  product_name: ["product", "product title", "item", "item name"],
  description: ["details"],
  price: ["unit price", "rate", "rrp", "msrp", "retail price", "sale price", "selling price"],
  compare_at_price: ["list price", "original price"],
  inventory_quantity: ["stock", "inventory", "qty on hand", "quantity on hand"],
  vendor: ["supplier", "brand", "manufacturer"],
  category: ["product type", "department"],
  tags: ["labels"],
  barcode: ["upc", "ean"],
  order_date: ["ordered at", "purchase date"],
  fulfillment_status: ["shipping status"],
  subtotal: ["sub total"],
  tax: ["vat", "sales tax"],
  shipping: ["shipping cost", "delivery"],
  total: ["order total", "grand total", "total amount"],
  currency: ["currency code"],
  job_title: ["position", "role"],
  lifecycle_stage: ["lead status"],
  lead_source: ["source"],
  owner: ["assigned to", "account manager", "rep"],
  domain: ["website", "url", "web site"],
  industry: ["sector"],
  employee_count: ["employees", "number of employees", "headcount"],
  annual_revenue: ["revenue", "yearly revenue"],
  deal_name: ["opportunity", "deal"],
  stage: ["deal stage", "pipeline stage"],
  close_date: ["closing date", "expected close"],
  probability: ["win probability", "likelihood"],
  invoice_date: ["issue date", "issued"],
  due_date: ["due", "payment due"],
  balance_due: ["balance", "outstanding"],
  payment_method: ["method", "card type"],
  fee: ["fees", "processing fee"],
  order_count: ["orders"],
  total_spent: ["lifetime value", "ltv"],
};

const compact = (s: string) => normalize(s).replace(/\s+/g, "");
const unique = (items: string[]) => {
  const seen = new Set<string>();
  return items.filter((s) => {
    const key = compact(s);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** The standard keywords a preset pre-loads; the tool's own column names come first as alternatives. */
export function presetKeywords(id: string): KeywordRule[] {
  const found = PRESETS.find((p) => p.id === id);
  if (!found) return DEFAULT_KEYWORDS;

  // A tool's own column name always beats a generic alternative for another keyword.
  const claimed = new Map<string, string>();
  for (const [standard, aliases] of Object.entries(found.columns)) {
    for (const a of aliases) if (!claimed.has(compact(a))) claimed.set(compact(a), standard);
  }
  return Object.entries(found.columns).map(([standard, aliases]) => {
    const generic = [
      ...(DEFAULT_KEYWORDS.find((k) => k.standard === standard)?.synonyms ?? []),
      ...(EXTRA_SYNONYMS[standard] ?? []),
    ].filter((s) => (claimed.get(compact(s)) ?? standard) === standard);
    return { standard, synonyms: unique([...aliases, ...generic]) };
  });
}

/** Typical export column → standard keyword pairs, shown as editable suggestions. */
export function presetHints(id: string): { source: string; standard: string }[] {
  const found = PRESETS.find((p) => p.id === id);
  if (!found) return [];
  return Object.entries(found.columns)
    .filter(([standard, aliases]) => aliases[0] && compact(aliases[0]) !== compact(standard))
    .map(([standard, aliases]) => ({ source: aliases[0] ?? "", standard }));
}
