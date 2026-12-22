# Memory book

A private guest book opened by a QR code. People add memories and photos from their phones, without an account, and can change only their own. The owner can change anything, set the main photo, close the book, and approve memories first, get phone alerts, print the QR code sign or the whole book, and download a full backup.

- `index.html` is the whole page (no build step), served by GitHub Pages from `main`. `qrcode.js` is [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
- `supabase/memory_book.sql` makes the tables. They can't be reached with the public key.
- `supabase/functions/memory-book` does all the reading and writing and checks the keys (deployed with Verify JWT off). The deployed function is one line that imports a pinned commit of this file, so after changing it, deploy again with the new commit id. Alerts go to the devices in `jg_push_subs` for the book's `owner_id`.

**Never put a book's names, book key or owner key in this repo.** They live only in the database.
**Don't rename this repo:** printed QR codes point at its address.
