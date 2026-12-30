// What each picture guide says. Pages and pictures are made by tools/guides.js (nothing here is loaded by Tableau).
// sel: a CSS selector, or "=Text" for the smallest thing on screen with that text ("^Text" = starts with it).
// pills: [shelf, example field(s)]; read: numbered marks on the main picture; use: extra pictures; format: [tab id, tab name, what it holds]; faq: [question, answer]
module.exports = {
  'kpi-table': {
    lead: 'All your metrics in one table: a row per metric, a column per period, with colors that show what is rising.',
    pills: [['Period', ['MONTH(salary_date)']], ['Metrics', ['SUM(Salary Amount)', 'COUNTD(Customer ID)']], ['Breakdown', ['Nationality Group']], ['Filters', ['Channel']]],
    steps: ['<b>Period</b>: drag your date, or your own period field such as Formatted Date (Jan-2026, W45-2026, 13 Dec 2026).', '<b>Metrics</b>: drag every measure you want as a row, in the order you want.', '<b>Breakdown</b> (optional): up to 3 dimensions. Each metric then gets a row per value. A dimension that holds only “All” is hidden.', '<b>Filters</b> (optional): each dimension becomes a drop-down on the table.'],
    read: [['.kt-ico', 'Title and the periods shown.'], ['^Value', 'Show the value, the value with its change, or only the change.'], ['=Heat', 'Heat colors each row from its own lowest to highest. Up / down colors by change.'], ['=Last 12', 'How many periods to show.'], ['.kt-cal-ic', 'Calendar: quick ranges, or your own From and To.'], ['#mtBtn', 'Choose which metrics to show.'], ['th.cur', 'The current period. It is striped because it is not complete yet.', 't'], ['th.spark', 'The trend of the row.', 't']],
    use: [
      { t: 'See the change under each value', p: 'Click <b>Value + change</b>, then <b>Up / down</b>. Green is good and red is bad. For a metric marked “lower is better”, a drop is green.', do: [['click', '=Value + change'], ['click', '=Up / down']] },
      { t: 'Pick the metrics', p: 'Open <b>Metrics</b> and tick what you need. <b>Unselect all</b> clears the list so you can tick just a few.', do: [['click', '#mtBtn']] },
      { t: 'Keep a long breakdown short', p: 'With many rows per metric, such as countries, the <b>Top</b> button keeps the biggest ones. The ranking is made for each metric on its own.', sc: 'countries', do: [['click', '=All rows'], ['click', '=Top 5']] }
    ],
    format: [['table', 'Table', 'Periods shown, what the cells show, colors, Top N, same days, and the buttons viewers get.'], ['metrics', 'Metrics', 'Name, color, group, number format, “lower is better” and hide, for each metric.'], ['params', 'Parameters', 'Which Tableau parameters appear as buttons or drop-downs on the table.'], ['look', 'Look', 'Title, cell size, corners, up / down colors, fonts and background.']],
    faq: [['The table says 1.2M. What is the full amount?', 'Move over the cell. The tooltip shows the full number, with the short one under it.'], ['Are unique customers correct?', 'Yes. Tableau calculates every cell and the table only shows it, so COUNTD stays exact. The exception is a field on <b>Filters</b> left on All: unique counts can’t be added across its values, so pick one value.'], ['How do I compare 1–24 December with 1–24 November?', 'Use <b>Same days</b>. It needs one Tableau parameter and one filter calculation. The steps are in Format Extension → Table → Same days in every period.'], ['The periods are in the wrong order.', 'Labels that read as dates are sorted by date. Any other label keeps the order Tableau sends, so sort the field in Tableau.']]
  },
  'time-chart': {
    lead: 'An amount or a count over time as bars, lines or an area, split by a dimension if you want.',
    pills: [['Date', ['DAY(effective_dt)']], ['Value', ['SUM(Total Amount)']], ['Color', ['Transaction Type']], ['Filters', ['Channel']]],
    steps: ['<b>Date</b>: drag an exact date or <code>DAY(date)</code>. The day level is what makes the Week, Month, Quarter and Year buttons work.', '<b>Value</b>: drag one measure. With several, viewers get buttons to switch between them.', '<b>Color</b> (optional): the dimension that splits the bars.', '<b>Filters</b> (optional): each dimension becomes a drop-down on the chart.'],
    read: [['.tc-range', 'Date range: last N days, MTD, YTD, or a calendar.'], ['=Month', 'Day, Week, Month, Quarter or Year.'], ['=Bar', 'Bars, lines or area.'], ['=100%', 'Stacked amounts, or each part’s share of 100%.'], ['^Value + %', 'What the labels show.'], ['#legend', 'Click a name to switch it off or on.']],
    use: [
      { t: 'Choose the dates', p: 'Click <b>All dates</b> for quick ranges, or set From and To in the calendar.', do: [['click', '.tc-range']] },
      { t: 'Compare the mix', p: 'Click <b>100%</b> to see each part’s share of the month. Good for “is this type growing faster than the others?”', do: [['click', '=100%']] },
      { t: 'Several measures on one chart', p: 'Put Amount, Customers and Transactions on Value. Buttons switch between them, and <b>Together</b> shows them all at once.', sc: 'customers', do: [] }
    ],
    format: [['chart', 'Chart', 'What the chart starts with, what the values show (actual, %, running total, difference), labels and rounded bars.'], ['measures', 'Measures', 'Name, order and whether a measure adds up.'], ['legend', 'Legend', 'Position, values in the legend, and items to leave out.'], ['refs', 'Reference lines', 'Average, median, a fixed target or a number parameter.'], ['buttons', 'Viewer buttons', 'Which buttons viewers see.'], ['params', 'Parameters', 'Tableau parameters on the chart.'], ['look', 'Look', 'Title, colors, text sizes, gridlines and background.']],
    faq: [['Week and Month are greyed out.', 'The measure is a unique count or an average. Those can’t be added from days into months, so the chart stays daily.'], ['There are no date buttons.', 'The date is a text field or already at month level. Use an exact date or <code>DAY(date)</code>.'], ['The last bar is very low.', 'The current month is not complete yet.']]
  },
  'smooth-trend': {
    lead: 'One KPI with a big headline number and a smooth trend line that turns green when it grows and red when it falls.',
    pills: [['Date', ['DAY(Date)']], ['Value', ['SUM(Transfer Amount)']], ['Series', ['Channel']], ['KPI', ['My calculation']]],
    steps: ['<b>Date</b>: drag a date. Use <code>DAY(Date)</code> if you want a true MTD.', '<b>Value</b>: drag the measure to follow. Add more and viewers get buttons to switch.', '<b>Series</b> (optional): one line per value, up to 8. The rest become “Other”.', '<b>KPI</b> (optional): your own calculation for the headline. A second measure there becomes the comparison.'],
    read: [['#icon', 'Title and the dates covered.'], ['#kpiValue', 'The headline number.'], ['#deltaPill', 'Its change, and what it is compared with.'], ['=Month', 'Month, Quarter or Year. Daily data also gets Day and Week.'], ['=Last 6', 'How many periods to show, next to the calendar.'], ['#dlBtn', 'Download the numbers.']],
    use: [
      { t: 'Read one point', p: 'Move over the line. The tooltip shows the value and its change from the period before. Click a point to filter the dashboard, and click it again to clear.', do: [['hover', '.st-chart', 0.55, 0.5]] },
      { t: 'Split into groups', p: 'With a dimension on Series you get a line per group, and can stack them or show each one’s share.', sc: 'biggroups', do: [] }
    ],
    format: [['header', 'Header', 'Title, icon and the headline: latest, MTD, YTD, total, average or your own calculation.'], ['chart', 'Chart', 'Line or bars, width, color, area, labels and gridlines.'], ['dates', 'Dates', 'Date level and how dates are written.'], ['growth', 'Growth', 'Growth colors, and whether higher is better.'], ['refs', 'Reference lines', 'Average, target and other lines.'], ['meas', 'Measures & filters', 'Order and names of the measures, and whether each one adds up.'], ['params', 'Parameters', 'Tableau parameters on the chart.'], ['tooltip', 'Tooltip & text', 'Tooltip style, fonts and sizes.']],
    faq: [['The headline compares only part of last month.', 'That is on purpose. The current month is compared with the same days of last month, so the two are fair to compare.'], ['A falling cost shows red.', 'In Format Extension → Growth, untick “Higher is better”.'], ['My number is already a daily total. Can I stop it being added up?', 'Yes. In Format Extension → Measures & filters, untick “Adds up”. The chart then stays daily.']]
  },
  'trend-explorer': {
    lead: 'A trend that viewers can explore: switch the measure, filter it, and split the line by a dimension.',
    pills: [['Date', ['DAY(effective_dt)']], ['Value', ['SUM(Amount)', 'COUNTD(Customers)']], ['Breakdown', ['Transaction Type', 'Sub Type']], ['Filters', ['Channel']]],
    steps: ['<b>Date</b>: drag the date at day level.', '<b>Value</b>: drag up to 10 measures. Each gets a button.', '<b>Breakdown</b> (optional): up to 3 dimensions that viewers can split the line by.', '<b>Filters</b> (optional): up to 10 dimensions, each a drop-down above the chart.'],
    read: [['=Transaction Amount', 'Switch between your measures.'], ['=Day', 'Day, Week, Month, Quarter or Year.'], ['=Last 12', 'How many periods to show, next to the calendar.'], ['.st-fbtn', 'A filter. It lists only the values the other filters leave.'], ['#kpiValue', 'The headline number and its change.']],
    use: [
      { t: 'Filter on the chart', p: 'Open a filter and tick values. <b>only</b> keeps one value, and <b>Show all</b> brings everything back.', do: [['click', '.st-fbtn']] },
      { t: 'Break one line into many', p: 'The chart starts as one line. Choose a field in <b>Breakdown by</b> to get a line per value, and None to go back.', sc: 'breakdown', do: [['select', '.st-toolbar select', 1]] }
    ],
    format: [['header', 'Header', 'Title, icon and headline number.'], ['chart', 'Chart', 'Line or bars, colors, labels and gridlines.'], ['dates', 'Dates', 'Date level and how dates are written.'], ['growth', 'Growth', 'Growth colors, and whether higher is better.'], ['refs', 'Reference lines', 'Average, target and other lines.'], ['meas', 'Measures & filters', 'Order of measures and filters, order of the values, start breakdown, and “Adds up”.'], ['params', 'Parameters', 'Tableau parameters on the chart.'], ['tooltip', 'Tooltip & text', 'Tooltip style, fonts and sizes.']],
    faq: [['Week and Month disappear for Customers.', 'A unique count can’t be added from days into months, so it stays daily.'], ['The chart asks me to pick one value.', 'The measure is a unique count and a filter is on All. Pick one value, or use Tableau’s own filters so that Tableau does the count.'], ['I can put only one field on Breakdown.', 'The sheet still uses an older version of the .trex file. Remove the extension and add it again from the new file.']]
  },
  'multi-trend': {
    lead: 'Several measures on one chart. Each has its own color, line style and axis, with no dual-axis tricks.',
    pills: [['Date', ['MONTH(Date)']], ['Measures', ['SUM(Sales)', 'SUM(Target)', 'AVG(Margin %)']], ['Filters', ['Region']]],
    steps: ['<b>Date</b>: drag a date or period, for example <code>MONTH(Date)</code>.', '<b>Measures</b>: drag up to 10 measures or calculations. Each becomes its own line.', '<b>Filters</b> (optional): each dimension becomes a drop-down on the chart.', 'Open <b>Format Extension → Measures</b> to make a target dashed or move a % to the right axis.'],
    read: [['#title', 'Title and the dates covered.'], ['#legend .item', 'Each measure with its latest value. Click one to hide or show it.'], ['.sk-lgall', 'Show or hide all measures at once.', 't'], ['#mtCal', 'Choose the dates.']],
    use: [
      { t: 'Compare every measure at one date', p: 'Move over the chart. The tooltip lists every measure for that period.', do: [['hover', '#chart', 0.5, 0.5]] },
      { t: 'Choose the dates', p: 'Use a quick range, or set From and To.', do: [['click', '#mtCal']] }
    ],
    format: [['measures', 'Measures', 'For each measure: color, name, line / area / bars, solid / dashed / dotted, left or right axis, and labels.'], ['chart', 'Chart', 'Title, legend, axes, date format, gridlines, tooltip and background.']],
    faq: [['One line looks flat.', 'Its numbers are much smaller than the others. Move that measure to the right axis in Format Extension → Measures.'], ['A line stops early.', 'The measure is empty after that date. An MTD line, for example, ends today.']]
  },
  'balance-chart': {
    lead: 'Balances over time by account. Week, Month and Year show the balance on the last day, never a sum.',
    pills: [['Date', ['DAY(Snapshot Dt)']], ['Accounts', ['SUM(Current Account)', 'SUM(Savings Account)']], ['Color', ['Account Type']], ['Filters', ['Segment']]],
    steps: ['<b>Date</b>: drag the balance date at day level.', '<b>Accounts</b>: drag one balance measure per account.', '<b>Color</b>: only if you have a single balance measure. Put that measure on Accounts and the account type on Color.', '<b>Filters</b> (optional): each dimension becomes a drop-down on the chart.'],
    read: [['.bc-big', 'The total on the latest day.'], ['.bc-chips', 'How the total changed against yesterday, last week, last month and last year.'], ['.bc-panel', 'Each account with its balance and share. Click one to hide it, and the total follows.'], ['.bc-ghost', 'Choose the dates.'], ['.bc-seg button:nth-child(3)', 'Day to Year. Each shows the balance at the end of the period.'], ['=100%', 'Amounts, or each account’s share.']],
    use: [
      { t: 'Look at one day', p: 'Move over the chart. The total and the account panel change to that day.', do: [['hover', '#chart', 0.45, 0.5]] },
      { t: 'Hide an account', p: 'Click an account in the panel. The total, the shares and the changes are worked out again without it.', do: [['click', '.bc-acc']] }
    ],
    format: [['accounts', 'Accounts', 'Name, color, order and which accounts start hidden.'], ['header', 'Header', 'How the total is written, which changes to show, and the account panel.'], ['chart', 'Chart', 'Start chart, date level, lines, bars and labels.'], ['buttons', 'Buttons', 'Which buttons viewers see, and where.'], ['look', 'Look', 'Title, fonts, up / down colors, gridlines and background.']],
    faq: [['Why isn’t the month a total of its days?', 'A balance is a level, not a flow. Adding 30 daily balances would give a number that never existed.'], ['The first account is at the bottom. Can I move it?', 'Yes. The first account in Format Extension → Accounts is the bottom of the stack.']]
  },
  'campaign-impact': {
    lead: 'Did the campaign work? Set the start date and see the daily average before and after it.',
    pills: [['Date', ['DAY(Transfer Date)']], ['Measures', ['SUM(Transfer Amount)', 'CNT(Transfer ID)']], ['Filters', ['Segment']]],
    steps: ['<b>Date</b>: drag the date at day level.', '<b>Measures</b>: drag the measures to judge the campaign by.', 'Filter the sheet to the customers the campaign targeted.', 'Set the start date in <b>Format Extension → Campaign</b>, or pick a Tableau date parameter that holds it.'],
    read: [['#campIn', 'The campaign start date.'], ['#beforeSel', 'What “before” means: all data before, the same length as after, or a fixed number of days.'], ['=Transfer Amount', 'Switch between your measures.'], ['#kpis > :nth-child(1)', 'Average per day before the start.'], ['#kpis > :nth-child(2)', 'Average per day since the start.'], ['=Change', 'After compared with before.'], ['=Now vs just before', 'The last 14 days against the 14 days just before the start.']],
    use: [{ t: 'Change the size of the bars', p: 'Click <b>Month</b> or <b>Day</b>. The dashed lines are the averages before and after. A lighter bar is a period that is not complete, or one split by the start date.', do: [['click', '=Month']] }],
    format: [['campaign', 'Campaign', 'Start date or parameter, and what counts as “before”.'], ['chart', 'Chart', 'Bars or line, date level, averages and labels.'], ['look', 'Look', 'Title, colors, fonts and background.']],
    faq: [['The change is negative, but “Now vs just before” is positive. Which is right?', 'Both. Customers were already declining before the campaign, so the average since the start is still lower than the long-run average, while the latest days are better than the days just before the start.'], ['It says “Set the campaign start date”.', 'Open Format Extension → Campaign and enter the date.'], ['Unique customers have no Week or Month.', 'A unique count can’t be added from days into weeks, so it is shown by day only.']]
  },
  'kpi-card': {
    lead: 'A row of KPI cards. You bring a date and your measures, and the cards work out last day, MTD and last month.',
    pills: [['Date', ['DAY(Disbursement Date)']], ['Measures', ['SUM(Loan Amount)', 'CNT(Loans)', 'SUM(Outstanding Balance)']], ['Filters', ['Product']]],
    steps: ['<b>Date</b>: drag the date at day level. You don’t need MTD calculations in Tableau.', '<b>Measures</b>: drag your basic measures. Each becomes a card.', 'In <b>Format Extension → Cards</b>, set <b>Combine days</b>: Sum for amounts, Latest value for balances.', 'For a ratio, use <b>+ Calculated KPI</b>, for example <code>[Loan Amount] / [Loans]</code>.'],
    read: [['#switcher', 'Last day, month to date, last month or year to date, for all cards.'], ['.kc-name', 'The KPI and the dates it covers.'], ['.kc-value', 'The number.'], ['.kc-delta', 'Its change. MTD is compared with the same days of last month (LMTD).'], ['.kc-sec', 'The other periods in small.'], ['.kc-spark', 'The trend. Click a point to filter the dashboard.']],
    use: [{ t: 'Switch the period', p: 'Click <b>Last month</b> to see the full previous month on every card, compared with the month before it.', do: [['click', '=Last month']] }],
    format: [['cards', 'Cards', 'For each card: how days combine, name, color, number format, target, and calculated KPIs.'], ['number', 'Big number', 'Period, comparison, viewer buttons, target bar and small trend.'], ['chart', 'Chart', 'Trend line, bars with a running total, or none.'], ['look', 'Look', 'Cards per row, style, text sizes and background.']],
    faq: [['The balance is far too high.', 'Its days are being added up. In Format Extension → Cards, set Combine days to <b>Latest value</b>.'], ['Unique customers don’t match for MTD.', 'The same customer counts on many days, so the days can’t be added. Use Latest value, or build the MTD count in Tableau.'], ['A comparison is missing.', 'The data doesn’t cover the whole earlier period. A year-to-date comparison needs data from 1 January of last year.']]
  },
  'kpi-explorer': {
    lead: 'Every KPI in one searchable list, with a big chart for the one you pick. It replaces a “choose a measure” parameter.',
    pills: [['Date', ['DAY(Txn Date)']], ['KPIs', ['SUM(Transaction Amount)', 'SUM(Fee Income)', '… up to 60']], ['Filters', ['Channel']]],
    steps: ['<b>Date</b>: drag the date at day level.', '<b>KPIs</b>: select all your measures in the Data pane with Cmd or Ctrl and drag them together.', 'In <b>Format Extension → KPIs</b>, check the <b>roll-up</b> of each one: Sum for amounts, Last for balances, Average for rates.', '<b>Filters</b> (optional): each dimension becomes a drop-down.'],
    read: [['#q', 'Search by name, group or description.'], ['.kx-row.on', 'A KPI with its latest value and growth. Click it to see it on the right.'], ['.kx-big', 'The KPI you picked.'], ['#agg', 'Roll-up: how days become months.'], ['.kx-range', 'Choose the dates.'], ['=Growth %', 'Show values, growth, or the change since the first period.'], ['#cmp', 'Add a second KPI as a dashed line.']],
    use: [
      { t: 'Find a KPI', p: 'Type part of a name. The list keeps only the KPIs that match.', do: [['type', '#q', 'loan']] },
      { t: 'Compare two KPIs', p: 'Choose a KPI in <b>Compare with</b>. It is drawn as a dashed line on its own axis.', do: [['select', '#cmp', 1]] }
    ],
    format: [['kpis', 'KPIs', 'Name, group, roll-up, “lower is better”, order and formula KPIs.'], ['chart', 'Layout and chart', 'List or tiles, and what the chart starts with.'], ['buttons', 'Viewer buttons', 'Which buttons viewers see.'], ['look', 'Look', 'Title, colors, fonts and background.']],
    faq: [['The latest month is missing.', 'It is not complete, so it is left out to avoid a false drop. You can turn this off in Format Extension.'], ['How do I add a ratio?', 'Add a formula KPI, for example <code>[Transaction Amount] / [No of Transactions]</code>. It divides the totals of each period, which an average of daily ratios would not.']]
  },
  'trend-table': {
    lead: 'A crosstab with dimensions as rows and days, weeks or months as columns, with subtotals, heat and a trend per row.',
    pills: [['Date', ['DAY(effective_dt)']], ['Rows', ['Transaction Type', 'Sub Type']], ['Values', ['SUM(Transactions)', 'SUM(Amount)']], ['Filters', ['Channel']]],
    steps: ['<b>Date</b>: drag the date at day level for the Day to Year buttons.', '<b>Rows</b>: up to 3 dimensions, the biggest group first.', '<b>Values</b>: up to 10 measures. Each gets a button.', '<b>Filters</b> (optional): each dimension becomes a drop-down on the table.'],
    read: [['.tt-ico', 'Title and the dates covered.'], ['=All measures', 'One measure at a time, or all of them as rows.'], ['=Month', 'Day, Week, Month, Quarter or Year.'], ['=Heat', 'Color by size, by up / down, or not at all.'], ['.tt-sel', 'Order of the rows.'], ['.tt-fbtn', 'A filter on the table.'], ['.tog', 'Close or open a group.'], ['th.agg', 'Total of the row.', 't']],
    use: [
      { t: 'Roll days up to months', p: 'Click <b>Month</b>. The current month is marked, because it is not complete yet.', do: [['click', '=Month']] },
      { t: 'See what changed', p: 'Click <b>Value + change</b> and <b>Up / down</b> to compare every cell with the period before it.', do: [['click', '=Value + change'], ['click', '=Up / down']] }
    ],
    format: [['table', 'Table', 'Date level, totals, cells, colors and trend.'], ['measures', 'Measures', 'Name, number format, color, “lower is better” and “Adds up”.'], ['rows', 'Rows', 'Order of each row field.'], ['buttons', 'Buttons', 'Which buttons viewers see, and the filters.'], ['params', 'Parameters', 'Tableau parameters on the table.'], ['look', 'Look', 'Title, sizes, fonts and background.']],
    faq: [['Customers have no total.', 'A unique count doesn’t add up across rows or days, so the table doesn’t show a wrong total.'], ['Can the groups start closed?', 'Close them while you edit the workbook. What you leave on screen is where viewers start.']]
  },
  'smart-table': {
    lead: 'A fast flat table for long lists. It stays quick with 200,000 rows because only the rows on screen are drawn.',
    pills: [['Fields', ['Customer ID', 'City', 'Status', 'SUM(Balance)']]],
    steps: ['<b>Fields</b>: drag every column you want, in order. Dimensions and measures both work.', 'Put a field on Tableau’s own <b>Detail</b> tile if you need it only for colors or actions.', 'In <b>Format Extension → Table → Speed</b>, choose how many rows load first. The default is 500.'],
    read: [['#count', 'How many rows are loaded.'], ['#search', 'Search in every column.'], ['#dl', 'Download as CSV, or copy to Excel.'], ['=Balance', 'Click a header to sort. Click again to reverse, and once more to stop.'], ['.t-cell .flt', 'Move over a header to see its funnel, which filters that column.', 't'], ['.t-cell:nth-child(3) .rz', 'Drag the edge to resize a column.', 't']],
    use: [
      { t: 'Filter a column', p: 'Click the funnel in a header. Text columns show a tick list, and numbers and dates show From and To.', do: [['click', '.t-head .t-cell:nth-child(4) .flt']] },
      { t: 'Sort', p: 'Click a header. The arrow shows the direction.', do: [['click', '=Balance'], ['click', '=Balance']] }
    ],
    format: [['table', 'Table', 'Rows loaded first, row height, header, stripes, frozen columns, totals and background.'], ['colors', 'Conditional colors', 'Color scales, “if … then color” rules, data bars and arrows.'], ['columns', 'Columns', 'Rename, align or hide columns.']],
    faq: [['The total looks too small.', 'Only the first rows are loaded. Click <b>Load all</b> at the top, and the sort, search and totals use every row.'], ['How do I filter other sheets from the table?', 'Add a dashboard filter action from this sheet that runs on Select. Then click a row, or Ctrl / Cmd-click several.']]
  },
  'bar-list': {
    lead: 'Ranked bars for one dimension, with the value and the share of the total next to each bar.',
    pills: [['Category', ['Salary Bucket']], ['Measures', ['CNT(Customers)', 'SUM(Loan Amount)']], ['Breakdown', ['Product']], ['Target', ['SUM(Target)']]],
    steps: ['<b>Category</b>: drag the dimension. Add more levels, for example Sub-Category, to drill down.', '<b>Measures</b>: one or more. With several, viewers get buttons.', '<b>Breakdown</b> (optional): splits each bar into colored parts.', '<b>Target</b> (optional): a marker on each bar.'],
    read: [['#switcher', 'Switch between your measures.'], ['.bl-name', 'One bar per value of the dimension.'], ['.bl-val', 'The value, and its share of the total.'], ['=Not Available', 'Empty values go last, in grey.']],
    use: [
      { t: 'Open a bar', p: 'With two or more dimensions on Category, click <b>+</b> to see what is inside a bar.', sc: 'drill', do: [['tryclick', '.bl-row [class*=tog], .bl-row button']] },
      { t: 'Split the bars', p: 'A dimension on Breakdown colors the parts of each bar. The small marker is the target.', sc: 'breakdown', do: [] }
    ],
    format: [['kpis', 'KPIs', 'Names, number formats, share of total and calculated KPIs.'], ['bars', 'Bars', 'Sort, Top N with Others, drill-down, labels, thickness, corners and colors.'], ['look', 'Look', 'Title, text and background.'], ['presets', 'Presets', 'Save a look and use it on other sheets.']],
    faq: [['Do the shares still add up with Top N?', 'Yes. The share is always of the full total, and Others carries the rest.'], ['How do I filter the dashboard?', 'Click a bar. Click it again, or an empty spot, to clear.']]
  },
  'funnel': {
    lead: 'A straight funnel as a row of boxes. Each shows how many are left, and the share of the start and of the step before.',
    pills: [['Stages', ['COUNTD(Started)', 'COUNTD(Submitted)', 'COUNTD(Approved)', 'COUNTD(Disbursed)']], ['Filters', ['Channel']]],
    steps: ['Make one measure per stage, for example <code>COUNTD(Submitted App)</code>.', '<b>Stages</b>: drag them in funnel order. Four measures give four boxes.', '<b>Filters</b> (optional): each dimension becomes a drop-down.', 'Rename the stages in <b>Format Extension → Stages</b>.'],
    read: [['#summary', 'First to last conversion, and the weakest step.'], ['.fn-name', 'The stage.'], ['.fn-val', 'How many reached it.'], ['=of start', 'Share of the first stage.'], ['=of previous', 'Share of the stage before. Red is weak and green is strong.'], ['.fn-arrow', 'How many were lost between two stages.']],
    use: [{ t: 'More stages', p: 'Add measures and the boxes make room. In a narrow, tall space they stack in a column.', sc: 'five', do: [] }],
    format: [['stages', 'Stages', 'Name, color, order and hide.'], ['boxes', 'Boxes', 'Bars, rings or text, the red / amber / green limits, and what the arrows show.'], ['look', 'Look', 'Header, colors, text sizes and background.']],
    faq: [['Which funnel do I need?', 'This one when each stage is its own measure. <a href="stage-flow.html">Stage Flow</a> when you also want to see why people leave. <a href="flow-funnel.html">Flow Funnel</a> when each step splits into groups.'], ['I hid a stage and the shares changed.', '“Previous” is always the stage shown before it.']]
  },
  'stage-flow': {
    lead: 'Where applications drop out, stage by stage, and why: rejected, cancelled or still in progress.',
    pills: [['Stage', ['furthest_stage']], ['Outcome', ['outcome']], ['Count', ['COUNTD(id)']], ['Reason', ['reject_reason', 'reject_sub_reason']]],
    steps: ['Prepare one row per application with the furthest stage it reached and its outcome.', '<b>Stage</b>, <b>Outcome</b> and <b>Count</b>: drag the three fields. Use <code>COUNTD(id)</code> for Count.', '<b>Reason</b> (optional): the reject reason, then the sub-reason.', 'Put <code>MIN(furthest_rank)</code> on Tableau’s <b>Detail</b> tile so the stages come in the right order.'],
    read: [['#summary', 'Conversion from first to last, and the biggest drop.'], ['#legend', 'The outcomes and their colors.'], ['^Responsible', 'A stage.'], ['=80.7%', 'How many went on to the next stage.'], ['^−29.0K', 'How many ended here, and the main outcome.']],
    use: [{ t: 'See the reasons', p: 'Move over a leak to see its outcomes and reasons. Click it to filter the dashboard.', do: [['hover', '#chart', 0.335, 0.86]] }],
    format: [['stages', 'Stages', 'Rename, hide and order the stages.'], ['outcomes', 'Outcomes', 'Which outcome means success, with names and colors.'], ['look', 'Look', 'Direction, shape of the leaks, numbers, header and text.']],
    faq: [['The stages are in the wrong order.', 'Put <code>MIN(furthest_rank)</code> on Detail, or set the order in Format Extension → Stages.'], ['It is slow.', 'Check that the application ID is not on the Marks card by itself. <code>COUNTD(id)</code> keeps the data small.']]
  },
  'flow-funnel': {
    lead: 'A funnel that splits at every step, for example: has an account, funded or not, then the balance bracket.',
    pills: [['Steps', ['Has Account', 'Funding Status', 'Balance Bracket']], ['Values', ['SUM(No of Customers)', 'SUM(Balance)']], ['Snapshot date', ['snap_dt']], ['Filters', ['Customer Type']]],
    steps: ['<b>Steps</b>: drag the dimensions in order, from the first split to the last.', '<b>Values</b>: drag what to add up. Use a ready count with SUM. A COUNTD doesn’t add up across the rows.', '<b>Snapshot date</b> (optional): shows one date at a time, the latest first.', 'In <b>Format Extension → Steps</b>, use <b>Only under</b> for a step that belongs to one branch, for example Balance Bracket only under Funded.'],
    read: [['=Funnel with exits', 'Four views of the same numbers.'], ['#dateBtn', 'The snapshot date.'], ['=Total saving balance', 'Count customers, or add up their balances.'], ['=% of all', 'Share of the step before, or of everyone.'], ['.fx-seg', 'The main path, down the middle.', 't'], ['.fx-chip', 'Who left at this step.'], ['.fx-exit .more', 'Click to follow this branch instead.', 'b'], ['.fx-leaf', 'How the last step splits.']],
    use: [
      { t: 'Flow', p: 'Ribbons show every branch at once. Click a box to close or open it.', do: [['click', '=Flow']], h: 760 },
      { t: 'Tree', p: 'Boxes from the top down. Good for following one branch.', do: [['click', '=Tree']], h: 560, w: 1240 },
      { t: 'Table', p: 'Exact numbers, with every measure as a column.', do: [['click', '=Table']], h: 560 }
    ],
    format: [['steps', 'Steps', 'Names, “Only under”, order, and the name and color of each box.'], ['measures', 'Values', 'Names and number formats.'], ['views', 'Views', 'Which views viewers can pick, and which comes first.'], ['look', 'Look', 'Title, text, numbers and background.']],
    faq: [['The total is several times too high.', 'The sheet holds more than one snapshot date, so customers are added once per date. Put the date on <b>Snapshot date</b>.'], ['A step shows up under the wrong branch.', 'Set “Only under” for it in Format Extension → Steps.']]
  }
};
