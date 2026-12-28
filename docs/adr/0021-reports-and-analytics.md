# 0021: Reports and analytics

Accepted, December 2026.

## One definition for each figure

Every figure is defined once, in `src/analytics/metrics.ts`, with a sentence that says exactly how it is worked out. Reports, KPIs and exports use that
one. The sentence is shown beside the figure and goes into every export, so a number still means the same to whoever receives it.

## A report shows what its reader may see

`analytics.view` lets someone build reports. It opens nothing by itself. Figures about work cover the projects the reader can open; figures about people need the
permission for that kind of record. A saved report keeps what to show, never the figures, so two people can open the same report and see different numbers.

A KPI is the exception. It shows the figure of its place to everyone who may see that KPI, or a company goal would read differently for each of its staff.

## What is left out

Hours and leave cannot be the measure of a KPI: being present is not the same as doing well. There is no revenue or expense, because no verified source is connected.

A share or a middle value of nothing is shown as unknown, not as zero.

## The forecast

The forecast of a project takes the pace of the last eight whole weeks and gives a range, not a day. With fewer than three weeks of finished work it says that there is too little
to go by. It assumes that the work left does not grow.

## Exports

PDF, Excel and CSV are made by the API, so the same rules apply to them, and each one is in the audit log. PDF uses DejaVu Sans, because the fonts built into
PDF have neither the naira sign nor the letters of Yoruba and Igbo. Text that a spreadsheet would run as a formula is made harmless.
