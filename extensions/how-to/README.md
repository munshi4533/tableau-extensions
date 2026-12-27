# How-to Guide

A **dashboard extension** that plays an animated, step-by-step guide inside the dashboard. No video file, nothing else to host.

The guide runs the real extension's preview with **sample data** in a frame and drives it: a cursor moves, real buttons are clicked, highlights and captions explain each step. Colours follow the D360 brand book (Solis, Meso, Neptune).

- **KPI Table guide**: four chapters, *Read it · Choose · Focus · Dig in* (about a minute in all).
- Click a chapter to jump to it, click the picture (or ⏸) to pause, ↺ to start again.
- The KPI Table's **?** button opens the same guide in a Tableau dialog (`index.html?guide=kpi-table&dialog=1`).

## Add it to a dashboard
1. Drag **Extension** (under *Objects*) onto the dashboard.
2. *Access Local Extensions* → pick `manifests/HowToGuide.trex`.
3. Give it room: about 900 × 600 or more reads well.

On Tableau Server the site admin may need to allow it, like the other extensions (it reads no data).

## Add a guide for another extension
Guides live in `guides.js`. Each guide names the preview it runs (`src`), its settings (`cfg`) and its chapters; each chapter is a list of steps (`cap`, `ring`, `click`, `hover`, `move`, `scroll`, `wait`…). Pick the guide with `?guide=<id>`.

## Versions
- **1.0.0**: first version, with the KPI Table guide.
