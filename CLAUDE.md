# Notes for working on Wardrobe

- No build step, no Actions, no LFS. GitHub Pages serves `main` from the root.
- **Bump `VERSION` in `sw.js` with every change** to a served file, or installed copies keep the old one. New files go in its `FILES` list.
- **This repo is public.** Never commit anyone's clothes, pictures, sizes, names or keys, in tests and samples included. A closet lives in its owner's private repo.
- `data.js`: storage on the device (IndexedDB), syncing, link codes, backups. `app.js`: everything on screen. `sell.js`: the rules for what's worth selling, on their own so they can be tested. `images.js`: turns an upload into a cut-out and a small copy. `samples.js`: drawn placeholder clothes. `print/`: the PDF.
- Everything is saved on the device first and synced afterwards. Each document keeps `data` (now) and `base` (what the repo last had), and `merge()` combines changes field by field. Fields the app doesn't know are kept.
- Changing the stored format: update `DATA-FORMAT.md`, keep reading the old shape, and never rename a field.
- The key is only in `localStorage` under `wardrobe.link`. Keep it out of errors, logs, backups and the repo. The page's security policy allows only this site and `api.github.com`, so don't add outside scripts, fonts or images.
- Other apps share this address, so prefix cache and storage names with `wardrobe` and never clear anyone else's.
- Tests: `node test/sell.test.mjs` needs nothing installed; run it after any change to `sell.js`. `node test/sync.test.mjs` with Playwright installed. Set `CHROME` to a browser path and `PLAYWRIGHT_HOME` to the `node_modules` folder that has Playwright if it isn't found. Run those after any change to `data.js`.
