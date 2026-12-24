# Time Chart

A measure over time as **bars, lines or area**, split by an optional **Color** dimension like Tableau. Buttons on the chart let viewers pick a **date range** (Last N days, MTD, YTD, calendar from – to …), switch **Day / Week / Month / Quarter / Year**, **Bar / Line / Area**, **Stacked / 100%** and the **labels** (value + %, value, %, none).

## Set up

1. Marks card → **Viz Extensions** → Time Chart.
2. **Date:** an exact date or `DAY(date)` (continuous) to switch between day, week, month, quarter and year. A text or month-only date (e.g. *Formatted Date*) also works, shown as it is, without the date buttons.
3. **Value:** one measure, e.g. `SUM(Total Amount)`. Sums and counts add up correctly when switching from day to month; distinct counts and averages do not.
4. **Color** (optional): a dimension that splits the bars / lines, e.g. *Transaction Sub-Type for Group*.
5. **Format Extension:**
   - **Chart:** what the chart starts with (Bar / Line / Area, Stacked / 100%, date level, week start); **Show values as**: actual, % of the period total, % of the grand total, running total, difference vs previous period (no table calculation needed); labels and total above stacked bars; rounded bars (where: top / both ends / every segment; corner radius 0–30 px) and bar width; smooth lines, dots.
   - **Viewer buttons:** show / hide each button group, and which date levels are offered.
   - **Look:** title, legend, gridlines, value axis, member colors, text (font; size, weight and color of title, labels, totals, axes, legend), background.

## How it works

- Stacked bars show the total above each bar; segments show value and % of the period when they fit.
- 100%: every period adds up to 100%, segments show their share.
- Lines show each member's own value (or its share in 100%); areas stack.
- Click a bar or segment (or a period on a line / area) to filter the dashboard; works with one dashboard-wide filter action that targets every sheet (the chart stays whole). Cmd / Ctrl + click adds, an empty spot clears.
- A viewer's button choices stay while they use the dashboard (this browser tab).
- Same loading as the other extensions: "Loading…" first, "Updating…" while filters apply, "No data for the current filters".

## Version history
- **1.7.2**: Fix: while editing in Tableau, "Together" jumped back to "One at a time" with an error (two settings saves at once, which Tableau refuses). Saves now go one after the other, and the chart no longer mistakes its own save for a change made in Format.
- **1.7.1**: A **One at a time | Together** button on the chart (with 2+ measures on Value), so viewers switch between measure buttons and all measures stacked / 100% / as lines without Format. While editing, the choice is the start view. Format → Measures can hide the button.
- **1.7.0**: **Several measures, one at a time**: put Amount, No. of Customers, Transactions… on Value and buttons on the chart switch between them (Color still splits the bars). Format → Measures: names, order, the first one, and **Adds up**: a distinct count or average (auto for CNTD / AVG / MEDIAN) stays daily, with Week / Month greyed out for it. "Together" (stacked / lines, as in 1.4–1.6) is still there; workbooks that set measure roles keep it.
- **1.6.0**: Same standard as Smooth Trend. **Legend**: top / bottom / none; values in the legend (total in the range, or the last period); viewers click an item to switch it off / on, with Show all · Unselect all; Format → Legend: untick **Show** to leave an item out for everyone. **Reference lines** (average, median, min, max, a fixed number or a number parameter; label, color, dashed / solid / dotted). **Tableau parameters on the chart** (buttons / drop-downs) and {Parameter} in the title and a new subtitle. **Tooltip** light / dark / custom color; labels short (1.2M) or full numbers; subtitle size and color. Old "Legend" checkbox settings carry over.
- **1.5.0**: Standard kit (shared with every extension): **Filters** shelf (new, optional): up to 10 dimensions, each a drop-down on the chart with Show all · Unselect all, search and "only"; each list shows only the values the other drop-downs leave. Sums add up across them; unique counts / averages need one value picked (a note says so). Needs the extension re-added from the new .trex. Dates read **DD-MMM-YY** (16-Dec-26) by default; Format → Date format has DD-MMM-YYYY, D MMM, DD/MM/YYYY, MM/DD/YYYY, YYYY/MM/DD or Classic.
- **1.4.0**: Several measures on Value (up to 10): each measure is a series, stacked, 100% or as lines, like a Color member. Format → Measures: name, color, order, and Stack or Line (drawn on top, not added into the total, e.g. a total or target). With several measures the Color dimension is not used. One measure works exactly as before.
- **1.3.3**: Fixed: the right-click menu (Format Extension…) closed straight away.
- **1.3.2**: No blue focus border on Tableau Server after clicking the chart or its buttons (the focus goes back to the dashboard).
- **1.3.1**: The **start view** is what you leave it at: while editing the dashboard (Desktop or web edit), the buttons you press (date range, Day / Week…, Bar / Line / Area, Stacked / 100%, labels) are saved, so the published dashboard opens that way instead of All dates. New start ranges in Format: Last 7 / 30 / 90 days and From – to (fixed dates). Labels: every segment gets a label whenever any form fits (as it is, shorter, value only, upright), one size and form for the whole chart.
- **1.3.0**: Text settings (Format → Look → Text): font (System, Tableau / Benton Sans, Arial, Helvetica, Segoe UI, Georgia) and size / weight (Regular, Semibold, Bold) / color for the title, labels in bars, totals above bars, axes and legend; label color in bars automatic (white on dark, black on light) or always your color.
- **1.2.1**: Fixed: labels disappeared on narrow bars (e.g. Last 30 days by day). Labels now get shorter (1,857.9M → 1,858M, 54.70% → 55%), a little smaller, or turn upright inside tall narrow bars; one style is used for the whole chart so all bars look the same.
- **1.2.0**: Date range button on the chart (calendar icon): All dates, Last 7 / 30 / 90 days, Month to date, Last month, Quarter to date, Year to date, Last 12 months, **Last N days** (type N) or **From – To** with a calendar. The chosen range shows on the button. Format → Chart → Date range: where everyone starts and whether ranges end at the latest date in the data or today; Viewer buttons: show / hide it. It filters this chart only.
- **1.1.0**: Rounded bars fixed and adjustable: Format → Chart → **Round** (the top of each bar / both ends / every segment / nothing) and **Corner radius** (0–30 px; 30 = fully round). The whole bar is rounded as one shape, so the rounding shows even when the top segment is thin. Totals above narrow bars no longer touch each other.
- **1.0.1**: Fixed: changing anything in Format Extension reset the chart to its starting view. The viewer's picks (e.g. Month, Line, 100%) now stay; only a start setting you change in Format (chart, stacking, date level, labels) applies right away.
- **1.0.0**: First version.
