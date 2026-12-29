// Made-up three-source product set: different headers, mixed price and date
// formats, lower-case SKUs without hyphens, mixed capitals, repeated SKUs, blanks.
export const WAREHOUSE_CSV = `Item Code,Product Description,Department,RRP,Date Added,Supplier
HG-1017,Maple Chopping Board,KITCHEN,$14.00,26/03/2026,MAPLE & CO
HG-1018,Ceramic  Mug ,Kitchen,$9.50,03/04/2026,Maple & Co
HG-1019,Linen Apron,kitchen,"$1,200.00",15/04/2026,Fieldnote Goods
HG-1020,Desk Lamp,OFFICE,,02/05/2026,Brightside
HG-1021,Oak Tray,Home,$32.50,29/05/2026,Brightside
HG-1017,Maple Chopping Board,KITCHEN,$14.00,26/03/2026,MAPLE & CO
`;

export const SHOP_CSV = `SKU,Product Name,Category,Price,Created,Vendor
hg1022,soy candle,home,USD 32.5,May 29 2026,brightside
hg1023,Brass Hook,Home,7.25,2026-06-01,Fieldnote Goods
hg1018,Ceramic Mug,Kitchen,9.50,2026-04-03,Maple & Co
hg1024,Notebook Set,office,N/A,"June 3, 2026",
hg1019,Linen Apron XL,Kitchen,1250,2026-04-15,Fieldnote Goods
`;

export const STOCK_SQL = `CREATE TABLE stock (id VARCHAR(20), title TEXT, product_type TEXT, amount TEXT, added_on TEXT, brand TEXT);
INSERT INTO stock (id, title, product_type, amount, added_on, brand) VALUES
('HG-1025','Travel Flask','Outdoor','18','2026-06-10','Brightside'),
('HG-1026','Wool Throw','HOME','45.00','10/06/2026','Fieldnote goods'),
('HG1027','Canvas Tote',NULL,'12.5','2026-06-12',NULL),
('HG-1021','Oak Tray','Home','32.50','2026-05-29','Brightside'),
('XX-BAD-1','Mystery Item','Misc','twelve','sometime','O''Reilly & Sons');
`;
