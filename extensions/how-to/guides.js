/* How-to Guide: the guides it can play.
 * Each guide runs the real extension's preview (sample data, no Tableau needed) in a frame and drives it step by step.
 * Steps:
 *   { cap: 'text' }                 caption at the bottom
 *   { ring: 'css', n, pad }         highlight the box round the first n matches (all if no n)
 *   { unring: true }                remove the highlight
 *   { move: 'css', ms }             move the cursor to an element
 *   { click: 'css' }                move there and click it (a real click in the extension)
 *   { hover: 'css' }                move there and hover (tooltips)
 *   { leave: true }                 move the mouse off the table
 *   { scroll: 'css', top, ms }      scroll a box to a position
 *   { wait: ms }                    hold
 * Chapters start from a clean extension with their own settings (cfg), so any chapter can be played on its own.
 */
window.HOWTO_GUIDES = {
  'kpi-table': {
    title: 'How to use the KPI Table',
    sub: 'Four short chapters · sample data',
    src: '../kpi-table/dev/preview.html?scenario=countries&mode=viewing',
    // D360 colours for the example table: Meso pale for customers, Solis for amounts
    cfg: { title: 'Transfers by receiving country', topN: 6, lastN: 6, btnHelp: false, metrics: { 'AGG(No. of Transacting Customers)': { color: '#496083' }, 'AGG(Transfer Amount (SAR))': { color: '#EB644C' } } },
    chapters: [
      {
        name: 'Read it',
        steps: [
          { cap: 'Each row is a metric, split by country. Each column is a month.' },
          { wait: 600 },
          { ring: 'tbody tr td.m.sub', n: 6, pad: 4 }, { wait: 2200 },
          { ring: 'thead th:not(.m):not(.spark)', pad: 2 }, { wait: 2000 },
          { cap: 'The striped column is this month so far (MTD).' },
          { ring: 'thead th.cur, tbody .kt-c.partial', n: 7, pad: 6 }, { wait: 2600 },
          { unring: true },
          { cap: 'Show the change vs last month…' },
          { click: '[data-ctl="show"] [data-v="both"]' }, { wait: 2200 },
          { cap: '…or color each cell up or down.' },
          { click: '[data-ctl="color"] [data-v="change"]' }, { wait: 2600 }
        ]
      },
      {
        name: 'Choose',
        steps: [
          { cap: 'Pick the months: Last 6, All, or any dates from the calendar.' },
          { ring: '[data-ctl="range"]', pad: 5 }, { wait: 1400 }, { unring: true },
          { click: '[data-ctl="range"] [data-v="custom"]' }, { wait: 1200 },
          { click: '#calPop .kt-cal-list button:nth-child(3)' }, { wait: 2400 },
          { cap: 'Tick the metrics to show. Drag them to change the order.' },
          { click: '#mtBtn' }, { wait: 1000 },
          { click: '#mtMenu [data-mt="1"]' }, { wait: 1800 },
          { click: '#mtMenu [data-mt="1"]' }, { wait: 1400 },
          { click: '.kt-title' }, { wait: 800 }
        ]
      },
      {
        name: 'Focus',
        cfg: { topN: 0, metrics: { 'AGG(Transfer Amount (SAR))': { hide: true } } },
        steps: [
          { cap: 'Too many countries? Keep only the Top N.' },
          { scroll: '#table', top: 700, ms: 1300 }, { wait: 300 }, { scroll: '#table', top: 0, ms: 900 },
          { click: '#topBtn' }, { wait: 1300 },
          { click: '[data-tn="10"]' }, { wait: 1200 },
          { click: '.kt-title' }, { wait: 400 },
          { cap: 'Ranked by this month so far, or by the total of the months shown.' },
          { ring: '.kt-topnote', pad: 6 }, { wait: 2800 }, { unring: true },
          { cap: 'Same days: every month counts only the days this month has had so far.' },
          { click: '[data-ctl="same"] [data-v="same"]' }, { wait: 900 },
          { ring: 'thead th.same', pad: 4 }, { wait: 3000 }, { unring: true }
        ]
      },
      {
        name: 'Dig in',
        steps: [
          { cap: 'Hover a cell to compare it with last month and last year.' },
          { hover: 'tbody .kt-c.partial' }, { wait: 3000 },
          { cap: 'Click a cell to filter the rest of the dashboard.' },
          { click: 'tbody .kt-c.partial' }, { ring: 'tbody .kt-c.partial', n: 1, pad: 5 }, { wait: 2400 }, { unring: true }, { leave: true },
          { cap: 'Download a CSV, or copy the table straight into Excel.' },
          { click: '#dlBtn' }, { wait: 900 },
          { move: '#dlMenu [data-dl="csv"]' }, { wait: 900 },
          { move: '#dlMenu [data-dl="copy"]' }, { wait: 1600 },
          { click: '.kt-title' }, { wait: 600 }
        ]
      }
    ]
  }
};
