# Chipload Test

An [ncSender](https://github.com/siganberg/ncSender) plugin that finds the feeds and speeds for an **end mill** in your
material. It cuts a grid of test cells in a scrap of the material, each cell at its own setting, around the starting
feeds for the bit. You pick the cell that cut best (clean chips, no burning, a steady sound, a good wall and floor),
**Refine** to cut a finer grid around it, and **Save Result** to keep the setting with the tool and the material.

Like ncLaser's material test (power across, speed up), for a spindle: the columns are feed rates and the rows are
what the test varies.

![The Depth test in aluminum: a 3 x 4 grid of slots, coloured by chip load and numbered in cutting order](docs/images/depth.png)

## Tests

| Test | Rows | Columns | Each cell |
| --- | --- | --- | --- |
| **Depth** (the default) | Depth of cut | Feed rate | One slot at that depth, at one RPM: finds how deep and fast the machine cuts |
| **Speeds** | Spindle RPM | Feed rate | One slot at one depth of cut: finds the chip load |
| **Stepover** | Stepover % | Feed rate | A small pocket cleared back and forth: compare the floors for finish |
| **Tools** | One tool each (from the Tool Library) | % of each tool's own starting feed | One slot, each tool at its own RPM and depth: compares bits |

- **Starting feeds** come from [ncsender-feeds](https://github.com/tmuka/ncsender-feeds) (`startingFeeds`), the same
  numbers as QuickCut, ncCAM and the other plugins: by the bit's diameter and flutes, the material and Conservative,
  Average or Aggressive, within the machine's `$110`/`$111`, `$112`, `$30` and `$31`. The first grid goes wide either
  side of them (feeds no faster than the machine's max, or 4000 mm/min when it can't be read; depths no deeper than
  the flutes or one bit diameter); **Refine** narrows to half a step either side of the picked cell, with as many cells
  as before, so 3 rows halve the range and 5 columns quarter it.
- **Bits:** only end mills from the Tool Library are offered (flat, ball, bull nose, surfacing, compression); drills,
  V-bits, thread mills, roundovers and the like are left out, since a slot or pocket would break them.
- **The preview** colours each cell by its chip load against the material's: thin (may rub), near, heavy, very heavy.
- **Labels:** each row's and column's value (RPM, depth, stepover or tool beside the rows, feed above the
  columns), engraved shallow with the same bit. Column values too long to lie flat stand upright, in two lines when
  the columns are narrow. **Engraved Labels Off** leaves them out of the program, but the preview still shows them,
  dimmed. The program's header lists every cell's setting.
- **Slots** ramp in at the material's ramp angle (`ncsender-feeds`' `ramp`) and cut the full slot at depth. **Pockets**
  ramp in along their first row.
- **Tool changes:** with a tool changer the program starts with `M6 T<n>` for a Tool Library bit; the Tools test changes
  tools at each row (ncSender pauses for a manual change without a changer).
- **Safe Z:** `$SAFEZ` on ncSender 2.0.228 and Pro 2.0.326 and later, else `G53 G0` to the Safe Z setting.
- **Saved results** stay in the plugin's settings: material, tool, RPM, feed, depth, stepover, chip load and a note.

![The Stepover test: a pocket per cell](docs/images/stepover.png)

## The program

Written in mm (`G21`, then `G20` again on an inch machine), with X0 Y0 at the **front left corner** of the test
(labels included) and Z0 on **top of the stock**. Every line is printable ASCII, 79 characters at most, with no
`!`, `?` or `~`, so Grbl, grblHAL and FluidNC all take it.

**Cut order:** the preview numbers each cell in the order it's cut, and the program notes each one (`Cut 5: ...`).
Depth and Stepover cut easiest first, by how much each cell removes (depth or stepover x feed, at one RPM), so every
cut is at least as hard as the one before: stop the job when one gets too aggressive for you, and the cells left are
all harder. Speeds and Tools run row by row, the slowest feed first in each row, as each row is one spindle speed
(with the Spindle Delay) or one tool.

With a 1/4" bit the RPM is mostly settled (about 18,000), so **Depth** is the test to start with in a new material.
Clamp the scrap well, keep the dust shoe off the cells to watch and listen, and stop the job if a cell sounds wrong.
The starting numbers are a start, not a promise: this plugin is how you check them on your machine.

## Install

ncSender › Settings › Plugins, or the zip from the [releases](https://github.com/tmuka/ncsender-plugin-chipload-test/releases).

## Develop

```bash
npm install
npm test
```

`lib/feeds-test.cjs` lays out the grid and writes the program; `config.html` is the dialog. ncSender runs
`config.html` inline, so `node .scripts/inline.cjs` copies the libraries (`ncsender-unit-input`, `ncsender-feeds`,
`lib/*.cjs`) into it between their `BEGIN`/`END` markers; `npm test` fails when a copy is out of date.
`bash .scripts/build.sh` makes the install zip from the committed files.

GPL-3.0, like the plugins it borrows from.
