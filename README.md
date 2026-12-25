# Wardrobe

Your clothes in one place. Slide through rows of tops, jumpers, bottoms and shoes, see the outfit laid out as worn, lock what you like and shuffle the rest. Log what you wear and see times worn and cost per wear.

**Open it: https://samwilliams2502.github.io/wardrobe/**

- **iPhone:** open the link in Safari, tap Share, then Add to Home Screen.
- **Windows, Mac, Android:** open it in Chrome or Edge and choose Install from the address bar or menu.

It's free, needs no account and works offline. It starts with sample clothes, which go when you add your first item.

## Where your clothes are kept

On your own device, and nowhere else unless you choose. There are no analytics and nothing is sent to the author.

To see the same closet on several devices, turn on syncing in Settings. It uses a **private GitHub repo of your own** and a key that opens only that repo. Set it up once, then link other devices by scanning a code. The app refuses to sync to a public repo. The key stays on your devices, and the link code contains it, so treat the code like a password.

Settings can also save everything to one backup file. If you don't sync, keep one: clearing your browser's data erases the closet.

## How it's built

Plain HTML, CSS and JavaScript with no build step, served by GitHub Pages from `main`. See `CLAUDE.md` for the layout of the code and `DATA-FORMAT.md` for how a synced closet is stored.

Includes [jsPDF](https://github.com/parallax/jsPDF) (MIT), [jsQR](https://github.com/cozmo/jsQR) (Apache 2.0), [QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), and the Newsreader and Figtree fonts (SIL Open Font License).
