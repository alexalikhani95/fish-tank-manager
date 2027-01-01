# UI refresh: approved design

Input for the spec, not the spec. The keeper approved this direction and palette on 2027-01-01 ("yes, build it").
Mockups of all eight screens: [mockups.html](mockups.html) (open in a browser). They are the visual reference;
their data and the drawn tank scenes are stand-ins.

## Settled by the keeper

- The overall look and layout in the mockups.
- The palette below, with blue as the main colour (replaces the current green).
- Water changes and water tests share one history on the Tank page, newest first.

Dark mode was offered as a later step and is not part of this work.

## Palette

Define once as theme tokens; screens use tokens, never raw colours. `web/theme.ts` holds the PWA theme colour
and must match.

| Name      | Value     | Only used for                                      |
| --------- | --------- | -------------------------------------------------- |
| Deep blue | `#0B5FB8` | Main buttons, links, icons, water-change markers   |
| Pale blue | `#DCEBF7` | Second buttons, icon backgrounds, "saved" messages |
| Ink       | `#10252D` | Headings, text, chart lines                        |
| Slate     | `#4D646C` | Dates, units, hints                                |
| Pebble    | `#71888F` | Input borders                                      |
| Mist      | `#D3DFE1` | Dividers, segmented-control backgrounds            |
| Water     | `#EEF4F5` | Page background                                    |
| White     | `#FFFFFF` | Cards, fields                                      |
| Red       | `#B3271E` | Delete and errors, nothing else                    |

Measured contrast: text pairs are 4.59:1 or better (lowest: Slate on Mist); Pebble borders are 3.74:1 on White
and 3.36:1 on Water.

Reading colours, low to high, only ever for Readings and always beside the number:

| Parameter | Steps                                             |
| --------- | ------------------------------------------------- |
| Ammonia   | `#F5E34A` `#D9DD4B` `#A9CD4C` `#6BB04A` `#3B8A45` |
| Nitrite   | `#83C5EA` `#8B9FD6` `#8D7CC0` `#8A5AA8` `#7A3D93` |
| Nitrate   | `#F7E24A` `#F6B73C` `#F08A33` `#E2572E` `#B92F2C` |
| pH        | `#F2D43F` `#C8CF52` `#7DBB6A` `#3F9F9A` `#2F74B5` |

They show the value, not whether it is safe. GH, KH, temperature and salinity have no colour.

## Type

Gabarito for headings and large numbers, Figtree for everything else. The mockups load them from Google; the
app should serve its own copies so the installed shell works offline.

## What changes per screen

- **Dashboard:** large Photo per Tank, both last dates, two log buttons, Settings icon.
- **Tank:** Photo header, latest Readings, fish and plants, Trend with water changes marked, one history, log
  buttons fixed at the bottom. Edit and delete for an entry sit behind its "more" button.
- **Log water change:** the Tank picture drains to the percentage; quick picks beside the typed value.
- **Log water test:** compact rows with a colour scale for the four coloured Parameters.
- **Add/Edit Tank:** grouped fields, steppers for fish counts.
- **Settings:** segmented unit choices; Sign out moves here from every page.
- **Sign in and sign up:** illustrated header.

## To settle in the spec

- Which value falls in which colour step for each coloured Parameter. Test kits differ.
- "Latest Readings": the newest WaterTest only, or the newest Reading of each Parameter.
- Screens not drawn: a Tank without a Photo, empty, loading, error, offline and uploading states, delete
  dialogs, and widths above a phone.
- Whether the illustrated scene ships in the app, and where.
- The drained-tank picture when the Tank has no Photo.

## Keep

Existing behaviour, accessible names, 44px targets, 320px support and the offline and unconfirmed-save messages.
Styling stays Tailwind plus shadcn/ui (ADR-0005). The screens need no new API data.

## Also in this work

The Tank form keeps what was typed when the User leaves it and comes back: F1 in
`qa/naive-user/fish-tank-manager/findings/2026-12-30.md`. The keeper was told this could be part of the same work.
