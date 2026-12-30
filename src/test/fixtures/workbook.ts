// Made-up three-sheet product workbook: every sheet words the same fields differently.
import * as XLSX from "xlsx";

export function threeSheetWorkbook(): ArrayBuffer {
  const warehouse = XLSX.utils.aoa_to_sheet([
    ["Warehouse stock, spring"],
    [],
    ["PRODUCT_ID", "Product Description", "Dept", "RRP", "Date Added", "Supplier"],
    ["hg1017", "Maple Chopping Board", "KITCHEN", 14, 46107, "MAPLE & CO"],
    ["HG-1018", "Ceramic  Mug ", "Kitchen", 9.5, 46115, "Maple & Co"],
    ["HG-1019", "Linen Apron", "kitchen", 1200, 46127, "Fieldnote Goods"],
    ["HG-1020", "Desk Lamp", "OFFICE", null, 46144, "Brightside"],
    ["HG-1017", "Maple Chopping Board", "Kitchen", 14, 46107, "Maple & Co"],
  ]);
  for (const ref of ["E4", "E5", "E6", "E7", "E8"]) (warehouse[ref] as XLSX.CellObject).z = "m/d/yy";
  const shop = XLSX.utils.aoa_to_sheet([
    ["Variant SKU", "Item Name", "Category Name", "Variant Price", "Created", "Vendor"],
    ["hg1021", "soy candle", "home", "$32.50", "May 29 2026", "brightside"],
    ["hg1022", "Brass Hook", "Home", "USD 7.25", "2026-06-01", "Fieldnote Goods"],
    ["hg1019", "Linen Apron XL", "Kitchen", "1,250.00", "15/04/2026", "Fieldnote Goods"],
    ["hg1023", "Notebook Set", "office", "N/A", "June 3, 2026", null],
  ]);
  const legacy = XLSX.utils.aoa_to_sheet([
    ["id", "Title", "Product Type", "Unit Cost", "added_on", "brand"],
    ["HG-1024", "Travel Flask", "Outdoor", 18, "2026-06-10", "Brightside"],
    ["HG1025", "Wool Throw", "HOME", "45.00", "10/06/2026", "Fieldnote goods"],
    ["HG-1026", "O'Reilly's tote, large", null, 12.5, "2026-06-12", "O'Reilly & Sons"],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, warehouse, "Warehouse");
  XLSX.utils.book_append_sheet(book, shop, "Shop");
  XLSX.utils.book_append_sheet(book, legacy, "Legacy");
  return XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

// The two-sheet export from a real bug report: the second sheet says PRODUCT_ID and
// Product Description where the first says item_code and Item Name.
export function shopSupplierWorkbook(): ArrayBuffer {
  const shop = XLSX.utils.aoa_to_sheet([
    ["Item Name", "item_code", "Dept", "Unit Cost/Price", "Stock On Hand", "Supplier Name", "Date Added"],
    ["Maple Chopping Board", "hg1017", "KITCHEN", "$14.00", 12, "MAPLE & CO", "2026-03-26"],
    ["Ceramic Mug", "hg1018", "Kitchen", "9.50", 40, "Maple & Co", "03/04/2026"],
    ["Desk Lamp", "HG-1020", "OFFICE", "USD 32.00", 0, "Brightside", "2 May 2026"],
  ]);
  const supplier = XLSX.utils.aoa_to_sheet([
    ["PRODUCT_ID", "Product Description", "Category Name", "RRP", "QTY", "Vendor", "Created At"],
    ["HG-1021", "Soy Candle", "home", 32.5, 18, "brightside", "2026-05-29"],
    ["hg1022", "Brass Hook", "Home", "7.25", 250, "Fieldnote Goods", "13/06/2026"],
    ["HG1023", "Notebook Set", "office", "N/A", 6, "Fieldnote Goods", "June 3, 2026"],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, shop, "Shop Export");
  XLSX.utils.book_append_sheet(book, supplier, "Supplier List");
  return XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}
