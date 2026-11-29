# Design brief — controlled, exacting, unsentimental

## Direction
A sterile, high-control interface: paper white, ink black, one red accent,
Helvetica-class typography, hairline rules, generous margins, forensic labels,
numbered sections, and data presented as evidence rather than encouragement.
The reference is the visual discipline of American Psycho — restraint, precision,
status codes, business-card clarity — not its violence or its content.

## Non-negotiables
- No violent imagery, weapons, gore, or threatening language.
- No D1 probability, ranking, projection, recruiting or scholarship content.
- Every displayed value carries its source and its limits.
- Synthetic fixtures only; no real athlete records.

## Tokens — grounded in the captured DUO spec, not invented
Source: `D:\obsidian-brain\Football\Research-Agent1\app-spec.md` and
`D:\obsidian-brain\Football\Research-Agent4\app-qc.md`. No "American Psycho"
note exists in the vault; the requested sensibility is expressed as clinical
precision, not as copied copyrighted assets.

- `--bg:#f2f3f5`; `--paper:#fff`; `--ink:#17212c`; `--muted:#536170`;
  `--line:#dce1e6`; `--red:#b83225`; `color-scheme:light`
- Arial/Helvetica, 15px base. Wordmark `DUO2030`: italic, 900, 37px,
  letter-spacing -3px; 12px non-italic suffix with a 2px red left border.
- Small labels: uppercase, 700, 10px, letter-spacing 1.2px.
- Geometry: 78px header with 38px horizontal padding; fixed 126px left nav
  starting at 78px; main column max 1150px with padding `26px 42px 80px 170px`;
  two-column content `1.2fr / 1fr`; 4px red top border on the primary board.
- Responsive breakpoints: 1400, 1000, 760, 680, 360 px.
- Hairline rules, tabular numerals for data, no decorative gradients.

## Interaction rules
- Every control has a visible focus state and an explicit `type`.
- Every action returns a status line that states exactly what happened.
- Decisions show decision code, reason code, citation, and field sets.
- No animation used to imply completion or success.

## Measurable bar
- Zero external requests; total source under 40 KB.
- Keyboard reachable controls; AA-contrast text; responsive at 360px and 1440px.
- Logic covered by an executable test file; no claim without a check.
