# Memory book

A private guest book opened by a QR code. People add memories and photos from their phones, without an account, and can change only their own. The owner can change anything, set the main photo, close the book, and approve memories first, print the QR code sign or the whole book, and download a full backup.

- `index.html` is the whole page (no build step), served by GitHub Pages from `main`. `qrcode.js` is [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
- When `dates.js`, `tree.js`, `treeui.js`, `familyui.js`, `partui.js`, `gedcom.js`, `ownerui.js` or `accountui.js` changes, raise the `?v=` number on all of them in `index.html`, so phones do not mix old and new files.
- Family tree: `tree.js` works out who is related to whom, draws the tree and writes the GEDCOM file (check it with `node test/tree.test.js`); `treeui.js` is the screen. Only parents, children and partners are stored. Years are kept only for people who have passed away. Anyone who can open the tree can add people and fill in anyone's details; removing people or connections is for whoever added them, or the owner.
- Dates: `dates.js` holds birthdays, anniversaries and yahrzeits, with its own Hebrew calendar (`node test/dates.test.js`). The page and the server both use it. `familyui.js` has the calendar and the screens for adding many people or dates. Calendar apps read `?cal=<cal_key>` from the server function.
- Family lock: without the family key (from the family link, or from the password through `unlock`) the server sends only names and connections. `ownerui.js` has the lock, the owner's settings and the import screen.
- Importing: `gedcom.js` reads GEDCOM files on the device and matches people already on the tree (`node test/gedcom.test.js`). `tree_import` only adds, and fills in what is empty.
- Part of the tree: `partui.js` shows, saves, prints or shares only some people (`&see=` in a link). It never changes the tree. It also has the screen that puts brothers and sisters in age order (`rank`, oldest on the left; without one, birth years decide when all are known).
- Accounts and alerts: `accountui.js`, `sw.js` and `push.ts`. Accounts (`memory_accounts`: a name and a password) belong to this book only and need the family key to make. People choose which calendar dates to hear about, when and whose; `alerts_due` runs every hour and sends each person one alert a day at most, to the devices they turned on. Never send alerts about memories or changes to the tree. It shares no accounts, keys or devices with any other site.
- Undoing mistakes: `memory_undo` has each old version of a person or connection, and `memory_snapshots` a copy of everything each night, both for 30 days. Photo and voice files aren't copied.
- `supabase/memory_book.sql` makes the tables. They can't be reached with the public key.
- `supabase/functions/memory-book` does all the reading and writing and checks the keys (deployed with Verify JWT off). The deployed function is one line that imports a pinned commit of this file, so after changing it, deploy again with the new commit id.

**Never put a book's names, book key or owner key in this repo.** They live only in the database.
**Don't rename this repo:** printed QR codes point at its address.
