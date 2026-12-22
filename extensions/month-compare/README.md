# Month Compare

**How to use (for the team):** [guide.html](guide.html), on the site: `https://munshi4533.github.io/tableau-extensions/extensions/month-compare/guide.html`

This month, day by day, against **last month** and the **last 3 months average**: one KPI per chart.

## Setup
1. Drag the **Date** onto *Date* at DAY level (exact date or DAY(date)), e.g. `DAY(transfer_dt)`.
2. Drag the KPI onto *KPI*, e.g. `SUM(total_source_amount)`, `SUM(no_of_transactions)` or `COUNTD(customer_id)`.
3. For a ratio, also drag the divisor onto *Divide by* (KPI ÷ it):
   - Avg Transaction Amount = `SUM(total_source_amount)` ÷ `SUM(no_of_transactions)`
   - Transactions per Customer = `SUM(no_of_transactions)` ÷ `COUNTD(customer_id)`
4. Keep at least the last 5 months on the sheet (for the 3-month average).

**% KPIs** (e.g. Success rate): values as 42.5% and changes in **percentage points** (+2.5 pp). Format → KPI → Show as: Auto / Number / Percent. Best: `SUM(successful_transfers)` on KPI ÷ `SUM(attempted_transfers)` on Divide by (Auto picks Percent when the KPI is never above the divisor); then averages and the running total divide the totals. A % field on its own works too: shown per day, averaged across months, no running total.

No MTD / Last Month / Last 3 Months calculated fields are needed.

## The lines
- **This month**: the month of the latest date in the data (like `{MAX([transfer_dt])}`), day 1 to the latest day.
- **Last month**: the month before, every day.
- **Average**: each day of the month = the average of that day in earlier months: the **last 3, 6 or 9 months**, or **custom** months (from – to). Last month is left out by default (it has its own line), e.g. on 9 Dec: 3 months = Aug–Oct, 6 = May–Oct, 9 = Feb–Oct. A small **Compare with** dropdown on the chart lets viewers change it (Format → KPI to hide it). Day 31 uses only the months that have a 31st.
- Legend and tooltip name the months with the year: MTD (Dec-26), Last month (Nov-26), 6-month avg (May-26 – Oct-26).
- Ratios over several months divide the totals (SUM(a) / SUM(b)), like the Tableau calculations.

**Daily / Running total** buttons. Unique counts (COUNTD, or a ratio divided by one) are shown per day only: they don't add up into a running total.

**Today** is not complete yet: drawn lighter and left out of the numbers (Format → KPI).

**Tooltip** (light by default; dark or a custom color in Format → Look): MTD · 8 Dec-26, Last month · 8 Nov-26, the average with its months under it (up to 6; for 9: the highest and lowest), and the % MTD is ahead / behind each line.

**Click** a day to filter the dashboard to that day of the month (in the months shown); click again to clear.

## Format Extension
- **KPI**: name, which 3 months, start Daily / Running total, the buttons, today, the numbers above the chart (off by default), the months in the tooltip.
- **Lines**: for each line: show, color, solid / dashed / dotted / long dash, width; smooth lines, shade under this month, dots, latest value, gridlines, axis, axis from 0, legend.
- **Look**: title, colors, fonts and sizes, background.

## Version history
- **1.4.0**: Standard kit (shared with every extension): **Filters** shelf (new, optional): up to 10 dimensions, each a drop-down on the chart with Show all · Unselect all, search and "only"; each list shows only the values the other drop-downs leave. Sums add up across them; unique counts / averages need one value picked (a note says so). Needs the extension re-added from the new .trex.
- **1.3.1**: Drop-down lists (parameters and other choices) open right under their box in Tableau Desktop too: our own list instead of the browser's, with a search box for long lists.
- **1.3.0**: % KPIs: Show as Auto / Number / Percent (Format → KPI); values as 42.5%, changes in percentage points (pp) in the tooltip, numbers and title arrow; axis fitted to the values.
- **1.2.0**: Icon before the title (Format → Look): a trend icon in the MTD color, or an up / down arrow (green / red) showing whether MTD is ahead of or behind the same days of last month, or none.
- **1.1.0**: Compare with the last 3 / 6 / 9 months or custom months (dropdown on the chart), last month left out by default; MTD / Last month labels with the year in the legend and tooltip; light tooltip (or dark / custom color).
- **1.0.0**: First version.
