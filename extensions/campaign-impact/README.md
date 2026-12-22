# Campaign Impact

How a campaign performed, with one setting: the **campaign start date**.

- **After** = from the start to the latest date in the data.
- **Before** = all the data before the start (default), or the same number of days as After, or the last 30 / 90 / 180 / 365 days; set in Format and changeable on the chart next to the campaign date. Averages are per day / week / month, so long and short windows compare fairly.
- Numbers: **Before** and **After** average per day (with the totals), the **Change**, and **Now vs just before** (the last 14 days against the 14 days just before the start: how far the customers have come back, useful when they were declining before the campaign).
- Chart: **bars or line**, by **day / week / month**; grey before, blue after, the orange campaign line, the before and after average lines. Values on the key points (first, highest, lowest, last). Lighter bars = a period not complete yet, or split by the start.

## Set up

1. Marks card → **Viz Extensions** → Campaign Impact.
2. **Date:** `DAY(Transfer Date)`.
3. **Measures:** e.g. `SUM(Transfer Amount)`, `CNT(Transfer ID)`. Several measures: a switch on the chart. Filter the sheet to the targeted customers.
4. **Format → Campaign:** the start date, or a Tableau **date parameter** that holds it (then a dashboard parameter control sets the campaign). While editing the dashboard you can also change the date right on the chart.

Distinct counts (`COUNTD(Customer ID)`) can't be added into weeks or months: they are shown by day only.

## Version history
- **1.5.0**: Standard kit (shared with every extension): **Filters** shelf (new, optional): up to 10 dimensions, each a drop-down on the chart with Show all · Unselect all, search and "only"; each list shows only the values the other drop-downs leave. Sums add up across them; unique counts / averages need one value picked (a note says so). Needs the extension re-added from the new .trex. Dates read **DD-MMM-YY** (16-Dec-26) by default; Format → Date format has DD-MMM-YYYY, D MMM, DD/MM/YYYY, MM/DD/YYYY, YYYY/MM/DD or Classic.
- **1.4.2**: Drop-down lists (parameters and other choices) open right under their box in Tableau Desktop too: our own list instead of the browser's, with a search box for long lists.
- **1.4.1**: Fixed: the first click on a bar did not highlight it (Tableau resized the zone on that click, the chart redrew mid-click and the click landed on empty space, clearing the selection). Bars are now picked on release by their data, and the chart does not redraw while the mouse button is down.
- **1.4.0**: New number: **Campaign period total** of the measure picked on the chart (start to the latest date; unique counts show "–"). New option: viewers can change the campaign date on the chart (for themselves; Format → Campaign). The old "viewers can change it" box is for Before (the "vs" menu), now labelled so.
- **1.3.0**: "Last 9 months" for Before. In Week / Month view the week or month the campaign starts in is split into two bars (e.g. 1–2 Dec before, 3–7 Dec after), so the campaign line sits between them (Format → Chart, on by default). Short bars rounded at both ends keep a clean shape.
- **1.2.0**: Bar rounding like the other extensions: round the top of each bar, both ends, or nothing (square), plus the corner radius (Format → Chart → Bars and lines).
- **1.1.1**: Fixed: the after average in Week / Month view was a projection (a few days × 30). Now the numbers are averages per day (with the totals), and the average lines in Week / Month are the average of the complete weeks / months on each side. Today (not complete yet) is left out of the averages (Format → Campaign).
- **1.1.0**: Before = all the data before the start by default (was: the same number of days as After); choose same length or the last 30 / 90 / 180 / 365 days in Format or on the chart.
- **1.0.0**: First version.
