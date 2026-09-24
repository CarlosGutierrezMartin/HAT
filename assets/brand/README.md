# Brand assets

The HAT mark is an engineering **hard hat**: a nod to "engineering" and to
*harness* as safety equipment (brief §15).

| File | Use |
|---|---|
| `casco.svg` | Source artwork (vector tracing), kept as delivered |
| `logo.svg` | Full-colour mark, square `viewBox`, for README, docs and web |
| `logo-mono.svg` | Monochrome mark (`currentColor`), for single-colour contexts |
| `favicon.svg` | Browser favicon (also in `packages/web/public/`) |

## Palette

| Token | Hex | Where |
|---|---|---|
| `--hat-yellow` | `#FEC200` | Left dome panel |
| `--hat-amber` | `#FEAD00` | Middle panel; accent in the dark theme and the terminal |
| `--hat-gold` | `#FEA200` | Brim |
| `--hat-orange` | `#FD8500` | Right panel |
| `--brand` (light theme) | `#A34F00` | Text and borders on light backgrounds (5.5:1); the four hat tones are below 3:1 on white |

The terminal draws the same hat as pixel art (`packages/cli/src/ui/theme.ts`),
in truecolor, the 256-colour palette, monochrome (`NO_COLOR`) or ASCII.
