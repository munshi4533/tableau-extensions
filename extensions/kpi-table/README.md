# KPI Table

A premium metric table: one **row per measure**, one **column per period**. Tableau computes every cell, so unique counts (COUNTD) are exact: the extension only shows them.

## Setup
1. **Period**: the columns: a date (e.g. `MONTH(salary_date)`) or your own period field (e.g. *Formatted Date*: `Jan-2026`, `W45-2026`, `13 Dec 2026`). Labels that read as dates are put in date order; otherwise the order of the data.
2. **Metrics**: the rows, one per measure, in the shelf order.
3. **Breakdown** (optional): up to 3 dimensions, e.g. *Dimension 1–3*. A dimension that is only "All" is hidden; when it has values (Saudi / Expat…), each metric gets a row per value.

## On the table
- **Soft rounded cells**, each row on its own color scale: **Heat** (low → high within the row), **Up / down** (vs the previous period), or **Off**.
- **Value**, **Value + change** or **Change** (relative %, or **pp** for a % metric).
- The **current period** (MTD / WTD / today) is striped and marked "so far", and not colored as if complete.
- **Lower is better** rows (e.g. No Salary Received): a drop is green.
- **Groups** (Customers, Transfers, Amount…), a **trend** per row (Format → Table to hide it), **Last N / All**.
- **Tooltip**: the value (in full when the cell shows 1.2M or 226K), vs the previous period, vs the same period last year, rank.
- **Tableau parameters** as buttons (up to 4 values) or dropdowns: clicking one changes the parameter in the workbook.
- **Top N**: with a long breakdown (countries…), only the top rows by the latest period or the total of the periods shown, ranked per metric (Top button).
- **Same days**: Full months | Same days (1–24 in every month, like MTD), driven by a Tableau parameter + a calc filter (see below).
- **Click a cell** to filter the dashboard to that period (and breakdown value).

## Format Extension
- **Table**: last N periods, the current period, what the cells show, colors, heat scale, trend, buttons.
- **Metrics**: per metric: name, color, group, number format (Tableau / compact / full / decimals / percent), lower is better, hide.
- **Parameters**: which ones, label, buttons or dropdown, where.
- **Look**: title and icon, cell size and corner radius, frame, up / down colors, tooltip, fonts, background.

## Version history
- **1.6.1**: the tooltip shows the **full amount** when the cell shows a short one, e.g. 1,372,954,210 for 1.37B, with "Shown in the table as 1.37B" under it. The table itself is unchanged.
- **1.6.0**: **Same days follow your End Date parameter**: with a filter calc like `DAY([transfer_dt]) <= DAY([End Date])`, the labels read the day from End Date (found by its name, or Format → Same days → Last day kept), e.g. "Same days 1–25", and change when End Date changes. With Same days on, the current month is labelled with the same days too (not MTD). Without a date parameter, today / yesterday as before.
- **1.5.2**: **How to use** now plays the guide over the table itself, not in a pop-up window, so no web address shows. Close brings the table back as it was.
- **1.5.1**: the help button is now a clear **ⓘ How to use** button (it was a small ? icon).
- **1.5.0**: **How-to guide**: a help button (top right) opens the How-to Guide in a Tableau dialog, an animated walkthrough of this table with sample data in D360 colours (Read it · Choose · Focus · Dig in). Format → Viewer buttons → Help button turns it off.
- **1.4.0**: **Same days in every period**: a "Full months | Same days 1–24" button compares December 1–24 with November 1–24, October 1–24…; switch back for full months. It sets a Tableau parameter (e.g. *Period Basis*: Full month / Same days) and one calc filter keeps those days, so the numbers stay exact (unique counts too). Past columns are marked "1–24". Format → Table → Same days in every period has the step-by-step setup.
- **1.3.0**: **Top N breakdown rows**: with a long breakdown (e.g. Receiving Country), show the top 5 / 10 / 15 / 20 / 25 or any number, ranked by the **latest period** (e.g. December MTD) or the **total of the periods shown**. Each metric is ranked on its own, biggest first, with its rank number and "Top 10 of 180 · by Dec-2026 MTD". Optional **Others** row adding up the rest. A Top button on the table for viewers; Format → Table → Breakdown rows for the start setting. The download follows the rows shown.
- **1.2.0**: Standard kit (shared with every extension): **Filters** shelf (new, optional): up to 10 dimensions, each a drop-down on the chart with Show all · Unselect all, search and "only"; each list shows only the values the other drop-downs leave. Sums add up across them; unique counts / averages need one value picked (a note says so). Needs the extension re-added from the new .trex.
- **1.1.7**: Metrics menu: "Unselect all" (then tick the few to show); with none ticked the table says so and the menu stays open.
- **1.1.6**: Calendar next to Last 6 / 12 / All (as in Smooth Trend): this month, last month, last 3 / 6 months, YTD, last year, or From – To; the columns are the periods in those dates. Saved with the workbook when picked while editing (Format → Show the last → My own dates).
- **1.1.5**: Period column width with a slider (Format → Table → Period columns → My own width, 56–240 px).
- **1.1.4**: Period column width (Format → Table): fit the numbers (new default, compact), fill the whole width (as before), or a fixed width.
- **1.1.3**: Drop-down lists (parameters and other choices) open right under their box in Tableau Desktop too: our own list instead of the browser's, with a search box for long lists.
- **1.1.2**: Replace a piece of text in every metric name at once (Format → Metrics), e.g. "in Period" → "during {Date Duration}".
- **1.1.1**: Simpler wording: no automatic "Period" replacing; type {Date Duration} where you want it and set how each value reads.
- **1.1.0**: Groups follow a Date Duration parameter (Format → Metrics → Groups & Date Duration): pick which groups show for each value (e.g. a group only for Monthly and Weekly). Any group or metric name can hold a parameter in braces, e.g. "During {Date Duration}", and you write how each value reads (Monthly → Month gives "During Month"). The parameter is found automatically (by its name and its Daily / Weekly / Monthly values) or picked by name.
- **1.0.10**: Dragging metrics now works in Tableau Desktop and Server (pointer-based drag instead of the browser's drag and drop).
- **1.0.9**: Re-arrange the metrics: drag ⋮⋮ or use ↑↓ in the Metrics menu or in Format → Metrics; "Reset order" goes back to the Tableau order. While editing, the order is saved with the workbook; a viewer's order is for them only, until they reload. Groups follow the order (put metrics of a group next to each other).
- **1.0.8**: The metric column fits the longest name (no more empty gap before the numbers); the spare width goes to the period columns. Option: wrap long names, with a maximum column width (Format → Table).
- **1.0.7**: Parameters in order by name (Dimension 1, 2, 3), or your own order with ↑ ↓ in Format → Parameters. Breakdown rows in order: Smart (by the numbers in the labels: 3 to 9, 12 to 24, 36 to 60, 60+; else A–Z), Largest first, A–Z or as in Tableau, with Reverse; Other / Unknown / Null last (Format → Table).
- **1.0.6**: Fixed: group headers (Customers, Transfers…) scrolled out of view when the table opened scrolled to the latest period.
- **1.0.5**: A **Metrics** button on the table: tick the metrics to keep or remove, "only" to show one, "Show all". While editing it is saved with the workbook (same as Format → Metrics → Hide); viewers choose for themselves until they reload.
- **1.0.4**: Fixed: Last 6 / Last 12 / All picked on the table while editing was not saved, so the published dashboard opened with the Format setting (e.g. All). Now the button you leave it on while editing is what everyone sees first.
- **1.0.3**: "Last 6" button next to Last 12 / All. Fixed: with a transparent background the table area stayed white. Now only the frozen parts (metric names, period headers, trend) keep a color, which you can set to your dashboard's color (or make see-through) in Format → Look → Background.
- **1.0.2**: Lower-is-better metrics are marked "↓ better" next to their name in the table.
- **1.0.1**: Fixed: changing a parameter gave "bad value: value-string" (Tableau wants the text it shows, e.g. "15th to 14th", not the stored value). New: a download button: CSV (opens in Excel; the periods shown or all) or copy the table to paste into Excel.
- **1.0.0**: First version.

## Same days in every period (Dec 1–24 vs Nov 1–24 …)
1. Parameter **Period Basis**: String, List: `Full month`, `Same days`.
2. Calculated field **Same Days Filter**: `[Period Basis] = "Full month" OR DAY([Txn Date]) <= DAY(TODAY())` (up to yesterday: `DAY(TODAY()-1)`).
3. Put it on Filters (True) on the sheet, Apply to worksheets as needed.
4. The table finds the parameter by itself (or pick it in Format → Table) and shows it as a **Full months | Same days** button.

