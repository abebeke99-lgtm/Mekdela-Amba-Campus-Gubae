import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  PageNumber,
  PageOrientation,
  Packer,
  Paragraph,
  Run,
  Table,
  TableCell,
  TableLayoutType,
  TextRun,
  TableRow,
  VerticalAlignTable,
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

function studentExportValues(student, index) {
  const valueOrDash = (value) => value == null || value === '' ? '-' : value;
  return [
    index + 1,
    valueOrDash(student.firstName),
    valueOrDash(student.middleName),
    valueOrDash(student.lastName),
    valueOrDash(student.spiritualName),
    valueOrDash(student.birthYear),
    valueOrDash(student.email),
    valueOrDash(student.phoneNumber),
    genderLabel(student.gender) === 'Not provided' ? '-' : genderLabel(student.gender),
    departmentName(student),
    valueOrDash(student.yearLevel),
    locationName(student, 'region'),
    locationName(student, 'zone'),
    locationName(student, 'woreda'),
  ];
}

function studentExcelExportValues(student, index) {
  const values = studentExportValues(student, index);
  return [
    ...values.slice(0, 10),
    student.registrationYear ?? '-',
    ...values.slice(10),
  ];
}

const STUDENT_EXPORT_HEADERS_EN = [
  'No.', 'First Name', 'Middle Name', 'Last Name',
  'Spiritual Name', 'Birth Year (E.C.)',
  'Email', 'Mobile Number', 'Gender',
  'Department', 'Year Level', 'Region', 'Zone', 'Woreda',
];

function studentExportHeaders(language = 'en') {
  if (language !== 'am') return [...STUDENT_EXPORT_HEADERS_EN];
  return [
    'ቁ.', 'ስም', 'የአባት ስም', 'የአያት ስም',
    'መንፈሳዊ ስም', 'የትውልድ ዓመት (ዓ.ም)',
    'ኢሜይል', 'ሞባይል ቁጥር', 'ጾታ',
    'Department', 'Year Level', 'Region', 'Zone', 'Woreda',
  ];
}

function studentExcelExportHeaders(language = 'en') {
  const headers = studentExportHeaders(language);
  const yearHeader = language === 'am' ? 'ዓመት (ዓ.ም)' : 'Year (E.C.)';
  return [
    ...headers.slice(0, 10),
    yearHeader,
    ...headers.slice(10),
  ];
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

function wordCell(value, header = false, rowIndex = 0) {
  const border = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '7A8798',
  };
  return new TableCell({
    borders: { top: border, bottom: border, left: border, right: border },
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({
        text: String(value ?? 'N/A'),
        bold: header,
        color: header ? 'FFFFFF' : '1E293B',
        font: 'Arial',
        size: header ? 18 : 16,
      })],
      spacing: { before: 0, after: 0 },
    })],
    margins: { top: 70, bottom: 70, left: 55, right: 55 },
    shading: header ? { fill: '17365D' } : rowIndex % 2 ? { fill: 'EEF3F8' } : { fill: 'FFFFFF' },
    verticalAlign: VerticalAlignTable.CENTER,
  });
}

const WORD_HEADERS = [
  'No.',
  'First Name',
  'Middle Name',
  'Last Name',
  'Spiritual Name',
  'Birth Year (E.C.)',
  'Email',
  'Mobile Number',
  'Gender',
  'Department',
  'Year Level',
  'Region',
  'Zone',
  'Woreda',
];

function wordExportValues(student, index) {
  const dash = (value) => value == null || value === '' ? '-' : value;
  return [
    index + 1,
    dash(student.firstName),
    dash(student.middleName),
    dash(student.lastName),
    dash(student.spiritualName),
    dash(student.birthYear),
    dash(student.email),
    dash(student.phoneNumber),
    dash(genderLabel(student.gender) === 'Not provided' ? null : genderLabel(student.gender)),
    dash(departmentName(student) === 'N/A' ? null : departmentName(student)),
    dash(student.yearLevel),
    dash(locationName(student, 'region') === 'N/A' ? null : locationName(student, 'region')),
    dash(locationName(student, 'zone') === 'N/A' ? null : locationName(student, 'zone')),
    dash(locationName(student, 'woreda') === 'N/A' ? null : locationName(student, 'woreda')),
  ];
}

export async function createStudentsWordBlob(students, departmentLabel, language = 'en', filters = {}) {
  const printDate = new Intl.DateTimeFormat('en', { dateStyle: 'long' }).format(new Date());
  const wordHeaders = language === 'am'
    ? ['No.', 'ስም', 'የአባት ስም', 'የአያት ስም', 'መንፈሳዊ ስም', 'የትውልድ ዓመት (ዓ.ም)', 'ኢሜይል', 'ሞባይል ቁጥር', 'ጾታ', 'Department', 'Year Level', 'Region', 'Zone', 'Woreda']
    : WORD_HEADERS;
  const wordColumnWidths = [450, 1150, 1150, 1150, 1250, 850, 1900, 1050, 700, 1350, 950, 950, 950, 950];
  const contentWidth = 16838 - (576 + 576);
  const widthScale = contentWidth / wordColumnWidths.reduce((total, width) => total + width, 0);
  const rows = [
    new TableRow({
      tableHeader: true,
      children: wordHeaders.map((label) => wordCell(label, true)),
    }),
    ...students.map((student, index) => new TableRow({
      children: wordExportValues(student, index).map((value) => wordCell(value, false, index)),
    })),
  ];
  const filterLines = [
    departmentLabel ? `Selected Department: ${departmentLabel}` : null,
    filters.yearLevel ? `Selected Year Level: ${filters.yearLevel}` : null,
    filters.gender ? `Selected Gender: ${genderLabel(filters.gender)}` : null,
  ].filter(Boolean);

  const documentFile = new Document({
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE },
          margin: { top: 576, right: 576, bottom: 576, left: 576, header: 180, footer: 240 },
        },
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [
              new TextRun({ text: 'Page ', size: 14 }),
              new Run({ children: [PageNumber.CURRENT] }),
              new TextRun({ text: ' of ', size: 14 }),
              new Run({ children: [PageNumber.TOTAL_PAGES] }),
            ],
          })],
        }),
      },
      children: [
        new Paragraph({
          children: [new TextRun({ text: 'MEKDELA AMBA CAMPUS GUBAE', bold: true, font: 'Arial', size: 28 })],
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
        }),
        new Paragraph({
          children: [new TextRun({ text: 'STUDENT INFORMATION REPORT', bold: true, font: 'Arial', size: 24 })],
          alignment: AlignmentType.CENTER,
          spacing: { after: 180 },
        }),
        new Paragraph({
          children: [new TextRun({ text: `Export Date: ${printDate}`, font: 'Arial', size: 18 })],
          spacing: { after: 60 },
        }),
        new Paragraph({
          children: [new TextRun({ text: `Total Number of Students: ${students.length}`, font: 'Arial', size: 18 })],
          spacing: { after: 60 },
        }),
        ...filterLines.map((line) => new Paragraph({
          children: [new TextRun({ text: line, font: 'Arial', size: 18 })],
          spacing: { after: 60 },
        })),
        new Table({
          rows,
          width: { size: 100, type: WidthType.PERCENTAGE },
          layout: TableLayoutType.FIXED,
          columnWidths: wordColumnWidths.map((width) => Math.round(width * widthScale)),
        }),
      ],
    }],
  });

  return Packer.toBlob(documentFile);
}

function reportDateStamp() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function exportStudentsToWord(students, departmentLabel, language = 'en', filters = {}) {
  saveBlob(await createStudentsWordBlob(students, departmentLabel, language, filters), `Mekdela_Student_Information_${reportDateStamp()}.docx`);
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

function worksheetXml({ rows, widths, headerRow, freezeRow, mergeTitleRow = false }) {
  const lastColumn = columnName(widths.length - 1);
  const lastRow = Math.max(rows.length, 1);
  const rowXml = rows.map((cells, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const style = rowNumber === headerRow ? 1 : rowNumber === 1 ? 3 : 2;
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
  const pane = freezeRow
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${freezeRow - 1}" topLeftCell="A${freezeRow}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${freezeRow}" sqref="A${freezeRow}"/></sheetView></sheetViews>`
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('');
  const merge = mergeTitleRow
    ? `<mergeCells count="1"><mergeCell ref="A1:${lastColumn}1"/></mergeCells>`
    : '';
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

function createStudentWorkbookSheets(students, departmentLabel, language = 'en') {
  const studentHeaders = studentExcelExportHeaders(language);
  const studentRows = [
    ['Student Information'],
    studentHeaders,
    ...students.map((student, index) => studentExcelExportValues(student, index)),
  ];
  const registeredTotal = students.filter(isRegistered).length;
  const summaryRows = [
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
      widths: [8, 18, 18, 18, 24, 16, 30, 16, 12, 24, 16, 18, 18, 18, 18],
      headerRow: 2,
      freezeRow: 3,
      mergeTitleRow: true,
    }),
    worksheetXml({
      rows: summaryRows,
      widths: [24, 36, 14],
      headerRow: 1,
      freezeRow: 2,
    }),
  ];
}

export function createStudentsExcelArchive(students, departmentLabel, language = 'en') {
  const [studentsSheet, summarySheet] = createStudentWorkbookSheets(students, departmentLabel, language);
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
    <sheet name="Student Information" sheetId="1" r:id="rId1"/>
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

function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function createStudentsCsv(students, language = 'en') {
  const rows = [
    studentExportHeaders(language),
    ...students.map(studentExportValues),
  ];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

export function createStudentsPrintableHtml(students, departmentLabel, language = 'en', filters = {}) {
  const printDate = new Intl.DateTimeFormat('en', { dateStyle: 'long' }).format(new Date());
  const filterMetadata = [
    departmentLabel ? `Selected Department: ${departmentLabel}` : null,
    filters.yearLevel ? `Selected Year Level: ${filters.yearLevel}` : null,
    filters.gender ? `Selected Gender: ${genderLabel(filters.gender)}` : null,
  ].filter(Boolean).map((line) => `<p>${xmlEscape(line)}</p>`).join('');
  const columnWidths = [3, 7, 7, 7, 9, 7, 16, 8, 5, 10, 8, 8, 8, 8];
  const totalColumnWidth = columnWidths.reduce((total, width) => total + width, 0);
  const headerCells = studentExportHeaders(language).map((label) => `<th scope="col">${xmlEscape(label)}</th>`).join('');
  const rows = students.map((student, index) => (
    `<tr>${studentExportValues(student, index).map((value) => (
      `<td title="${xmlEscape(value)}"><span>${xmlEscape(value)}</span></td>`
    )).join('')}</tr>`
  )).join('');
  const colgroup = columnWidths.map((width) => `<col style="width:${(width / totalColumnWidth) * 100}%">`).join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Student Information</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:18px;color:#1e293b;font:8pt Arial,sans-serif}
h1{margin:0;color:#3260A6;font-size:18pt}body>header{margin-bottom:14px;padding-bottom:8px;border-bottom:2px solid #3260A6}
body>header p{margin:5px 0 0;color:#475569;font-size:8pt}.student-table{width:100%;table-layout:fixed;border-collapse:collapse}
thead{display:table-header-group}th{padding:6px 4px;border:1px solid #3260A6;color:#fff;background:#3260A6;font-size:7pt;text-align:left;white-space:nowrap}
td{height:25px;padding:4px;border:1px solid #cbd5e1;text-align:left;vertical-align:middle;white-space:nowrap}
td span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}tbody tr:nth-child(even){background:#f1f5f9}
@page{size:landscape;margin:10mm 8mm 14mm;@bottom-right{content:"Page " counter(page) " of " counter(pages);font:7pt Arial,sans-serif;color:#475569}}
@media print{body{padding:0}tr{break-inside:avoid}}
</style></head><body><header><h1>MEKDELA AMBA CAMPUS GUBAE</h1><h2>STUDENT INFORMATION REPORT</h2><p>Export Date: ${xmlEscape(printDate)} · Total Number of Students: ${students.length}</p>${filterMetadata}</header>
<table class="student-table"><colgroup>${colgroup}</colgroup><thead><tr>${headerCells}</tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

export function printStudentsToPdf(students, departmentLabel, language = 'en', filters = {}) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('Allow pop-ups to print or save this report as PDF.');
  printWindow.document.open();
  printWindow.document.write(createStudentsPrintableHtml(students, departmentLabel, language, filters));
  printWindow.document.close();
  window.setTimeout(() => {
    printWindow.focus();
    printWindow.print();
  }, 300);
}

export function createStudentsSvg(students, departmentLabel, language = 'en') {
  const widths = [55, 120, 120, 120, 150, 95, 230, 130, 85, 160, 120, 120, 120, 120];
  const width = widths.reduce((total, columnWidth) => total + columnWidth, 0) + 60;
  const tableX = 30;
  const titleY = 38;
  const tableY = 92;
  const headerHeight = 38;
  const rowHeight = 32;
  const height = tableY + headerHeight + (students.length * rowHeight) + 28;
  const printDate = new Intl.DateTimeFormat('en', { dateStyle: 'long' }).format(new Date());
  const subtitle = `${departmentLabel || 'All Departments'} · ${students.length} students · Print date: ${printDate}`;
  let x = tableX;
  const header = studentExportHeaders(language).map((label, index) => {
    const columnWidth = widths[index];
    const cell = `<rect x="${x}" y="${tableY}" width="${columnWidth}" height="${headerHeight}" fill="#3260A6" stroke="#fff"/>
      <text x="${x + 6}" y="${tableY + 24}" fill="#fff" font-size="10" font-weight="700">${xmlEscape(label)}</text>`;
    x += columnWidth;
    return cell;
  }).join('');
  const body = students.map((student, rowIndex) => {
    const y = tableY + headerHeight + rowIndex * rowHeight;
    let cellX = tableX;
    return studentExportValues(student, rowIndex).map((value, columnIndex) => {
      const columnWidth = widths[columnIndex];
      const shown = truncateSvgText(value, columnWidth);
      const cell = `<rect x="${cellX}" y="${y}" width="${columnWidth}" height="${rowHeight}" fill="${rowIndex % 2 ? '#f1f5f9' : '#fff'}" stroke="#cbd5e1"/>
        <text x="${cellX + 6}" y="${y + 21}" fill="#1e293b" font-size="10">${xmlEscape(shown)}<title>${xmlEscape(value)}</title></text>`;
      cellX += columnWidth;
      return cell;
    }).join('');
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="student-report-title student-report-description">
  <title id="student-report-title">Student Information</title>
  <desc id="student-report-description">${xmlEscape(subtitle)}</desc>
  <rect width="100%" height="100%" fill="#fff"/>
  <text x="${tableX}" y="${titleY}" fill="#3260A6" font-family="Arial, sans-serif" font-size="22" font-weight="700">Student Information</text>
  <text x="${tableX}" y="66" fill="#475569" font-family="Arial, sans-serif" font-size="12">${xmlEscape(subtitle)}</text>
  <g font-family="Arial, sans-serif">${header}${body}</g>
</svg>`;
}

function truncateSvgText(value, width) {
  const characters = Array.from(String(value));
  const limit = Math.max(4, Math.floor((width - 12) / 5.8));
  return characters.length > limit ? `${characters.slice(0, limit - 1).join('')}…` : String(value);
}

export function studentExcelFilename(filters = {}) {
  return `students-${filters.year || 'all-years'}.xlsx`;
}

export function exportStudentsToExcel(students, departmentLabel, language = 'en', filters = {}) {
  const archive = createStudentsExcelArchive(students, departmentLabel, language);
  saveBlob(new Blob([archive], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }), studentExcelFilename(filters));
}

export function exportStudentsToCsv(students, _departmentLabel, language = 'en') {
  saveBlob(new Blob([createStudentsCsv(students, language)], { type: 'text/csv;charset=utf-8' }), `Mekdela_Student_Information_${reportDateStamp()}.csv`);
}

export function exportStudentsToSvg(students, departmentLabel, language = 'en') {
  saveBlob(new Blob([createStudentsSvg(students, departmentLabel, language)], {
    type: 'image/svg+xml;charset=utf-8',
  }), `Mekdela_Student_Information_${reportDateStamp()}.svg`);
}