import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import {
  createStudentsExcelArchive,
  createStudentsSvg,
  createStudentsWordBlob,
} from '../src/utils/downloads.js';

const students = [
  {
    firstName: 'Aster',
    lastName: 'Bekele & Co',
    gender: 'F',
    phoneNumber: '0912345678',
    yearLevel: '1st Year',
    departmentName: 'Engineering',
    regionName: 'Amhara',
    zoneName: 'North Shoa',
    woredaName: 'Menz',
    registrationDate: '2026-01-03T10:00:00.000Z',
    registrationStatus: 'Registered',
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

test('Word export creates a DOCX containing the report table and student values', async () => {
  const blob = await createStudentsWordBlob(students, 'Engineering');
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const document = strFromU8(files['word/document.xml']);

  assert.ok(files['word/document.xml']);
  assert.match(document, /Student Registration Report/);
  assert.match(document, /First Name/);
  assert.match(document, /0912345678/);
  assert.match(document, /Aster/);
});

test('Excel export creates formatted, filterable report and data sheets', () => {
  const files = unzipSync(createStudentsExcelArchive(students, 'Engineering & Design'));
  const workbook = strFromU8(files['xl/workbook.xml']);
  const studentSheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  const summarySheet = strFromU8(files['xl/worksheets/sheet2.xml']);
  const styles = strFromU8(files['xl/styles.xml']);

  assert.match(workbook, /name="Student List"/);
  assert.match(workbook, /name="Summary"/);
  assert.match(studentSheet, /<autoFilter ref="A6:K8"\/>/);
  assert.match(studentSheet, /First Name/);
  assert.match(studentSheet, /0912345678/);
  assert.match(studentSheet, /Bekele &amp; Co/);
  assert.match(studentSheet, /Engineering &amp; Design/);
  assert.match(summarySheet, /By department/);
  assert.match(summarySheet, /Registered students/);
  assert.match(styles, /<fills count="4">/);
  assert.match(styles, /<borders count="2">/);
});

test('SVG export creates an accessible student-level chart with escaped labels', () => {
  const svg = createStudentsSvg(students, 'Engineering & Design');

  assert.match(svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<title id="chart-title">Students by Year Level<\/title>/);
  assert.match(svg, /Engineering &amp; Design/);
  assert.match(svg, />1st Year</);
  assert.match(svg, />2nd Year</);
  assert.match(svg, /<desc id="chart-description">/);
});
