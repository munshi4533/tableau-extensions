# Smooth Trend

Smooth line trend with a KPI header, growth/degrowth coloring and smart tooltips.

- Manifest (GitHub Pages): `manifests/SmoothTrend.trex`
- Manifest (Tableau Desktop testing): `manifests/localhost/SmoothTrend.trex`
- Preview with sample data: `extensions/smooth-trend/dev/preview.html` (scenarios: single, down, multi, daily, monthraw, kpi, ordinal, empty)

## Shelves

| Shelf | Put here | Required |
|---|---|---|
| **Date** | a date (continuous `MONTH(Date)` works best; `DAY(Date)` for a true MTD) or a discrete period | yes |
| **Value** | the measure to trend | yes |
| **Series** | a dimension to split into several lines (max 8; the rest become "Other") | no |
| **KPI** | your own calculation for the header number; a 2nd measure becomes the comparison | no |
| **Tooltip** (Tableau's built-in tile) | extra fields for the smart tooltip | no |

## 2.0: chart type, groups, buttons, parameters

- **Line or Bars** (icons on the chart). Bars use the shared rounding (top / both ends / none, radius) and a bar width.
- With a dimension on **Series**: **Normal** (one line per group, or bars side by side), **Stacked** (stacked areas / bars) or **100%** (each group's share). The tooltip shows each group's value and %, and the total.
- **Day / Week / Month / Quarter** (only levels at or above the sheet's own date level; a unique count (COUNTD) stays at the sheet's level, because it can't be added up) and **Last 6 / Last 12 / All**.
- **Tableau parameters** as buttons (up to 4 values) or dropdowns above the chart: Format → *Tableau parameters on the chart* (tick, label, ↑ ↓ order). Clicking one changes the parameter in the workbook.
- **The current period** (e.g. December so far) is marked: a lighter bar or a dotted line end, "so far" in the tooltip. The header compares it with the **same days** of the period before (e.g. 1–14 Dec vs 1–14 Nov), and MTD / QTD / YTD use the daily data even when the chart shows months.
- **% measures** change in percentage points (pp) in the header and tooltip.
- **Download**: CSV (opens in Excel) or copy the chart's data.
- **Light tooltip** by default (dark or a custom color in Format → Tooltip).
- Clicking works on the first click, also when Tableau resizes the zone as it activates it.
- What you leave the buttons on while editing is saved with the workbook; viewers can switch for themselves.

## Format Extension options

**1. Headline number** (top right of the header)

| Show | Meaning |
|---|---|
| Automatic | KPI shelf if you used it, otherwise Latest period |
| Latest period (max date) | value at the last date in the data |
| Previous period | the period before it (when the current month is incomplete) |
| MTD / QTD / YTD | adds up periods from the start of the month / quarter / year of the max date |
| Total / Average | across every period in the chart |
| My calculation (KPI shelf) | your calculated field at the latest date |

**Compare with**: previous period (for MTD: the same days last month), same period last year, first period, peak, or nothing. Only options that make sense for your choice can be picked.
**Combine periods by**: Sum, or Average (used automatically for % measures). **Short numbers**: 1.2M style.

**2. Dates**: *Date level* rolls the data up to Day / Week / Month / Quarter / Year (use Month if your data is monthly but the pill sends daily dates). *Date labels*: Automatic (follows the level, e.g. Jan 2025), as formatted in Tableau, or a fixed format (Jan 2025, January 2025, 2025-01, 01/2025, 15 Jan 2025, Q1 2025, 2025). Axis ticks always land on real periods.

**3. Header**: show/hide, title, icon, subtitle (date range, or "Data as of" the max date).
**4. Growth & degrowth**: *Higher is better* (untick for cost/churn), color the line by growth, good/bad colors.
**5. Line**: curve, width, color, area, value labels (none, high & low, high/low & latest, or all values, placed without overlapping; short or Tableau number format), all points, gridlines (off by default), background (transparent by default, white or a custom color), Y from zero, animation.
**6. Tooltip**: Smart (value + ▲/▼ vs previous), Tableau's own, or off.

Click a point to select it in Tableau (drives dashboard actions). Ctrl/Cmd-click adds to the selection.

## Version history
- **2.2.0**: Standard kit (shared with every extension): Days read DD-MMM-YY under Automatic; new date formats 15-Jan-25, 15/01/2025, 2025/01/15. Filter lists: **Show all · Unselect all**; legend too (3+ lines).
- **2.1.1**: "Adds up" unticked: shown by day only, an already aggregated number repeated on each row is taken once; the headline shows the latest day.
- **2.1.0**: Several measures on Value with buttons to switch (each: name, adds up — a distinct count like Customers is never rolled up to week / month). Filters on the chart: dimensions on Detail become drop-downs (Format → Measures & filters). Click a point to filter the dashboard and click it again or anywhere off the chart to clear; the picked point stays marked and the chart keeps all its periods (one dashboard-wide filter action, this sheet included).
- **2.0.5**: A Year button next to Day / Week / Month / Quarter when the data covers two years or more.
- **2.0.4**: Show or hide the headline number at the top right, and its change (Format → Header).
- **2.0.3**: Drop-down lists (parameters and other choices) open right under their box in Tableau Desktop too: our own list instead of the browser's, with a search box for long lists.
- **2.0.2**: Custom dates: a calendar button next to Last 6 / 12 / All with quick ranges (this month, last month, last 3 / 6 months, YTD, last year) or From – To; saved with the workbook when picked while editing (Format → Chart → Show the last → Custom dates). Your own text colors: title, subtitle, headline number, date axis, value axis, value labels, legend (Format → Tooltip & text).
- **2.0.1**: The measure's name follows a parameter that switches it (e.g. P-Measure → "Total Disbursed Amount (SAR) Trend"; Format → Header → *Measure name from a parameter*, automatic for a parameter named like Measure / Metric / KPI; {Parameter} in the title). Period labels from your own date field (June-2026, Jan-26, W45-2026, Q1 2026, 13 Dec 2026) are read as dates: date axis, MTD / QTD / YTD, the current month marked "so far". Format dialog in tabs: Header, Chart, Dates, Growth, Reference lines, Parameters, Tooltip & text.
- **2.0.0**: Line / Bars; Normal / Stacked / 100% with a Series; Day / Week / Month / Quarter and Last 6 / 12 / All buttons; Tableau parameters on the chart (shared parameter bar); the current period marked "so far" and compared on the same days; pp for % measures; download; light tooltip; first-click fix; button choices saved when publishing. Existing dashboards keep their settings (line, no parameters shown).
- **1.10.1**: Dashboard loading like KPI Card: "Loading…" while the dashboard opens, a small "Updating…" badge when other sheets filter the chart slowly (not after your own click), no blank flash while Tableau Server applies a filter, no redraw when nothing changed; follows parameter and filter changes reliably.
- **1.10.0**: Year-over-year charts (dates moved onto one year, e.g. a "Date for Axis" calc, with YEAR(date) on Series) are recognised: the headline shows the latest year's latest value (not the end of the axis), dates show without the dummy year, "Same period last year" compares with the previous year's line, and the tooltip shows the year-vs-year difference instead of a total. Grouped % measures are averaged, not added up.
- **1.9.3**: With a dimension on Series, the KPI-shelf headline is now the total of all groups (it showed one group before), or the group picked in *Headline number shows*. Understands Tableau display units like "892 Mn": totals, MTD/YTD and axis ticks print as "11,074 Mn" instead of "11,074,000,000 Mn".
- **1.9.2**: Faster updates on filter/parameter changes: a burst of Tableau events is merged into one data load and the chart draws as soon as it arrives (1.9.1 could load twice before drawing); no extra redraw after each update. Added stress-test scenarios bigdaily and biggroups.
- **1.9.1**: More reliable on Tableau Server and dashboards: data loads one at a time when filters or parameters change quickly, retries once, keeps the last good chart instead of going blank, redraws when a hidden sheet appears.
- **1.9.0**: *Lines by group* (a dimension on Series works like Tableau's Color shelf): per-group color, solid/dashed/dotted, width, area fill and hide; click a legend item to show/hide a line; value labels *Latest only* (end labels); the headline number can follow one group instead of the total.
- **1.8.0**: *Reference lines* (Format → 7): fixed number (1.5M, 25%…), calculation (average, median, min, max, first, latest), a measure on Detail/Tooltip (constant → flat line, changing per period → target line), or a Tableau parameter (updates live). Label with {value}, position, color, dashed/solid/dotted, width. The value axis always includes the lines.
- **1.7.1**: Automatic value axis fits the data more often (e.g. −2.7M…−3.8M no longer starts at zero); "All values" labels keep one label per horizontal slot, so dense daily data stays readable.
- **1.7.0**: better negative values. *Value axis*: Automatic (starts at zero unless that squashes the line, e.g. −3.8M…−3.6M), Always zero, or Fit to data; the area fills down to the bottom edge. *Growth means*: Automatic / value goes up / size grows (ignore the minus sign; automatic when every value is negative), so a growing overdraft shows ▲ and, with Higher is better ticked, in red.
- **1.6.0**: right-click the chart to open Format Extension (when editing).
- **1.5.0**: *Text sizes* section in Format: title, headline number, value labels, date axis, value axis, legend & subtitle.
- **1.4.0**: *Value labels* option: none, high & low, high/low & latest, or **all values**. Labels never overlap; when there is no room a label flips to the other side of the line or is skipped. Short (2.4M) or Tableau number format.
- **1.3.0**: transparent background by default (Tableau's sheet/dashboard color shows through); Background option: Transparent / White / Custom color.
- **1.2.1**: gridlines removed by default; new *Gridlines* option in Format → Line.
- **1.2.0+repo**: moved to extensions/smooth-trend in the multi-extension repo (no functional change).
- **1.2.0**: Dates section: date level roll-up (day/week/month/quarter/year), date label formats; monthly data now labelled "Jan 2025" instead of full dates; axis ticks only on real periods.
- **1.1.1**: fix "Error parsing extension manifest": Tableau allows max 4 custom shelves, so the custom Tooltip shelf was removed; the built-in Tooltip tile is used instead.
- **1.1.0**: Format Extension dialog (replaces the gear panel); headline number options (latest, previous, MTD, QTD, YTD, total, average, KPI shelf); comparisons (previous, same period last year, first, peak); "Data as of" subtitle; help text on every shelf.
- **1.0.0**: first release.
