# Mockups

Three directions for the dashboard and the pipeline. Each follows `docs/spec.md` and `docs/BRAND.md`, and all three use the same sample data (`shared/mock.js`), so the figures match across them. Open an HTML file in a browser to see both screens, or look at the screenshots beside it. They're drawn at 1600px wide.

| Mockup | Dashboard | Pipeline |
|---|---|---|
| **A · Ledger** (`a-ledger.html`) | The spec's layout: Midnight sidebar, serif greeting, four headline panels, revenue line beside a horizontal funnel, then won/lost bars, follow-ups and recent activity. | Six equal columns on soft grey lanes. Shows a card mid-drag, with its faded place in Qualified and the Cerulean line where it will land. |
| **B · Horizon** (`b-horizon.html`) | No sidebar: a floating top bar with tabs. One wide hero panel puts the headline figures beside a large revenue chart. The funnel is a full-width row of stepped blocks. | A summary panel with open value by stage as one stacked bar. Each column is tinted in its stage colour, and cards lead with the value. |
| **C · Workbench** (`c-workbench.html`) | A narrow icon rail. A "Today" column on the left puts follow-ups first, then activity as a timeline. On the right: a figures strip with sparklines, the revenue chart, a column-style funnel and won/lost bars. | Each card has a small probability bar in its stage colour. Won and Lost are narrower, with compact cards. Shows the toast that confirms a move. |
| **D · Final** (`d-final.html`) | B's dashboard with B's top bar, but the sales funnel is a vertical pyramid: one layer per stage from New at the top to Won at the bottom, narrowing as value drops, with stage and deal count on the left, value and conversion on the right. It sits beside the won/lost bars, with follow-ups and recent activity below. | C's pipeline (probability bars on cards, narrower Won and Lost columns, the confirming toast) under B's top bar, so both screens share the same navigation. |

Screenshots: `<mockup>-dashboard.png` and `<mockup>-pipeline.png`.

The charts here are hand-drawn SVG to show the look. The app will use Recharts, as the spec says.
