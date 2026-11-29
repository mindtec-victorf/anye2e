# QA session

A QA session turns a change into permanent specs plus a report.

## Before the browser

- Agree on the definition of done: what was implemented, which screens, profiles and data,
  what worries the requester, what is out of scope. Without it, the verdict is opinion.
- Write the rules as requirements (`<ref>-<rule>`) in `e2e/requirements.yaml`; quote titles
  that contain quotes or colons (`title: 'Total "sum": all rows'`). Removed rules
  get `status: retired`; never delete them.
- If unit tests exist for the rules, point `requirements.unitReports` at their JUnit files so
  the matrix shows both sides.

## During

- Run `npx anye2e impact` first: an existing spec may already cover the area.
- Explore, write the golden path, then the remaining cases by priority.
- Run `npx anye2e run --mode medium`. A failing assertion is a finding: report it, keep the
  spec failing until the code is fixed.

## After

- `npx anye2e map`, review `curated`, commit specs, map and requirements together.
- Hand over `.anye2e/runs/<id>/index.html` (tests, captures, performance, requirement matrix,
  data volume).

## Black-box variant (remote environments)

Remote environments are configured under `environments` with `data: 'ui'`, their own `hosts`
and usually `auth.provider: 'anysso'`. Run with `npx anye2e run --env <name>`.

- Proof is visual only; there is no database or terminal behind the screen.
- Revalidate by content, not by URL: an expired session may show an error page at the same
  address.
- State in the report what could not be confirmed without backend access.
