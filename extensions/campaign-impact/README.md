# Campaign Impact

How a campaign performed, with one setting: the **campaign start date**.

- **After** = from the start to the latest date in the data.
- **Before** = the same number of days just before the start (like for like).
- Numbers: **Before** and **After** average per day / week / month, the **Change**, and **Now vs just before** (the last 14 days against the 14 days just before the start: how far the customers have come back, useful when they were declining before the campaign).
- Chart: **bars or line**, by **day / week / month**; grey before, blue after, the orange campaign line, the before and after average lines. Values on the key points (first, highest, lowest, last). Lighter bars = a period not complete yet, or split by the start.

## Set up

1. Marks card → **Viz Extensions** → Campaign Impact.
2. **Date:** `DAY(Transfer Date)`.
3. **Measures:** e.g. `SUM(Transfer Amount)`, `CNT(Transfer ID)`. Several measures: a switch on the chart. Filter the sheet to the targeted customers.
4. **Format → Campaign:** the start date, or a Tableau **date parameter** that holds it (then a dashboard parameter control sets the campaign). While editing the dashboard you can also change the date right on the chart.

Distinct counts (`COUNTD(Customer ID)`) can't be added into weeks or months: they are shown by day only.

## Version history
- **1.0.0**: First version.
