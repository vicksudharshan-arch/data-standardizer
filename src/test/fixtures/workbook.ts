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
