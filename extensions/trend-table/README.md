# Trend Table

A crosstab with a trend, made premium — like Tableau's text table of dates × rows, with:

- **Rows**: up to 3 dimensions (e.g. Transaction Type › Transaction Sub Type), a **Total** row per group and a **Grand Total** (both optional), groups open / close with − / +.
- **Date**: the columns. A real date (e.g. `DAY(effective_dt)`) rolls up to **Day / Week / Month / Quarter / Year** with buttons (optional, and you pick which); a text period (Formatted Date) is shown as it is.
- **Values**: 1–10 measures; with several, buttons switch between them. Per measure: name, number format, heat color, *lower is better*, and whether it **adds up** (untick for a % or a distinct count: no totals, no roll-up).
- **Filters**: up to 10 dimensions, each a drop-down on the table (tick the values to keep, *only*, All / None, search).
- Cells: soft rounded **heat map per row**, or up / down vs the period before, or off; **Value / Value + change / Change**; the current period marked (Today / WTD / MTD).
- **Total / Avg columns**, a **trend** per row, **Last N** periods, row order (as in Tableau, largest, smallest, A–Z), **search**, **download** (CSV / copy), Tableau **parameters** as buttons, **click a cell to filter the dashboard** (one dashboard-wide filter action), tooltip with vs previous, share of the grand total, average and rank.

Whatever is picked on the table while editing the workbook is where everyone starts; a viewer's choice lasts until they reload.

## Version history
- **1.1.2**: Standard kit (shared with every extension): Filter lists: **Show all · Unselect all** (was All · None).
- **1.1.1**: Filters on the table list only relevant values (those left by the other filters); Format → Buttons to turn it off.
- **1.1.0**: All measures as rows: a "One measure / All measures" switch on the table puts every measure under each row (Type › Sub Type › Measure), each with its own format, heat color and totals; a distinct count is shown at the data's own grain only. Format → Table → Measures sets where everyone starts.
- **1.0.7**: With Change only, the change is shown at the full number size.
- **1.0.6**: A first week / month / year the data starts in the middle of is shown (marked "from 01-Feb-23", no change vs it, no heat) instead of left out.
- **1.0.5**: Date format YYYY/MM/DD (2026/12/16).
- **1.0.4**: Date format (Format → Table → Dates): DD-MMM-YY (default, 16-Dec-26), DD-MMM-YYYY, D MMM, DD/MM/YYYY, MM/DD/YYYY or as on the sheet; months read Dec-26.
- **1.0.3**: The date picker button is a calendar outline icon.
- **1.0.2**: Order of each Rows field (Format → Rows): as in Tableau, your own order (drag or ↑↓), largest / smallest first, or A–Z.
- **1.0.1**: your own dates (calendar button) (this / last week, MTD, last month, last 3 months, YTD, or From – To), saved with the workbook when picked while editing. Show or hide the parameters (Format → Parameters).
- **1.0.0**: First version.
