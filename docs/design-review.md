# Interface and code review

A review of the executive overview against third-party design and engineering skills, carried out
before the sales analytics page was built. Both pages follow the result.

Severity: **P1** breaks the experience or exposes data, **P2** noticeable, **P3** polish.

## Findings and fixes

| # | Severity | Finding | Raised by | Fix |
|---|----------|---------|-----------|-----|
| 1 | P1 | A failed background refresh replaced a loaded report with an error screen | harden, code review | The report stays, with a warning and a retry |
| 2 | P2 | No check on the `Host` header, so a web page could reach the local API by DNS rebinding | security scan | Only `127.0.0.1` and `localhost` are served |
| 3 | P2 | No security response headers | security scan | Content security policy, `nosniff`, frame denial, no referrer |
| 4 | P2 | Coloured stripe on the headline figure, a banned pattern | impeccable, frontend design | Removed |
| 5 | P2 | Every section boxed as a card | impeccable, design taste, layout | Sections separated by rules and space |
| 6 | P2 | 13 px captions and type sizes too close together | typeset, polish | Five sizes, none below 14 px |
| 7 | P2 | The pressed "Show as table" button did not say how to go back | clarify | Reads "Show table" or "Show chart" |
| 8 | P2 | Filters could be reset only from the empty state | critique | "Reset filters" appears once a filter changes |
| 9 | P2 | A hung request left the loading placeholder forever | harden | Requests time out after 30 seconds |
| 10 | P2 | Chart keys and share bars risked vanishing in Windows contrast themes | harden | Preserved; checked with forced colours |
| 11 | P2 | A currency symbol in every table cell | design engineering | Unit named once, in the column header |
| 12 | P3 | Pure white surfaces | impeccable, frontend design | Neutrals carry a trace of the brand green |
| 13 | P3 | "pts", "Avg. order" and a dash for missing values | clarify, impeccable | "points", "Average order", "n/a" |
| 14 | P3 | Errors came in two different shapes | API design | One shape, `{"error": {"code", "message"}}` |
| 15 | P3 | API documentation pages exposed and loading outside scripts | security scan | Turned off |
| 16 | P3 | No compression or asset caching | optimize | Gzip; hashed assets cached |
| 17 | P3 | Headings could leave single words on a line; loading text without an ellipsis | web interface guidelines | Balanced headings; ellipsis added |
| 18 | P3 | Type assertions where a check would do | TypeScript patterns | Values are looked up in their option lists |

### Found while building the sales page

| Finding | Found by | Fix |
|---------|----------|-----|
| A section and its table had the same accessible name | Page tests | Distinct names |
| A newly chosen sort column kept the previous direction | Code review | Starts with the largest values |
| The top ten products were clipped to seven by an inner scroll box | Browser screenshot | Only long trend tables scroll inside a box |
| Large peso amounts broke across two lines on phones | Browser screenshot | Wider minimum column |
| Chart axis steps such as ₱9.5M | Browser screenshot | Round steps |
| Sales breakdown query took 1.43 s and the trend query 0.65 s | SQL review, then query plans | Rows reduced before grouping: 0.38 s and 0.05 s |

### Found while building the inventory page

| Finding | Found by | Fix |
|---------|----------|-----|
| The headline figure ignored its "do not judge" setting, so a rise in stock value showed as good | Page test | The headline passes the setting on like the other figures |
| A stock rise or fall is neither good nor bad, but every change was coloured as one | Own review of the page | Changes in value, units and cover show arrow and wording without colour; only alerts and stock-outs are coloured |
| Words in the alerts table (store, status) were right-aligned like numbers | Browser screenshot | Text columns are left-aligned |
| Page tests failed at random on a busy machine, looking for content after one second | Test runs | Wait up to five seconds, as the rendering is slow in the test browser |
| A chart written for revenue could not show stock | Own review of the page | The chart takes plain points and formatters; revenue and stock share it and its section |

### Found while building the finance page and tab icon

| Finding | Found by | Fix |
|---------|----------|-----|
| The tab icon was invisible on a dark browser tab: thin dark-green lines on a transparent background | The user's screenshot | The mark sits on a light rounded tile and fills it, in 32 and 96 px files |
| Three page tests failed at random while the machine was overloaded | Test runs | Confirmed by running the files one at a time (all pass); no change to the tests |
| Costs shown as negative numbers would be read as losses | Own review of the page | Costs are positive, labelled "Less:", and their changes are not coloured good or bad |

### Found while building the store page

| Finding | Found by | Fix |
|---------|----------|-----|
| The store comparison table was 107 px wider than its box at 1440 px | Browser check of every table | Two headings shortened and the explanation moved to the line above |
| Two sortable tables on one page would have shared one sort setting in the address | Own review of the page | Each table has its own address parameters |
| The online channel compared with physical stores would have looked weak on every measure | Own review of the page | Stores are compared only with stores of the same type; online shows "No similar stores" |
| Top employees were up 26 to 46% against 13% for all employees | Checked against the mart | A selection effect (ranking by this year's sales picks those who grew most); the median employee is up 14% |
| Nine small charts in rows of four leave one on its own at 1440 px | Browser screenshot | Left as it is: a different count would only move the gap |

### Found while building the customer page

| Finding | Found by | Fix |
|---------|----------|-----|
| Four navigation links were wider than a 320 to 375 px screen, so the page scrolled sideways | Browser overflow check | The links wrap onto a second row |
| The coverage note ran on from the date range with no full stop | Browser screenshot | The date line ends with a full stop |
| The segments table was 49 px wider than its box at 1440 px, hiding the last column | Browser check of every table | A revenue bar and long headings removed; the explanation moved to the line above |
| The customer report took about a second | Query plans | Trend reads only the two periods it needs; the cost is mostly 50,000 customer-day rows and is listed under known limits |

## Measured results

Measured on the development PC against two years of generated data.

| Check | Result |
|-------|--------|
| Automated accessibility scan (axe), both pages, three widths | No violations |
| Horizontal scrolling from 320 px to 1440 px | None |
| Touch targets under 44 px | None |
| Text and control contrast, 21 token pairs | All meet WCAG AA |
| Chart colour check (colour-vision separation and contrast) | Pass |
| Design anti-pattern detector (`impeccable detect`) on source and build | No findings; it did flag a test page with planted faults |
| Largest contentful paint / layout shift, local server | At most 1.08 s / 0.06 |
| Warehouse data quality audit, sales lines | 17 of 17 checks pass |
| Warehouse data quality audit, customers | 3 of 4: the 23 failures are invalid emails the pipeline blanks on purpose |
| Warehouse data quality audit, stock counts | 9 of 9 checks pass (54,810 rows) |
| Warehouse data quality audit, customer activity and RFM scores | 8 of 8 and 7 of 7 checks pass (53,093 and 2,442 rows) |
| Warehouse data quality audit, employee sales | 7 of 7 checks pass (31,531 rows) |
| Warehouse data quality audit, payments | 8 of 8 checks pass (23,965 rows) |
| Dependency audit (`npm audit`, `pip-audit`) | No known vulnerabilities |

## Advice not followed

| Advice | Source | Reason |
|--------|--------|--------|
| Continuous micro-animations and motion library | design taste | The project standards rule out excessive animation |
| Replace the typeface with Geist or Satoshi | design taste | IBM Plex Sans is established and covers tabular figures and ₱ |
| No barrel files | React performance practices | The frontend conventions ask for them at layer boundaries; the build removes unused code |
| Title Case headings | web interface guidelines | The product uses sentence case consistently |
| Convert colours to OKLCH | impeccable | Changes notation, not what the reader sees |
| Dark theme | several | Not requested, and the logo is drawn for light backgrounds |
| Virtualise tables | web interface guidelines | The longest report table has 58 rows; daily trend tables scroll |
| Index every fact foreign key | database schema | Reports read the marts; add indexes when a query plan calls for one |
| Index and partition suggestions from the SQL review script | senior data engineer | Pattern-based; the plans showed the date index suffices at this size |

## Skills used

| Skill source | Used |
|--------------|------|
| `taste` | critique, audit, impeccable, layout, typeset, harden, polish, clarify, distill, adapt, optimize; opening section of design-taste-frontend |
| `builder-skills` | critique, audit, normalize, extract, code review, security scan, API design, React performance, web interface guidelines, frontend design, test writing, design foundations; database schema and TypeScript patterns in part |
| `frontend-doctor` | Component, review, responsive and performance guidance |
| `frontend-convention-skills` | General, React, React architecture, accessibility |
| `design-engineering-skill` | Layout, typography, colour, chart and review references; project inspector, guidance tool and token validator |
| `senior-data-engineer` | Modelling guidance and the SQL review script |
| `data-quality-auditor` | Quality dimensions and the check runner |

Skills for landing pages, brand kits, image generation, mobile apps, motion effects and specific
visual styles were not applied: they do not fit a data dashboard. The Node.js conventions do not
apply, as the server is written in Python.

The critique and audit skills ask for scores from independent reviewers. This review had a single
reviewer, so no scores are given.

## Audit of the inventory, customer, store and finance pages

These pages were built on the same design system after the review above. They were audited
afterwards in the categories of the builder `audit` skill (accessibility, performance, theming,
responsive design, design anti-patterns), by one reviewer, with measurements where a measurement is
possible. As before, no score is given: the skill asks for independent reviewers.

**Anti-pattern verdict.** Pass. The design detector finds nothing in the source or the live pages.
There are no gradients, glass effects, card grids or decorative motion; figures are set in the
text typeface with tabular numbers; the only colour with meaning is green for good, red for bad,
and neither is used for figures that are neither (stock value, costs, discounts).

| # | Severity | Finding | Fix |
|---|----------|---------|-----|
| 1 | Medium | Changing page with the keyboard left focus on the menu link, and nothing announced the new page | Focus moves to the new page heading; the first load is left alone; a test covers both |
| 2 | Low | "Largest store: RetailIQ Online" wrapped awkwardly and called the online channel a store | Shortened to "Largest: RetailIQ Online" |
| 3 | Low | The compact money format printed "₱850.0K" on some Node versions and "₱850K" on others, so browsers could differ too | Minimum decimals stated explicitly; found by CI on Node 22 |
| 4 | Low, left as it is | The small charts share one zero-based scale, so they look similar and flat | Honest scale; the table view has exact values |
| 5 | Low, left as it is | The comparison line differs from the selected line by colour and lightness, not by pattern | Legend and tooltip name both; chart colours pass the colour-vision check |

Checked and found sound, on all four pages:

- Every control shows a visible keyboard focus ring; the tab order follows the page.
- One `h1` per page, no skipped heading levels, one `main` and one `nav`, every table region and
  every chart named, no image without a description.
- No sideways page scroll from 320 to 1440 px, no touch target under 44 px, no axe violations.
- Tables, share bars and key figures survive Windows high-contrast mode.
- Costs are shown as positive amounts and changes in neutral figures are not coloured good or bad.

## Not checked

Firefox, Safari, physical phones, screen readers and a usability test with real users.
