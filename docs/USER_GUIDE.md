# AGS ERP — User Guide

## 🗂️ Where your data is

Everything you enter (products, customers, invoices, accounts, orders) is stored in **one file**, `erp.db`, on your PC — not inside the program folder:

```
C:\Users\<your user name>\AppData\Roaming\ags-erp\erp.db
```

**To open the folder:** press `Win + R`, type `%APPDATA%\ags-erp` and press Enter.

You can open `erp.db` read-only with any SQLite viewer (for example *DB Browser for SQLite*). **Do not edit it by hand** while the app is open.

## 🔄 Installing a new version

* Install the new version **over** the old one. The program files are replaced; **your `erp.db` stays where it is.**
* The app has **no automatic update**: download the installer from the project's **GitHub Releases** page.
* **Before you update, close the app and copy `erp.db` to a safe place** (another drive, a USB stick). This is your own safety copy.
* **The first start after an update may update your data once** (for example version 2.7.0 rounds old invoice totals and payments to whole rupees by at most ₹0.50 and corrects invoice statuses). It takes a few seconds and happens automatically. Before each step the app saves a copy next to the database, named `erp.db.backup-v…`.
* **If an error window appears at the first start:** do **not** keep working. Close the app, note the text of the message, put your safety copy back over `erp.db` and contact support.
* The release notes of each version (`docs/RELEASE_NOTES_<version>.md`) say exactly what changes in your data.

## 💾 Backups (recommended)

Close the app, then copy `erp.db` to another drive or to cloud storage — **at least once a week**, and always before an update. The `erp.db.backup-v…` files are created only during updates; they are not a weekly backup.

**To restore:** close the app, copy your backup over `%APPDATA%\ags-erp\erp.db`, start the app.

## ✨ Good to know in daily use (since 2.7.0)

* **Rates / prices** can have paise (for example ₹4.50). **Amounts you owe or are paid** (payments, ledger entries, packing / freight, order advances) are whole rupees. The invoice total is rounded once to a whole rupee.
* **Dates** are shown as `DD/MM/YYYY`.
* **The left menu** is a slim icon bar; point at it and it opens. The pin button keeps it open.
* **Printing:** in the print window choose A5 or A4 and the printer; *Save as PDF* shows where the file was saved.
* **Account ledgers:** an entry typed by hand can be edited or deleted on its own; an entry that belongs to an invoice is changed through the invoice.

## 🛠️ Troubleshooting

* **Can't find the database:** open `%APPDATA%\ags-erp`.
* **"Database is locked":** close every copy of the app (also in the system tray) and try again.
* **Damaged database / wrong numbers after an update:** close the app and restore your backup copy.
* **Going back to an older version:** reinstall the older installer **and** restore the backup you made before the update — the newer version may have rounded old amounts, and the older version does not know that.
* **Icon not showing:** restart Windows to refresh the icon cache.

## 📞 Support

1. Check this guide and the release notes first.
2. Note any message the app shows (a screenshot helps).
3. Open an issue on the project's GitHub page.

---

**Remember:** your data lives in `%APPDATA%\ags-erp` — keep a copy of it somewhere else.
