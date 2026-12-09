# Publishing AttendFlow on the Google Workspace Marketplace

This guide takes AttendFlow from this repository to a public listing on the
[Google Workspace Marketplace](https://workspace.google.com/marketplace). Steps 1 to 3 are done once
per Google account; the rest once per add-on. Google's reference:
[Publish an add-on](https://developers.google.com/workspace/add-ons/how-tos/publish-add-on-overview),
[Configure the Marketplace SDK](https://developers.google.com/workspace/marketplace/enable-configure-sdk),
[Create a store listing](https://developers.google.com/workspace/marketplace/create-listing).

**OAuth verification needed:** yes, sensitive-scope verification (free; Google asks for a demo video and it typically takes up to about 10 days).
Check the classification Google shows for each scope on the consent screen's Data Access page; it is authoritative.

## 1. Prepare your computer (once)

1. Install [Node.js](https://nodejs.org) 22 or later and [Git](https://git-scm.com).
2. Turn on the Apps Script API for your Google account: <https://script.google.com/home/usersettings>.
3. In this folder: `npm install`, then `npm run deploy -- login` (opens a browser to sign in).

## 2. Website and domain (once for all add-ons)

The listing needs a homepage, privacy policy, terms of service and support URL. They are already
written for AttendFlow and served by GitHub Pages:

| Page | URL |
|---|---|
| Homepage | https://primus-izzy.github.io/AttendFlow/ |
| Privacy policy | https://primus-izzy.github.io/AttendFlow/privacy.html |
| Terms of service | https://primus-izzy.github.io/AttendFlow/terms.html |
| Support | https://github.com/Primus-Izzy/AttendFlow/issues |

They are published from the `Primus-Izzy.github.io` repository (Settings > Pages > Deploy from
branch `main`, folder `/`). For the OAuth consent screen, Google must see that you own the domain:
in [Google Search Console](https://search.google.com/search-console) add the URL-prefix property
`https://primus-izzy.github.io/`, choose *HTML file* verification, and put the downloaded file in `publish/site-extra/` of
the GSheet-Addons repository (the website is rebuilt from that repository each time it is published,
so a file committed straight to `Primus-Izzy.github.io` would be removed). Once the website has been
published again with the file, press Verify. One verification covers all add-ons.

## 3. Create the Apps Script project

```bash
npm run deploy -- setup
npm run deploy -- push
```

`setup` creates a standalone Apps Script project called "AttendFlow" and writes `.clasp.json`
(keep it; it is ignored by git). To try the add-on before publishing: `npm run deploy -- open`, then
in the Apps Script editor **Deploy > Test deployments > Install**, open any spreadsheet and use
**Extensions > AttendFlow**.

## 4. Google Cloud project

1. In the [Google Cloud console](https://console.cloud.google.com/projectcreate) create a project
   named `attendflow`. Note its **project number** (Dashboard).
   Publishing needs this *standard* project; the default one Apps Script creates cannot be used.
2. In the Apps Script editor: **Project Settings > Google Cloud Platform (GCP) Project > Change
   project**, paste the project number, and confirm.

## 5. OAuth consent screen (Google Auth Platform)

In the Cloud console open **Google Auth Platform** (formerly *OAuth consent screen*):

- **Branding**: App name `AttendFlow` (50 characters max, must not contain "Google"); user support
  email; app logo `docs/assets/logo-120.png`; app homepage, privacy policy and terms links from the
  table above; authorized domain `primus-izzy.github.io`; developer contact email.
- **Audience**: User type **External**, then **Publish app** so the status is *In production* (an app
  left in *Testing* or set to *Internal* is a common rejection reason).
- **Data access**: add exactly these scopes (the same list as `src/appsscript.json`):

| Scope | What users see | Justification to paste |
|---|---|---|
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | View and manage the spreadsheet you use the add-on in | Creates and updates the student roster, the attendance log, the daily attendance sheets and the report and patterns sheets in the spreadsheet where the add-on is used, and reads them for the sidebar and dialogs. It cannot access any other file. |
| `https://www.googleapis.com/auth/script.container.ui` | Display and run third-party web content in prompts and sidebars inside Google applications | Shows the AttendFlow menu, the Attendance Tracker sidebar and the Reports and Settings dialogs inside Google Sheets. |
| `https://www.googleapis.com/auth/userinfo.email` | See your primary Google Account email address | Reads the signed-in user's email address to record who saved each attendance entry in the attendance log. |

- **Verification**: submit the app for verification. Record a short screen video (unlisted YouTube
  link) that shows installing AttendFlow, the consent screen with the scopes above, and each feature
  that uses them.
  You can configure the Marketplace listing while verification is pending, but cannot publish until
  it is approved.

## 6. Google Workspace Marketplace SDK

1. **APIs & Services > Library**: enable **Google Workspace Marketplace SDK**.
2. Create a version to publish:
   ```bash
   npm run deploy -- release "AttendFlow 1.1.0"
   ```
   It prints the **Script ID** and **version number**.
3. Marketplace SDK > **App Configuration**:
   - App visibility: **Public**. This choice is permanent.
   - Installation settings: Individual + Admin install.
   - App integration: **Google Workspace add-on > Editor add-on > Sheets add-on**: enter the Script
     ID and the version number.
   - OAuth scopes: the same scopes as in step 5.
   - Developer information: name, website `https://primus-izzy.github.io/AttendFlow/`, email.
4. Marketplace SDK > **Store Listing**:

| Field | Value |
|---|---|
| App name | AttendFlow |
| Short description (200 characters max) | Mark students present, absent, late or excused in a sidebar, keep a timestamped attendance log, and get reports, an attendance register and at-risk alerts for any date range. |
| Detailed description | the `description` text in `marketplace.json` (copy below) |
| Category | Teacher & admin tools |
| Application icon 128x128 | `docs/assets/icon-128.png` |
| Application icon 32x32 | `docs/assets/icon-32.png` |
| Card banner 220x140 | `docs/assets/banner-220x140.png` |
| Screenshots (1280x800) | `docs/assets/screenshot-1.png`; add real screenshots from your own spreadsheets too |
| Terms of service URL | https://primus-izzy.github.io/AttendFlow/terms.html |
| Privacy policy URL | https://primus-izzy.github.io/AttendFlow/privacy.html |
| Support URL | https://github.com/Primus-Izzy/AttendFlow/issues |

Detailed description to paste:

```text
AttendFlow is a simple attendance tracker for teachers and tutors that works inside Google Sheets. Open the sidebar, pick a date, mark everyone present with one click and change the exceptions to absent, late or excused, with an optional note for each student.

Every save is logged with a timestamp and the name of the person who saved it, and each day gets a colour-coded sheet. Saving a day again replaces its statuses, so corrections never count twice.

The Reports dialog shows each student's present, late, absent and excused days and attendance rate for any period, with class totals and a day-by-day view for one student. Export it to a sheet with a per-student summary and an attendance register, ready to print or download.

Find Attendance Patterns flags students with a low attendance rate, several absences in a row, frequent lateness or repeated Monday and Friday absences. You choose the thresholds, the number of days analysed and whether excused absences lower the rate.

AttendFlow only works with the spreadsheet you open it in. Student data stays in that spreadsheet, and AttendFlow sends nothing anywhere.

Features:
- Mark Present, Absent, Late or Excused for any date, with notes
- Mark the whole class at once, then change the exceptions
- Timestamped attendance log with who saved each entry
- Corrections replace the day's statuses instead of counting twice
- Reports for any date range with attendance rates and class totals
- Export a per-student summary and an attendance register to a sheet
- At-risk alerts for low attendance, consecutive absences and lateness
- Adjustable thresholds and excused-absence policy
- Student roster with automatic, never reused student IDs
- Dates in the spreadsheet's time zone

How to use:
1. Open a spreadsheet and choose Extensions > AttendFlow > Open Attendance Tracker.
2. Replace the five example students in the Student Roster sheet with your class, or add them on the Roster tab.
3. Pick a date, click All Present, mark the exceptions and click Save Attendance.
4. Choose Extensions > AttendFlow > Attendance Reports to see a period and export it to a sheet.
5. Choose Extensions > AttendFlow > Find Attendance Patterns to list students at risk.
6. Adjust thresholds and report details in Extensions > AttendFlow > Settings.

AttendFlow is free and open source: https://github.com/Primus-Izzy/AttendFlow
```

5. Press **Publish**. Google reviews the listing (and the OAuth verification if needed) and emails
   you the result.

## 7. Releasing updates

```bash
npm test && npm run test:ui
npm run deploy -- release "What changed"
```

Then change the version number on the Marketplace SDK **App Configuration** page and save. Do not
create a new *deployment* for updates; editor add-ons are published by version number.
