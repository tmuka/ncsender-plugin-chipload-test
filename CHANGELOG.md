# Changelog

## 0.3.0: Easiest cuts first, values on every label

- **Depth** is the first and default test: with a 1/4" bit the RPM is mostly settled, so depth and feed are what to
  find in a new material.
- Depth and Stepover cut easiest first, by how much each cell removes (depth or stepover x feed), so each cut is at
  least as hard as the one before: stop when one is too aggressive, and only harder ones are left. Speeds and Tools
  still run row by row.
- The preview numbers each cell in cutting order; the program's notes say `Cut 5: ...` and the picked cell shows it.

- Labels are always the values (no more A1, B2): the preview shows them even with **Engraved Labels** Off, dimmed,
  and Off only leaves them out of the program. The picked cell is named by its values.
- Column values too long to lie flat (4-digit feeds over a short slot or pocket) stand upright, in two lines when the
  columns are narrow, so they fit the bit instead of refusing the grid.

## 0.2.1: Steps and a tap guide on the preview

- Numbered steps over the preview (Set up, Generate & cut, Tap the best cut, Refine or save) with the current one
  lit and a line saying what to do. Once the grid is generated, reopening shows step 3 with an animated hand tapping
  a cell, until one is picked. Changing the grid goes back to step 2.
- Generate saves the settings before the dialog closes (a change made just before could be lost).

## 0.2.0: Now Chipload Test

- Renamed from Feeds & Speeds Test, so it isn't taken for a laser test: the plugin is now **Chipload Test**, id
  `com.tmuka.chipload-test` (was `com.tmuka.feeds-test`; uninstall that one). Saved programs go to File Manager's
  `ChiploadTest` folder.
- A new icon: an end mill cutting into a board, beside a test grid.

## 0.1.1: Micro bits keep their chip

- `ncsender-feeds` 0.2.0: a small bit keeps its material's chip. The spindle speeds up toward its max instead of
  the feed being raised to 150 mm/min (a 0.5 mm 1-flute bit in aluminum now starts at 24000 RPM and 54 mm/min,
  not 150, 3.7x its chip).
- Small feeds step finer: feed columns 1 mm/min apart under a 50 mm/min span (0.1 in/min under 20 in/min), and the
  Feed Rate steppers move 10 mm/min (0.5 in/min) for a bit starting under 500 mm/min, so a micro bit's columns
  don't round onto each other.

## 0.1.0: First release

- First version: Speeds, Depth, Stepover and Tools test grids around `ncsender-feeds`' starting feeds; engraved
  row and column labels; a preview coloured by chip load; Refine around the picked cell; saved results.
