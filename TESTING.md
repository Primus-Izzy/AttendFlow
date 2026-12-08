# AttendFlow test report

Version 1.1.0, tested 2026-12-08. This version is built on the owner's latest AttendFlow (the August 2026 remediation in `/home/user/gsheet/AttendFlow`) with the fixes of our earlier review of the January copy applied on top.

## How it was tested

| Layer | Command | What it covers | Result |
|---|---|---|---|
| Static checks | `npm run check` (also part of `npm test`) | Syntax, sidebar and dialog to server wiring, menu handlers, Apps Script API usage typechecked against `@types/google-apps-script`, manifest scopes, inline handlers, unescaped `innerHTML` | 0 errors, 0 warnings |
| Runtime smoke tests | `npm test` | The add-on loads, `onOpen` builds the menu in `AuthMode.NONE` and `FULL` with `createAddonMenu()`, `onInstall` works, every menu item runs on a sample spreadsheet, alone and one after another | pass |
| Unit tests | `npm test` (`test/attendflow.test.mjs`) | 16 tests, listed below | 16/16 pass |
| Browser test (generic) | `npm run test:ui` (`test-ui/ui.test.mjs`) | Renders the sidebar and both dialogs in headless Chromium with `google.script.run` wired to the real server code, fills fields and clicks every visible button | pass |
| Browser test (flows) | `npm run test:ui` (`test-ui/attendflow-flows.test.mjs`) | Scripted session with real data, described below | pass |

Totals: `npm test` 32 tests, 32 pass, 0 fail; `npm run test:ui` 5 tests, 5 pass, 0 fail (see the end of this file for the final run).

Note: version 1.0.0 passed every generic runtime test (only the static check failed for the two missing dialogs), because the generic tests never save attendance more than once, never use a time zone east of UTC and never reach 1,000 log rows. The unit tests and the flow test cover those cases.

### Unit tests (`test/attendflow.test.mjs`)

1. The menu builds in `AuthMode.NONE`; Mark Today's Attendance and Student Roster Manager open the sidebar on the right tab, Attendance Reports and Export Reports open the Reports dialog (last 30 days / this month), Settings opens its dialog, no detour alerts are shown, and About shows version 1.1.0 with real line breaks.
2. The first roster load creates five students labelled "(Example)" with `example.com` addresses and returns today's date in the spreadsheet's time zone (UTC+14); loading again adds nothing; unticked and "No" students are hidden, blank *Active* counts as active, and rows without an ID or with a duplicate ID are skipped with a warning.
3. New students get STU006 even after STU005 was deleted (its ID is still in the log), a name starting with `=` is stored as text, a manual ID `007` keeps its leading zero, and duplicate IDs, missing names and invalid emails are refused.
4. Saving in Tokyo and Los Angeles logs each student with the date at midnight local time, the note `=1+2` as text and the teacher's email; the log is hidden; the day sheet is in roster order; the report for that day finds every entry and the previous day finds none.
5. Saving a date three times keeps all seven log entries but the day, the report and the day sheet use the latest statuses (no double counting), and the day sheet keeps exactly four formatting rules.
6. Invalid dates (30 February, empty), no marks, an unknown status and an unknown student are refused with clear messages, and nothing is written.
7. Statistics for a sample week: present, late, absent and excused counts per student, a corrected day counted once, late counted as attended, excused counted as an absence (40%), lateness rate (60%), a student without records listed with no rate, class totals and 60% class rate; 33.3% for two of six days; with the excused setting 50%, no rate for an all-excused student, and 85.7% for the class.
8. Date ranges include both ends, cross a month end, find nothing outside, understand a date typed as text and a one-letter status, filter one student (case-insensitive ID) with day-by-day dates, and refuse an end before the start, more than two years and invalid dates (Sydney time zone).
9. Patterns over the last 30 days: three absences in a row (and the resulting low rate), 50% lateness without a low-rate flag, absences on every Monday and Friday (MEDIUM risk, listed first), a single absent Monday that does not count as a Monday/Friday pattern, a new student without records left out; the *Attendance Patterns* sheet and toast; with stricter-to-flag settings only two students remain and the sheet is rebuilt, not duplicated.
10. The Summary tab reports the real number of students, days tracked and attendance rate for the last 30 days (75% for 6 of 8 records) and the recent activity per day, including older days.
11. Export writes the title with school and teacher names, per-student rows and totals with exact attendance fractions, and an attendance register with one column per school day for 45 days (the sheet grows past 26 columns); the next export replaces the sheet.
12. 210 saves of five students (1,050 log rows) all succeed and are all counted.
13. Settings: defaults, an invalid stored value falls back to its default, the old unused keys are dropped, out-of-range values are refused with clear messages, and the saved default grade reaches the add-student form.
14. Every function the sidebar and dialogs call returns data that `google.script.run` can deliver (no `Date` objects); the "All records" preset starts on the first saved day.
15. The **Find Attendance Patterns** menu item (the owner's `findAttendancePatternsFromMenu`) tells the teacher there is nothing to analyse on an empty log, and otherwise reports how many students were analysed and flagged and names the sheet; the analysis returns `attendanceRate` and `daysTracked` for the sidebar.
16. The manifest asks for exactly three narrow scopes and the `Etc/UTC` time zone.

(The Settings test also covers the owner's range for the consecutive-absence limit: 1 is accepted.)

### Browser flow test (`test-ui/attendflow-flows.test.mjs`)

In a 300 px sidebar (Chicago time zone): the roster loads with five example students and today's date; **All Present**, then Absent with a note and Late, keeps the list's scroll position, updates the counters and saves (log rows, note text and the teacher's email checked). Changing to the previous day loads an empty day; an unsaved mark there is discarded after the confirmation when going back to today, which reloads the saved statuses and the note (shown as text). On the Roster tab an invalid parent email is refused and a student named `<img src=x onerror=...>` is added as STU006 and shown as text. The Summary tab shows 6 students, 80% attendance and 1 day tracked, recent activity, and **Find Patterns** lists the absent student and creates the *Attendance Patterns* sheet. The Reports dialog opens on the last 30 days with an 80% class rate and six rows, shows one student's days with the note, and exports the *Attendance Report* sheet. The Settings dialog refuses 3 days to analyse and saves the school name, 14 days and the excused option. No page errors, console errors or injected scripts.

### Mutation check

Each of these bugs was re-introduced in a scratch copy and made at least one unit test fail: every log entry counted (no latest-status rule), UTC date keys, excused counted as attended, late not counted as attended, a log that does not grow, piled-up formatting rules, formula injection, IDs reused from the log, hard-coded thresholds, an exclusive end date, a fixed summary rate, inactive students shown, duplicate IDs accepted, a `Date` sent to the sidebar, a Monday/Friday pattern from too few days, unlabelled example students and a new patterns sheet on every run.

## Starting point: the owner's version

The owner's version of AttendFlow is the January original plus a small set of changes (diff against the common ancestor): `createAddonMenu()`, `onInstall`, a `Reports.html` and a `Settings.html`, an `appsscript.json`, `analyzeAttendancePatterns` / `findAttendancePatternsFromMenu` (the Find Patterns result is now shown), `sanitizeCellValue_` applied to new roster rows, the Summary tab showing dashes instead of invented numbers, and accessibility labels. Its manifest set `"timeZone": "Africa/Lagos"`; it is `Etc/UTC` here.

What the owner's version had already fixed, and what became of it:

| Owner's change | Owner's file:line | Result |
|---|---|---|
| Missing `Reports.html` and `Settings.html` written (bugs 1 and 2) | `Reports.html`, `Settings.html` | Kept the same dialogs and menu items, same server calls (`generateAttendanceReport`, `getUserSettings`, `updateUserSettings`). Our dialogs (a superset: presets, class totals, day-by-day view, export to sheet, all settings that the code uses) are used instead because the owner's dialogs sit on top of the date, setting and formula bugs below (their Settings fields were saved but ignored by the analysis, and their default dates came from the browser's time zone). Every field and number their dialogs showed is still shown. |
| Summary tab no longer shows invented 95% / 15 / 2 (bug 20) | `Sidebar.html:1246-1251` | Kept the honest behaviour; the Summary tab now shows the real figures for the analysis window from the first moment, and Find Patterns refreshes them. |
| Find Patterns writes its result and shows it (bug 6, partly) | `Code.gs:673-737`, `Sidebar.html:1262-1288` | Kept: menu item `findAttendancePatternsFromMenu` (alert with the counts, or "nothing to analyze" on an empty log, sheet shown) and the sidebar's "nothing to analyze" message are ported on top of our single *Attendance Patterns* sheet. Their `averageAttendanceRate` (mean of per-student rounded rates) is replaced by the class rate that Reports use (`attendanceRate`), so the two screens agree. |
| `sanitizeRowValues_` on a new roster row (bug 11, partly) | `Code.gs:200`, `Code.gs:1053-1090` | Replaced by `asText_`, which does the same (leading apostrophe) and is applied to every user text written anywhere (roster, log, day sheets, report). |
| `createAddonMenu()`, `onInstall` | `Code.gs:26, 1099-1101` | Kept. |
| Accessible names on the date input and form labels | `Sidebar.html:596, 686-709` | Kept. |
| Consecutive-absence limit may be 1 to 10, attendance threshold 50 to 100 | `Settings.html:157-162, 206-216` | Limit 1 is allowed (1 to 60); thresholds may be 1 to 100. |

Of our 31 bugs, the owner's version had fully fixed 3 (1, 2, 20) and partly fixed 3 (6, 11, 22); 25 were still present. All 31 are fixed here. Where each one is in the owner's files (the original line numbers in the table below are those of the January copy; for `Code.gs` they are the same in the owner's file up to line 642, and 77 higher after it; for `Sidebar.html` the same up to line 1260, and 24 higher after it, except where listed):

| Our bug # | Owner's version |
|---|---|
| 1, 2 | Fixed (dialogs exist). |
| 3 | Present: `Code.gs:251-253`. |
| 4 | Present: `Code.gs:233-256, 483-544`. |
| 5 | Present: `Code.gs:488, 500` (and `Code.gs:584-585` for the pattern window). |
| 6 | Partly fixed: menu and sidebar show a result (`Code.gs:673-737`), but the sheet is still named after `toLocaleDateString()` (`Code.gs:811-821`; bug 9). |
| 7, 8, 9 | Present: `Code.gs:579-585, 598, 604, 611`; `Code.gs:762-787`; `Code.gs:811-821`. |
| 10 | Present: `Code.gs:409-411`. |
| 11 | Partly fixed: only `Code.gs:200`; log (`Code.gs:237-245`), day sheet (`Code.gs:345-352`) and pattern sheet still write raw text. |
| 12, 13, 14, 15 | Present: `Code.gs:182-185`; `Code.gs:176-179, 220-226`; `Code.gs:98`; `Code.gs:139-145`. |
| 16 | Present: `Code.gs:965-1004` (alert, then sidebar; UTC date); Export Reports now opens the existing dialog but still after an alert. |
| 17 | Present: `Code.gs:903-960`; their Settings dialog only exposes two thresholds and the analysis ignored both. |
| 18, 19 | Present: `Code.gs:421-459`; `Code.gs:51`. |
| 20 | Fixed (`Sidebar.html:1246-1251`). |
| 21 | Present: `Sidebar.html:1254-1260, 1290-1292` (Weekly Report is still a timer; Export Data still a message). |
| 22 | Partly fixed: Find Patterns has handlers; View Reports and Settings (`Sidebar.html:1294-1300`) have none. |
| 23, 24, 25, 26, 27 | Present: `Sidebar.html:865-870`; `886-889`; `962-967`; `1027-1047`; `290-300, 952-959`. |
| 28 | Present: initials unescaped, `Sidebar.html:939, 995`. |
| 29, 30 | Present: `Sidebar.html:851-855`; `859-862, 1183-1191`. |
| 31 | Present: `Sidebar.html:920-925, 1177-1179, 1316-1320`. |

New problems found in the owner's additions (all fixed):

| # | Owner's file:line | Symptom | Fix |
|---|---|---|---|
| N1 | `appsscript.json:2` | `"timeZone": "Africa/Lagos"` hard-coded. | `Etc/UTC`; every date is formatted in the spreadsheet's own time zone. |
| N2 | `Reports.html:246-250` | The default report period came from the browser's clock and time zone (`new Date()` / `valueAsDate`), so near midnight it could be a day off from the spreadsheet's date. | The dialog gets its presets from the server in the spreadsheet's time zone. |
| N3 | `Code.gs:643-652, 676` | The "average attendance" after Find Patterns was the mean of rounded per-student rates, which differs from the class rate in Reports; the "last 30 days" message ignored any other window. | Class rate from the same report; the message uses the Settings window. |
| N4 | `Code.gs:200, 237-245, 345-352, 811-821` | The new formula-injection guard covered only a new roster row, not the log, day sheets or pattern sheet. | `asText_` on every user text written. |
| N5 | `Code.gs:1047` | `getVersion()` was never called (reported by the owner's `dead.js`). | Removed. |
| N6 | `Settings.html` / `Code.gs:826-883` | The settings dialog saved *attendance threshold* and *consecutive absence limit*, but `findAttendancePatterns` used hard-coded 90 and 3. | Analysis reads the saved settings (bug 7). |

## Features ported from our review and kept from the owner

Ported onto the owner's version: the one-status-per-day rule, the time-zone-correct log, the Reports dialog with presets, per-student day view and export to an *Attendance Report* register sheet, Settings that are all used, safe student IDs, validation, locking, notes for every student, honest Summary statistics, and the single rebuilt *Attendance Patterns* sheet. Kept from the owner: the menu entry `findAttendancePatternsFromMenu` with its alert, the "nothing to analyze" messages, accessible labels, `onInstall`, and `createAddonMenu()`. Removed from the owner's version: the unused settings (*email notifications*, *auto-generate reports*, *report frequency*; they did nothing) and `getVersion`.

## Owner's checkers (copied to the scratch folder, run on `src/`)

`wiring`, `callgraph`, `apisig`, `honesty`, `scopes`, `addon`, `tz`, `xss`, `ux`, `smoke`, `run`, `idtest`, `crud`, `formula`, `silent`, `blast`, `undo`, `preview`, `locale`, `finance`, `logic`, `injection`, `stub`, `dead`: all clean, except these differences:

- `callgraph` reports `STU()` for the template literal `` `STU${...}` `` in `nextStudentId_`: a false positive of its template-literal parsing.
- `silent` reports that the menu item *Find Attendance Patterns* threw `sheet.clearConditionalFormatRules is not a function`: their `gasmock.js` lacks `Sheet.clearConditionalFormatRules()`, which exists in Apps Script (`@types/google-apps-script`, class `Sheet`) and in our mock; the same menu item passes in our unit tests (test 15).
- `idtest` skips `nextStudentId_` (needs arguments); our test 3 covers ID reuse after deletion.
- `undo`, `preview`, `locale`, `finance`, `logic` do not apply (nothing to exercise).

## Bugs found in the original code

| # | Where (original) | Symptom | Fix |
|---|---|---|---|
| 1 | `src/Code.gs:907-918` | **Attendance Reports** showed "Error opening reports dialog": `Reports.html` did not exist. | Reports dialog with presets, statistics, day-by-day view and export. |
| 2 | `src/Code.gs:929-940` | **Settings** showed "Error opening settings": `Settings.html` did not exist. | Settings dialog that reads and writes the add-on's settings. |
| 3 | `src/Code.gs:251-253` | The log was written with `getRange(lastRow + 1, ...)`: once it reached the 1,000-row grid of a new sheet every save failed ("coordinates of the range are outside the dimensions of the sheet"). | Rows are inserted when needed before writing. |
| 4 | `src/Code.gs:233-256, 483-544` | Each save appended new log rows and the report counted every row: a re-saved day counted twice and mixed old and corrected statuses (absent then present = 50%). | One status per student per day: the last one saved. The log stays a complete history. |
| 5 | `src/Code.gs:488, 500` | Dates were converted with `toISOString()` (UTC): east of UTC, attendance saved for 14 June was reported on 13 June, so date ranges missed or shifted days. | Dates are compared as `yyyy-MM-dd` in the spreadsheet's time zone; the log stores midnight local time. |
| 6 | `src/Code.gs:576-658, 731-821` | **Find Attendance Patterns** returned its analysis to a menu, where it was discarded; `createAttendancePatternsSheet` was never called, so nothing visible happened. | Writes the *Attendance Patterns* sheet, shows a toast, and the sidebar lists the flagged students. |
| 7 | `src/Code.gs:579-585, 598, 604, 611` | The 30-day window was computed in UTC and the thresholds were hard-coded (90%, 3, 20%) although settings existed. | Window in the spreadsheet's time zone; thresholds and window from Settings. |
| 8 | `src/Code.gs:685-710` | Day patterns used `new Date('yyyy-MM-dd').getDay()` (script time zone) and flagged a Monday/Friday pattern from a single record. | Weekday from the date itself; at least four Mondays/Fridays needed. |
| 9 | `src/Code.gs:734-744` | The patterns sheet was named after `toLocaleDateString()`, creating a new sheet every day. | One *Attendance Patterns* sheet, rebuilt. |
| 10 | `src/Code.gs:409-411` | Every save appended four more conditional-formatting rules to the day's sheet. | The rules are replaced. |
| 11 | `src/Code.gs:187-198, 237-245, 345-352` | Names and notes were written as-is: text starting with `=` became a formula (`=1+2` was saved as 3). | User text is stored as text. |
| 12 | `src/Code.gs:182-185` | Student IDs came from the row count: after deleting a row the next ID duplicated an existing one (and inherited a deleted student's records); duplicate manual IDs were accepted. | IDs continue after the highest in the roster and the log (with a high-water mark); duplicates are refused. |
| 13 | `src/Code.gs:176-179, 220-226` | No validation of emails, dates, statuses or student IDs. | Validation with clear messages. |
| 14 | `src/Code.gs:98` | Only `false`/`'FALSE'` hid a student; "No" or "Inactive" stayed active. | Common inactive values are recognised. |
| 15 | `src/Code.gs:139-145` | Example students were unlabelled and used real domains (`school.edu`, `email.com`). | Marked "(Example)" with `example.com` addresses. |
| 16 | `src/Code.gs:888-905, 920-927` | **Mark Today's Attendance**, **Student Roster Manager** and **Export Reports** showed an extra alert first; the roster manager opened the attendance tab and Export Reports opened the missing dialog; today's date was computed in UTC. | They open the right tab or dialog directly. |
| 17 | `src/Code.gs:826-883` | Reading the settings wrote them; saving accepted any keys and values; *email notifications*, *auto-generate reports* and *report frequency* had no effect. | Validated settings that are all used; the unused ones are removed. |
| 18 | `src/Code.gs:421-459` | The sidebar loaded a day from the day sheet while reports used the log, so they could disagree. | Both read the log. |
| 19 | `src/Code.gs:51` | `setWidth(400)` on the sidebar (ignored: sidebars are 300 px). | Removed; the sidebar is designed for 300 px. |
| 20 | `src/Sidebar.html:1243-1251` | The Summary tab showed hard-coded numbers ("These would be calculated from actual data in a real implementation"). | Real statistics from the log. |
| 21 | `src/Sidebar.html:1253-1259, 1266-1268` | **Weekly Report** was faked with a timer and a success message; **Export Data** only described a future feature. | They open the Reports dialog (last 7 days / this month), which exports a real sheet. |
| 22 | `src/Sidebar.html:1261-1264, 1270-1276` | Find Patterns, View Reports and Settings called the server without handlers; the pattern results were ignored. | Results shown; failures reported. |
| 23 | `src/Sidebar.html:865-870` | `switchTab` used the global `event`. | Tabs are selected explicitly. |
| 24 | `src/Sidebar.html:886-889` | Today's date came from `toISOString()` (the next day in the evening west of UTC). | Today comes from the server in the spreadsheet's time zone. |
| 25 | `src/Sidebar.html:962-967` | The note field only appeared for students who already had a note, so notes could never be entered. | Every marked student has a note field. |
| 26 | `src/Sidebar.html:1027-1047` | Each click re-rendered the whole list, scrolling it back to the top. | Only the clicked row is updated. |
| 27 | `src/Sidebar.html:290-300, 952-959` | Four 60 px status buttons per row overflowed the 300 px sidebar; they were `div`s without keyboard access. | Full-width row of `button`s under the name. |
| 28 | `src/Sidebar.html:939, 995` | Initials were inserted unescaped, and `charAt` failed for names stored as numbers. | Escaped; values converted to text. |
| 29 | `src/Sidebar.html:851-855` | Attendance already saved for today was not loaded when the sidebar opened. | Loaded after the roster. |
| 30 | `src/Sidebar.html:859-862, 1183-1191` | Changing the date silently discarded unsaved marks; "Clear All" claimed it "cannot be undone" although nothing saved is deleted. | Confirmation before discarding; accurate wording. |
| 31 | `src/Sidebar.html:920-925, 1177-1179, 1292-1296` | Errors went to the console or showed a generic message, and every alert vanished after five seconds. | Errors show the server's message and stay until the next message. |

## Known limitations

- Attendance is one status per student per day; there is no support for several periods or lessons a day.
- Statistics are based on school days with a record: a day on which a student was not marked does not count for or against them.
- Edit attendance in the sidebar. Changes typed directly into the log or a daily sheet are not reflected (the log is the record; the daily sheets are copies).
- Each saved date gets its own *Attendance_yyyy_mm_dd* sheet (as in version 1.0.0), so a school year creates many sheets; the *Attendance Report* register gives the same information on one sheet.
- AttendFlow sends no notifications to parents and has no scheduled reports; the roadmap in the original README (Google Classroom rosters, parent emails) is not implemented, and the `specs/` folder describes a much larger system.
- Anyone who can edit the spreadsheet can mark attendance; the log records who saved each entry.

**Fixed during the final review:** writing the "Attendance Report" and "Attendance Patterns" sheet cleared any existing sheet of that name, including one the user made. A sheet whose first cell is not AttendFlow's own report title is now left alone, with a message saying why (unit test added).

## Manual checklist (real Google Sheets)

1. Install the test deployment and open a new spreadsheet: **Extensions > AttendFlow** shows Open Attendance Tracker, Mark Today's Attendance, Student Roster Manager, Attendance Reports, Find Attendance Patterns, Export Reports, Settings, About.
2. **Open Attendance Tracker**: the *Student Roster* sheet appears with five "(Example)" students; the date is today.
3. Click **All Present**, mark one student Absent with a note and one Late, and save: an *Attendance_...* sheet appears and *_AttendFlow_Log* (View > Hidden sheets) has five rows with your email. The date in the log is the date you picked.
4. Change one mark and save again: the day sheet shows the new status and the Summary tab still counts the day once.
5. **Student Roster Manager**: add a student; the ID is the next free STU number.
6. **Attendance Reports**: the last 30 days show the right counts; pick one student to see the days; **Export to Sheet** writes *Attendance Report* with a register column for the day.
7. **Find Attendance Patterns** (menu) shows an alert with the number of students analysed and flagged (or says there is nothing to analyze on an empty log), then opens the *Attendance Patterns* sheet; **Settings**: change the threshold and save, then run it again.
8. If possible, set the spreadsheet's time zone to one east of UTC (e.g. Asia/Tokyo) and check that a saved day appears on the same date in the report.
9. Formula injection (the owner's `LIVE_TEST_FINDINGS.md` found 25 add-on functions storing the standard payloads as live formulas, AttendFlow among them): add a student named `=1+2`, a note `=HYPERLINK("http://example.com","x")` and a parent email `=IMPORTXML("http://example.com","//a")`; the roster, log, day sheet and reports must show the text, not 3, a link or an import.
10. Run **Find Attendance Patterns** from the menu and from the sidebar's **Find Patterns** with the same data and compare the Summary tab, the sheet and the Reports class rate: they must agree.
11. Install as a new user in another account (or a fresh test deployment): the menu is under **Extensions > AttendFlow** immediately after install (`onInstall`), and the authorization screen lists only: show the add-on's UI, this spreadsheet, and the user's email address.
