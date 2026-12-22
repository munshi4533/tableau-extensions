# KPI Explorer

Every KPI on the sheet in one place. A **grouped, searchable list** of KPIs (each with its latest value and growth) and **one big trend chart** for the KPI picked, or a **catalog of KPI tiles** with a small trend each. It replaces a "pick a measure" parameter + CASE calculation.

## Set up

1. Marks card → **Viz Extensions** → KPI Explorer.
2. **Date:** the date at day level (exact date or `DAY(date)`), so the chart can switch between day, week, month, quarter and year. A month date also works (Month and coarser).
3. **KPIs:** select all the measures you want in the Data pane (Cmd / Ctrl + click) and drag them onto KPIs together, e.g. `SUM(Transaction Amount)`, `SUM(Fee Income)`, `SUM(No of Transactions)`. Up to 60.
4. **Format Extension → KPIs:** name, group, roll-up and "lower is better" for each KPI, their order, and **formula KPIs** for ratios.
5. **Format Extension → Layout and chart:** List + one chart, or Catalog of KPI tiles; the KPI, chart, date level and date range everyone starts with.

## Roll-ups: how each KPI adds up from days to weeks / months

| Roll-up | For | Example |
|---|---|---|
| Sum | amounts and counts | Transaction Amount, No of Transactions, New Customers |
| Last | balances (the end of the period) | Deposit Balance, Active Customers |
| Average | rates (average of the daily values) | Funding Ratio %, Declined Txn % |
| First / Min / Max | | |
| Distinct count | `COUNTD(...)` | Transacting Customers |

The extension guesses a roll-up from the field (COUNTD → distinct count, AVG → average, "balance" → last, "%" / "ratio" / "rate" → average, else sum); fix it in Format. Viewers can change it on the chart (Roll-up).

**Distinct counts don't add up:** the same customer on many days. A COUNTD KPI is only shown at the sheet's own date level. To see it by month, put the date at MONTH on the sheet (then everything is by month and coarser).

**Ratios:** add a formula KPI, e.g. `[Transaction Amount (SAR)] / [No of Transactions]`, worked out per period from the KPIs' own roll-ups (correct, unlike an average of daily ratios). Show it as a number, number with decimals or percent; add "SAR " before it.

## Groups

The list and the catalog are grouped. Groups come automatically from the KPI names (e.g. *Approved Loans* → Lending, *Active Customers* → Customers, *… %* → Rates (%), *… per customer* → Averages & per customer). To set your own, type a group name in each KPI's **Group** box in Format (same name = same group), or press *Fill the boxes with the automatic groups* and edit them. Naming a measure `Deposits | Deposit Balance` in Tableau also sets its group.

## What viewers can do

- Search the KPIs (name, group, description), open / close groups, pick a KPI.
- Date range (Last N days, MTD, YTD, last 12 months, calendar from – to …), Day / Week / Month / Quarter / Year, Bar / Line / Area.
- Show: **Value**, **Growth %** vs the previous period, or **% vs first** (change since the first period). A % KPI changes in points (pt).
- **Compare with** another KPI (dashed line; its own axis for values).
- Roll-up of the KPI shown.
- Click a bar (or a period on a line) to filter the dashboard; works with one dashboard-wide filter action that also targets this sheet.

In a narrow zone the list opens from the KPI name, like a dropdown. Growth is green when it goes the good way (down for KPIs marked "lower is better", e.g. NPL, churn, cost). A period that is not complete yet (e.g. this month after two days) is left out, so the chart doesn't show a false drop; turn this off in Format.

While editing the dashboard, what you pick on the chart (KPI, range, date level, chart, show, roll-up) is saved as the start view.

## Version history
- **1.5.0**: Standard kit (shared with every extension): **Filters** shelf (new, optional): up to 10 dimensions, each a drop-down on the chart with Show all · Unselect all, search and "only"; each list shows only the values the other drop-downs leave. Sums add up across them; unique counts / averages need one value picked (a note says so). Needs the extension re-added from the new .trex. Dates read **DD-MMM-YY** (16-Dec-26) by default; Format → Date format has DD-MMM-YYYY, D MMM, DD/MM/YYYY, MM/DD/YYYY, YYYY/MM/DD or Classic.
- **1.4.1**: Drop-down lists (parameters and other choices) open right under their box in Tableau Desktop too: our own list instead of the browser's, with a search box for long lists.
- **1.4.0**: **Premium look** (Format → Look → Style; Classic still there): a large light big number, rounded Latest / Total toggle, soft borderless buttons, quick stats as one divided strip (with the roll-up), a gradient under the line with the latest point ringed, values on key points only (first, highest, lowest, last; or every point), dark tooltip. The KPI list is unchanged.
- **1.3.1**: New header: the KPI name, big number and its Latest / Total switch on the left (bigger, always in view), the date range / Day … / chart / Show buttons on the right.
- **1.3.0**: The big number can show the **whole date range** instead of the latest period: a Latest / Total switch next to it (Total for Sum KPIs; Average, End of range … for the others; formulas worked out on the range). E.g. Month to date → the sum from the 1st until today, compared with the same number of days before. The list and tiles follow it. Format → Layout and chart → Big number shows; Viewer buttons → Latest / Total switch.
- **1.2.0**: Bar style like Time Chart (Format → Layout and chart → Bars and lines): round the top / both ends / nothing, corner radius 0–30, bar width, bar color (one color / green-red by change vs previous / latest bar highlighted), values above or inside the bars. Format → Look → Text: size, weight and color for the title, KPI name, big number, values and axes.
- **1.1.0**: **Automatic groups** from the KPI names (Deposits, Customers, Transactions, Cards, Transfers, Lending, Revenue & cost, Averages & per customer, Rates (%)), on by default; Format → KPIs: "Fill the boxes with the automatic groups" (then edit them) and "Clear all groups". Roll-up guess: % KPIs and "Last Day" KPIs.
- **1.0.0**: First version: List + one chart and Catalog layouts, groups, search, per-KPI roll-ups, formula KPIs, compare, unfinished periods left out.
