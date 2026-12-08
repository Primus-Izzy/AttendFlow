# Changelog

## 1.1.0 - 2026-12-08

### Fixed

- **Attendance Reports** and **Settings** only showed "Error opening ... Please try again": their dialogs (`Reports.html`, `Settings.html`) were never written. Both now work.
- Saving attendance failed once the log reached the 1,000 rows of a new sheet ("The coordinates of the range are outside the dimensions of the sheet"), which a class of 30 reaches after about 33 school days. The log now grows as needed.
- Saving a date again added a second set of log entries and reports counted both, so a corrected day counted twice (an absence corrected to present gave 50%). Each student now has one status per day: the last one saved.
- Report dates were converted with `toISOString()` (UTC): east of UTC, attendance saved for 14 June was reported on 13 June and date ranges missed days. All dates now use the spreadsheet's time zone.
- The Summary tab showed made-up numbers (always "95%", "15" days and "2" at-risk students); it now shows real statistics for the last 30 days, recent activity and the students at risk.
- **Weekly Report** pretended to generate a report (a timer, then "Weekly report generated!") and **Export Data** only described a future feature. They now open the report dialog, which exports a real report sheet.
- **Find Attendance Patterns** produced nothing visible: the analysis was returned to a menu and discarded. It now writes the *Attendance Patterns* sheet, shows a summary, and the sidebar lists the flagged students.
- Pattern thresholds were hard-coded (90%, 3 absences, 20% late) and the window was computed in UTC; they now come from Settings and the spreadsheet's time zone. A Monday/Friday pattern needs at least four Mondays and Fridays with a record.
- Every save added four more conditional-formatting rules to the day's sheet; the rules are now replaced.
- Notes and student names that start with `=`, `+`, `-` or `@` became formulas; they are stored as text.
- New student IDs were derived from the row count, so deleting a student made the next one reuse an existing ID (and inherit the old student's attendance). IDs now continue after the highest ID in the roster and the log; duplicate IDs entered by hand are refused.
- No validation: invalid dates, unknown statuses or students, and bad email addresses were saved. They are refused with clear messages.
- Students marked "No" or "Inactive" in the *Active* column still appeared.
- Notes could not be added: the note field only appeared for students who already had a note. Every marked student now has a note field.
- Clicking a status re-drew the whole list and scrolled it back to the top; the four 60 px buttons per row did not fit the 300 px sidebar, and they were not keyboard buttons.
- Attendance already saved for today was not loaded when the sidebar opened, changing the date silently discarded unsaved marks, and "Clear All" claimed that cleared marks "cannot be undone" although nothing saved is deleted.
- **Mark Today's Attendance** and **Student Roster Manager** showed an extra alert, and the roster manager opened the wrong tab; **Export Reports** showed an alert and then the missing dialog.
- Tab switching relied on the global `event`; today's date came from UTC; initials were inserted unescaped; server errors only reached the console or disappeared after five seconds; several buttons called the server without a failure handler.
- **Find Attendance Patterns** (menu) now shows an alert with the number of students analysed and flagged, or says that no attendance was recorded, and opens the *Attendance Patterns* sheet; the sidebar's Find Patterns says the same and updates the Summary tab.
- The manifest hard-coded the time zone `Africa/Lagos`; it is now `Etc/UTC` and every date follows the spreadsheet's own time zone.
- The Settings dialog saved an attendance threshold and a consecutive-absence limit that the analysis ignored; both are used now.
- Example students were unlabelled and used real domains (`school.edu`, `email.com`).

### Added

- Reports dialog with date presets, per-student statistics, class totals and a day-by-day view, plus **Export to Sheet** (*Attendance Report*: a summary per student and an attendance register with one column per school day).
- Settings dialog: school and teacher names, default grade, at-risk thresholds, days to analyse, and an option to leave excused absences out of the attendance rate.
- Document lock around saving attendance and adding students.
- Unit tests (`test/attendflow.test.mjs`), a browser flow test (`test-ui/attendflow-flows.test.mjs`), README, TESTING.md and Marketplace listing data.

### Changed

- The sidebar, Reports and Settings share one stylesheet (`Styles.html`).
- The patterns sheet is a single *Attendance Patterns* sheet rebuilt on each run, instead of a new sheet named after each day.
- Attendance rates have one decimal.

### Removed

- The unused `getVersion()` function.
- The settings *email notifications*, *automatically generate reports* and *report frequency*: they were stored but did nothing (AttendFlow sends no email and has no scheduled reports).

## 1.0.0

- Original release.
