# Phase 4 · The report text

Claude (`claude-opus-5-5`, feature `reports.narrative`, `src/features/reports/ai.ts`) writes:
a summary, "What went well", "What we're watching" and next month's plan by area. It gets
only the report's frozen numbers (`narrativeFacts`); names, search terms and the work log are
fenced with `untrusted()`. It must not invent numbers and skips sections without data.

## When it's written

- **Make report / Refresh data / the monthly job:** written with the numbers, unless the team
  already edited the text (`narrative_source = 'team'`). Then only the numbers change.
- **Blocked** (no `ANTHROPIC_API_KEY`, or the AI budget is used up): the report is still made;
  the page shows why, and the team writes the text.

## Editing (draft only, `reports.manage`)

- **Edit summary:** the summary (2,000 characters, blank line = new paragraph) and the two lists
  (one point per line, up to 6, 400 characters each).
- **Edit plan:** up to 8 areas, each a name (60) and a plan (600).
- Both save the whole text through `report_save_narrative`, which cleans it again and marks it
  as the team's.
- **Rewrite with Claude** (asks first when there's text): writes it again from the same numbers
  and saves it in place of the current text. It then counts as the team's text, so a later
  refresh keeps it.

Approving needs a summary (`report_approve`).
