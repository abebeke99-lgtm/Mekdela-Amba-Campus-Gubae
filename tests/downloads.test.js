import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import {
  createStudentsExcelArchive,
  createStudentsCsv,
  createStudentsPrintableHtml,
  createStudentsSvg,
  createStudentsWordBlob,
  studentExcelFilename,
} from '../src/utils/downloads.js';

const students = [
  {
    firstName: 'Aster',
    middleName: 'Mekonnen',
    lastName: 'Bekele & Co',
    studentId: 'student-1',
    email: 'aster@example.test',
    gender: 'F',
    phoneNumber: '0912345678',
    yearLevel: '1st Year',
    registrationYear: 2019,
    departmentName: 'Engineering',
    regionName: 'Amhara',
    zoneName: 'North Shoa',
    woredaName: 'Menz',
    registrationDate: '2026-01-03T10:00:00.000Z',
    registrationStatus: 'Registered',
    isActive: true,
    username: 'aster',
    createdAt: '2026-01-03T10:00:00.000Z',
    updatedAt: '2026-01-04T10:00:00.000Z',
    passwordHash: 'must-not-export',
  },
  {
    firstName: 'Dawit',
    lastName: 'Tesfaye',
    gender: 'M',
    phoneNumber: '0712345678',
    yearLevel: '2nd Year',
    departmentName: 'Engineering',
    regionName: 'Amhara',
    zoneName: 'North Shoa',
    woredaName: 'Menz',
    registrationDate: '2026-02-04T10:00:00.000Z',
    registrationStatus: 'Pending',
  },
];

const studentHeaders = [
  'No.', 'First Name', 'Middle Name', 'Last Name',
  'Spiritual Name', 'Birth Year (E.C.)',
  'Email', 'Mobile Number', 'Gender',
  'Department', 'Year Level', 'Region', 'Zone', 'Woreda',
];

function assertHeadersInOrder(content) {
  let position = -1;
  for (const header of studentHeaders) {
    position = content.indexOf(header, position + 1);
    assert.notEqual(position, -1, `missing or out-of-order export column: ${header}`);
  }
}

function assertRegistrationDateExcluded(content) {
  assert.doesNotMatch(content, /Registration Date|Jan 3, 2026|Feb 4, 2026/);
}

test('Word export creates a DOCX containing the report table and student values', async () => {
  const blob = await createStudentsWordBlob(students, 'Engineering', 'en', { yearLevel: '1st Year', gender: 'F' });
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const document = strFromU8(files['word/document.xml']);
  const footer = strFromU8(files['word/footer1.xml']);

  assert.ok(files['word/document.xml']);
  assert.match(document, /MEKDELA AMBA CAMPUS GUBAE/);
  assert.match(document, /STUDENT INFORMATION REPORT/);
  assert.match(document, /First Name/);
  assert.match(document, /Middle Name/);
  assert.match(document, /Last Name/);
  assert.match(document, /aster@example\.test/);
  assert.match(document, /0912345678/);
  assert.match(document, /Aster/);
  assert.match(document, /w:orient="landscape"/);
  assert.match(document, /Export Date:/);
  assert.match(document, /Total Number of Students: 2/);
  assert.match(document, /Selected Department: Engineering/);
  assert.match(document, /Selected Year Level: 1st Year/);
  assert.match(document, /Selected Gender: Female/);
  assert.match(footer, /Page/);
  const wordHeaders = ['No.', 'First Name', 'Middle Name', 'Last Name', 'Spiritual Name', 'Birth Year (E.C.)', 'Email', 'Mobile Number', 'Gender', 'Department', 'Year Level', 'Region', 'Zone', 'Woreda'];
  let position = -1;
  for (const header of wordHeaders) {
    position = document.indexOf(header, position + 1);
    assert.notEqual(position, -1, `missing or out-of-order Word export column: ${header}`);
  }
  assert.doesNotMatch(document, /Full Name/);
  assertRegistrationDateExcluded(document);
  assert.doesNotMatch(document, /Student ID/);
  assert.doesNotMatch(document, /must-not-export/);
});

test('Excel export creates formatted, filterable report and data sheets', () => {
  const files = unzipSync(createStudentsExcelArchive(students, 'Engineering & Design'));
  const workbook = strFromU8(files['xl/workbook.xml']);
  const studentSheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  const summarySheet = strFromU8(files['xl/worksheets/sheet2.xml']);
  const styles = strFromU8(files['xl/styles.xml']);

  assert.match(workbook, /name="Student Information"/);
  assert.match(workbook, /name="Summary"/);
  assert.match(studentSheet, /<autoFilter ref="A2:O4"\/>/);
  assert.match(studentSheet, /Student Information/);
  assert.match(studentSheet, /First Name/);
  assert.match(studentSheet, /Middle Name/);
  assert.match(studentSheet, /Last Name/);
  assert.match(studentSheet, /aster@example\.test/);
  assert.match(studentSheet, /Year Level/);
  assert.match(studentSheet, /Year \(E\.C\.\)/);
  assert.match(studentSheet, /0912345678/);
  assertHeadersInOrder(studentSheet);
  assert.doesNotMatch(studentSheet, /Department filter:|Export date:/);
  assert.match(studentSheet, /Bekele &amp; Co/);
  assert.doesNotMatch(studentSheet, /Student ID/);
  assert.match(summarySheet, /By department/);
  assert.match(summarySheet, /Registered students/);
  assert.match(styles, /<fills count="4">/);
  assert.match(styles, /<borders count="2">/);
  assert.doesNotMatch(studentSheet, /must-not-export/);
});

test('Excel filename uses the selected year and all-years fallback', () => {
  assert.equal(studentExcelFilename({ year: '2019' }), 'students-2019.xlsx');
  assert.equal(studentExcelFilename({}), 'students-all-years.xlsx');
});

test('CSV and printable report include complete student details but exclude credentials', () => {
  const csv = createStudentsCsv(students);
  const printable = createStudentsPrintableHtml(students, 'Engineering');

  assert.match(csv, /"No\.","First Name","Middle Name","Last Name","Spiritual Name","Birth Year \(E\.C\.\)","Email","Mobile Number"/);
  assert.match(csv, /"Aster","Mekonnen","Bekele & Co"/);
  assert.match(csv, /aster@example\.test/);
  assert.match(csv, /"Region","Zone","Woreda"/);
  assert.equal(csv.split('\r\n')[0], `\uFEFF${studentHeaders.map((header) => `"${header}"`).join(',')}`);
  assertHeadersInOrder(csv);
  assertRegistrationDateExcluded(csv);
  assert.doesNotMatch(csv, /Student ID/);
  assert.doesNotMatch(csv, /must-not-export/);
  assert.match(printable, /Student Information/);
  assert.match(printable, /Export Date:/);
  assert.match(printable, /size:landscape/);
  assert.match(printable, /counter\(page\)/);
  assert.match(printable, /<th scope="col">First Name<\/th>/);
  assert.match(printable, /<th scope="col">Middle Name<\/th>/);
  assert.match(printable, /<th scope="col">Last Name<\/th>/);
  assertHeadersInOrder(printable);
  assertRegistrationDateExcluded(printable);
  assert.match(printable, /aster@example\.test/);
  assert.doesNotMatch(printable, /Student ID/);
  assert.doesNotMatch(printable, /must-not-export/);
});

test('SVG export creates the accessible horizontal student table with escaped labels', () => {
  const svg = createStudentsSvg(students, 'Engineering & Design');

  assert.match(svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<title id="student-report-title">Student Information<\/title>/);
  assert.match(svg, /First Name/);
  assert.match(svg, /Middle Name/);
  assert.match(svg, /Last Name/);
  assert.match(svg, /aster@example\.test/);
  assert.match(svg, /Engineering &amp; Design/);
  assert.match(svg, /<desc id="student-report-description">/);
  assertHeadersInOrder(svg);
  assertRegistrationDateExcluded(svg);
  assert.doesNotMatch(svg, /Student ID|must-not-export/);
});

test('Amharic student name headers are used consistently across exports', async () => {
  const amharicHeaders = ['ስም', 'የአባት ስም', 'የአያት ስም'];
  const wordBlob = await createStudentsWordBlob(students, 'Engineering', 'am');
  const wordFiles = unzipSync(new Uint8Array(await wordBlob.arrayBuffer()));
  const word = strFromU8(wordFiles['word/document.xml']);
  const excelFiles = unzipSync(createStudentsExcelArchive(students, 'Engineering', 'am'));
  const excel = strFromU8(excelFiles['xl/worksheets/sheet1.xml']);
  const csv = createStudentsCsv(students, 'am');
  const printable = createStudentsPrintableHtml(students, 'Engineering', 'am');
  const svg = createStudentsSvg(students, 'Engineering', 'am');

  for (const content of [word, excel, csv, printable, svg]) {
    let position = -1;
    for (const header of amharicHeaders) {
      position = content.indexOf(header, position + 1);
      assert.notEqual(position, -1, `missing or out-of-order Amharic export column: ${header}`);
    }
  }
});
