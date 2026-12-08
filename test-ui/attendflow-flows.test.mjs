// Browser test of AttendFlow's main flows with real data: marking and saving attendance with
// notes, reloading a date, adding a student, the Summary tab and pattern analysis, the Reports
// dialog with export, and Settings. The generic ui.test.mjs only clicks through an empty roster.
//
// Requires Playwright with Chromium: npx playwright install chromium
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';
import { loadPlaywright, bridgeScript } from '../tools/ui-harness.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const pw = loadPlaywright();
const XSS_NAME = '<img src=x onerror="window.__xss=1">';

/** Open an rt.state.ui entry in Chromium with google.script.run wired to the mock runtime. */
async function openUi(browser, rt, ui, viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', e => errors.push(`page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
  page.on('dialog', d => d.accept());
  await page.exposeBinding('__gasCall', async (_source, name, argsJson) => {
    try {
      const value = rt.callFromClient(name, ...JSON.parse(argsJson));
      for (const p of rt.state.clientProblems.splice(0)) errors.push(`unsendable: ${p.problems.join('; ')}`);
      return JSON.stringify({ ok: true, value: value === undefined ? null : value });
    } catch (e) {
      return JSON.stringify({ ok: false, error: e.message });
    }
  });
  await page.exposeBinding('__gasHost', async () => {});
  const bridge = `<script>${bridgeScript(rt.functionNames().filter(n => !n.endsWith('_')))}</script>`;
  await page.setContent(ui.html.replace(/<head[^>]*>/i, m => m + bridge), { waitUntil: 'load' });
  return { page, errors };
}

const addDays = (key, n) => new Date(Date.parse(key) + n * 86400000).toISOString().slice(0, 10);

test('mark, save and reload attendance, add a student, analyse patterns, report and export', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'Class 10B', sheets: { Sheet1: [['Notes']] } }, timeZone: 'America/Chicago', user: { email: 'teacher@school.test' } });
  rt.open('FULL');
  rt.call('openTodayAttendance');
  const browser = await pw.chromium.launch();
  try {
    const { page, errors } = await openUi(browser, rt, rt.lastUi(), { width: 300, height: 900 });
    const row = id => page.locator(`.student-item[data-student-id="${id}"]`).first();
    const alertText = () => page.textContent('#alerts');
    const today = rt.callFromClient('getStudentRoster').today;

    // The roster is created with example students and today's date (spreadsheet time zone).
    await page.waitForSelector('#studentList .student-item');
    assert.equal(await page.locator('#studentList .student-item').count(), 5);
    assert.equal(await page.inputValue('#attendanceDate'), today);
    await page.waitForFunction(() => /Nothing saved yet/.test(document.querySelector('#dateHelp').textContent));

    // Mark everyone present, then the exceptions with a note; the list does not re-render.
    await page.click('.bulk-actions >> text=All Present');
    await page.evaluate(() => { document.querySelector('#studentList').scrollTop = 120; });
    await row('STU002').locator('[data-status="Absent"]').click();
    assert.equal(await page.evaluate(() => document.querySelector('#studentList').scrollTop), 120, 'marking keeps the scroll position');
    await row('STU002').locator('.notes-input').fill('<b>flu</b>');
    await row('STU003').locator('[data-status="Late"]').click();
    assert.equal(await page.textContent('#presentCount'), '3');
    assert.equal(await page.textContent('#absentCount'), '1');
    await page.click('#saveBtn');
    await page.waitForFunction(() => /Attendance saved/.test(document.querySelector('#alerts').textContent));
    assert.match(await alertText(), /3 present, 1 late, 1 absent, 0 excused/);
    const log = rt.values('_AttendFlow_Log');
    assert.equal(log.length, 6);
    assert.deepEqual(log.find(r => r[2] === 'STU002').slice(4), ['Absent', '<b>flu</b>', 'teacher@school.test']);
    assert.ok(await page.isDisabled('#saveBtn'));

    // Another date starts empty; going back loads the saved statuses and note.
    const earlier = addDays(today, -1);
    await page.fill('#attendanceDate', earlier);
    await page.dispatchEvent('#attendanceDate', 'change');
    await page.waitForFunction(() => /Nothing saved yet/.test(document.querySelector('#dateHelp').textContent));
    assert.equal(await page.locator('.status-button.active').count(), 0);
    await row('STU001').locator('[data-status="Excused"]').click();
    await page.click('text=Today\'s Date'); // unsaved change: the confirm is accepted
    await page.waitForFunction(() => /is loaded/.test(document.querySelector('#dateHelp').textContent));
    assert.equal(await row('STU002').locator('.status-button.active').textContent(), 'A');
    assert.equal(await row('STU002').locator('.notes-input').inputValue(), '<b>flu</b>');
    assert.equal(await page.locator('#studentList b').count(), 0, 'the note is text');
    assert.equal(rt.values('_AttendFlow_Log').length, 6, 'the discarded change was not saved');

    // Add a student on the Roster tab (the name tries to inject markup).
    await page.click('.tab[data-tab="roster"]');
    assert.ok(await page.isVisible('#rosterTab'));
    await page.fill('#newFirstName', 'Mallory');
    await page.fill('#newLastName', XSS_NAME);
    await page.fill('#newParentEmail', 'not-an-email');
    await page.click('text=Add Student');
    await page.waitForFunction(() => /not a valid parent email/.test(document.querySelector('#alerts').textContent));
    await page.fill('#newParentEmail', 'mum@home.test');
    await page.click('text=Add Student');
    await page.waitForFunction(() => /added with ID STU006/.test(document.querySelector('#alerts').textContent));
    await page.waitForFunction(() => document.querySelectorAll('#rosterList .student-item').length === 6);
    assert.ok((await page.textContent('#rosterList')).includes(XSS_NAME));
    assert.equal(await page.locator('#rosterList img, #studentList img').count(), 0);

    // Summary: real numbers and pattern analysis.
    await page.click('.tab[data-tab="summary"]');
    await page.waitForFunction(() => document.querySelector('#avgAttendance').textContent !== '-');
    assert.equal(await page.textContent('#totalStudents'), '6');
    assert.equal(await page.textContent('#avgAttendance'), '80%');
    assert.equal(await page.textContent('#daysTracked'), '1');
    assert.match(await page.textContent('#recentActivity'), /3 present, 1 late, 1 absent, 0 excused/);
    await page.click('text=Find Patterns');
    await page.waitForFunction(() => /students flagged/.test(document.querySelector('#alerts').textContent));
    assert.match(await page.textContent('#atRiskList'), /Bob Smith \(Example\)/);
    assert.ok(rt.sheetNames().includes('Attendance Patterns'));
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.deepEqual(errors, []);
    await page.close();

    // Reports dialog: last 30 days, one student, export.
    rt.call('openReportsDialog');
    const reports = await openUi(browser, rt, rt.lastUi(), { width: 800, height: 640 });
    await reports.page.waitForFunction(() => !document.querySelector('#results').classList.contains('hidden'));
    assert.equal(await reports.page.inputValue('#endDate'), today);
    assert.equal(await reports.page.textContent('#cardRate'), '80%');
    assert.equal(await reports.page.locator('#reportTable tbody tr').count(), 6);
    await reports.page.selectOption('#studentSelect', 'STU002');
    await reports.page.click('#generateButton');
    await reports.page.waitForFunction(() => !document.querySelector('#details').classList.contains('hidden'));
    assert.match(await reports.page.textContent('#detailTable'), /Absent.*<b>flu<\/b>/s);
    await reports.page.click('#exportButton');
    await reports.page.waitForFunction(() => /Exported 1 student and 1 school day/.test(document.querySelector('#alerts').textContent));
    assert.equal(rt.values('Attendance Report').find(r => r[0] === 'STU002')[6], 1);
    assert.deepEqual(reports.errors, []);
    await reports.page.close();

    // Settings dialog.
    rt.call('openSettings');
    const settings = await openUi(browser, rt, rt.lastUi(), { width: 480, height: 620 });
    await settings.page.waitForSelector('#settingsForm:not(.hidden)');
    assert.equal(await settings.page.inputValue('#attendanceThreshold'), '90');
    await settings.page.fill('#schoolName', 'Hill School');
    await settings.page.fill('#patternWindowDays', '3');
    await settings.page.click('#saveButton');
    await settings.page.waitForFunction(() => /from 7 to 366/.test(document.querySelector('#alerts').textContent));
    await settings.page.fill('#patternWindowDays', '14');
    await settings.page.check('#excludeExcusedFromRate');
    await settings.page.click('#saveButton');
    await settings.page.waitForFunction(() => /Settings saved/.test(document.querySelector('#alerts').textContent));
    assert.deepEqual(rt.callFromClient('getUserSettings'), { schoolName: 'Hill School', teacherName: '', defaultGrade: '', attendanceThreshold: 90, consecutiveAbsenceLimit: 3, tardinessThreshold: 20, patternWindowDays: 14, excludeExcusedFromRate: true });
    assert.deepEqual(settings.errors, []);
  } finally {
    await browser.close();
  }
});
