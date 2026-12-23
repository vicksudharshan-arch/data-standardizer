// Made-up sample data, generated in memory. No real people or companies.
import { GENERIC_PRESET, PRESETS } from "./presets";
import { parseSqlDump, type Dataset, type Row } from "./standardizer";

const FIRST = ["Ada", "Grace", "Linus", "Margaret", "Alan", "Katherine", "Dennis", "Barbara", "Tim", "Radia"];
const LAST = ["Okafor", "Lindqvist", "Marchetti", "O'Brien", "Tanaka", "Novak", "Haddad", "Silva", "Petrov", "Nguyen"];
const COMPANY = ["Northwind Traders", "Blue Heron Labs", "Cobalt & Finch", "Papaya Logistics", "Quill Studio", "Iron Lantern", "Sable Foods", "Kite Analytics", "Orchard Supply", "Tidewater Co"];
const PLACE: [string, string, string, string][] = [
  ["Lisbon", "Lisboa", "1100-148", "Portugal"],
  ["Austin", "TX", "73301", "USA"],
  ["Leeds", "West Yorkshire", "LS1 4AP", "United Kingdom"],
  ["Toronto", "ON", "M5H 2N2", "Canada"],
  ["Denver", "CO", "80202", "usa"],
  ["Munich", "Bavaria", "80331", "Germany"],
  ["Cork", "Munster", "T12 X70A", "Ireland"],
  ["Portland", "OR", "97205", "U.S.A."],
  ["Lyon", "Rhone", "69002", "France"],
  ["Perth", "WA", "6000", "Australia"],
];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PRODUCT = ["Canvas Tote", "Ceramic Mug", "Desk Lamp", "Wool Throw", "Notebook Set", "Travel Flask", "Linen Apron", "Oak Tray", "Soy Candle", "Brass Hook"];

const POOLS: Record<string, string[]> = {
  status: ["active", "Active", "PENDING", "closed", "paid"],
  fulfillment_status: ["fulfilled", "Unfulfilled", "partial"],
  stage: ["Prospecting", "proposal", "Negotiation", "Closed Won", "closed lost"],
  pipeline: ["Sales", "sales", "Renewals"],
  lifecycle_stage: ["lead", "Customer", "Opportunity", "subscriber"],
  lead_source: ["Web", "referral", "Trade Show", "web"],
  industry: ["Retail", "software", "Logistics", "Food & Beverage"],
  job_title: ["Operations Lead", "founder", "Head of Finance", "Buyer", "CTO"],
  vendor: ["Hearth & Loom", "hearth and loom", "Fieldnote Goods", "Brightside"],
  category: ["Home", "home", "Kitchen", "Stationery"],
  tags: ["new, featured", "sale", "", "gift"],
  currency: ["USD", "usd", "EUR", "USD"],
  payment_method: ["visa", "Mastercard", "amex", "VISA"],
  description: ["Hand finished", "Limited run", "", "Best seller"],
  notes: ["Prefers email", "", "VIP - call first", "follow up in Q3", "n/a"],
};

const MONEY = new Set(["price", "compare_at_price", "amount", "subtotal", "tax", "shipping", "total", "balance_due", "fee", "annual_revenue", "total_spent"]);
const COUNTS = new Set(["quantity", "inventory_quantity", "employee_count", "order_count", "probability"]);

const pick = <T,>(items: T[], i: number): T => items[i % items.length] as T;
const pad = (n: number) => String(n).padStart(2, "0");
const messy = (s: string, i: number) =>
  i % 4 === 1 ? s.toUpperCase() : i % 4 === 2 ? s.toLowerCase() : s;

function date(i: number) {
  const d = 1 + ((i * 3) % 27);
  const m = 1 + ((i * 5) % 12);
  if (i % 3 === 0) return `2025-${pad(m)}-${pad(d)}`;
  if (i % 3 === 1) return `${pad(d)}/${pad(m)}/2025`;
  return `${pick(MONTH, m - 1)} ${d}, 2025`;
}

function money(i: number) {
  const v = 19.5 + i * 37.25;
  if (i % 3 === 0) return v.toFixed(2);
  if (i % 3 === 1) return `$${v.toFixed(2)}`;
  return `${Math.round(v)} USD`;
}

function phone(i: number) {
  const n = String(5550100 + i * 7);
  if (i % 3 === 0) return `+1 (512) ${n.slice(0, 3)}-${n.slice(3)}`;
  if (i % 3 === 1) return `512.${n.slice(0, 3)}.${n.slice(3)}`;
  return `512${n}`;
}

export function sampleValue(standard: string, i: number): string {
  const first = pick(FIRST, i);
  const last = pick(LAST, i);
  const company = pick(COMPANY, i);
  const place = pick(PLACE, i);
  if (standard === "id" || standard.endsWith("_id")) {
    return `${standard === "id" ? "C" : standard.slice(0, 3).toUpperCase()}-${1001 + i}`;
  }
  if (/(_date|_at)$/.test(standard)) return date(i);
  if (MONEY.has(standard)) return money(i);
  if (COUNTS.has(standard)) return String(1 + ((i * 7) % 40));
  switch (standard) {
    case "first_name":
      return messy(first, i);
    case "last_name":
      return messy(last, i + 1);
    case "full_name":
      return i % 3 === 2 ? `${last}, ${first}` : messy(`${first} ${last}`, i);
    case "owner":
      return `${pick(FIRST, i + 4)} ${pick(LAST, i + 4)}`;
    case "email":
      return messy(`${first}.${last.replace(/[^a-z]/gi, "")}@example.com`, i + 2);
    case "phone":
      return phone(i);
    case "company":
      return messy(company, i + 3);
    case "domain":
      return `${company.toLowerCase().replace(/[^a-z]+/g, "")}.example`;
    case "address":
      return `${12 + i * 3} ${pick(["Mill Lane", "Harbor St", "Rua Nova", "Elm Ave"], i)}`;
    case "city":
      return messy(place[0], i + 1);
    case "state":
      return place[1];
    case "postal_code":
      return place[2];
    case "country":
      return place[3];
    case "sku":
      return i % 4 === 3 ? `sku ${200 + i}` : `SKU-${200 + i}`;
    case "barcode":
      return String(8412345000000 + i * 113);
    case "product_name":
      return messy(pick(PRODUCT, i), i);
    case "deal_name":
      return `${company} - ${pick(["Annual plan", "pilot", "Expansion"], i)}`;
    default:
      return POOLS[standard] ? pick(POOLS[standard], i) : `${standard.replace(/_/g, " ")} ${i + 1}`;
  }
}

type Table = { headers: string[]; rows: string[][] };

const table = (columns: [string, string][], from: number, count: number): Table => ({
  headers: columns.map(([, header]) => header),
  rows: Array.from({ length: count }, (_, n) =>
    columns.map(([standard]) => sampleValue(standard, from + n)),
  ),
});

const MESSY_CUSTOMERS: [string, string][] = [
  ["customer_id", "Customer No"],
  ["first_name", "Given Name"],
  ["last_name", "Surname"],
  ["email", "E-Mail"],
  ["phone", "Tel"],
  ["company", "Organisation"],
  ["city", "Town"],
  ["postal_code", "Zip Code"],
  ["country", "Nation"],
  ["created_at", "Signup Date"],
  ["notes", "Remarks"],
];

const SQL_CLIENTS: [string, string][] = [
  ["customer_id", "client_ref"],
  ["first_name", "fname"],
  ["last_name", "lname"],
  ["email", "email_address"],
  ["phone", "mobile"],
  ["company", "employer"],
  ["city", "locality"],
  ["postal_code", "postcode"],
  ["country", "country"],
  ["created_at", "created"],
  ["notes", "memo"],
];

export const SAMPLE_OPTIONS = [
  { id: GENERIC_PRESET, label: "Messy customers (generic)" },
  ...PRESETS.map((p) => ({ id: p.id, label: `${p.tool} · ${p.entity}` })),
];

/** Ten made-up rows using the column names that tool's export would have. */
export function presetSample(id: string): Table {
  const found = PRESETS.find((p) => p.id === id);
  if (!found) return table(MESSY_CUSTOMERS, 0, 10);
  const columns = Object.entries(found.columns)
    .filter(([, aliases]) => aliases[0])
    .map(([standard, aliases]): [string, string] => [standard, aliases[0] ?? standard]);
  return table(columns, 0, 10);
}

/** Two mismatched sources to harmonize: one spreadsheet-style, one read from SQL statements. */
export function trySampleDatasets(): Dataset[] {
  const sheet = table(MESSY_CUSTOMERS, 0, 10);
  const spreadsheet: Dataset = {
    id: `sample-${Math.random().toString(36).slice(2, 10)}`,
    origin: "spreadsheet",
    label: "sample-customers.xlsx",
    headers: sheet.headers,
    rows: sheet.rows.map((cells) => {
      const row: Row = {};
      sheet.headers.forEach((h, i) => (row[h] = cells[i] ?? ""));
      return row;
    }),
  };

  const sql = table(SQL_CLIENTS, 6, 8);
  const quote = (v: string) => (v === "" ? "NULL" : `'${v.replace(/'/g, "''")}'`);
  const statement = `INSERT INTO clients (${sql.headers.join(", ")}) VALUES\n${sql.rows
    .map((cells) => `  (${cells.map(quote).join(", ")})`)
    .join(",\n")};`;
  const fromSql = parseSqlDump(statement).map((ds) => ({
    ...ds,
    label: `sample-crm.sql · ${ds.label}`,
  }));
  return [spreadsheet, ...fromSql];
}
