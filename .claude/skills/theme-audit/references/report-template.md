# Report template

One document for all four audits. Fill every section you ran; delete the ones you didn't and say so in the summary. Keep the summary to one page and free of jargon: it's for the client, a project manager or a partner.

```markdown
# Theme audit: <store or project name>

<date> · <theme name and version> · base: <Dawn / Horizon / PL starter (2024) / custom> · audited from <repo or live pull, commit or theme ID>

## Summary

**What this theme is.** Two or three sentences: base theme, age, how heavily customised, who can edit it today.

**Top problems.** Three to five, worst first, each one plain sentence with its cost to the business.

**Features to keep.** The handful that matter most, and any at risk in a rebuild.

**Moving to the starter.** The verdict (rebuild / rebuild with significant custom work / improve in place), the effort range, and the biggest blocker.

**What we couldn't check.** Anything skipped for lack of access.

## 1. Improvements

Quick wins (under a day each), then findings by area: Privacy and compliance, Accessibility, Speed (with the Lighthouse table), Editor experience, Code health.

| # | Finding | Where | Why it matters | Fix | Severity | Effort |

## 2. Features

Table by area, then: features at risk, apps, data dependencies.

| Feature | Area | Powered by | Where | Data it needs | Status | In the starter |

## 3. Sections and content inventory

Section catalogue (summary here, full table in the attached spreadsheet), page and template map, content needs per template, content to gather.

## 4. Portability to the starter

| Section | Verdict | Starter target | What changes for editors | Effort |

Theme-wide blockers, content migration approach, phased plan with effort ranges, open questions.

## Appendix

How the audit was run: commands, tools and versions, pages tested, and the inventory files.
```
