# Flow Funnel

A branching funnel: the rows split by the dimensions on **Steps**, one after the other, e.g.
All customers → Sanabil account / no account → Funded / Not funded → balance bracket (funded) or account type (not funded).

## Shelves
- **Steps** (up to 6 dimensions, in order). A step with only one value under a box is skipped there, so a branch stops by itself. In Format → Steps a step can apply **only under** values of an earlier step (e.g. Balance bracket only under Funded, Account type only under Not funded).
- **Values** (up to 6 measures): what the boxes add up (customers, balances). With more than one, buttons switch between them. The rows are summed, so use pre-aggregated counts (SUM) — a COUNTD on the shelf does not add up across rows.
- **Snapshot date** (optional): one date at a time, the latest first, with a drop-down for the others.
- **Filters** (optional, up to 10): a drop-down each on the chart (Show all · Unselect all, search, only), each listing only the values the others leave.

## Views (pick which ones in Format → Views)
1. **Funnel with exits**: the main path down the middle, what leaves at each step on the right. Click an exit that splits further to follow it.
2. **Flow**: ribbons from each box to its branches.
3. **Decomposition tree**: boxes branching top-down.
4. **Tree table**: indented rows with every measure, % of step before, % of all and a bar.

Click a box in Flow / Tree / Table to close or open it; click a box with nothing below (or Ctrl+click any box) to filter the dashboard. Right-click: filter the dashboard to the box under the mouse, clear it, download CSV, Format. Works with one dashboard-wide filter action that also targets this sheet (the funnel stays whole).
While you edit the dashboard, the view, measure, %, path and open boxes you pick are saved as the start view.

## Example (money.xlsx)
Calculated field `Has Sanabil`: `IF [sanabil_account] = "None" THEN "No Sanabil account" ELSE "Sanabil account" END`.
Steps: Has Sanabil, sanabil_funding_status, sanabil_balance_bracket, sanabil_account. Values: SUM(no_of_customer), SUM(total_saving_balance). Snapshot date: snap_dt. Filters: customer_type.
Format → Steps: funding status only under Has Sanabil = Sanabil account; balance bracket only under Funded; account only under Not Funded.

## Version history
- **1.0.1**: Fix: in Tableau the right-click menu (Format Extension…) closed the moment it opened, and clicks could lose pop-ups: the focus hand-back now skips right-clicks and open menus / pop-ups.
- **1.0.0**: First version: four views, measure buttons, % of step before / of all, snapshot date, Filters shelf, only-under steps, value order / names / colors, dashboard filtering, CSV.
