/**
 * AttendFlow - Student Attendance Tracking for Google Sheets
 * Author: Isreal Oyarinde
 * 
 * A Google Sheets add-on designed for educators to efficiently track
 * student attendance with automated logging and comprehensive reporting.
 */

// Global constants
const ATTENDFLOW_VERSION = '1.0.0';
const ATTENDANCE_LOG_SHEET = '_AttendFlow_Log';
const STUDENT_ROSTER_SHEET = 'Student Roster';
const ATTENDANCE_STATUSES = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LATE: 'Late',
  EXCUSED: 'Excused'
};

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
function openAttendanceTracker() {
  try {
    const html = HtmlService.createHtmlOutputFromFile('Sidebar')
      .setTitle('AttendFlow - Attendance Tracker')
      .setWidth(400);
    SpreadsheetApp.getUi().showSidebar(html);
  } catch (error) {
    console.error('Error opening attendance tracker:', error);
    SpreadsheetApp.getUi().alert('Error opening attendance tracker. Please try again.');
  }
}

/**
 * Gets all students from the roster sheet
 */
function getStudentRoster() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    let rosterSheet = spreadsheet.getSheetByName(STUDENT_ROSTER_SHEET);
    
    // Create roster sheet if it doesn't exist
    if (!rosterSheet) {
      rosterSheet = createStudentRosterSheet();
    }
    
    const dataRange = rosterSheet.getDataRange();
    if (dataRange.getNumRows() <= 1) {
      // Only header row exists
      return {
        success: true,
        students: [],
        totalStudents: 0
      };
    }
    
    const values = dataRange.getValues();
    const headers = values[0];
    const studentData = values.slice(1);
    
    const students = studentData.map((row, index) => ({
      id: index + 1,
      studentId: row[0] || '',
      firstName: row[1] || '',
      lastName: row[2] || '',
      fullName: `${row[1] || ''} ${row[2] || ''}`.trim(),
      grade: row[3] || '',
      email: row[4] || '',
      parentEmail: row[5] || '',
      phone: row[6] || '',
      emergencyContact: row[7] || '',
      notes: row[8] || '',
      isActive: row[9] !== false && row[9] !== 'FALSE'
    }));
    
    return {
      success: true,
      students: students.filter(student => student.isActive),
      totalStudents: students.length
    };
    
  } catch (error) {
    console.error('Error getting student roster:', error);
    return {
      success: false,
      error: error.message,
      students: [],
      totalStudents: 0
    };
  }
}

/**
 * Creates the student roster sheet with proper headers
 */
function createStudentRosterSheet() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const rosterSheet = spreadsheet.insertSheet(STUDENT_ROSTER_SHEET);
    
    // Set up headers
    const headers = [
      'Student ID', 'First Name', 'Last Name', 'Grade', 'Email',
      'Parent Email', 'Phone', 'Emergency Contact', 'Notes', 'Active'
    ];
    
    const headerRange = rosterSheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#4285f4');
    headerRange.setFontColor('white');
    
    // Add sample data
    const sampleData = [
      ['STU001', 'Alice', 'Johnson', '10th', 'alice.johnson@school.edu', 'parent1@email.com', '555-0101', '555-0102', '', true],
      ['STU002', 'Bob', 'Smith', '10th', 'bob.smith@school.edu', 'parent2@email.com', '555-0103', '555-0104', '', true],
      ['STU003', 'Carol', 'Davis', '10th', 'carol.davis@school.edu', 'parent3@email.com', '555-0105', '555-0106', '', true],
      ['STU004', 'David', 'Wilson', '10th', 'david.wilson@school.edu', 'parent4@email.com', '555-0107', '555-0108', '', true],
      ['STU005', 'Emma', 'Brown', '10th', 'emma.brown@school.edu', 'parent5@email.com', '555-0109', '555-0110', '', true]
    ];
    
    const dataRange = rosterSheet.getRange(2, 1, sampleData.length, headers.length);
    dataRange.setValues(sampleData);
    
    // Auto-resize columns
    rosterSheet.autoResizeColumns(1, headers.length);
    
    // Freeze header row
    rosterSheet.setFrozenRows(1);
    
    return rosterSheet;
    
  } catch (error) {
    console.error('Error creating student roster sheet:', error);
    throw new Error('Failed to create student roster sheet');
  }
}

/**
 * Adds a new student to the roster
 */
function addStudent(studentData) {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    let rosterSheet = spreadsheet.getSheetByName(STUDENT_ROSTER_SHEET);
    
    if (!rosterSheet) {
      rosterSheet = createStudentRosterSheet();
    }
    
    // Validate required fields
    if (!studentData.firstName || !studentData.lastName) {
      throw new Error('First name and last name are required');
    }
    
    // Generate student ID if not provided
    if (!studentData.studentId) {
      const lastRow = rosterSheet.getLastRow();
      studentData.studentId = `STU${String(lastRow).padStart(3, '0')}`;
    }
    
    const newRow = [
      studentData.studentId,
      studentData.firstName,
      studentData.lastName,
      studentData.grade || '',
      studentData.email || '',
      studentData.parentEmail || '',
      studentData.phone || '',
      studentData.emergencyContact || '',
      studentData.notes || '',
      true
    ];
    
    rosterSheet.appendRow(sanitizeRowValues_(newRow));
    
    return {
      success: true,
      studentId: studentData.studentId,
      fullName: `${studentData.firstName} ${studentData.lastName}`
    };
    
  } catch (error) {
    console.error('Error adding student:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Marks attendance for students
 */
function markAttendance(attendanceData) {
  try {
    const { date, studentAttendance } = attendanceData;
    
    if (!date || !studentAttendance || studentAttendance.length === 0) {
      throw new Error('Date and student attendance data are required');
    }
    
    // Get or create attendance log sheet
    const logSheet = getOrCreateAttendanceLogSheet();
    
    // Process each student's attendance
    const logEntries = [];
    const timestamp = new Date();
    
    studentAttendance.forEach(entry => {
      if (entry.status && entry.status !== 'Not Marked') {
        logEntries.push([
          timestamp,
          date,
          entry.studentId,
          entry.fullName,
          entry.status,
          entry.notes || '',
          Session.getActiveUser().getEmail()
        ]);
      }
    });
    
    if (logEntries.length > 0) {
      // Add entries to log sheet
      const startRow = logSheet.getLastRow() + 1;
      const range = logSheet.getRange(startRow, 1, logEntries.length, 7);
      range.setValues(logEntries);
      
      // Update daily attendance sheet
      updateDailyAttendanceSheet(date, studentAttendance);
    }
    
    return {
      success: true,
      entriesLogged: logEntries.length,
      date: date
    };
    
  } catch (error) {
    console.error('Error marking attendance:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Gets or creates the attendance log sheet
 */
function getOrCreateAttendanceLogSheet() {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    let logSheet = spreadsheet.getSheetByName(ATTENDANCE_LOG_SHEET);
    
    if (!logSheet) {
      logSheet = spreadsheet.insertSheet(ATTENDANCE_LOG_SHEET);
      
      // Set up headers
      const headers = [
        'Timestamp', 'Date', 'Student ID', 'Student Name', 
        'Status', 'Notes', 'Recorded By'
      ];
      
      const headerRange = logSheet.getRange(1, 1, 1, headers.length);
      headerRange.setValues([headers]);
      headerRange.setFontWeight('bold');
      headerRange.setBackground('#4285f4');
      headerRange.setFontColor('white');
      
      // Hide the sheet from normal view
      logSheet.hideSheet();
      
      // Freeze header row
      logSheet.setFrozenRows(1);
      
      // Auto-resize columns
      logSheet.autoResizeColumns(1, headers.length);
    }
    
    return logSheet;
  } catch (error) {
    console.error('Error getting or creating attendance log sheet:', error);
    return null;
  }
}

/**
 * Updates or creates daily attendance sheet
 */
function updateDailyAttendanceSheet(date, studentAttendance) {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheetName = `Attendance_${date.replace(/-/g, '_')}`;
    
    let dailySheet = spreadsheet.getSheetByName(sheetName);
    
    if (!dailySheet) {
      dailySheet = spreadsheet.insertSheet(sheetName);
      
      // Set up headers
      const headers = ['Student ID', 'Student Name', 'Status', 'Notes'];
      const headerRange = dailySheet.getRange(1, 1, 1, headers.length);
      headerRange.setValues([headers]);
      headerRange.setFontWeight('bold');
      headerRange.setBackground('#4285f4');
      headerRange.setFontColor('white');
      
      // Freeze header row
      dailySheet.setFrozenRows(1);
    }
    
    // Clear existing data (except headers)
    if (dailySheet.getLastRow() > 1) {
      dailySheet.getRange(2, 1, dailySheet.getLastRow() - 1, 4).clearContent();
    }
    
    // Add attendance data
    const attendanceRows = studentAttendance
      .filter(entry => entry.status && entry.status !== 'Not Marked')
      .map(entry => [
        entry.studentId,
        entry.fullName,
        entry.status,
        entry.notes || ''
      ]);
    
    if (attendanceRows.length > 0) {
      const dataRange = dailySheet.getRange(2, 1, attendanceRows.length, 4);
      dataRange.setValues(attendanceRows);
      
      // Apply conditional formatting
      applyAttendanceFormatting(dailySheet, attendanceRows.length + 1);
    }
    
    // Auto-resize columns
    dailySheet.autoResizeColumns(1, 4);
    
  } catch (error) {
    console.error('Error updating daily attendance sheet:', error);
  }
}

/**
 * Applies conditional formatting to attendance sheet
 */
function applyAttendanceFormatting(sheet, numRows) {
  try {
    const statusRange = sheet.getRange(2, 3, numRows - 1, 1);
    
    // Present - Green
    const presentRule = SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(ATTENDANCE_STATUSES.PRESENT)
      .setBackground('#d9ead3')
      .setFontColor('#34a853')
      .setRanges([statusRange])
      .build();
    
    // Absent - Red
    const absentRule = SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(ATTENDANCE_STATUSES.ABSENT)
      .setBackground('#f4cccc')
      .setFontColor('#ea4335')
      .setRanges([statusRange])
      .build();
    
    // Late - Yellow
    const lateRule = SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(ATTENDANCE_STATUSES.LATE)
      .setBackground('#fff2cc')
      .setFontColor('#fbbc04')
      .setRanges([statusRange])
      .build();
    
    // Excused - Blue
    const excusedRule = SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(ATTENDANCE_STATUSES.EXCUSED)
      .setBackground('#cfe2f3')
      .setFontColor('#4285f4')
      .setRanges([statusRange])
      .build();
    
    const rules = sheet.getConditionalFormatRules();
    rules.push(presentRule, absentRule, lateRule, excusedRule);
    sheet.setConditionalFormatRules(rules);
    
  } catch (error) {
    console.warn('Error applying attendance formatting:', error);
  }
}

/**
 * Gets attendance data for a specific date
 */
function getAttendanceForDate(date) {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheetName = `Attendance_${date.replace(/-/g, '_')}`;
    const dailySheet = spreadsheet.getSheetByName(sheetName);
    
    if (!dailySheet || dailySheet.getLastRow() <= 1) {
      return {
        success: true,
        attendance: [],
        date: date
      };
    }
    
    const dataRange = dailySheet.getRange(2, 1, dailySheet.getLastRow() - 1, 4);
    const values = dataRange.getValues();
    
    const attendance = values.map(row => ({
      studentId: row[0],
      studentName: row[1],
      status: row[2],
      notes: row[3]
    }));
    
    return {
      success: true,
      attendance: attendance,
      date: date
    };
    
  } catch (error) {
    console.error('Error getting attendance for date:', error);
    return {
      success: false,
      error: error.message,
      attendance: []
    };
  }
}

/**
 * Generates attendance report for a date range
 */
function generateAttendanceReport(startDate, endDate, studentIds = null) {
  try {
    const logSheet = getOrCreateAttendanceLogSheet();
    
    if (!logSheet || logSheet.getLastRow() <= 1) {
      return {
        success: true,
        report: [],
        summary: {
          totalStudents: 0,
          totalDays: 0,
          totalPresent: 0,
          totalAbsent: 0,
          totalLate: 0,
          totalExcused: 0
        }
      };
    }
    
    const dataRange = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 7);
    const values = dataRange.getValues();
    
    // Filter by date range and students
    const filteredData = values.filter(row => {
      const entryDate = new Date(row[1]).toISOString().split('T')[0];
      const inDateRange = entryDate >= startDate && entryDate <= endDate;
      const includeStudent = !studentIds || studentIds.includes(row[2]);
      return inDateRange && includeStudent;
    });
    
    // Group by student
    const studentReports = {};
    filteredData.forEach(row => {
      const studentId = row[2];
      const studentName = row[3];
      const status = row[4];
      const date = new Date(row[1]).toISOString().split('T')[0];
      
      if (!studentReports[studentId]) {
        studentReports[studentId] = {
          studentId: studentId,
          studentName: studentName,
          totalDays: 0,
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
          attendanceRate: 0,
          details: []
        };
      }
      
      studentReports[studentId].totalDays++;
      studentReports[studentId].details.push({
        date: date,
        status: status,
        notes: row[5]
      });
      
      switch (status) {
        case ATTENDANCE_STATUSES.PRESENT:
          studentReports[studentId].present++;
          break;
        case ATTENDANCE_STATUSES.ABSENT:
          studentReports[studentId].absent++;
          break;
        case ATTENDANCE_STATUSES.LATE:
          studentReports[studentId].late++;
          break;
        case ATTENDANCE_STATUSES.EXCUSED:
          studentReports[studentId].excused++;
          break;
      }
    });
    
    // Calculate attendance rates
    Object.values(studentReports).forEach(report => {
      const presentDays = report.present + report.late; // Late counts as present
      report.attendanceRate = report.totalDays > 0 ? 
        Math.round((presentDays / report.totalDays) * 100) : 0;
    });
    
    // Calculate summary statistics
    const reportArray = Object.values(studentReports);
    const summary = {
      totalStudents: reportArray.length,
      totalDays: reportArray.reduce((sum, r) => sum + r.totalDays, 0),
      totalPresent: reportArray.reduce((sum, r) => sum + r.present, 0),
      totalAbsent: reportArray.reduce((sum, r) => sum + r.absent, 0),
      totalLate: reportArray.reduce((sum, r) => sum + r.late, 0),
      totalExcused: reportArray.reduce((sum, r) => sum + r.excused, 0)
    };
    
    return {
      success: true,
      report: reportArray,
      summary: summary,
      dateRange: { startDate, endDate }
    };
    
  } catch (error) {
    console.error('Error generating attendance report:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Finds attendance patterns and flags at-risk students
 */
function findAttendancePatterns() {
  try {
    // Get attendance data for the last 30 days
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(endDate.getDate() - 30);
    
    const reportResult = generateAttendanceReport(
      startDate.toISOString().split('T')[0],
      endDate.toISOString().split('T')[0]
    );
    
    if (!reportResult.success) {
      throw new Error(reportResult.error);
    }
    
    const patterns = [];
    
    reportResult.report.forEach(studentReport => {
      const flags = [];
      
      // Check attendance rate
      if (studentReport.attendanceRate < 90) {
        flags.push(`Low attendance rate: ${studentReport.attendanceRate}%`);
      }
      
      // Check for consecutive absences
      const consecutiveAbsences = findConsecutiveAbsences(studentReport.details);
      if (consecutiveAbsences.maxConsecutive >= 3) {
        flags.push(`${consecutiveAbsences.maxConsecutive} consecutive absences`);
      }
      
      // Check for chronic tardiness
      const lateRate = studentReport.totalDays > 0 ? 
        (studentReport.late / studentReport.totalDays) * 100 : 0;
      if (lateRate > 20) {
        flags.push(`High tardiness rate: ${Math.round(lateRate)}%`);
      }
      
      // Check for irregular patterns (frequent Monday/Friday absences)
      const dayPatterns = analyzeDayPatterns(studentReport.details);
      if (dayPatterns.mondayFridayRate > 40) {
        flags.push(`Frequent Monday/Friday absences: ${dayPatterns.mondayFridayRate}%`);
      }
      
      if (flags.length > 0) {
        patterns.push({
          studentId: studentReport.studentId,
          studentName: studentReport.studentName,
          riskLevel: flags.length >= 3 ? 'HIGH' : flags.length >= 2 ? 'MEDIUM' : 'LOW',
          flags: flags,
          attendanceRate: studentReport.attendanceRate,
          totalAbsences: studentReport.absent,
          recentTrend: calculateRecentTrend(studentReport.details)
        });
      }
    });
    
    // Sort by risk level and attendance rate
    patterns.sort((a, b) => {
      const riskOrder = { HIGH: 3, MEDIUM: 2, LOW: 1 };
      if (riskOrder[a.riskLevel] !== riskOrder[b.riskLevel]) {
        return riskOrder[b.riskLevel] - riskOrder[a.riskLevel];
      }
      return a.attendanceRate - b.attendanceRate;
    });
    
    // Window statistics, computed from the same report the flags came from.
    const rateTotal = reportResult.report.reduce((sum, r) => sum + (r.attendanceRate || 0), 0);
    const averageAttendanceRate = reportResult.report.length ?
      Math.round(rateTotal / reportResult.report.length) : 0;

    const trackedDates = {};
    reportResult.report.forEach(r => {
      (r.details || []).forEach(d => { trackedDates[d.date] = true; });
    });

    return {
      success: true,
      patterns: patterns,
      totalStudentsAnalyzed: reportResult.report.length,
      studentsAtRisk: patterns.length,
      averageAttendanceRate: averageAttendanceRate,
      daysTracked: Object.keys(trackedDates).length,
      analysisDate: new Date().toISOString()
    };

  } catch (error) {
    console.error('Error finding attendance patterns:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Runs the pattern analysis, writes the results to a report sheet and returns
 * a serializable summary. This is what the sidebar calls — findAttendancePatterns
 * on its own only computes data and displays nothing.
 */
function analyzeAttendancePatterns() {
  const analysis = findAttendancePatterns();
  if (!analysis.success) {
    return analysis;
  }

  const sheetResult = createAttendancePatternsSheet(analysis.patterns);
  if (!sheetResult.success) {
    return {
      success: false,
      error: 'Patterns were analyzed but the report sheet could not be created: ' + sheetResult.error
    };
  }

  try {
    SpreadsheetApp.getActiveSpreadsheet().setActiveSheet(sheetResult.sheet);
  } catch (error) {
    console.error('Could not activate patterns sheet:', error);
  }

  // Note: sheetResult.sheet is a Sheet object and is deliberately not returned —
  // it cannot cross google.script.run.
  return {
    success: true,
    sheetName: sheetResult.sheetName,
    patterns: analysis.patterns,
    totalStudentsAnalyzed: analysis.totalStudentsAnalyzed,
    studentsAtRisk: analysis.studentsAtRisk,
    averageAttendanceRate: analysis.averageAttendanceRate,
    daysTracked: analysis.daysTracked,
    analysisDate: analysis.analysisDate
  };
}

/**
 * Menu entry point for "Find Attendance Patterns" — produces a visible result.
 */
function findAttendancePatternsFromMenu() {
  const ui = SpreadsheetApp.getUi();
  const result = analyzeAttendancePatterns();

  if (!result.success) {
    ui.alert('Attendance Patterns', 'Could not analyze attendance patterns: ' + result.error, ui.ButtonSet.OK);
    return;
  }

  if (result.totalStudentsAnalyzed === 0) {
    ui.alert('Attendance Patterns',
      'No attendance was recorded in the last 30 days, so there is nothing to analyze.',
      ui.ButtonSet.OK);
    return;
  }

  ui.alert('Attendance Patterns',
    `Analyzed ${result.totalStudentsAnalyzed} student(s) over the last 30 days.\n` +
    `${result.studentsAtRisk} student(s) flagged.\n\n` +
    `Results written to the "${result.sheetName}" sheet.`,
    ui.ButtonSet.OK);
}

/**
 * Finds consecutive absences in attendance details
 */
function findConsecutiveAbsences(details) {
  let maxConsecutive = 0;
  let currentConsecutive = 0;
  
  // Sort by date
  const sortedDetails = details.sort((a, b) => new Date(a.date) - new Date(b.date));
  
  sortedDetails.forEach(detail => {
    if (detail.status === ATTENDANCE_STATUSES.ABSENT) {
      currentConsecutive++;
      maxConsecutive = Math.max(maxConsecutive, currentConsecutive);
    } else {
      currentConsecutive = 0;
    }
  });
  
  return { maxConsecutive };
}

/**
 * Analyzes day-of-week absence patterns
 */
function analyzeDayPatterns(details) {
  const dayAbsences = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const dayTotals = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  
  details.forEach(detail => {
    const dayOfWeek = new Date(detail.date).getDay();
    dayTotals[dayOfWeek]++;
    if (detail.status === ATTENDANCE_STATUSES.ABSENT) {
      dayAbsences[dayOfWeek]++;
    }
  });
  
  // Calculate Monday/Friday absence rate
  const mondayAbsences = dayAbsences[1] || 0;
  const fridayAbsences = dayAbsences[5] || 0;
  const mondayTotal = dayTotals[1] || 0;
  const fridayTotal = dayTotals[5] || 0;
  
  const mondayFridayAbsences = mondayAbsences + fridayAbsences;
  const mondayFridayTotal = mondayTotal + fridayTotal;
  
  const mondayFridayRate = mondayFridayTotal > 0 ? 
    Math.round((mondayFridayAbsences / mondayFridayTotal) * 100) : 0;
  
  return { mondayFridayRate };
}

/**
 * Calculates recent attendance trend
 */
function calculateRecentTrend(details) {
  if (details.length < 5) return 'INSUFFICIENT_DATA';
  
  const sortedDetails = details.sort((a, b) => new Date(a.date) - new Date(b.date));
  const recentDetails = sortedDetails.slice(-5);
  
  const recentAbsences = recentDetails.filter(d => d.status === ATTENDANCE_STATUSES.ABSENT).length;
  
  if (recentAbsences >= 3) return 'DECLINING';
  if (recentAbsences <= 1) return 'IMPROVING';
  return 'STABLE';
}

/**
 * Creates an attendance patterns report sheet
 */
function createAttendancePatternsSheet(patterns) {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheetName = `Attendance Patterns ${new Date().toLocaleDateString()}`;
    
    // Delete existing sheet if it exists
    try {
      const existingSheet = spreadsheet.getSheetByName(sheetName);
      if (existingSheet) {
        spreadsheet.deleteSheet(existingSheet);
      }
    } catch (e) {
      // Sheet doesn't exist, continue
    }
    
    const patternsSheet = spreadsheet.insertSheet(sheetName);
    
    // Set up headers
    const headers = [
      'Student ID', 'Student Name', 'Risk Level', 'Attendance Rate', 
      'Total Absences', 'Recent Trend', 'Flags'
    ];
    
    const headerRange = patternsSheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#4285f4');
    headerRange.setFontColor('white');
    
    // Add data
    if (patterns.length > 0) {
      const data = patterns.map(pattern => [
        pattern.studentId,
        pattern.studentName,
        pattern.riskLevel,
        pattern.attendanceRate + '%',
        pattern.totalAbsences,
        pattern.recentTrend,
        pattern.flags.join('; ')
      ]);
      
      const dataRange = patternsSheet.getRange(2, 1, data.length, headers.length);
      dataRange.setValues(data);
      
      // Apply conditional formatting for risk levels
      const riskRange = patternsSheet.getRange(2, 3, data.length, 1);
      
      const highRiskRule = SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('HIGH')
        .setBackground('#ffebee')
        .setFontColor('#c62828')
        .setRanges([riskRange])
        .build();
      
      const mediumRiskRule = SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('MEDIUM')
        .setBackground('#fff3e0')
        .setFontColor('#ef6c00')
        .setRanges([riskRange])
        .build();
      
      const lowRiskRule = SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('LOW')
        .setBackground('#fffde7')
        .setFontColor('#f57f17')
        .setRanges([riskRange])
        .build();
      
      patternsSheet.setConditionalFormatRules([highRiskRule, mediumRiskRule, lowRiskRule]);
    }
    
    // Auto-resize columns
    patternsSheet.autoResizeColumns(1, headers.length);
    
    // Freeze header row
    patternsSheet.setFrozenRows(1);
    
    return {
      success: true,
      sheet: patternsSheet,
      sheetName: sheetName
    };
    
  } catch (error) {
    console.error('Error creating attendance patterns sheet:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Gets user settings for AttendFlow
 */
function getUserSettings() {
  try {
    const properties = PropertiesService.getDocumentProperties();
    const settingsStr = properties.getProperty('attendflow_user_settings');
    
    if (!settingsStr) {
      // Return default settings
      const defaultSettings = {
        schoolName: '',
        teacherName: '',
        defaultGrade: '',
        attendanceThreshold: 90,
        consecutiveAbsenceLimit: 3,
        emailNotifications: true,
        autoGenerateReports: false,
        reportFrequency: 'weekly'
      };
      
      // Save default settings
      properties.setProperty('attendflow_user_settings', JSON.stringify(defaultSettings));
      return defaultSettings;
    }
    
    return JSON.parse(settingsStr);
  } catch (error) {
    console.error('Error getting user settings:', error);
    return {
      schoolName: '',
      teacherName: '',
      defaultGrade: '',
      attendanceThreshold: 90,
      consecutiveAbsenceLimit: 3,
      emailNotifications: true,
      autoGenerateReports: false,
      reportFrequency: 'weekly'
    };
  }
}

/**
 * Updates user settings
 */
function updateUserSettings(newSettings) {
  try {
    const properties = PropertiesService.getDocumentProperties();
    const currentSettings = getUserSettings();
    
    // Merge settings
    const updatedSettings = { ...currentSettings, ...newSettings };
    
    properties.setProperty('attendflow_user_settings', JSON.stringify(updatedSettings));
    
    return { success: true, settings: updatedSettings };
  } catch (error) {
    console.error('Error updating user settings:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Menu functions
 */
function openTodayAttendance() {
  const today = new Date().toISOString().split('T')[0];
  SpreadsheetApp.getUi().alert(
    'Today\'s Attendance',
    `Use the Attendance Tracker sidebar to mark attendance for ${today}. The interface allows you to quickly mark all students present, absent, late, or excused.`,
    SpreadsheetApp.getUi().ButtonSet.OK
  );
  openAttendanceTracker();
}

function openRosterManager() {
  SpreadsheetApp.getUi().alert(
    'Student Roster Manager',
    'Student roster management is available in the Attendance Tracker sidebar. You can view, add, and edit student information there.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
  openAttendanceTracker();
}

function openReportsDialog() {
  try {
    const html = HtmlService.createHtmlOutputFromFile('Reports')
      .setTitle('Attendance Reports')
      .setWidth(700)
      .setHeight(600);
    SpreadsheetApp.getUi().showModalDialog(html, 'Generate Attendance Reports');
  } catch (error) {
    console.error('Error opening reports dialog:', error);
    SpreadsheetApp.getUi().alert('Error opening reports dialog. Please try again.');
  }
}

function exportAttendanceReports() {
  SpreadsheetApp.getUi().alert(
    'Export Reports',
    'Report exporting is available through the Attendance Reports dialog. You can export individual student reports or class summaries.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
  openReportsDialog();
}

function openSettings() {
  try {
    const html = HtmlService.createHtmlOutputFromFile('Settings')
      .setTitle('AttendFlow Settings')
      .setWidth(600)
      .setHeight(500);
    SpreadsheetApp.getUi().showModalDialog(html, 'AttendFlow Settings');
  } catch (error) {
    console.error('Error opening settings:', error);
    SpreadsheetApp.getUi().alert('Error opening settings. Please try again.');
  }
}

function showAbout() {
  const ui = SpreadsheetApp.getUi();
  ui.alert(
    'About AttendFlow',
    `AttendFlow v${ATTENDFLOW_VERSION}\n\n` +
    'Student Attendance Tracking for Google Sheets\n' +
    'Created by Isreal Oyarinde\n\n' +
    'Features:\n' +
    '• Easy daily attendance marking interface\n' +
    '• Automated attendance logging and tracking\n' +
    '• Comprehensive attendance reports and analytics\n' +
    '• Attendance pattern analysis and early warnings\n' +
    '• Student roster management\n' +
    '• Export capabilities for record keeping',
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
 * Gets version information
 */
function getVersion() {
  return {
    version: ATTENDFLOW_VERSION,
    name: 'AttendFlow',
    author: 'Isreal Oyarinde'
  };
}
/**
 * Neutralises spreadsheet formula injection on the way into a cell.
 *
 * A cell whose value starts with = + - or @ is a formula, not text. Anything
 * that reached this add-on from outside — something typed into a form, pasted
 * from a spreadsheet, imported from a file — would otherwise be written as a
 * LIVE formula: =IMPORTXML(...) can post a neighbouring cell to another site,
 * and =HYPERLINK(...) puts a link in the sheet that its owner never wrote.
 *
 * A leading apostrophe tells Sheets to store the value as literal text. The
 * apostrophe is a formatting marker, not part of the value, so what the user
 * typed is what they read back.
 */
function sanitizeCellValue_(value) {
  if (typeof value !== 'string') {
    return value;
  }
  // A plain number, signed or not, cannot be a formula. Left alone so "-2"
  // stays a number rather than becoming text.
  if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(value.trim())) {
    return value;
  }
  // The formula parser ignores leading whitespace, so look past it.
  if (/^\s*[=+\-@]/.test(value)) {
    return "'" + value;
  }
  return value;
}

/**
 * sanitizeCellValue_ across one row.
 */
function sanitizeRowValues_(row) {
  return (row || []).map(sanitizeCellValue_);
}


/**
 * Runs once, the moment the add-on is installed.
 *
 * Without this the menu only appears the next time the file is opened, so a
 * new user installs the add-on, looks at an unchanged spreadsheet, and
 * reasonably concludes it is broken. onOpen builds the same menu, so this
 * simply runs it now.
 */
function onInstall(e) {
  onOpen(e);
}
