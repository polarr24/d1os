# DUO Personal asset provenance

Assets prepared on 2026-11-13. Fonts are bundled locally; icons are rasterized
from the app's existing vector symbol.

## Fonts

The following are unmodified **Latin-subset WOFF2** binaries served by Google's
official Google Fonts CDN. Only their local filenames were changed.

| Local file | Family / style / weight | Official binary source | Bytes |
| --- | --- | --- | ---: |
| `fonts/barlow-regular.woff2` | Barlow / normal / 400 | https://fonts.gstatic.com/s/barlow/v13/7cHpv4kjgoGqM7E_DMs5.woff2 | 22,196 |
| `fonts/barlow-semibold.woff2` | Barlow / normal / 600 | https://fonts.gstatic.com/s/barlow/v13/7cHqv4kjgoGqM7E30-8s51os.woff2 | 22,772 |
| `fonts/barlow-condensed-semibold.woff2` | **Barlow Semi Condensed** / normal / 600 | https://fonts.gstatic.com/s/barlowsemicondensed/v16/wlpigxjLBV1hqnzfr-F8sEYMB0Yybp0mudRfp66_B2sl.woff2 | 22,984 |

The condensed filename denotes **Barlow Semi Condensed**, not the different
Barlow Condensed family.

Source discovery: [Google Fonts CSS API](https://fonts.googleapis.com/css2?family=Barlow:wght@400;600&family=Barlow+Semi+Condensed:wght@600&display=swap),
requested with a Chrome 130 Windows user agent to obtain WOFF2 responses. Each
download URL above came from its family's `/* latin */` CSS block. No font
conversion, modification, or local subsetting was performed.

The supplied Latin subsets advertise:

```text
U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA,
U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122,
U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD
```

### License files

Both families are copyright 2017 The Barlow Project Authors
(https://github.com/jpt/barlow), licensed under the **SIL Open Font License 1.1**.
The full copyright notice and license were downloaded verbatim from Google's
source repository and are redistributed alongside the binaries:

- `fonts/OFL-Barlow.txt`:
  https://raw.githubusercontent.com/google/fonts/main/ofl/barlow/OFL.txt
- `fonts/OFL-Barlow-Semi-Condensed.txt`:
  https://raw.githubusercontent.com/google/fonts/main/ofl/barlowsemicondensed/OFL.txt

Both license files are 4,377 bytes and currently contain identical text. Retain
these notices when distributing the fonts. No other font packages are required.

### Local-only integration

Use these declarations in the app-root stylesheet (paths are relative to that
stylesheet). These declarations make only same-origin font requests:

```css
@font-face {
  font-family: "Barlow";
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url("./fonts/barlow-regular.woff2") format("woff2");
}
@font-face {
  font-family: "Barlow";
  font-style: normal;
  font-weight: 600;
  font-display: swap;
  src: url("./fonts/barlow-semibold.woff2") format("woff2");
}
@font-face {
  font-family: "Barlow Semi Condensed";
  font-style: normal;
  font-weight: 600;
  font-display: swap;
  src: url("./fonts/barlow-condensed-semibold.woff2") format("woff2");
}
```

Use a system `sans-serif` fallback for characters outside these subsets. The
upstream URLs in this document are provenance references, not runtime imports.
Include the three local font URLs in the app's offline precache.

## App icons

Source: the existing local `icon.svg`, with a `192 192` viewBox, background
`#183d66`, foreground `#f7f9fc`, and its compound `du` symbol path. These PNGs
derive from that app artwork and add no third-party image assets or licenses.
No image-generation service was used.

Generator: `scripts/make-icons.py`, using Python 3.11.9 and the already-installed
Pillow 12.1.0. It reads the source SVG colors, checks its geometry, and expands
the original relative cubic/smooth-cubic path commands into equivalent absolute
coordinates. Each cubic is sampled in 32 steps; rendering uses 4x supersampling
and Lanczos downsampling. A source-geometry mismatch stops generation so the
copied paths cannot silently fall behind an edited SVG.

Run from the workspace root:

```powershell
python duo-personal/scripts/make-icons.py
```

The script resolves input/output paths relative to itself and can also be run
from another working directory using its full path. It requires no network
access and writes only the two PNGs.

- **`icon-192.png`**: 192 x 192 RGBA PNG, 7,396 bytes. Preserves the source symbol
  scale and rounded background with transparent corners; intended for `any`.
- **`icon-512.png`**: 512 x 512 RGB PNG, 10,233 bytes. Uses an opaque, full-bleed
  background. The source symbol is scaled to 90% around the viewBox center.
  Intended for `any maskable`.
- Maskable validation measures every non-background output pixel, including
  antialiasing and a conservative pixel-corner allowance. The entire symbol
  fits within a radius of **174.03px** around `(256, 256)`, inside the maskable
  safe circle of radius **204.80px** (central 80% diameter). Its pixel bounds are
  `(95, 131, 408, 381)`, with exclusive right/bottom bounds.

## Validation and checksums

All three fonts passed WOFF2 `wOF2` signature, declared-file-length, nonzero
table-count, reserved-field, and compressed-size header checks. Both license
files contain the expected copyright and OFL 1.1 text.

Both icons passed PNG signature, exact dimensions, and Pillow integrity checks.
The 512px icon passed full-opacity and circular safe-area checks; the 192px icon
passed transparent-corner checking. Both PNGs were visually inspected. The icon
generator repeats its PNG checks on every run and prints sizes and SHA-256s.

| Asset | SHA-256 |
| --- | --- |
| `fonts/barlow-regular.woff2` | `b0a8ad37ac45f5fb22ced461576db72e44e295107aad7a9c8a7a4bad728fd03b` |
| `fonts/barlow-semibold.woff2` | `4b52ddd4836b592df0e4832b8286956883cdc651b015126bdd18f184b7f90cc3` |
| `fonts/barlow-condensed-semibold.woff2` | `f158417e9207b5362f9b71a2fe779ce5bb836ad972f38445c3163af39d2c998d` |
| `fonts/OFL-Barlow.txt` | `186d750eb496a4c17a76385f82be6aea2ac1cf2de074a811d63786cf374ea73f` |
| `fonts/OFL-Barlow-Semi-Condensed.txt` | `186d750eb496a4c17a76385f82be6aea2ac1cf2de074a811d63786cf374ea73f` |
| `icon-192.png` | `2b80775939b8703de5d3044ec60804011b1c949689b72ead6b381ca31e1ba460` |
| `icon-512.png` | `52a0e603dffc2f641608fcdd53fa39dc7ac2d79407797775384c54708a8fed96` |
