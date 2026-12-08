# AttendFlow

Take student attendance in Google Sheets: mark Present, Absent, Late or Excused in a sidebar, keep a timestamped log, and get attendance reports and at-risk alerts for any date range.

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy) · **Repository:** https://github.com/Primus-Izzy/AttendFlow · **Website:** https://primus-izzy.github.io/AttendFlow/

## Features

- **Student roster**: the *Student Roster* sheet is created the first time you open the tracker, with five students marked "(Example)" (with `example.com` addresses) to replace. Add students in the sidebar (IDs STU006, STU007, ... are assigned automatically and never reused) or type them into the sheet. Untick *Active* to hide a student who has left; their history is kept.
- **Take attendance**: pick a date (today in the spreadsheet's time zone by default), mark each student P, A, L or E, or mark the whole class at once and change the exceptions. Add a note to any marked student. Attendance already saved for the date is loaded automatically, and saving again replaces it.
- **Attendance log**: every save is appended with a timestamp, the date, student, status, note and the email of the person who saved it to the hidden *_AttendFlow_Log* sheet. Each date also gets a readable copy on a sheet named *Attendance_yyyy_mm_dd*, coloured by status.
- **Reports**: the *Attendance Reports* dialog shows, for any date range (last 7 days, this month, last 30 days, all records or custom), each student's present, late, absent and excused days and attendance rate, the class totals and, for a single student, every day with notes. **Export to Sheet** writes the *Attendance Report* sheet: a summary per student and an attendance register with one column per school day.
- **At-risk students**: *Find Attendance Patterns* flags students with a low attendance rate, several absences in a row, frequent lateness, or absences on most Mondays and Fridays over the last 30 days (all adjustable), with a risk level and recent trend, on the *Attendance Patterns* sheet. The sidebar's **Summary** tab shows the class attendance rate, days tracked, students at risk and recent activity.
- **Settings**: school and teacher names for exported reports, the default grade for new students, the at-risk thresholds, the number of days to analyse, and whether excused absences lower the attendance rate.

How the numbers are calculated: each student has one status per school day (the last one saved). Attendance rate = (present + late) / days with a record, rounded to one decimal; excused absences count as absences unless Settings leaves them out. Dates and date ranges use the spreadsheet's time zone (File > Settings) and include both ends.

## Install

**Google Workspace Marketplace:** coming soon.

### Try it from source

**(a) Without any tools**

1. Create a new Google Sheets spreadsheet.
2. Open **Extensions > Apps Script**.
3. For each file in [`src/`](src/), create a file with the same name in the Apps Script editor and paste its contents: `Code.gs` (script file), and `Sidebar.html`, `Reports.html`, `Settings.html` and `Styles.html` (HTML files; enter the name without `.html`).
4. Open **Project Settings**, tick **Show "appsscript.json" manifest file in editor**, then replace the contents of `appsscript.json` with [`src/appsscript.json`](src/appsscript.json).
5. Save, then reload the spreadsheet. The AttendFlow menu appears under **Extensions**.

**(b) With clasp**

```bash
npm install
npm run deploy -- login     # sign in to Google once
npm run deploy -- setup     # creates the Apps Script project and .clasp.json
npm run deploy -- push      # uploads src/
```

Then, in the Apps Script editor (`npm run deploy -- open`), choose **Deploy > Test deployments > Install** and open a spreadsheet to try it.

## Usage

1. **Extensions > AttendFlow > Open Attendance Tracker.** The *Student Roster* sheet is created with five example students.
2. Replace the examples with your class: type them into the *Student Roster* sheet (each needs a unique *Student ID*), or use **Extensions > AttendFlow > Student Roster Manager** to add them in the sidebar.
3. **Extensions > AttendFlow > Mark Today's Attendance**: click **All Present**, then mark the exceptions (A, L or E) and add notes. Click **Save Attendance**. To correct a day, pick its date, change the marks and save again.
4. **Extensions > AttendFlow > Attendance Reports**: choose a period and, optionally, one student. Click **Export to Sheet** for the *Attendance Report* sheet, which you can print or download (File > Download). **Export Reports** in the menu opens the same dialog for this month.
5. **Extensions > AttendFlow > Find Attendance Patterns** writes the *Attendance Patterns* sheet, opens it and tells you how many students were analysed and flagged (or that nothing was recorded in the window); the sidebar's **Summary** tab shows the same alerts.
6. **Extensions > AttendFlow > Settings** sets the thresholds and report details; **About** shows the version.

To see the log, use **View > Hidden sheets > _AttendFlow_Log**. Edit attendance in the sidebar rather than in the log or the daily sheets: reports are calculated from the log.

## Permissions

| Scope | Why |
|---|---|
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | Create and update the roster, the attendance log, the daily attendance sheets and the report and patterns sheets in the spreadsheet where you use the add-on, and read them for the sidebar and dialogs. It cannot open any other file. |
| `https://www.googleapis.com/auth/script.container.ui` | Show the AttendFlow menu, the Attendance Tracker sidebar and the Reports and Settings dialogs inside Google Sheets. |
| `https://www.googleapis.com/auth/userinfo.email` | Read your email address to record who saved each attendance entry in the log. |

## Privacy

AttendFlow reads and writes only the spreadsheet you use it in. Student names, IDs, contact details, attendance and notes stay in that spreadsheet in your Google account; anyone you share the spreadsheet with can see them, including the hidden log. The log records the email address of the person who saved each entry. Settings and the last student number are stored in the spreadsheet's document properties. AttendFlow does not send email, does not call any external service, and does not collect analytics.

## Development

```bash
npm install
npm test          # static checks, runtime smoke tests and unit tests (node:test)
npm run test:ui   # renders the sidebar and dialogs in headless Chromium (needs: npx playwright install chromium)
npm run check     # readable static-check report
```

Layout:

- `src/` - the add-on: `Code.gs` (server), `Sidebar.html`, `Reports.html`, `Settings.html`, `Styles.html` (shared CSS), `appsscript.json`
- `test/` - unit tests (`attendflow.test.mjs`) plus the generic static and smoke tests
- `test-ui/` - browser tests: the generic click-through (`ui.test.mjs`) and the scripted main flows (`attendflow-flows.test.mjs`)
- `tools/` - static checker, Apps Script mock runtime, UI harness and clasp deploy helper
- `specs/` - original design notes; they describe a much larger school system (parent SMS alerts, QR check-in, SIS integrations) than this add-on implements

See [TESTING.md](TESTING.md) for the test report and [CHANGELOG.md](CHANGELOG.md) for changes.

## Contributing

Issues and pull requests are welcome on GitHub: https://github.com/Primus-Izzy/AttendFlow. Please run `npm test` and `npm run test:ui` before opening a pull request.

## License

MIT. See [LICENSE](LICENSE).
