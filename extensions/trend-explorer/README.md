# Trend Explorer

The Smooth Trend chart with the Trend Table's options:

- **Values**: up to 10 measures, buttons switch between them, **in your order** (Format → Measures & filters: drag or ↑↓, rename). A distinct count (e.g. `CNTD(Customers)`) is never added up: it stays at the sheet's own level (daily), the Week / Month buttons hide for it.
- **Filters**: up to 10 dimensions, a drop-down each above the chart; choose **which comes first**, and how each one's **values are sorted** (as in Tableau, A–Z, Z–A, largest first, or your own order).
- **Series**: one line per group (optional), legend to hide / show lines.
- Headline number, Day / Week / Month / Quarter / Year, Last N / All / calendar, line or bars, stacked / 100%, tooltip, download, Tableau parameters as buttons.
- **Click a point** to filter the dashboard; click it again or **anywhere off the chart** to clear. The chart keeps all its periods when one dashboard-wide filter action filters this sheet too.

For a distinct count, filter with Tableau's own filters / actions (Tableau then counts customers exactly); with a Filters field left on All the chart asks you to pick one value.

## Version history
- **1.2.0**: Standard kit (shared with every extension): Days read DD-MMM-YY under Automatic; new date formats 15-Jan-25, 15/01/2025, 2025/01/15. Filter lists: **Show all · Unselect all**; legend too (3+ lines).
- **1.1.0**: Breakdown: put up to 3 dimensions on the Breakdown shelf (was Series). The chart starts as one line; "Breakdown by" on the chart splits it into a line per value (Format sets where it starts).
- **1.0.2**: Relevant values: each filter lists only the values left by the other filters (pick Incoming Funds → only its sub types). Format → Measures & filters to turn it off.
- **1.0.1**: "Adds up" unticked: the measure is shown by day only (no Week / Month / Year), one value per day — an already aggregated number repeated on each row is taken once; the headline shows the latest day.
- **1.0.0**: First version (from Smooth Trend 2.1.0).
