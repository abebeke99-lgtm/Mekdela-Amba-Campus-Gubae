import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import {
  createStudentsExcelArchive,
  createStudentsCsv,
  createStudentsPrintableHtml,
  createStudentsSvg,
  createStudentsWordBlob,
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
  'No.', 'Full Name', 'First Name', 'Middle Name', 'Last Name', 'Email', 'Mobile Number', 'Gender',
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
  const blob = await createStudentsWordBlob(students, 'Engineering');
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const document = strFromU8(files['word/document.xml']);
  const footer = strFromU8(files['word/footer1.xml']);

  assert.ok(files['word/document.xml']);
  assert.match(document, /Student Information/);
  assert.match(document, /Full Name/);
  assert.match(document, /First Name/);
  assert.match(document, /Middle Name/);
  assert.match(document, /Last Name/);
  assert.match(document, /aster@example\.test/);
  assert.match(document, /0912345678/);
  assert.match(document, /Aster/);
  assert.match(document, /w:orient="landscape"/);
  assert.match(document, /Print date:/);
  assert.match(footer, /Page/);
  assertHeadersInOrder(document);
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

  assert.match(workbook, /name="Student List"/);
  assert.match(workbook, /name="Summary"/);
  assert.match(studentSheet, /<autoFilter ref="A6:M8"\/>/);
  assert.match(studentSheet, /Full Name/);
  assert.match(studentSheet, /First Name/);
  assert.match(studentSheet, /Middle Name/);
  assert.match(studentSheet, /Last Name/);
  assert.match(studentSheet, /aster@example\.test/);
  assert.match(studentSheet, /Year Level/);
  assert.match(studentSheet, /0912345678/);
  assertHeadersInOrder(studentSheet);
  assertRegistrationDateExcluded(studentSheet);
  assert.match(studentSheet, /Bekele &amp; Co/);
  assert.match(studentSheet, /Engineering &amp; Design/);
  assert.doesNotMatch(studentSheet, /Student ID/);
  assert.match(summarySheet, /By department/);
  assert.match(summarySheet, /Registered students/);
  assert.match(styles, /<fills count="4">/);
  assert.match(styles, /<borders count="2">/);
  assert.doesNotMatch(studentSheet, /must-not-export/);
});

test('CSV and printable report include complete student details but exclude credentials', () => {
  const csv = createStudentsCsv(students);
  const printable = createStudentsPrintableHtml(students, 'Engineering');

  assert.match(csv, /"No\.","Full Name","First Name","Middle Name","Last Name","Email","Mobile Number"/);
  assert.match(csv, /"Aster Mekonnen Bekele & Co"/);
  assert.match(csv, /aster@example\.test/);
  assert.match(csv, /"Region","Zone","Woreda"/);
  assert.equal(csv.split('\r\n')[0], `\uFEFF${studentHeaders.map((header) => `"${header}"`).join(',')}`);
  assertHeadersInOrder(csv);
  assertRegistrationDateExcluded(csv);
  assert.doesNotMatch(csv, /Student ID/);
  assert.doesNotMatch(csv, /must-not-export/);
  assert.match(printable, /Student Information/);
  assert.match(printable, /Print date:/);
  assert.match(printable, /size:landscape/);
  assert.match(printable, /counter\(page\)/);
  assert.match(printable, /<th scope="col">Full Name<\/th>/);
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
  assert.match(svg, /Full Name/);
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
