/**
 * AttendFlow - Student Attendance Tracking for Google Sheets
 * Author: Isreal Oyarinde
 * 
 * A Google Sheets add-on designed for educators to efficiently track
 * student attendance with automated logging and comprehensive reporting.
 */

// Global constants
const ATTENDFLOW_VERSION = '1.1.0';
const ATTENDANCE_LOG_SHEET = '_AttendFlow_Log';
const STUDENT_ROSTER_SHEET = 'Student Roster';
const REPORT_SHEET = 'Attendance Report';
const PATTERNS_SHEET = 'Attendance Patterns';
const SETTINGS_KEY = 'attendflow_user_settings';
const LAST_STUDENT_NUMBER_KEY = 'attendflow_last_student_number';
const MAX_REPORT_DAYS = 731;
const ATTENDANCE_STATUSES = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LATE: 'Late',
  EXCUSED: 'Excused'
};
const STATUS_CODES = { Present: 'P', Absent: 'A', Late: 'L', Excused: 'E' };
const ROSTER_HEADERS = ['Student ID', 'First Name', 'Last Name', 'Grade', 'Email', 'Parent Email', 'Phone', 'Emergency Contact', 'Notes', 'Active'];
const LOG_HEADERS = ['Timestamp', 'Date', 'Student ID', 'Student Name', 'Status', 'Notes', 'Recorded By'];
const DAILY_HEADERS = ['Student ID', 'Student Name', 'Status', 'Notes'];
const DEFAULT_SETTINGS = {
  schoolName: '',
  teacherName: '',
  defaultGrade: '',
  attendanceThreshold: 90,
  consecutiveAbsenceLimit: 3,
  tardinessThreshold: 20,
  patternWindowDays: 30,
  excludeExcusedFromRate: false
};
const EMAIL_PATTERN = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/**
 * Creates the menu when the spreadsheet is opened
 */
function onOpen() {
  try {
    const ui = SpreadsheetApp.getUi();
    ui.createAddonMenu()
      .addItem('Open Attendance Tracker', 'openAttendanceTracker')
      .addItem('Mark Today\'s Attendance', 'openTodayAttendance')
      .addSeparator()
      .addItem('Student Roster Manager', 'openRosterManager')
      .addItem('Attendance Reports', 'openReportsDialog')
      .addSeparator()
      .addItem('Find Attendance Patterns', 'findAttendancePatternsFromMenu')
      .addItem('Export Reports', 'exportAttendanceReports')
      .addSeparator()
      .addItem('Settings', 'openSettings')
      .addItem('About', 'showAbout')
      .addToUi();
  } catch (error) {
    console.error('Error creating menu:', error);
  }
}

/**
 * Opens the main attendance tracker sidebar
 */
function openAttendanceTracker(tab) {
  showSidebar_(typeof tab === 'string' ? tab : 'attendance');
}

/**
 * Menu: opens the sidebar on the Take Attendance tab with today's date.
 */
function openTodayAttendance() {
  showSidebar_('attendance');
}

/**
 * Menu: opens the sidebar on the Student Roster tab.
 */
function openRosterManager() {
  showSidebar_('roster');
}

function showSidebar_(tab) {
  const template = HtmlService.createTemplateFromFile('Sidebar');
  template.initialTab = ['attendance', 'roster', 'summary'].indexOf(tab) === -1 ? 'attendance' : tab;
  SpreadsheetApp.getUi().showSidebar(template.evaluate().setTitle('AttendFlow - Attendance Tracker'));
}

/**
 * Gets the active students from the roster sheet (creating it with example students the
 * first time), plus today's date in the spreadsheet's time zone for the sidebar.
 */
function getStudentRoster() {
  const ctx = context_();
  const roster = readRoster_(getRosterSheet_(ctx.ss, false));
  const active = roster.students.filter(student => student.isActive);
  return {
    success: true,
    students: active.map(studentView_),
    totalStudents: roster.students.length,
    warnings: roster.warnings,
    today: ctx.today,
    defaultGrade: ctx.settings.defaultGrade
  };
}

/**
 * Adds a new student to the roster
 */
function addStudent(studentData) {
  const input = studentData || {};
  const firstName = cleanText_(input.firstName);
  const lastName = cleanText_(input.lastName);
  if (!firstName || !lastName) throw new Error('First name and last name are required.');
  const email = cleanText_(input.email);
  const parentEmail = cleanText_(input.parentEmail);
  if (email && !EMAIL_PATTERN.test(email)) throw new Error(`"${email}" is not a valid email address.`);
  if (parentEmail && !EMAIL_PATTERN.test(parentEmail)) throw new Error(`"${parentEmail}" is not a valid parent email address.`);

  return withDocumentLock_(() => {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getRosterSheet_(ss, true);
    const roster = readRoster_(sheet);
    let studentId = cleanText_(input.studentId);
    if (studentId) {
      const taken = roster.students.find(student => student.studentId.toLowerCase() === studentId.toLowerCase());
      if (taken) throw new Error(`Student ID ${taken.studentId} is already used by ${taken.fullName}.`);
    } else {
      studentId = nextStudentId_(ss, roster.students);
    }
    const values = {
      'Student ID': asText_(studentId),
      'First Name': asText_(firstName),
      'Last Name': asText_(lastName),
      'Grade': asText_(cleanText_(input.grade)),
      'Email': asText_(email),
      'Parent Email': asText_(parentEmail),
      'Phone': asText_(cleanText_(input.phone)),
      'Emergency Contact': asText_(cleanText_(input.emergencyContact)),
      'Notes': asText_(cleanText_(input.notes)),
      'Active': true
    };
    sheet.appendRow(roster.headers.map(header => (values[header] === undefined ? '' : values[header])));
    const activeColumn = roster.headers.indexOf('Active');
    if (activeColumn !== -1) sheet.getRange(sheet.getLastRow(), activeColumn + 1).insertCheckboxes();
    return { success: true, studentId: studentId, fullName: `${firstName} ${lastName}` };
  });
}

/**
 * Saves attendance for one date. Every save is appended to the attendance log (an audit
 * trail); the latest status of each student on a date is what counts in reports.
 */
function markAttendance(attendanceData) {
  const input = attendanceData || {};
  const date = parseDateKey_(input.date);
  if (!date) throw new Error('Please choose a valid date.');
  const entries = Array.isArray(input.studentAttendance) ? input.studentAttendance : [];
  const marked = entries.filter(entry => entry && cleanText_(entry.status) && entry.status !== 'Not Marked');
  if (!marked.length) throw new Error('Mark attendance for at least one student before saving.');

  return withDocumentLock_(() => {
    const ctx = context_();
    const roster = readRoster_(getRosterSheet_(ctx.ss, true));
    const byId = {};
    roster.students.forEach(student => {
      byId[student.studentId.toLowerCase()] = student;
    });
    const timestamp = new Date();
    const dateValue = Utilities.parseDate(date, ctx.tz, 'yyyy-MM-dd');
    const recordedBy = activeUserEmail_();
    const rows = marked.map(entry => {
      const status = normalizeStatus_(entry.status);
      if (!status) throw new Error(`"${entry.status}" is not a valid status. Use Present, Absent, Late or Excused.`);
      const student = byId[cleanText_(entry.studentId).toLowerCase()];
      if (!student) throw new Error(`Student ${cleanText_(entry.studentId) || '(no ID)'} is not in the Student Roster. Refresh the sidebar and try again.`);
      return [timestamp, dateValue, asText_(student.studentId), asText_(student.fullName), status, asText_(cleanText_(entry.notes).slice(0, 500)), recordedBy];
    });

    const logSheet = getOrCreateAttendanceLogSheet_(ctx.ss);
    const firstRow = appendRows_(logSheet, rows);
    logSheet.getRange(firstRow, 1, rows.length, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    logSheet.getRange(firstRow, 2, rows.length, 1).setNumberFormat('yyyy-mm-dd');

    const records = readAttendanceLog_(ctx.ss, ctx.tz).filter(record => record.date === date);
    updateDailyAttendanceSheet_(ctx.ss, date, records, roster.students);
    const counts = countStatuses_(records);
    return {
      success: true,
      entriesLogged: rows.length,
      date: date,
      dateText: formatKey_(date, 'EEE d MMM yyyy'),
      counts: counts,
      message: `Attendance saved for ${formatKey_(date, 'EEE d MMM yyyy')}: ${counts.present} present, ${counts.late} late, ${counts.absent} absent, ${counts.excused} excused.`
    };
  });
}

/**
 * Gets the saved attendance for a specific date (latest status of each student).
 */
function getAttendanceForDate(date) {
  const key = parseDateKey_(date);
  if (!key) throw new Error('Please choose a valid date.');
  const ctx = context_();
  const records = readAttendanceLog_(ctx.ss, ctx.tz).filter(record => record.date === key);
  return {
    success: true,
    date: key,
    dateText: formatKey_(key, 'EEE d MMM yyyy'),
    attendance: records.map(record => ({
      studentId: record.studentId,
      studentName: record.studentName,
      status: record.status,
      notes: record.notes,
      recordedBy: record.recordedBy,
      recordedAt: record.recordedAt
    }))
  };
}

/**
 * Generates an attendance report for a date range (inclusive, in the spreadsheet's time zone).
 * @param {string} startDate 'yyyy-MM-dd'
 * @param {string} endDate 'yyyy-MM-dd'
 * @param {string[]=} studentIds limit the report to these students
 */
function generateAttendanceReport(startDate, endDate, studentIds) {
  const range = parseRange_(startDate, endDate);
  return buildReport_(context_(), range.start, range.end, studentIds);
}

/**
 * Writes the report for a date range to the "Attendance Report" sheet: a summary per student
 * and an attendance register (one column per school day).
 */
function exportAttendanceReport(startDate, endDate, studentIds) {
  const range = parseRange_(startDate, endDate);
  return withDocumentLock_(() => {
    const ctx = context_();
    const report = buildReport_(ctx, range.start, range.end, studentIds);
    writeReportSheet_(ctx, report);
    return {
      success: true,
      sheetName: REPORT_SHEET,
      message: `Exported ${plural_(report.report.length, 'student')} and ${plural_(report.summary.schoolDays, 'school day')} (${report.dateRange.text}) to the "${REPORT_SHEET}" sheet.`
    };
  });
}

/**
 * Data for the Reports dialog: date range presets in the spreadsheet's time zone and students.
 */
function getReportOptions() {
  const ctx = context_();
  const rosterSheet = ctx.ss.getSheetByName(STUDENT_ROSTER_SHEET);
  const students = rosterSheet ? readRoster_(rosterSheet).students : [];
  const records = readAttendanceLog_(ctx.ss, ctx.tz);
  const firstDate = records.reduce((first, record) => (!first || record.date < first ? record.date : first), '');
  return {
    today: ctx.today,
    presets: {
      last7: { start: addDays_(ctx.today, -6), end: ctx.today },
      thisMonth: { start: `${ctx.today.slice(0, 8)}01`, end: ctx.today },
      last30: { start: addDays_(ctx.today, -29), end: ctx.today },
      all: { start: firstDate && firstDate < ctx.today ? firstDate : ctx.today, end: ctx.today }
    },
    students: students
      .map(student => ({ studentId: student.studentId, fullName: student.fullName, isActive: student.isActive }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    excludeExcusedFromRate: ctx.settings.excludeExcusedFromRate,
    attendanceThreshold: ctx.settings.attendanceThreshold
  };
}

/**
 * Data for the Summary tab: statistics for the last days (Settings), recent activity and
 * students at risk.
 */
function getAttendanceSummary() {
  const ctx = context_();
  const window = patternWindow_(ctx);
  const analysis = analyzePatterns_(ctx, window.start, window.end);
  const rosterSheet = ctx.ss.getSheetByName(STUDENT_ROSTER_SHEET);
  const activeStudents = rosterSheet ? readRoster_(rosterSheet).students.filter(student => student.isActive).length : 0;

  const byDate = {};
  readAttendanceLog_(ctx.ss, ctx.tz).forEach(record => {
    (byDate[record.date] = byDate[record.date] || []).push(record);
  });
  const recentActivity = Object.keys(byDate).sort().reverse().slice(0, 5).map(date => {
    const counts = countStatuses_(byDate[date]);
    return { date: date, dateText: formatKey_(date, 'EEE d MMM yyyy'), present: counts.present, absent: counts.absent, late: counts.late, excused: counts.excused };
  });

  return {
    success: true,
    totalStudents: activeStudents,
    windowText: `Last ${ctx.settings.patternWindowDays} days (${window.text})`,
    attendanceRate: analysis.summary.attendanceRate,
    daysTracked: analysis.summary.schoolDays,
    atRiskCount: analysis.studentsAtRisk,
    atRisk: analysis.patterns.slice(0, 10),
    recentActivity: recentActivity
  };
}

/**
 * Finds attendance patterns over the last days (Settings) and flags at-risk students. Writes
 * the "Attendance Patterns" sheet and returns the analysis.
 */
function findAttendancePatterns() {
  const ctx = context_();
  const window = patternWindow_(ctx);
  const analysis = analyzePatterns_(ctx, window.start, window.end);
  withDocumentLock_(() => writePatternsSheet_(ctx, analysis));
  ctx.ss.toast(`${analysis.studentsAtRisk} of ${analysis.totalStudentsAnalyzed} students flagged (${analysis.window.text}). See the "${PATTERNS_SHEET}" sheet.`, 'AttendFlow', 8);
  return {
    success: true,
    sheetName: PATTERNS_SHEET,
    patterns: analysis.patterns,
    totalStudentsAnalyzed: analysis.totalStudentsAnalyzed,
    studentsAtRisk: analysis.studentsAtRisk,
    attendanceRate: analysis.summary.attendanceRate,
    daysTracked: analysis.summary.schoolDays,
    windowText: analysis.window.text,
    analysisDate: Utilities.formatDate(new Date(), ctx.tz, 'yyyy-MM-dd HH:mm')
  };
}

/**
 * Menu: "Find Attendance Patterns". Runs the analysis, writes the "Attendance Patterns" sheet,
 * switches to it and tells the teacher what was found (or that there is nothing to analyse).
 */
function findAttendancePatternsFromMenu() {
  const ui = SpreadsheetApp.getUi();
  const settings = readSettings_();
  const result = findAttendancePatterns();
  if (result.totalStudentsAnalyzed === 0) {
    ui.alert('Attendance Patterns',
      `No attendance was recorded in the last ${settings.patternWindowDays} days, so there is nothing to analyze.`,
      ui.ButtonSet.OK);
    return;
  }
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(result.sheetName);
  if (sheet) SpreadsheetApp.getActiveSpreadsheet().setActiveSheet(sheet);
  ui.alert('Attendance Patterns',
    `Analyzed ${result.totalStudentsAnalyzed} student(s): ${result.windowText}.\n` +
    `${result.studentsAtRisk} student(s) flagged.\n\n` +
    `Results written to the "${result.sheetName}" sheet.`,
    ui.ButtonSet.OK);
}

/**
 * Finds consecutive absences in attendance details (school days with a record, by date)
 */
function findConsecutiveAbsences(details) {
  let maxConsecutive = 0;
  let currentConsecutive = 0;
  sortByDate_(details).forEach(detail => {
    if (detail.status === ATTENDANCE_STATUSES.ABSENT) {
      currentConsecutive++;
      maxConsecutive = Math.max(maxConsecutive, currentConsecutive);
    } else {
      currentConsecutive = 0;
    }
  });
  return { maxConsecutive: maxConsecutive };
}

/**
 * Analyzes day-of-week absence patterns: the share of Mondays and Fridays with an absence.
 */
function analyzeDayPatterns(details) {
  let mondayFridayTotal = 0;
  let mondayFridayAbsences = 0;
  details.forEach(detail => {
    const dayOfWeek = weekday_(detail.date);
    if (dayOfWeek !== 1 && dayOfWeek !== 5) return;
    mondayFridayTotal++;
    if (detail.status === ATTENDANCE_STATUSES.ABSENT) mondayFridayAbsences++;
  });
  return {
    mondayFridayTotal: mondayFridayTotal,
    mondayFridayRate: mondayFridayTotal > 0 ? Math.round((mondayFridayAbsences / mondayFridayTotal) * 100) : 0
  };
}

/**
 * Calculates the recent attendance trend from the last five school days
 */
function calculateRecentTrend(details) {
  if (details.length < 5) return 'INSUFFICIENT_DATA';
  const recentAbsences = sortByDate_(details).slice(-5).filter(detail => detail.status === ATTENDANCE_STATUSES.ABSENT).length;
  if (recentAbsences >= 3) return 'DECLINING';
  if (recentAbsences <= 1) return 'IMPROVING';
  return 'STABLE';
}

/**
 * Gets the settings for AttendFlow (shared by everyone using this spreadsheet)
 */
function getUserSettings() {
  return readSettings_();
}

/**
 * Updates the settings after validating them
 */
function updateUserSettings(newSettings) {
  const settings = validateSettings_(Object.assign({}, readSettings_(), newSettings || {}));
  PropertiesService.getDocumentProperties().setProperty(SETTINGS_KEY, JSON.stringify(settings));
  return { success: true, settings: settings, message: 'Settings saved.' };
}

/**
 * Opens the Attendance Reports dialog
 * @param {string=} preset last7, thisMonth, last30 or all
 */
function openReportsDialog(preset) {
  const template = HtmlService.createTemplateFromFile('Reports');
  template.preset = ['last7', 'thisMonth', 'last30', 'all'].indexOf(preset) === -1 ? 'last30' : preset;
  const html = template.evaluate()
    .setWidth(800)
    .setHeight(640);
  SpreadsheetApp.getUi().showModalDialog(html, 'Attendance Reports');
}

/**
 * Menu: opens the Reports dialog for this month, ready to export to a sheet.
 */
function exportAttendanceReports() {
  openReportsDialog('thisMonth');
}

/**
 * Opens the Settings dialog
 */
function openSettings() {
  const html = HtmlService.createTemplateFromFile('Settings')
    .evaluate()
    .setWidth(480)
    .setHeight(620);
  SpreadsheetApp.getUi().showModalDialog(html, 'AttendFlow Settings');
}

function showAbout() {
  const ui = SpreadsheetApp.getUi();
  ui.alert(
    'About AttendFlow',
    `AttendFlow v${ATTENDFLOW_VERSION}\n\n` +
    'Student Attendance Tracking for Google Sheets\n' +
    'Created by Isreal Oyarinde\n\n' +
    'Features:\n' +
    '• Mark attendance (Present, Absent, Late, Excused) for any date\n' +
    '• Every save is logged with a timestamp in the hidden _AttendFlow_Log sheet\n' +
    '• Attendance reports for any date range, exported to a sheet\n' +
    '• Attendance patterns and at-risk students\n' +
    '• Student roster management\n\n' +
    'Help: open the Attendance Tracker and see "Tips & Help".',
    ui.ButtonSet.OK
  );
}

/**
 * Include external HTML files
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Runs when the add-on is installed from the Google Workspace Marketplace, so the menu
 * appears without reloading the spreadsheet.
 * @param {GoogleAppsScript.Events.AddonOnInstall} e
 */
function onInstall(e) {
  onOpen(e);
}

// ---------------------------------------------------------------------------
// Roster and log sheets
// ---------------------------------------------------------------------------

function context_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ss.getSpreadsheetTimeZone();
  return { ss: ss, tz: tz, settings: readSettings_(), today: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd') };
}

/** The roster sheet, created with example students the first time. */
function getRosterSheet_(ss, locked) {
  const sheet = ss.getSheetByName(STUDENT_ROSTER_SHEET);
  if (sheet) return sheet;
  if (locked) return createStudentRosterSheet_(ss);
  return withDocumentLock_(() => ss.getSheetByName(STUDENT_ROSTER_SHEET) || createStudentRosterSheet_(ss));
}

function createStudentRosterSheet_(ss) {
  const rosterSheet = ss.insertSheet(STUDENT_ROSTER_SHEET);
  const headerRange = rosterSheet.getRange(1, 1, 1, ROSTER_HEADERS.length);
  headerRange.setValues([ROSTER_HEADERS]);
  headerRange.setFontWeight('bold');
  headerRange.setBackground('#4285f4');
  headerRange.setFontColor('white');

  // Example students, clearly marked; replace them with your class.
  const sampleData = [
    ['STU001', 'Alice', 'Johnson (Example)', '10th', 'alice.johnson@example.com', 'parent1@example.com', '555-0101', '555-0102', '', true],
    ['STU002', 'Bob', 'Smith (Example)', '10th', 'bob.smith@example.com', 'parent2@example.com', '555-0103', '555-0104', '', true],
    ['STU003', 'Carol', 'Davis (Example)', '10th', 'carol.davis@example.com', 'parent3@example.com', '555-0105', '555-0106', '', true],
    ['STU004', 'David', 'Wilson (Example)', '10th', 'david.wilson@example.com', 'parent4@example.com', '555-0107', '555-0108', '', true],
    ['STU005', 'Emma', 'Brown (Example)', '10th', 'emma.brown@example.com', 'parent5@example.com', '555-0109', '555-0110', '', true]
  ];
  rosterSheet.getRange(2, 1, sampleData.length, ROSTER_HEADERS.length).setValues(sampleData);
  rosterSheet.getRange(2, ROSTER_HEADERS.length, sampleData.length, 1).insertCheckboxes();
  rosterSheet.autoResizeColumns(1, ROSTER_HEADERS.length);
  rosterSheet.setFrozenRows(1);
  return rosterSheet;
}

/** Reads the roster by header names, so columns can be moved or added. */
function readRoster_(sheet) {
  const values = sheet.getDataRange().getValues();
  const headers = (values[0] || []).map(header => cleanText_(header));
  ['Student ID', 'First Name', 'Last Name'].forEach(required => {
    if (headers.indexOf(required) === -1) {
      throw new Error(`The "${STUDENT_ROSTER_SHEET}" sheet has no "${required}" column. Restore the header row (row 1) and try again.`);
    }
  });
  const get = (row, name) => (headers.indexOf(name) === -1 ? '' : row[headers.indexOf(name)]);
  const students = [];
  const warnings = [];
  const seen = {};
  values.slice(1).forEach((row, index) => {
    const studentId = cleanText_(get(row, 'Student ID'));
    const firstName = cleanText_(get(row, 'First Name'));
    const lastName = cleanText_(get(row, 'Last Name'));
    if (!studentId && !firstName && !lastName) return;
    const rowNumber = index + 2;
    if (!studentId) {
      warnings.push(`Row ${rowNumber} of the roster has no Student ID and is skipped.`);
      return;
    }
    const key = studentId.toLowerCase();
    if (seen[key]) {
      warnings.push(`Student ID ${studentId} is used in rows ${seen[key]} and ${rowNumber}; only row ${seen[key]} is used.`);
      return;
    }
    seen[key] = rowNumber;
    students.push({
      rowNumber: rowNumber,
      studentId: studentId,
      firstName: firstName,
      lastName: lastName,
      fullName: [firstName, lastName].filter(Boolean).join(' ') || studentId,
      grade: cleanText_(get(row, 'Grade')),
      email: cleanText_(get(row, 'Email')),
      parentEmail: cleanText_(get(row, 'Parent Email')),
      notes: cleanText_(get(row, 'Notes')),
      isActive: isActiveValue_(get(row, 'Active'))
    });
  });
  return { headers: headers, students: students, warnings: warnings };
}

function studentView_(student) {
  return {
    studentId: student.studentId,
    firstName: student.firstName,
    lastName: student.lastName,
    fullName: student.fullName,
    grade: student.grade,
    email: student.email,
    parentEmail: student.parentEmail,
    notes: student.notes
  };
}

function isActiveValue_(value) {
  if (value === false) return false;
  return !/^(false|no|n|inactive|0)$/i.test(cleanText_(value));
}

/**
 * Next free student ID (STU006, ...): higher than any ID in the roster or the attendance log,
 * so a new student never inherits the records of a deleted one. Call inside the document lock.
 */
function nextStudentId_(ss, students) {
  const properties = PropertiesService.getDocumentProperties();
  let highest = Number(properties.getProperty(LAST_STUDENT_NUMBER_KEY)) || 0;
  const consider = id => {
    const match = /^STU(\d+)$/i.exec(cleanText_(id));
    if (match) highest = Math.max(highest, Number(match[1]));
  };
  students.forEach(student => consider(student.studentId));
  const logSheet = ss.getSheetByName(ATTENDANCE_LOG_SHEET);
  if (logSheet && logSheet.getLastRow() > 1) {
    logSheet.getRange(2, 3, logSheet.getLastRow() - 1, 1).getValues().forEach(row => consider(row[0]));
  }
  const next = highest + 1;
  properties.setProperty(LAST_STUDENT_NUMBER_KEY, String(next));
  return `STU${String(next).padStart(3, '0')}`;
}

/**
 * Gets or creates the (hidden) attendance log sheet
 */
function getOrCreateAttendanceLogSheet_(ss) {
  let logSheet = ss.getSheetByName(ATTENDANCE_LOG_SHEET);
  if (!logSheet) {
    logSheet = ss.insertSheet(ATTENDANCE_LOG_SHEET);
    const headerRange = logSheet.getRange(1, 1, 1, LOG_HEADERS.length);
    headerRange.setValues([LOG_HEADERS]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#4285f4');
    headerRange.setFontColor('white');
    logSheet.setFrozenRows(1);
    logSheet.autoResizeColumns(1, LOG_HEADERS.length);
    logSheet.hideSheet();
  }
  return logSheet;
}

/**
 * Reads the log and keeps the latest status of each student on each date.
 */
function readAttendanceLog_(ss, tz) {
  const sheet = ss.getSheetByName(ATTENDANCE_LOG_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, LOG_HEADERS.length).getValues();
  const latest = {};
  const order = [];
  values.forEach(row => {
    const date = toDateKey_(row[1], tz);
    const studentId = cleanText_(row[2]);
    const status = normalizeStatus_(row[4]);
    if (!date || !studentId || !status) return;
    const key = `${studentId.toLowerCase()}|${date}`;
    if (!latest[key]) order.push(key);
    latest[key] = {
      date: date,
      studentId: studentId,
      studentName: cleanText_(row[3]) || studentId,
      status: status,
      notes: cleanText_(row[5]),
      recordedBy: cleanText_(row[6]),
      recordedAt: toDateTimeText_(row[0], tz)
    };
  });
  return order.map(key => latest[key]);
}

/**
 * Rewrites the sheet of one date (Attendance_yyyy_MM_dd) with the latest statuses.
 */
function updateDailyAttendanceSheet_(ss, date, records, rosterStudents) {
  const sheetName = `Attendance_${date.replace(/-/g, '_')}`;
  let dailySheet = ss.getSheetByName(sheetName);
  if (!dailySheet) {
    dailySheet = ss.insertSheet(sheetName);
    const headerRange = dailySheet.getRange(1, 1, 1, DAILY_HEADERS.length);
    headerRange.setValues([DAILY_HEADERS]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#4285f4');
    headerRange.setFontColor('white');
    dailySheet.setFrozenRows(1);
  }
  if (dailySheet.getLastRow() > 1) {
    dailySheet.getRange(2, 1, dailySheet.getLastRow() - 1, DAILY_HEADERS.length).clearContent();
  }
  const position = {};
  rosterStudents.forEach((student, index) => {
    position[student.studentId.toLowerCase()] = index;
  });
  const sorted = records.slice().sort((a, b) => {
    const pa = position[a.studentId.toLowerCase()];
    const pb = position[b.studentId.toLowerCase()];
    if (pa !== undefined && pb !== undefined) return pa - pb;
    if (pa !== undefined || pb !== undefined) return pa !== undefined ? -1 : 1;
    return a.studentName.localeCompare(b.studentName);
  });
  const rows = sorted.map(record => [asText_(record.studentId), asText_(record.studentName), record.status, asText_(record.notes)]);
  if (rows.length) dailySheet.getRange(2, 1, rows.length, DAILY_HEADERS.length).setValues(rows);
  dailySheet.setConditionalFormatRules(statusFormatRules_(dailySheet.getRange(2, 3, Math.max(rows.length, 1), 1)));
  dailySheet.autoResizeColumns(1, DAILY_HEADERS.length);
}

/** Colours for the four statuses (the rules replace earlier ones, so they never pile up). */
function statusFormatRules_(range) {
  const rule = (text, background, color) => SpreadsheetApp.newConditionalFormatRule()
    .whenTextEqualTo(text)
    .setBackground(background)
    .setFontColor(color)
    .setRanges([range])
    .build();
  return [
    rule(ATTENDANCE_STATUSES.PRESENT, '#d9ead3', '#137333'),
    rule(ATTENDANCE_STATUSES.ABSENT, '#f4cccc', '#c5221f'),
    rule(ATTENDANCE_STATUSES.LATE, '#fff2cc', '#b06000'),
    rule(ATTENDANCE_STATUSES.EXCUSED, '#cfe2f3', '#1a5fb4')
  ];
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

function normalizeStatus_(value) {
  const text = cleanText_(value).toLowerCase();
  if (!text) return '';
  const codes = { p: 'Present', a: 'Absent', l: 'Late', e: 'Excused' };
  if (codes[text]) return codes[text];
  const statuses = [ATTENDANCE_STATUSES.PRESENT, ATTENDANCE_STATUSES.ABSENT, ATTENDANCE_STATUSES.LATE, ATTENDANCE_STATUSES.EXCUSED];
  return statuses.find(status => status.toLowerCase() === text) || '';
}

function countStatuses_(records) {
  const counts = { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
  records.forEach(record => {
    counts.total++;
    if (record.status === ATTENDANCE_STATUSES.PRESENT) counts.present++;
    else if (record.status === ATTENDANCE_STATUSES.ABSENT) counts.absent++;
    else if (record.status === ATTENDANCE_STATUSES.LATE) counts.late++;
    else if (record.status === ATTENDANCE_STATUSES.EXCUSED) counts.excused++;
  });
  return counts;
}

/**
 * Attendance rate in percent (one decimal): present + late divided by all school days with a
 * record. Excused absences count as absences unless the setting leaves them out. Null when
 * there is nothing to divide by.
 */
function attendanceRate_(counts, settings) {
  const days = counts.present + counts.late + counts.absent + (settings.excludeExcusedFromRate ? 0 : counts.excused);
  return days ? round1_((counts.present + counts.late) / days * 100) : null;
}

/** The unrounded attendance rate as a fraction for a cell formatted as a percentage, or 'n/a'. */
function rateFraction_(counts, settings) {
  const days = counts.present + counts.late + counts.absent + (settings.excludeExcusedFromRate ? 0 : counts.excused);
  return days ? (counts.present + counts.late) / days : 'n/a';
}

function parseRange_(startDate, endDate) {
  const start = parseDateKey_(startDate);
  const end = parseDateKey_(endDate);
  if (!start || !end) throw new Error('Please choose a valid start and end date.');
  if (end < start) throw new Error('The end date is before the start date.');
  if (dayDiff_(start, end) >= MAX_REPORT_DAYS) throw new Error('A report can cover at most two years.');
  return { start: start, end: end };
}

/**
 * Per-student statistics for a date range. Active roster students without records are
 * included with zero days.
 */
function buildReport_(ctx, start, end, studentIds) {
  const filter = Array.isArray(studentIds) && studentIds.length ? studentIds.map(id => cleanText_(id).toLowerCase()) : null;
  const included = id => !filter || filter.indexOf(id.toLowerCase()) !== -1;
  const records = readAttendanceLog_(ctx.ss, ctx.tz)
    .filter(record => record.date >= start && record.date <= end && included(record.studentId));
  const rosterSheet = ctx.ss.getSheetByName(STUDENT_ROSTER_SHEET);
  const roster = rosterSheet ? readRoster_(rosterSheet).students : [];
  const rosterById = {};
  roster.forEach(student => {
    rosterById[student.studentId.toLowerCase()] = student;
  });

  const byStudent = {};
  const ensure = (studentId, fallbackName) => {
    const key = studentId.toLowerCase();
    if (!byStudent[key]) {
      const student = rosterById[key];
      byStudent[key] = {
        studentId: student ? student.studentId : studentId,
        studentName: student ? student.fullName : fallbackName,
        grade: student ? student.grade : '',
        records: []
      };
    }
    return byStudent[key];
  };
  roster.forEach(student => {
    if (student.isActive && included(student.studentId)) ensure(student.studentId, student.fullName);
  });
  records.forEach(record => ensure(record.studentId, record.studentName).records.push(record));

  const report = Object.keys(byStudent).map(key => {
    const entry = byStudent[key];
    const counts = countStatuses_(entry.records);
    return {
      studentId: entry.studentId,
      studentName: entry.studentName,
      grade: entry.grade,
      totalDays: counts.total,
      present: counts.present,
      absent: counts.absent,
      late: counts.late,
      excused: counts.excused,
      attendanceRate: attendanceRate_(counts, ctx.settings),
      lateRate: counts.total ? round1_(counts.late / counts.total * 100) : null,
      details: sortByDate_(entry.records).map(record => ({
        date: record.date,
        dateText: formatKey_(record.date, 'EEE d MMM yyyy'),
        status: record.status,
        notes: record.notes
      }))
    };
  }).sort((a, b) => a.studentName.localeCompare(b.studentName));

  const totals = countStatuses_(records);
  const schoolDays = {};
  records.forEach(record => {
    schoolDays[record.date] = true;
  });
  return {
    success: true,
    report: report,
    summary: {
      totalStudents: report.length,
      schoolDays: Object.keys(schoolDays).length,
      totalRecords: totals.total,
      totalPresent: totals.present,
      totalAbsent: totals.absent,
      totalLate: totals.late,
      totalExcused: totals.excused,
      attendanceRate: attendanceRate_(totals, ctx.settings),
      lateRate: totals.total ? round1_(totals.late / totals.total * 100) : null
    },
    dateRange: { startDate: start, endDate: end, text: formatRangeText_(start, end) },
    excludeExcusedFromRate: ctx.settings.excludeExcusedFromRate
  };
}

function patternWindow_(ctx) {
  const start = addDays_(ctx.today, -(ctx.settings.patternWindowDays - 1));
  return { start: start, end: ctx.today, text: formatRangeText_(start, ctx.today) };
}

/** Flags students whose attendance in a date range crosses the thresholds in Settings. */
function analyzePatterns_(ctx, start, end) {
  const report = buildReport_(ctx, start, end, null);
  const settings = ctx.settings;
  const analyzed = report.report.filter(student => student.totalDays > 0);
  const patterns = [];
  analyzed.forEach(student => {
    const flags = [];
    if (student.attendanceRate !== null && student.attendanceRate < settings.attendanceThreshold) {
      flags.push(`Low attendance rate: ${student.attendanceRate}% (below ${settings.attendanceThreshold}%)`);
    }
    const consecutive = findConsecutiveAbsences(student.details).maxConsecutive;
    if (consecutive >= settings.consecutiveAbsenceLimit) flags.push(`${consecutive} consecutive absences`);
    if (student.lateRate !== null && student.lateRate > settings.tardinessThreshold) {
      flags.push(`High tardiness rate: ${student.lateRate}% of days late`);
    }
    const dayPatterns = analyzeDayPatterns(student.details);
    if (dayPatterns.mondayFridayTotal >= 4 && dayPatterns.mondayFridayRate > 40) {
      flags.push(`Frequent Monday/Friday absences: ${dayPatterns.mondayFridayRate}%`);
    }
    if (!flags.length) return;
    patterns.push({
      studentId: student.studentId,
      studentName: student.studentName,
      riskLevel: flags.length >= 3 ? 'HIGH' : flags.length >= 2 ? 'MEDIUM' : 'LOW',
      flags: flags,
      attendanceRate: student.attendanceRate,
      totalAbsences: student.absent,
      totalLate: student.late,
      recentTrend: calculateRecentTrend(student.details)
    });
  });
  const riskOrder = { HIGH: 3, MEDIUM: 2, LOW: 1 };
  patterns.sort((a, b) => (riskOrder[b.riskLevel] - riskOrder[a.riskLevel]) || ((a.attendanceRate === null ? 101 : a.attendanceRate) - (b.attendanceRate === null ? 101 : b.attendanceRate)));
  return {
    patterns: patterns,
    totalStudentsAnalyzed: analyzed.length,
    studentsAtRisk: patterns.length,
    window: { start: start, end: end, text: formatRangeText_(start, end) },
    summary: report.summary
  };
}

// ---------------------------------------------------------------------------
// Report sheets
// ---------------------------------------------------------------------------

/**
 * Returns AttendFlow's own report sheet, creating it when missing. A sheet of that name that AttendFlow
 * did not write (its first cell does not start with the report's title) is left alone.
 */
function getReportSheet_(ss, name, titlePrefix) {
  const sheet = ss.getSheetByName(name);
  if (!sheet) return ss.insertSheet(name);
  if (sheet.getLastRow() > 0 && String(sheet.getRange(1, 1).getValue()).indexOf(titlePrefix) !== 0) {
    throw new Error(`A sheet named "${name}" already exists and was not written by AttendFlow, so it was left alone. Rename that sheet and run this again.`);
  }
  return sheet;
}

function ensureColumns_(sheet, count) {
  if (sheet.getMaxColumns() < count) sheet.insertColumnsAfter(sheet.getMaxColumns(), count - sheet.getMaxColumns());
}

function writeReportSheet_(ctx, report) {
  const sheet = getReportSheet_(ctx.ss, REPORT_SHEET, 'Attendance report');
  sheet.clear();
  const title = ['Attendance report', ctx.settings.schoolName, ctx.settings.teacherName].filter(Boolean).join(' - ');
  const policy = ctx.settings.excludeExcusedFromRate ? 'excused absences are not counted' : 'excused absences count as absences';
  sheet.getRange(1, 1).setValue(asText_(title)).setFontWeight('bold').setFontSize(14);
  sheet.getRange(2, 1).setValue(`${report.dateRange.text}. Generated ${Utilities.formatDate(new Date(), ctx.tz, 'yyyy-MM-dd HH:mm')} (${ctx.tz}).`);
  sheet.getRange(3, 1).setValue(`Attendance rate = (present + late) / school days with a record; ${policy}. Class rate: ${formatRate_(report.summary.attendanceRate)}.`);

  const summaryHeaders = ['Student ID', 'Student', 'Grade', 'Days recorded', 'Present', 'Late', 'Absent', 'Excused', 'Attendance rate'];
  const summaryRows = report.report.map(student => [
    asText_(student.studentId), asText_(student.studentName), asText_(student.grade), student.totalDays,
    student.present, student.late, student.absent, student.excused,
    rateFraction_(student, ctx.settings)
  ]);
  const totals = { present: report.summary.totalPresent, late: report.summary.totalLate, absent: report.summary.totalAbsent, excused: report.summary.totalExcused };
  summaryRows.push(['', 'Total', '', report.summary.totalRecords, totals.present, totals.late, totals.absent, totals.excused, rateFraction_(totals, ctx.settings)]);

  const dates = {};
  report.report.forEach(student => student.details.forEach(detail => {
    dates[detail.date] = true;
  }));
  const dateKeys = Object.keys(dates).sort();
  const registerHeaders = ['Student ID', 'Student'].concat(dateKeys.map(key => formatKey_(key, 'EEE d MMM')));
  const registerRows = report.report.map(student => {
    const byDate = {};
    student.details.forEach(detail => {
      byDate[detail.date] = STATUS_CODES[detail.status];
    });
    return [asText_(student.studentId), asText_(student.studentName)].concat(dateKeys.map(key => byDate[key] || ''));
  });

  ensureColumns_(sheet, Math.max(summaryHeaders.length, registerHeaders.length));
  let row = 5;
  sheet.getRange(row, 1).setValue('Summary by student').setFontWeight('bold');
  sheet.getRange(row + 1, 1, 1, summaryHeaders.length).setValues([summaryHeaders]).setFontWeight('bold').setBackground('#ede7f6');
  sheet.getRange(row + 2, 1, summaryRows.length, summaryHeaders.length).setValues(summaryRows);
  sheet.getRange(row + 2, summaryHeaders.length, summaryRows.length, 1).setNumberFormat('0.0%');
  sheet.getRange(row + 1 + summaryRows.length, 1, 1, summaryHeaders.length).setFontWeight('bold');
  row += summaryRows.length + 3;

  sheet.getRange(row, 1).setValue('Attendance register (P = present, L = late, A = absent, E = excused)').setFontWeight('bold');
  sheet.getRange(row + 1, 1, 1, registerHeaders.length).setValues([registerHeaders]).setFontWeight('bold').setBackground('#ede7f6');
  if (registerRows.length) sheet.getRange(row + 2, 1, registerRows.length, registerHeaders.length).setValues(registerRows);
  if (!dateKeys.length) sheet.getRange(row + 2, 3).setValue('No attendance recorded in this period.');
  sheet.autoResizeColumns(1, Math.max(summaryHeaders.length, registerHeaders.length));
  sheet.activate();
}

function writePatternsSheet_(ctx, analysis) {
  const sheet = getReportSheet_(ctx.ss, PATTERNS_SHEET, 'Attendance patterns:');
  sheet.clear();
  sheet.clearConditionalFormatRules();
  const headers = ['Student ID', 'Student Name', 'Risk Level', 'Attendance Rate', 'Total Absences', 'Times Late', 'Recent Trend', 'Flags'];
  sheet.getRange(1, 1).setValue(`Attendance patterns: ${analysis.window.text}`).setFontWeight('bold').setFontSize(14);
  sheet.getRange(2, 1).setValue(`${analysis.studentsAtRisk} of ${analysis.totalStudentsAnalyzed} students with records are flagged. Generated ${Utilities.formatDate(new Date(), ctx.tz, 'yyyy-MM-dd HH:mm')}.`);
  const headerRange = sheet.getRange(4, 1, 1, headers.length);
  headerRange.setValues([headers]);
  headerRange.setFontWeight('bold');
  headerRange.setBackground('#4285f4');
  headerRange.setFontColor('white');
  if (analysis.patterns.length) {
    const data = analysis.patterns.map(pattern => [
      asText_(pattern.studentId),
      asText_(pattern.studentName),
      pattern.riskLevel,
      pattern.attendanceRate === null ? 'n/a' : pattern.attendanceRate / 100,
      pattern.totalAbsences,
      pattern.totalLate,
      pattern.recentTrend,
      asText_(pattern.flags.join('; '))
    ]);
    sheet.getRange(5, 1, data.length, headers.length).setValues(data);
    sheet.getRange(5, 4, data.length, 1).setNumberFormat('0.0%');
    const riskRange = sheet.getRange(5, 3, data.length, 1);
    const rule = (text, background, color) => SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(text)
      .setBackground(background)
      .setFontColor(color)
      .setRanges([riskRange])
      .build();
    sheet.setConditionalFormatRules([rule('HIGH', '#ffebee', '#c62828'), rule('MEDIUM', '#fff3e0', '#ef6c00'), rule('LOW', '#fffde7', '#f57f17')]);
  } else {
    sheet.getRange(5, 1).setValue('No student crosses the thresholds in Settings.');
  }
  sheet.autoResizeColumns(1, headers.length);
  sheet.setFrozenRows(4);
  sheet.activate();
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function readSettings_() {
  let stored = {};
  try {
    stored = JSON.parse(PropertiesService.getDocumentProperties().getProperty(SETTINGS_KEY) || '{}') || {};
  } catch (error) {
    stored = {};
  }
  const settings = Object.assign({}, DEFAULT_SETTINGS);
  Object.keys(DEFAULT_SETTINGS).forEach(key => {
    if (stored[key] === undefined) return;
    try {
      const single = {};
      single[key] = stored[key];
      settings[key] = validateSettings_(Object.assign({}, DEFAULT_SETTINGS, single))[key];
    } catch (error) {
      // keep the default for a stored value that is no longer valid
    }
  });
  return settings;
}

function validateSettings_(input) {
  const text = (value, label) => {
    const result = cleanText_(value);
    if (result.length > 100) throw new Error(`${label} can be at most 100 characters.`);
    return result;
  };
  const number = (value, label, min, max, whole) => {
    const result = Number(value);
    if (!isFinite(result) || result < min || result > max || (whole && Math.floor(result) !== result)) {
      throw new Error(`${label} must be ${whole ? 'a whole number' : 'a number'} from ${min} to ${max}.`);
    }
    return result;
  };
  return {
    schoolName: text(input.schoolName, 'School name'),
    teacherName: text(input.teacherName, 'Teacher or class'),
    defaultGrade: text(input.defaultGrade, 'Default grade'),
    attendanceThreshold: number(input.attendanceThreshold, 'The attendance threshold', 1, 100, false),
    consecutiveAbsenceLimit: number(input.consecutiveAbsenceLimit, 'The consecutive absence limit', 1, 60, true),
    tardinessThreshold: number(input.tardinessThreshold, 'The tardiness threshold', 1, 100, false),
    patternWindowDays: number(input.patternWindowDays, 'The number of days to analyse', 7, 366, true),
    excludeExcusedFromRate: input.excludeExcusedFromRate === true || input.excludeExcusedFromRate === 'true'
  };
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function activeUserEmail_() {
  try {
    return Session.getActiveUser().getEmail() || '';
  } catch (error) {
    return '';
  }
}

/** Runs a read-modify-write under the document lock so simultaneous users do not collide. */
function withDocumentLock_(callback) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) throw new Error('AttendFlow is busy with another change. Please try again in a moment.');
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

/** Appends rows below the last row, growing the sheet when needed. Returns the first row. */
function appendRows_(sheet, rows) {
  const firstRow = sheet.getLastRow() + 1;
  const missing = firstRow + rows.length - 1 - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
  sheet.getRange(firstRow, 1, rows.length, rows[0].length).setValues(rows);
  return firstRow;
}

/** Text typed by users is stored as text, never as a formula, number or date. */
function asText_(value) {
  const text = String(value === null || value === undefined ? '' : value);
  const trimmed = text.trim();
  const special = /^[=+\-@']/.test(text) || /^[\d.,]+%?$/.test(trimmed) ||
    /^\d{1,4}[-/.]\d{1,2}([-/.]\d{1,4})?$/.test(trimmed) || /^(true|false)$/i.test(trimmed);
  return special && text ? `'${text}` : text;
}

function cleanText_(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function isDate_(value) {
  return Object.prototype.toString.call(value) === '[object Date]';
}

function round1_(value) {
  return Math.round(value * 10) / 10;
}

function plural_(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function formatRate_(rate) {
  return rate === null ? 'n/a' : `${rate}%`;
}

/** 'yyyy-MM-dd' for a valid date string, or null. */
function parseDateKey_(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanText_(value));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return match[0];
}

/** Date cell (or 'yyyy-MM-dd' text) to a 'yyyy-MM-dd' key in the spreadsheet's time zone. */
function toDateKey_(value, tz) {
  if (isDate_(value)) return isNaN(value.getTime()) ? '' : Utilities.formatDate(value, tz, 'yyyy-MM-dd');
  return parseDateKey_(value) || '';
}

function toDateTimeText_(value, tz) {
  if (isDate_(value)) return isNaN(value.getTime()) ? '' : Utilities.formatDate(value, tz, 'yyyy-MM-dd HH:mm');
  return cleanText_(value);
}

function keyToUtc_(key) {
  const parts = key.split('-').map(Number);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

function addDays_(key, days) {
  const date = keyToUtc_(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dayDiff_(fromKey, toKey) {
  return Math.round((keyToUtc_(toKey).getTime() - keyToUtc_(fromKey).getTime()) / 86400000);
}

function weekday_(key) {
  return keyToUtc_(key).getUTCDay();
}

function formatKey_(key, pattern) {
  return Utilities.formatDate(keyToUtc_(key), 'UTC', pattern);
}

function formatRangeText_(start, end) {
  return start === end ? formatKey_(start, 'EEE d MMM yyyy') : `${formatKey_(start, 'd MMM yyyy')} - ${formatKey_(end, 'd MMM yyyy')}`;
}

function sortByDate_(details) {
  return details.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
