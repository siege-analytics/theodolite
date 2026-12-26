# Design note: Rose chart panel

## Context

M3 shipped a bar chart and left rose/polar out (`docs/design/m3-charts.md`). The overnight draught should have more than one statistical view of the same query.

## Goal

A `rose` panel kind uses the same `barData` rows as the bar chart, draws an ECharts rose pie, and toggles `selectedGeoid`.

## Decision

Reuse `barData`. Do not add a second query. Clicking a petal calls the same `onSelect` as the bar. Copy spec is a one-line `clipboard.writeText` on the existing JSON.

## Falsification

`roseOption` tests fail if selected opacity is not 1.
