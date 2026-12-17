import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  WidthType,
} from 'docx';
import { strToU8, zipSync } from 'fflate';
import { genderLabel } from './studentFields.js';

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function departmentName(student) {
  return student.department?.name || student.departmentName || '-';
}

function locationName(student, key) {
  return student[key]?.name || student[`${key}Name`] || '-';
}

function registrationDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '-'
    : new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function isRegistered(student) {
  const status = String(student.registrationStatus || '').toLowerCase().replaceAll('_', ' ');
  return status.trim() === 'active' || (/\bregistered\b/.test(status) && !/\bnot registered\b|\bunregistered\b/.test(status));
}

function countBy(students, getName) {
  const counts = new Map();
  for (const student of students) {
    const name = getName(student);
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts.entries()].sort(([first], [second]) => first.localeCompare(second));
}

function cell(value, header = false) {
  return new TableCell({
    children: [new Paragraph({ text: String(value ?? '-'), bold: header })],
    shading: header ? { fill: 'E8EFE9' } : undefined,
    verticalAlign: 'center',
  });
}

export async function createStudentsWordBlob(students, departmentLabel) {
  const exportDate = new Intl.DateTimeFormat('en', { dateStyle: 'long' }).format(new Date());
  const rows = [
    new TableRow({
      tableHeader: true,
      children: [
        'No.', 'First Name', 'Last Name', 'Gender', 'Phone Number', 'Department', 'Region', 'Zone', 'Woreda', 'Registration Date', 'Status',
      ].map((label) => cell(label, true)),
    }),
    ...students.map((student, index) => new TableRow({
      children: [
        index + 1,
        student.firstName,
        student.lastName,
        genderLabel(student.gender),
        student.phoneNumber,
        departmentName(student),
        locationName(student, 'region'),
        locationName(student, 'zone'),
        locationName(student, 'woreda'),
        registrationDate(student.registrationDate),
        student.registrationStatus || 'Pending',
      ].map((value) => cell(value)),
    })),
  ];

  const documentFile = new Document({
    sections: [{
      children: [
        new Paragraph({
          text: 'Mekdela Amba Campus Gubae',
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
        }),
        new Paragraph({
          text: 'መቅደላ አምባ ግቢ ጉባኤ',
          alignment: AlignmentType.CENTER,
        }),
        new Paragraph({
          text: `Student Registration Report${departmentLabel ? ` | ${departmentLabel}` : ''}`,
          heading: HeadingLevel.HEADING_2,
          alignment: AlignmentType.CENTER,
          spacing: { after: 300 },
        }),
        new Paragraph({
          text: `Export date: ${exportDate}`,
          alignment: AlignmentType.CENTER,
          spacing: { after: 240 },
        }),
        new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }),
        new Paragraph({
          text: `Total students: ${students.length}`,
          alignment: AlignmentType.RIGHT,
          spacing: { before: 240 },
        }),
      ],
    }],
  });

  return Packer.toBlob(documentFile);
}

export async function exportStudentsToWord(students, departmentLabel) {
  saveBlob(await createStudentsWordBlob(students, departmentLabel), 'mekdela-student-registration.docx');
}

function xmlEscape(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&apos;');
}

function columnName(index) {
  let number = index + 1;
  let name = '';
  while (number > 0) {
    const remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

function worksheetCell(value, address, style) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${address}" s="${style}" t="n"><v>${value}</v></c>`;
  }
  return `<c r="${address}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}

function worksheetXml({ rows, widths, headerRow, freezeRow }) {
  const lastColumn = columnName(widths.length - 1);
  const lastRow = Math.max(rows.length, 1);
  const rowXml = rows.map((cells, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const style = rowNumber === 1 ? 3 : rowNumber === headerRow ? 1 : 2;
    const cellsXml = cells.map((value, columnIndex) => (
      value == null || value === ''
        ? ''
        : worksheetCell(value, `${columnName(columnIndex)}${rowNumber}`, style)
    )).join('');
    const rowHeight = rowNumber === 1 ? ' ht="30" customHeight="1"' : '';
    return `<row r="${rowNumber}"${rowHeight}>${cellsXml}</row>`;
  }).join('');
  const filter = headerRow
    ? `<autoFilter ref="A${headerRow}:${lastColumn}${lastRow}"/>`
    : '';
  const merge = `<mergeCells count="1"><mergeCell ref="A1:${lastColumn}1"/></mergeCells>`;
  const pane = freezeRow
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${freezeRow - 1}" topLeftCell="A${freezeRow}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${freezeRow}" sqref="A${freezeRow}"/></sheetView></sheetViews>`
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastColumn}${lastRow}"/>
  ${pane}
  <sheetFormatPr defaultRowHeight="19"/>
  <cols>${columns}</cols>
  <sheetData>${rowXml}</sheetData>
  ${filter}
  ${merge}
  <pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
</worksheet>`;
}

function stylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><name val="Calibri"/><sz val="11"/></font>
    <font><name val="Calibri"/><b/><color rgb="FFFFFFFF"/><sz val="11"/></font>
    <font><name val="Calibri"/><b/><color rgb="FF17365D"/><sz val="18"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF2563EB"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAF2FC"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FFD7E1EC"/></left><right style="thin"><color rgb="FFD7E1EC"/></right><top style="thin"><color rgb="FFD7E1EC"/></top><bottom style="thin"><color rgb="FFD7E1EC"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

function studentCells(student, index) {
  return [
    index + 1,
    student.firstName,
    student.lastName,
    genderLabel(student.gender),
    student.phoneNumber,
    departmentName(student),
    locationName(student, 'region'),
    locationName(student, 'zone'),
    locationName(student, 'woreda'),
    registrationDate(student.registrationDate),
    student.registrationStatus || 'Pending',
  ];
}

function createStudentWorkbookSheets(students, departmentLabel) {
  const exportDate = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: 'short' }).format(new Date());
  const studentHeaders = [
    'No.', 'First Name', 'Last Name', 'Gender', 'Phone Number', 'Department',
    'Region', 'Zone', 'Woreda', 'Registration Date', 'Status',
  ];
  const studentRows = [
    ['Mekdela Amba Campus Gubae'],
    [`Department filter: ${departmentLabel || 'All Departments'}`],
    [`Export date: ${exportDate}`],
    ['Total students', students.length],
    [],
    studentHeaders,
    ...students.map(studentCells),
  ];
  const registeredTotal = students.filter(isRegistered).length;
  const summaryRows = [
    ['Student Registration Summary'],
    [`Department filter: ${departmentLabel || 'All Departments'}`],
    [`Export date: ${exportDate}`],
    [],
    ['Metric', 'Category', 'Count'],
    ['Total students', 'All students', students.length],
    ['Registered students', 'Registered', registeredTotal],
    ...countBy(students, departmentName).map(([name, count]) => ['By department', name, count]),
    ...countBy(students, (student) => locationName(student, 'region')).map(([name, count]) => ['By region', name, count]),
    ...countBy(students, (student) => genderLabel(student.gender)).map(([name, count]) => ['By gender', name, count]),
  ];

  return [
    worksheetXml({
      rows: studentRows,
      widths: [8, 18, 18, 12, 18, 24, 20, 20, 20, 24, 18],
      headerRow: 6,
      freezeRow: 6,
    }),
    worksheetXml({
      rows: summaryRows,
      widths: [24, 36, 14],
      headerRow: 5,
      freezeRow: 5,
    }),
  ];
}

export function createStudentsExcelArchive(students, departmentLabel) {
  const [studentsSheet, summarySheet] = createStudentWorkbookSheets(students, departmentLabel);
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Student List" sheetId="1" r:id="rId1"/>
    <sheet name="Summary" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    'xl/worksheets/sheet1.xml': studentsSheet,
    'xl/worksheets/sheet2.xml': summarySheet,
    'xl/styles.xml': stylesXml(),
  };
  return zipSync(Object.fromEntries(
    Object.entries(files).map(([path, contents]) => [path, strToU8(contents)]),
  ), { level: 6 });
}

export function createStudentsSvg(students, departmentLabel) {
  const yearLevels = ['Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];
  const counts = new Map(yearLevels.map((level) => [level, 0]));
  let otherCount = 0;
  for (const student of students) {
    const level = student.yearLevel || student.year_level;
    if (counts.has(level)) counts.set(level, counts.get(level) + 1);
    else otherCount += 1;
  }
  if (otherCount) counts.set('Other / unspecified', otherCount);
  const entries = [...counts.entries()];
  const width = 1000;
  const top = 118;
  const rowHeight = 46;
  const height = top + entries.length * rowHeight + 44;
  const maxCount = Math.max(1, ...entries.map(([, count]) => count));
  const bars = entries.map(([label, count], index) => {
    const y = top + index * rowHeight;
    const barWidth = count ? Math.max(4, (count / maxCount) * 520) : 0;
    return `<text x="34" y="${y + 22}" fill="#334155" font-size="16">${xmlEscape(label)}</text>
      <rect x="320" y="${y}" width="520" height="28" rx="6" fill="#e2e8f0"/>
      <rect x="320" y="${y}" width="${barWidth}" height="28" rx="6" fill="#2563eb"/>
      <text x="864" y="${y + 21}" fill="#0f172a" font-size="15" font-weight="700">${count}</text>`;
  }).join('');
  const subtitle = `Department: ${departmentLabel || 'All Departments'} · ${students.length} students`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="chart-title chart-description">
  <title id="chart-title">Students by Year Level</title>
  <desc id="chart-description">${xmlEscape(subtitle)}</desc>
  <rect width="100%" height="100%" fill="#ffffff"/>
  <text x="34" y="46" fill="#17365d" font-family="Arial, sans-serif" font-size="25" font-weight="700">Students by Year Level</text>
  <text x="34" y="78" fill="#64748b" font-family="Arial, sans-serif" font-size="15">${xmlEscape(subtitle)}</text>
  <g font-family="Arial, sans-serif">${bars}</g>
</svg>`;
}

export function exportStudentsToExcel(students, departmentLabel) {
  const archive = createStudentsExcelArchive(students, departmentLabel);
  saveBlob(new Blob([archive], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }), 'mekdela-student-registration.xlsx');
}

export function exportStudentsToSvg(students, departmentLabel) {
  saveBlob(new Blob([createStudentsSvg(students, departmentLabel)], {
    type: 'image/svg+xml;charset=utf-8',
  }), 'mekdela-student-year-levels.svg');
}