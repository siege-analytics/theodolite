<!-- SPDX-License-Identifier: Apache-2.0 -->

# Brand assets

Theodolite is a Siege Analytics project, and its identity follows the
Siege Analytics brand guide (`BRAND_GUIDE.md` in
[siege-analytics/siege-theme](https://github.com/siege-analytics/siege-theme)):
warm paper neutrals, one disciplined green, ink-black type, a single rust
accent, and square corners.

## The mark

The Theodolite mark turns the Siege Analytics mark into a surveyor's
eyepiece. It keeps the square map frame, graticule ticks, ring and rust
benchmark, then runs crosshairs from the frame to the ring and adds the
stadia hairs a theodolite reticle uses for distance readings.

```{raw} html
<p>
  <img src="_static/brand/theodolite-mark-light.svg" alt="Theodolite mark, light" width="120" style="background:#f3efe6;margin-right:16px">
  <img src="_static/brand/theodolite-mark-dark.svg" alt="Theodolite mark, dark" width="120" style="background:#16150f;margin-right:16px">
  <img src="_static/brand/theodolite-avatar.svg" alt="Theodolite avatar" width="120">
</p>
```

## Files

All files live in `docs/source/_static/brand/`.

| File | Use |
|---|---|
| `theodolite-mark-light.svg` | Mark for paper/light backgrounds (green `#3c5a3a`, rust `#b9762f`) |
| `theodolite-mark-dark.svg` | Mark for ink/dark backgrounds (pale green `#dee5b8`) |
| `theodolite-lockup-light.svg` | Mark + wordmark + "by Siege Analytics", for light backgrounds |
| `theodolite-lockup-dark.svg` | The same lockup for dark backgrounds |
| `theodolite-avatar.svg`, `theodolite-avatar-512.png` | Square avatar: pale mark on ink |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon-180.png` | Small sizes. The ticks and stadia hairs are dropped, as with the Siege fallback mark below 24px |
| `theodolite-social-light.png`, `theodolite-social-dark.png` | 1280×640 repository social preview |
| `siege-mark.svg`, `siege-mark-pale.svg`, `siege-mark-fallback.svg` | Siege Analytics marks, copied unchanged from siege-theme |

## Type and colour

- Wordmark: **Archivo** ExtraBold (800), outlined to paths so it renders
  without web fonts. Eyebrow: **Spline Sans Mono** Medium (500). Both are
  SIL Open Font License fonts from Google Fonts.
- The docs site uses Archivo for headings, Newsreader for prose and Spline
  Sans Mono for labels and code, as in the brand guide.
- Eyebrow text meets WCAG AA for small text: ink-muted `#3a382e` on paper
  (10.3:1) and phosphor `#97c148` on ink (8.7:1).

## Usage

Scale uniformly; don't rotate, recolour outside the palette, or add shadows,
glows or gradients. Use the favicon geometry below 24px. Keep clear space
around the mark equal to the width of the centre diamond.
