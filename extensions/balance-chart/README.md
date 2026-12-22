# Balance Chart

Balances over time as **area, bars or lines**, stacked or **100%**. Balances don't add up over time, so **Week / Month / Quarter / Year show the balance on the last day** of each (the current period shows the latest day), not a sum.

Header: the **total** with its **Day / Week / Month / Year change**, and a light **accounts panel** with each account's balance, % share and a share bar. Click an account to hide / show it; the total, shares and changes recalculate.

## Set up

1. Marks card → **Viz Extensions** → Balance Chart.
2. **Date:** the balance date at day level, e.g. `DAY(Snapshot Dt)`.
3. **Accounts:** drag every account balance measure onto it, e.g. `SUM(Current Account)`, `SUM(Monthly Savings Account)`, `SUM(Daily Savings Account)`, `SUM(Prepaid Cards)`, `SUM(Corporate Balance)`. One row per day, one column per account; no Measure Names / Measure Values needed. *Or* one `SUM(Balance)` with the account type on **Color**.
4. **Format Extension:**
   - **Accounts:** rename, color, order (first = bottom of the stack), hidden at the start.
   - **Header:** total format (4,126 Mn …), which changes (Day / Week / Month / Quarter / Year), compare with the end of the previous period or 1 / 7 / 30 / 365 days before, decimals; the accounts panel (right or below, balance format, share, share bar, panel color).
   - **Chart:** start chart, date level, week start, date range; smooth lines, top-edge line, dots, line width; bar rounding (top / both / none), corner radius, bar width, totals above bars.
   - **Buttons:** on a bar above the chart or next to the title; date range, Day / Week / Month / Quarter / Year, chart type.
   - **Look:** title; font and size / weight / color of title, total, changes, account names, balances, bar totals and axes; up / down colors; gridlines, value axis; background.

## How it works

- Changes are worked out for the total, as of the last day in the date range. "vs the end of the previous period": vs yesterday, last week's end, last month's end (month-to-date), last year's end (year-to-date).
- Hover the chart: the total and the panel show that day / week / month.
- Click the chart to filter the dashboard (the last day of the period clicked); works with one dashboard-wide filter action that also targets this sheet.
- While editing the dashboard, the buttons you press and the accounts you hide are saved as the start view.
- Same loading as the other extensions: "Loading…" first, "Updating…" while filters apply, "No data for the current filters".

## Version history
- **1.2.0**: Standard kit (shared with every extension): **Filters** shelf (new, optional): up to 10 dimensions, each a drop-down on the chart with Show all · Unselect all, search and "only"; each list shows only the values the other drop-downs leave. Sums add up across them; unique counts / averages need one value picked (a note says so). Needs the extension re-added from the new .trex. Dates read **DD-MMM-YY** (16-Dec-26) by default; Format → Date format has DD-MMM-YYYY, D MMM, DD/MM/YYYY, MM/DD/YYYY, YYYY/MM/DD or Classic.
- **1.1.2**: The "Excluding …" note wraps under the total instead of squeezing the accounts panel, with short names (Corporate, Prepaid Cards, Daily Savings …).
- **1.1.1**: When accounts are clicked away, a note under the total says what is left out ("Excluding Corporate") with a Show all button.
- **1.1.0**: **Stacked / 100%** is its own switch (like Time Chart), so 100% works with area, bars and lines; chart type buttons: Area / Bars / Lines. Format → Chart → Values and Buttons → Stacked / 100%.
- **1.0.2**: Panel width (Format → Header: narrow / medium / wide / fill), medium by default so there is room between the total and the panel. Gridlines and value axis moved to Format → Chart → Grid and axes.
- **1.0.1**: Fixed: the right-click menu (Format Extension…) closed straight away.
- **1.0.0**: First version.
