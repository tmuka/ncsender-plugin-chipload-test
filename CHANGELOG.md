# Changelog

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
