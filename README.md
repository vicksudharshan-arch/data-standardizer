# Excel & SQL Data Standardizer

**A client-side, zero-retention tool for standardizing, mapping, and merging Excel and SQL datasets.**

Excel & SQL Data Standardizer connects messy Excel spreadsheets with SQL databases, automatically normalizing flexible wording into standardized keywords—all without caching or storing sensitive data.

**Live App:** [flexi-sql-sync.lovable.app](https://flexi-sql-sync.lovable.app)

---

## Key Features
* **Keyword Standardization:** Maps flexible, inconsistent wording across spreadsheets into clean, standardized keywords.
* **SQL & Excel Merging:** Includes a dedicated **Import SQL Database** option to bring in existing SQL data alongside Excel files and ensure keywords match seamlessly before merging.
* **Zero-Retention Privacy:** Built with strict data protection in mind—no data caching, no backend storage, and no logging.
* **Ephemeral UI Display:** Generated tables exist strictly in the UI session. Once exported or downloaded, zero frontend or backend record of the input data remains.

---

## Built With
This project was built using [Lovable](https://lovable.dev). Continue developing or iterating in the [Lovable editor](https://lovable.dev/projects/f0c6affb-08d1-4d09-bba3-6847ef1143e2).

* **Ship faster:** Describe changes and let Lovable handle the code.
* **Stay in sync:** Every change made in Lovable is committed straight to this repository.
* **Full ownership:** Push to `main` on GitHub and your changes sync back into Lovable.

---

## Local Development
Prefer working locally? Make sure you have Node.js and npm installed (you can install them via [nvm](https://github.com/nvm-sh/nvm#installing-and-updating)).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
