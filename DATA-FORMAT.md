# Wardrobe data

This private repo holds one person's closet for the Wardrobe app: what they own, their pictures and what they wore. Every linked device reads from it and saves to it. **Keep it private.**

You can also add or change clothes by committing here. The app picks changes up at its next sync (when it's opened, or within a minute while open) and combines them with edits made on a device, field by field.

## Files

| Path | What it is |
| --- | --- |
| `items/<id>.json` | One item of clothing |
| `images/<image id>.webp` | One picture (`.png` and `.jpg` work too) |
| `wears/<id>.json` | One logged outfit |
| `orders/<type>.json` | The hand-made order of a category: `{"ids": [...]}`. Items not listed go at the end |
| `wants/<id>.json` | One thing to buy: `{"name", "note", "price", "bought", "addedAt"}`. `price` is the budget, a number or `null`. `bought` is `true` once ticked off |
| `settings/rules.json` | Which style rules are off, such as `{"football": false}` |

File names use only letters, numbers, `-` and `_`. An image id is 8 to 64 characters long.

## An item

```json
{
  "addedAt": "2026-01-31T12:00:00.000Z",
  "boughtWhen": "", "boughtWhere": "", "brand": "", "size": "", "fitNotes": "",
  "colours": ["navy"],
  "imageId": "a1b2c3d4e5f60718", "thumbId": "b1b2c3d4e5f60718",
  "name": "Navy chore jacket",
  "occasions": ["everyday"],
  "owned": 1, "price": null,
  "type": "layer", "warmth": "medium"
}
```

- `type`: `top`, `jumper` (also overshirts), `bottoms`, `shoes`, `layer` (jackets, coats) or `accessory`.
- `colours`: main one first, from `black`, `grey`, `white`, `off-white`, `cream`, `beige`, `tan`, `brown`, `navy`, `blue`, `light blue`, `green`, `olive`, `yellow`, `orange`, `red`, `burgundy`, `pink`, `purple`.
- `occasions`: any of `everyday`, `night`, `interview`, and the sports `gym`, `golf`, `sport` (general). An item with only sports stays out of normal outfits and shows under Sport.
- `warmth`: `light`, `medium`, `warm` or `""`.
- `wornOn` (accessories, optional): `head`, `face`, `neck`, `wrist`, `hand`, `waist` or `carried`, which is where the outfit shows it. Missing or `""` means it's read from the name.
- `opening` (jackets, optional): `{"of": imageId, "points": [[x, y], ...]}`, an outline around what shows inside the collar (back of the collar, lining, label), as fractions of the picture. When the jacket is worn in the outfit, that part is cut away and the clothes under it show there. Leave it out for a jacket zipped to the top.
- `price` is a number for one, or `null`. `owned` is how many identical ones there are. `gift` (optional) is `true` for something given to the owner: it shows as a gift, with no price or cost per wear.
- The app reads the name for its pairing rules, so say so in it: "football shirt", "shorts", "check", "striped".
- Pictures: `imageId` is the item cut out on a transparent background, trimmed to its edges, 1000px on its longest side. `thumbId` is the same at 480px. Both WebP, quality 90.
- Optional: `backImageId` (back view), `originalImageId` (before the background was removed), `pinned` (`true` puts it first in its row), `keep` (`true` means never suggest selling it), `neck` (`{"of": imageId, "l", "r", "t", "b"}`, the neck opening of a jumper or the whole collar of a top, as fractions of the picture).
- `wornImageId` and `wornThumbId` (optional): a second picture, used only in the outfit, such as shoes seen from above when the main picture is from the side. Same sizes as `imageId` and `thumbId`. Everywhere else shows the main picture. `neck` and `opening` can be traced on it by giving its id in `of`.
- Overshirts, optional: `openImageId` and `openThumbId` (worn open), `insideId` (a mask of the gap, same shape as the open view), `frontId` (its front panels alone), `buttoned` (`true` when worn done up).

## Adding an item

1. Pull first. Check that `items/` doesn't already have it.
2. Make the two pictures and give each a new random id, such as the output of `openssl rand -hex 16`. **Never reuse or overwrite an image file**: a changed picture is a new file with a new id.
3. Put the pictures in `images/` and the record in `items/<short-name>.json`.
4. Commit pictures and record **together**, straight to the default branch, and push. If the push is refused, a device saved first: pull with rebase and push again. Never force-push.

## Changing or removing an item

- Edit only the fields you mean to change and leave the rest, unknown ones included. The owner fills in brand, size, price and shop in the app, so an empty field may just not be known here.
- For a new picture, add the new files, point `imageId` and `thumbId` at them, remove `neck`, and delete the old files in the same commit.
- To remove an item, delete its record and its pictures in one commit. Logged outfits keep its id and show "Deleted item".

## A logged outfit

`{"date": "2026-01-31", "itemIds": ["..."], "occasion": "everyday", "weather": ["cold"], "note": "", "loggedAt": "2026-01-31T08:00:00.000Z"}`. `weather` is any of `cold`, `mild`, `warm`, `wet`. Times worn and cost per wear are always worked out from these files, never stored.

Keep this repo free of Actions workflows and Git LFS. It needs neither.
