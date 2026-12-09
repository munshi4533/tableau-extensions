# Month Compare

This month, day by day, against **last month** and the **last 3 months average**: one KPI per chart.

## Setup
1. Drag the **Date** onto *Date* at DAY level (exact date or DAY(date)), e.g. `DAY(transfer_dt)`.
2. Drag the KPI onto *KPI*, e.g. `SUM(total_source_amount)`, `SUM(no_of_transactions)` or `COUNTD(customer_id)`.
3. For a ratio, also drag the divisor onto *Divide by* (KPI ÷ it):
   - Avg Transaction Amount = `SUM(total_source_amount)` ÷ `SUM(no_of_transactions)`
   - Transactions per Customer = `SUM(no_of_transactions)` ÷ `COUNTD(customer_id)`
4. Keep at least the last 5 months on the sheet (for the 3-month average).

No MTD / Last Month / Last 3 Months calculated fields are needed.

## The lines
- **This month**: the month of the latest date in the data (like `{MAX([transfer_dt])}`), day 1 to the latest day.
- **Last month**: the month before, every day.
- **3-month avg**: each day of the month = the average of that day in 3 earlier months. Format → KPI: the 3 months before last month (e.g. Aug, Sep, Oct, like the "Last 3 months filter check") or the 3 months before this month (Sep, Oct, Nov). Day 31 uses only the months that have a 31st.
- Ratios over several months divide the totals (SUM(a) / SUM(b)), like the Tableau calculations.

**Daily / Running total** buttons. Unique counts (COUNTD, or a ratio divided by one) are shown per day only: they don't add up into a running total.

**Today** is not complete yet: drawn lighter and left out of the numbers (Format → KPI).

**Tooltip**: the day in each month by name, the % this month is ahead / behind, and each of the 3 months under the average.

**Click** a day to filter the dashboard to that day of the month (in the months shown); click again to clear.

## Format Extension
- **KPI**: name, which 3 months, start Daily / Running total, the buttons, today, the numbers above the chart (off by default), the months in the tooltip.
- **Lines**: for each line: show, color, solid / dashed / dotted / long dash, width; smooth lines, shade under this month, dots, latest value, gridlines, axis, axis from 0, legend.
- **Look**: title, colors, fonts and sizes, background.

## Version history
- **1.0.0**: First version.
