// Unit tests for AttendFlow's server code, run against the in-memory Apps Script mock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const ROSTER_HEADERS = ['Student ID', 'First Name', 'Last Name', 'Grade', 'Email', 'Parent Email', 'Phone', 'Emergency Contact', 'Notes', 'Active'];
const IDS = ['STU001', 'STU002', 'STU003', 'STU004', 'STU005'];

function newRuntime(options = {}) {
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'Class 10B', sheets: { Sheet1: [['Notes']] } }, user: { email: 'teacher@school.test' }, ...options });
  assert.equal(rt.loadError, null);
  rt.open('FULL');
  return rt;
}

/** Saves one date: statuses maps student IDs to a status (and optional note after a '|'). */
function save(rt, date, statuses) {
  return rt.callFromClient('markAttendance', {
    date,
    studentAttendance: Object.entries(statuses).map(([studentId, value]) => {
      const [status, notes = ''] = value.split('|');
      return { studentId, fullName: 'ignored', status, notes };
    }),
  });
}

const errorOf = fn => {
  try {
    fn();
  } catch (e) {
    return e.message;
  }
  assert.fail('expected an error');
};
const addDays = (key, n) => new Date(Date.parse(key) + n * 86400000).toISOString().slice(0, 10);
const weekday = key => new Date(key).getUTCDay();
const student = (report, id) => report.report.find(s => s.studentId === id);

/** A week of attendance in June 2024 and one day in July (used by several tests). */
function sampleWeek(rt) {
  save(rt, '2024-06-03', { STU001: 'Absent', STU002: 'Absent', STU003: 'Late', STU004: 'Excused' });
  save(rt, '2024-06-03', { STU001: 'Present', STU002: 'Absent', STU003: 'Late', STU004: 'Excused' }); // corrected later
  save(rt, '2024-06-04', { STU001: 'Present', STU002: 'Absent', STU003: 'Late', STU004: 'Excused' });
  save(rt, '2024-06-05', { STU001: 'Present', STU002: 'Present', STU003: 'Late', STU004: 'Excused' });
  save(rt, '2024-06-06', { STU001: 'Present', STU002: 'Late', STU003: 'Present', STU004: 'Excused' });
  save(rt, '2024-06-07', { STU001: 'Present', STU002: 'Excused|Dentist', STU003: 'Present', STU004: 'Excused' });
  save(rt, '2024-07-01', { STU001: 'Present', STU002: 'Absent' });
}

test('the menu works in AuthMode.NONE and each item opens the right page', () => {
  const rt = createAddonRuntime(SRC);
  const items = rt.open('NONE');
  assert.deepEqual(items.map(i => i.caption), ['Open Attendance Tracker', "Mark Today's Attendance", 'Student Roster Manager', 'Attendance Reports', 'Find Attendance Patterns', 'Export Reports', 'Settings', 'About']);
  assert.ok(rt.state.menus.at(-1).isAddon);
  for (const item of items) assert.ok(rt.hasFunction(item.functionName), item.functionName);

  rt.call('openTodayAttendance');
  assert.equal(rt.lastUi().type, 'sidebar');
  assert.match(rt.lastUi().html, /data-initial-tab="attendance"/);
  rt.call('openRosterManager');
  assert.match(rt.lastUi().html, /data-initial-tab="roster"/);
  rt.call('openReportsDialog');
  assert.equal(rt.lastUi().title, 'Attendance Reports');
  assert.match(rt.lastUi().html, /data-preset="last30"/);
  rt.call('exportAttendanceReports');
  assert.match(rt.lastUi().html, /data-preset="thisMonth"/);
  rt.call('openSettings');
  assert.match(rt.lastUi().html, /Days to analyse/);
  assert.equal(rt.state.alerts.length, 0, 'no detour alerts before opening a page');
  rt.call('showAbout');
  assert.match(rt.state.alerts.at(-1).prompt, /^AttendFlow v1\.1\.0\n\n/);
  assert.doesNotMatch(rt.state.alerts.at(-1).prompt, /\\n/);
});

test('the first roster load creates five labelled example students; inactive and invalid rows are handled', () => {
  const rt = newRuntime({ timeZone: 'Pacific/Kiritimati' });
  const first = rt.callFromClient('getStudentRoster');
  assert.deepEqual(rt.values('Student Roster')[0], ROSTER_HEADERS);
  assert.deepEqual(first.students.map(s => s.studentId), IDS);
  for (const s of first.students) {
    assert.match(s.lastName, /\(Example\)$/);
    assert.match(s.email, /@example\.com$/);
    assert.match(s.parentEmail, /@example\.com$/);
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Kiritimati' }).format(new Date());
  assert.equal(first.today, today, 'today is the date in the spreadsheet time zone (UTC+14)');
  rt.callFromClient('getStudentRoster');
  assert.equal(rt.values('Student Roster').length, 6, 'loading again does not add rows');

  rt.setValues('Student Roster', [ROSTER_HEADERS,
    ['STU001', 'Alice', 'Johnson', '10th', '', '', '', '', '', true],
    ['STU002', 'Bob', 'Smith', '10th', '', '', '', '', '', false],
    ['STU003', 'Carol', 'Davis', '10th', '', '', '', '', '', 'No'],
    ['', 'Nameless', 'Row', '', '', '', '', '', '', true],
    ['stu001', 'Duplicate', 'Alice', '', '', '', '', '', '', true],
    ['STU004', 'David', 'Wilson', '10th', '', '', '', '', '', ''],
  ]);
  rt.eval("SpreadsheetApp.getActive().getSheetByName('Student Roster').getRange('A8:J8').clearContent()");
  const roster = rt.callFromClient('getStudentRoster');
  assert.deepEqual(roster.students.map(s => s.studentId), ['STU001', 'STU004'], 'unticked, "No" and invalid rows are left out; blank Active counts as active');
  assert.deepEqual(roster.warnings, ['Row 5 of the roster has no Student ID and is skipped.', 'Student ID stu001 is used in rows 2 and 6; only row 2 is used.']);
});

test('new students get the next free ID, stored as text, and are validated', () => {
  const rt = newRuntime();
  rt.callFromClient('getStudentRoster');
  save(rt, '2024-06-03', { STU005: 'Present' });
  rt.eval("SpreadsheetApp.getActive().getSheetByName('Student Roster').deleteRow(6)"); // STU005 leaves
  const added = rt.callFromClient('addStudent', { firstName: 'Zoe', lastName: '=HYPERLINK("http://x","y")', parentEmail: 'mum@home.test', grade: '10' });
  assert.equal(added.studentId, 'STU006', 'STU005 is still in the attendance log, so it is not reused');
  const row = rt.values('Student Roster').at(-1);
  assert.deepEqual(row.slice(0, 6), ['STU006', 'Zoe', '=HYPERLINK("http://x","y")', '10', '', 'mum@home.test']);
  assert.equal(row[9], true);
  assert.deepEqual(rt.formulas('Student Roster'), [], 'names are text, not formulas');

  assert.equal(rt.callFromClient('addStudent', { firstName: 'James', lastName: 'Bond', studentId: '007' }).studentId, '007');
  assert.equal(rt.values('Student Roster').at(-1)[0], '007', 'a leading zero survives');
  assert.match(errorOf(() => rt.callFromClient('addStudent', { firstName: 'Copy', lastName: 'Cat', studentId: 'stu006' })), /STU006 is already used by Zoe/);
  assert.match(errorOf(() => rt.callFromClient('addStudent', { firstName: 'No', lastName: '' })), /First name and last name are required/);
  assert.match(errorOf(() => rt.callFromClient('addStudent', { firstName: 'A', lastName: 'B', parentEmail: 'not-an-email' })), /not a valid parent email address/);
  assert.equal(rt.callFromClient('addStudent', { firstName: 'Next', lastName: 'One' }).studentId, 'STU007');
});

test('saving logs each student at midnight in the spreadsheet time zone and writes the day sheet', () => {
  for (const [timeZone, iso] of [['Asia/Tokyo', '2024-06-13T15:00:00.000Z'], ['America/Los_Angeles', '2024-06-14T07:00:00.000Z']]) {
    const rt = newRuntime({ timeZone });
    rt.callFromClient('getStudentRoster');
    const result = save(rt, '2024-06-14', { STU002: 'Absent|=1+2', STU001: 'Present', STU003: 'Late|bus', STU004: 'Excused' });
    assert.equal(result.message, 'Attendance saved for Fri 14 Jun 2024: 1 present, 1 late, 1 absent, 1 excused.');
    const log = rt.values('_AttendFlow_Log');
    assert.deepEqual(log[0], ['Timestamp', 'Date', 'Student ID', 'Student Name', 'Status', 'Notes', 'Recorded By']);
    assert.equal(log.length, 5);
    assert.equal(log[1][1].toISOString(), iso, `${timeZone}: the date is midnight local time`);
    assert.deepEqual(log[1].slice(2), ['STU002', 'Bob Smith (Example)', 'Absent', '=1+2', 'teacher@school.test']);
    assert.deepEqual(rt.formulas('_AttendFlow_Log'), [], 'notes are text');
    assert.ok(rt.eval("SpreadsheetApp.getActive().getSheetByName('_AttendFlow_Log').isSheetHidden()"));

    const day = rt.values('Attendance_2024_06_14');
    assert.deepEqual(day.map(r => [r[0], r[2], r[3]]), [['Student ID', 'Status', 'Notes'], ['STU001', 'Present', ''], ['STU002', 'Absent', '=1+2'], ['STU003', 'Late', 'bus'], ['STU004', 'Excused', '']], 'roster order');
    const report = rt.callFromClient('generateAttendanceReport', '2024-06-14', '2024-06-14');
    assert.equal(report.summary.totalRecords, 4, `${timeZone}: the report finds the day it was saved for`);
    assert.equal(rt.callFromClient('generateAttendanceReport', '2024-06-13', '2024-06-13').summary.totalRecords, 0);
  }
});

test('saving a date again replaces the statuses: no double counting, no piled-up formatting', () => {
  const rt = newRuntime();
  rt.callFromClient('getStudentRoster');
  save(rt, '2024-06-14', { STU001: 'Absent', STU002: 'Absent' });
  save(rt, '2024-06-14', { STU001: 'Present', STU002: 'Absent' });
  save(rt, '2024-06-14', { STU001: 'Present', STU002: 'Late', STU003: 'Present' });
  assert.equal(rt.values('_AttendFlow_Log').length, 1 + 7, 'every save is kept in the log');
  const loaded = rt.callFromClient('getAttendanceForDate', '2024-06-14');
  assert.deepEqual(loaded.attendance.map(a => [a.studentId, a.status]), [['STU001', 'Present'], ['STU002', 'Late'], ['STU003', 'Present']]);
  assert.equal(loaded.dateText, 'Fri 14 Jun 2024');
  const report = rt.callFromClient('generateAttendanceReport', '2024-06-14', '2024-06-14');
  assert.deepEqual([report.summary.totalRecords, report.summary.totalAbsent, student(report, 'STU001').attendanceRate], [3, 0, 100]);
  assert.equal(rt.values('Attendance_2024_06_14').length, 4);
  assert.equal(rt.eval("SpreadsheetApp.getActive().getSheetByName('Attendance_2024_06_14').getConditionalFormatRules().length"), 4);
});

test('invalid saves are refused with clear messages and nothing is logged', () => {
  const rt = newRuntime();
  rt.callFromClient('getStudentRoster');
  assert.match(errorOf(() => save(rt, '2024-02-30', { STU001: 'Present' })), /valid date/);
  assert.match(errorOf(() => save(rt, '', { STU001: 'Present' })), /valid date/);
  assert.match(errorOf(() => save(rt, '2024-06-14', {})), /at least one student/);
  assert.match(errorOf(() => save(rt, '2024-06-14', { STU001: 'Asleep' })), /"Asleep" is not a valid status/);
  assert.match(errorOf(() => save(rt, '2024-06-14', { STU999: 'Present' })), /STU999 is not in the Student Roster/);
  assert.deepEqual(rt.sheetNames(), ['Sheet1', 'Student Roster']);
  assert.match(errorOf(() => rt.callFromClient('getAttendanceForDate', '14/06/2024')), /valid date/);
});

test('report statistics: absences, lateness, rates and the excused-absence setting', () => {
  const rt = newRuntime();
  rt.callFromClient('getStudentRoster');
  sampleWeek(rt);
  const week = rt.callFromClient('generateAttendanceReport', '2024-06-03', '2024-06-07');
  const counts = id => { const s = student(week, id); return [s.totalDays, s.present, s.late, s.absent, s.excused, s.attendanceRate, s.lateRate]; };
  assert.deepEqual(counts('STU001'), [5, 5, 0, 0, 0, 100, 0], 'the corrected Monday counts once, as present');
  assert.deepEqual(counts('STU002'), [5, 1, 1, 2, 1, 40, 20], 'late counts as attended; excused counts as an absence');
  assert.deepEqual(counts('STU003'), [5, 2, 3, 0, 0, 100, 60]);
  assert.deepEqual(counts('STU004'), [5, 0, 0, 0, 5, 0, 0]);
  assert.deepEqual(counts('STU005'), [0, 0, 0, 0, 0, null, null], 'a student without records is listed with no rate');
  assert.deepEqual(week.summary, { totalStudents: 5, schoolDays: 5, totalRecords: 20, totalPresent: 8, totalAbsent: 2, totalLate: 4, totalExcused: 6, attendanceRate: 60, lateRate: 20 });
  assert.equal(student(week, 'STU002').details.at(-1).notes, 'Dentist');

  const twoMonths = rt.callFromClient('generateAttendanceReport', '2024-06-01', '2024-07-31');
  assert.equal(student(twoMonths, 'STU002').attendanceRate, 33.3, 'two of six days, rounded to one decimal');
  assert.equal(twoMonths.summary.schoolDays, 6);

  rt.callFromClient('updateUserSettings', { excludeExcusedFromRate: true });
  const excluded = rt.callFromClient('generateAttendanceReport', '2024-06-03', '2024-06-07');
  assert.equal(student(excluded, 'STU002').attendanceRate, 50, 'two of four days when excused days are left out');
  assert.equal(student(excluded, 'STU004').attendanceRate, null, 'only excused days: no rate');
  assert.equal(excluded.summary.attendanceRate, 85.7);
});

test('date ranges are inclusive, cross months, accept text dates and are validated', () => {
  const rt = newRuntime({ timeZone: 'Australia/Sydney' });
  rt.callFromClient('getStudentRoster');
  sampleWeek(rt);
  const total = (from, to) => rt.callFromClient('generateAttendanceReport', from, to).summary.totalRecords;
  assert.equal(total('2024-06-03', '2024-06-03'), 4);
  assert.equal(total('2024-06-04', '2024-06-06'), 12);
  assert.equal(total('2024-06-07', '2024-07-01'), 6, 'a range across the month end');
  assert.equal(total('2024-07-02', '2024-07-31'), 0);

  rt.setValues('_AttendFlow_Log', [...rt.values('_AttendFlow_Log'), [new Date(), "'2024-07-02", 'STU001', 'Alice', 'p', '', 'typed by hand']]);
  assert.equal(total('2024-07-02', '2024-07-02'), 1, 'a date typed as text and a one-letter status are understood');

  const one = rt.callFromClient('generateAttendanceReport', '2024-06-01', '2024-06-30', ['stu002']);
  assert.deepEqual(one.report.map(s => s.studentId), ['STU002']);
  assert.deepEqual(one.report[0].details.map(d => d.dateText), ['Mon 3 Jun 2024', 'Tue 4 Jun 2024', 'Wed 5 Jun 2024', 'Thu 6 Jun 2024', 'Fri 7 Jun 2024']);
  assert.equal(one.dateRange.text, '1 Jun 2024 - 30 Jun 2024');
  assert.match(errorOf(() => rt.callFromClient('generateAttendanceReport', '2024-06-30', '2024-06-01')), /end date is before the start date/);
  assert.match(errorOf(() => rt.callFromClient('generateAttendanceReport', '2020-01-01', '2024-01-01')), /at most two years/);
  assert.match(errorOf(() => rt.callFromClient('generateAttendanceReport', 'yesterday', '2024-06-01')), /valid start and end date/);
});

test('patterns flag consecutive absences, low attendance, lateness and Monday/Friday absences', () => {
  const rt = newRuntime();
  const today = rt.callFromClient('getStudentRoster').today;
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const key = addDays(today, -i);
    if (weekday(key) !== 0 && weekday(key) !== 6) days.push(key);
  }
  days.forEach((key, index) => {
    const lastThree = index >= days.length - 3;
    save(rt, key, {
      STU001: 'Present',
      STU002: lastThree ? 'Absent' : 'Present',
      STU003: index % 2 ? 'Present' : 'Late',
      STU004: [1, 5].includes(weekday(key)) ? 'Absent' : 'Present',
    });
  });
  save(rt, days.filter(key => weekday(key) === 1).at(-1), { STU005: 'Absent' });
  rt.callFromClient('addStudent', { firstName: 'New', lastName: 'Student' });
  const result = rt.callFromClient('findAttendancePatterns');
  assert.equal(result.totalStudentsAnalyzed, 5, 'the new student without records is not analysed');
  assert.deepEqual(result.patterns.map(p => p.studentId).sort(), ['STU002', 'STU003', 'STU004', 'STU005']);
  const flags = id => result.patterns.find(p => p.studentId === id).flags.join(' | ');
  assert.match(flags('STU002'), /3 consecutive absences/);
  assert.match(flags('STU002'), /Low attendance rate: 8\d(\.\d)?% \(below 90%\)/);
  assert.match(flags('STU003'), /High tardiness rate: 5\d(\.\d)?% of days late/);
  assert.doesNotMatch(flags('STU003'), /Low attendance/, 'late days count as attended');
  assert.match(flags('STU004'), /Frequent Monday\/Friday absences: 100%/);
  assert.match(flags('STU004'), /Low attendance rate: \d+(\.\d)?% \(below 90%\)/);
  assert.equal(result.patterns.find(p => p.studentId === 'STU004').riskLevel, 'MEDIUM');
  assert.equal(result.patterns[0].studentId, 'STU004', 'higher risk first');
  assert.equal(result.patterns.find(p => p.studentId === 'STU002').recentTrend, 'DECLINING');
  assert.equal(flags('STU005'), 'Low attendance rate: 0% (below 90%)', 'one absent Monday is too few days for a Monday/Friday pattern');

  const sheet = rt.values('Attendance Patterns');
  assert.match(sheet[0][0], /^Attendance patterns: /);
  assert.deepEqual(sheet[3].slice(0, 8), ['Student ID', 'Student Name', 'Risk Level', 'Attendance Rate', 'Total Absences', 'Times Late', 'Recent Trend', 'Flags']);
  assert.equal(sheet.length, 4 + 4);
  assert.match(rt.state.toasts.at(-1).message, /4 of 5 students flagged/);

  rt.callFromClient('updateUserSettings', { consecutiveAbsenceLimit: 4, tardinessThreshold: 60, attendanceThreshold: 80 });
  const relaxed = rt.callFromClient('findAttendancePatterns');
  assert.deepEqual(relaxed.patterns.map(p => p.studentId), ['STU004', 'STU005'], 'thresholds come from Settings');
  assert.equal(rt.values('Attendance Patterns').length, 4 + 2, 'the patterns sheet is rebuilt, not duplicated');
  assert.equal(rt.sheetNames().filter(n => n.startsWith('Attendance Patterns')).length, 1);
});

test('the Summary tab shows real numbers and recent activity', () => {
  const rt = newRuntime();
  const today = rt.callFromClient('getStudentRoster').today;
  save(rt, addDays(today, -2), { STU001: 'Present', STU002: 'Absent', STU003: 'Late', STU004: 'Present' });
  save(rt, today, { STU001: 'Present', STU002: 'Present', STU003: 'Present', STU004: 'Excused' });
  save(rt, '2020-01-06', { STU001: 'Absent' });
  const summary = rt.callFromClient('getAttendanceSummary');
  assert.equal(summary.totalStudents, 5);
  assert.equal(summary.daysTracked, 2, 'only days in the last 30 days');
  assert.equal(summary.attendanceRate, 75, '6 of 8 records attended (excused counts as an absence)');
  assert.match(summary.windowText, /^Last 30 days \(/);
  assert.deepEqual(summary.recentActivity.map(d => [d.date, d.present, d.absent, d.late, d.excused]), [
    [today, 3, 0, 0, 1], [addDays(today, -2), 2, 1, 1, 0], ['2020-01-06', 0, 1, 0, 0],
  ]);
});

test('export writes a per-student summary and an attendance register, growing the sheet as needed', () => {
  const rt = newRuntime();
  rt.callFromClient('getStudentRoster');
  rt.callFromClient('updateUserSettings', { schoolName: 'Hill School', teacherName: 'Ms Rivera' });
  let key = '2024-01-01';
  const schoolDays = [];
  while (schoolDays.length < 45) {
    if (weekday(key) !== 0 && weekday(key) !== 6) schoolDays.push(key);
    key = addDays(key, 1);
  }
  schoolDays.forEach((day, i) => save(rt, day, { STU001: 'Present', STU002: i === 0 ? 'Late' : 'Absent' }));
  const result = rt.callFromClient('exportAttendanceReport', schoolDays[0], schoolDays.at(-1), []);
  assert.match(result.message, /Exported 5 students and 45 school days/);

  const sheet = rt.values('Attendance Report');
  assert.equal(sheet[0][0], 'Attendance report - Hill School - Ms Rivera');
  const header = sheet.findIndex(r => r[0] === 'Student ID');
  assert.deepEqual(sheet[header + 1].slice(0, 9), ['STU001', 'Alice Johnson (Example)', '10th', 45, 45, 0, 0, 0, 1]);
  assert.deepEqual(sheet[header + 2].slice(3, 9), [45, 0, 1, 44, 0, 1 / 45]);
  assert.deepEqual(sheet[header + 6].slice(1, 9), ['Total', '', 90, 45, 1, 44, 0, 46 / 90]);
  const register = sheet.findIndex((r, i) => i > header && r[0] === 'Student ID');
  assert.equal(sheet[register].filter(Boolean).length, 2 + 45, 'one column per school day');
  assert.deepEqual(sheet[register].slice(0, 3), ['Student ID', 'Student', 'Mon 1 Jan']);
  assert.deepEqual(sheet[register + 2].slice(2, 5), ['L', 'A', 'A']);
  assert.ok(rt.eval("SpreadsheetApp.getActive().getSheetByName('Attendance Report').getMaxColumns()") >= 47);

  rt.callFromClient('exportAttendanceReport', '2024-01-01', '2024-01-01', ['STU001']);
  assert.match(rt.values('Attendance Report')[1][0], /^Mon 1 Jan 2024\. Generated/, 'the next export replaces the sheet');
});

test('the attendance log keeps growing past the first 1,000 rows', () => {
  const rt = newRuntime();
  rt.callFromClient('getStudentRoster');
  const all = Object.fromEntries(IDS.map(id => [id, 'Present']));
  let key = '2023-01-02';
  for (let i = 0; i < 210; i++, key = addDays(key, 1)) save(rt, key, all);
  assert.equal(rt.values('_AttendFlow_Log').length, 1 + 210 * 5);
  assert.equal(rt.callFromClient('generateAttendanceReport', '2023-01-02', key).summary.totalRecords, 1050);
});

test('settings are validated, stored for the spreadsheet, and old unused keys are dropped', () => {
  const rt = newRuntime();
  assert.deepEqual(rt.callFromClient('getUserSettings'), { schoolName: '', teacherName: '', defaultGrade: '', attendanceThreshold: 90, consecutiveAbsenceLimit: 3, tardinessThreshold: 20, patternWindowDays: 30, excludeExcusedFromRate: false });
  rt.state.properties.document.set('attendflow_user_settings', JSON.stringify({ schoolName: 'Hill', emailNotifications: true, autoGenerateReports: true, reportFrequency: 'weekly', attendanceThreshold: 'abc' }));
  const legacy = rt.callFromClient('getUserSettings');
  assert.equal(legacy.schoolName, 'Hill');
  assert.equal(legacy.attendanceThreshold, 90, 'an invalid stored value falls back to the default');
  assert.equal('emailNotifications' in legacy, false);

  assert.match(errorOf(() => rt.callFromClient('updateUserSettings', { attendanceThreshold: 150 })), /attendance threshold must be a number from 1 to 100/);
  assert.match(errorOf(() => rt.callFromClient('updateUserSettings', { consecutiveAbsenceLimit: 2.5 })), /whole number from 1 to 60/);
  assert.match(errorOf(() => rt.callFromClient('updateUserSettings', { patternWindowDays: 3 })), /from 7 to 366/);
  assert.equal(rt.callFromClient('updateUserSettings', { consecutiveAbsenceLimit: 1 }).settings.consecutiveAbsenceLimit, 1, 'a limit of 1 (flag any absence) is allowed, as in the owner\'s Settings dialog');
  rt.callFromClient('updateUserSettings', { consecutiveAbsenceLimit: 3 });
  const saved = rt.callFromClient('updateUserSettings', { defaultGrade: '5th', attendanceThreshold: 92.5, excludeExcusedFromRate: true });
  assert.equal(saved.message, 'Settings saved.');
  const stored = JSON.parse(rt.state.properties.document.get('attendflow_user_settings'));
  assert.deepEqual(Object.keys(stored).sort(), ['attendanceThreshold', 'consecutiveAbsenceLimit', 'defaultGrade', 'excludeExcusedFromRate', 'patternWindowDays', 'schoolName', 'tardinessThreshold', 'teacherName']);
  assert.equal(rt.callFromClient('getStudentRoster').defaultGrade, '5th', 'the add-student form gets the default grade');
});

test('every function the sidebar and dialogs call returns data google.script.run can deliver', () => {
  const rt = newRuntime();
  rt.callFromClient('getStudentRoster');
  sampleWeek(rt);
  const calls = [
    ['getStudentRoster'], ['getAttendanceForDate', '2024-06-03'], ['generateAttendanceReport', '2024-06-01', '2024-06-30', []],
    ['getReportOptions'], ['getAttendanceSummary'], ['findAttendancePatterns'], ['getUserSettings'],
    ['exportAttendanceReport', '2024-06-01', '2024-06-30', []],
  ];
  for (const [fn, ...args] of calls) assert.notEqual(rt.callFromClient(fn, ...args), null, fn);
  assert.deepEqual(rt.state.clientProblems, []);
  const options = rt.callFromClient('getReportOptions');
  assert.equal(options.presets.all.start, '2024-06-03', '"All records" starts at the first saved day');
  assert.deepEqual(Object.keys(options.presets), ['last7', 'thisMonth', 'last30', 'all']);
});

test('the Find Attendance Patterns menu item explains the result or that there is nothing to analyse, and shows the sheet', () => {
  const rt = newRuntime();
  assert.ok(rt.menuItems().some(item => item.functionName === 'findAttendancePatternsFromMenu'));
  rt.call('findAttendancePatternsFromMenu');
  assert.match(rt.state.alerts.at(-1).prompt, /No attendance was recorded in the last 30 days, so there is nothing to analyze\./);

  const today = rt.callFromClient('getStudentRoster').today;
  save(rt, today, { STU001: 'Present', STU002: 'Absent', STU003: 'Present' });
  rt.call('findAttendancePatternsFromMenu');
  const text = rt.state.alerts.at(-1).prompt;
  assert.match(text, /Analyzed 3 student\(s\)/);
  assert.match(text, /1 student\(s\) flagged/);
  assert.match(text, /"Attendance Patterns" sheet/);

  const result = rt.callFromClient('findAttendancePatterns');
  assert.equal(result.daysTracked, 1);
  assert.equal(result.attendanceRate, 66.7);
  assert.equal(result.totalStudentsAnalyzed, 3);
});

test('the manifest asks for the narrowest scopes and a UTC time zone', () => {
  const manifest = JSON.parse(readFileSync(new URL('../src/appsscript.json', import.meta.url), 'utf8'));
  assert.equal(manifest.timeZone, 'Etc/UTC');
  assert.deepEqual([...manifest.oauthScopes].sort(), [
    'https://www.googleapis.com/auth/script.container.ui',
    'https://www.googleapis.com/auth/spreadsheets.currentonly',
    'https://www.googleapis.com/auth/userinfo.email',
  ]);
});

test('report sheets: a sheet of the same name that AttendFlow did not write is never cleared', () => {
  const rt = newRuntime({ spreadsheet: { name: 'Class 10B', sheets: { Sheet1: [['Notes']], 'Attendance Patterns': [['My own notes'], ['keep me']] } } });
  assert.match(errorOf(() => rt.callFromClient('findAttendancePatterns')), /not written by AttendFlow, so it was left alone/);
  assert.deepEqual(rt.values('Attendance Patterns'), [['My own notes'], ['keep me']]);
});
