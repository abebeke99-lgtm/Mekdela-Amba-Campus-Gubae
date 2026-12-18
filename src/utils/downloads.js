import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  PageNumber,
  PageOrientation,
  Packer,
  Paragraph,
  Run,
  Table,
  TableCell,
  TextRun,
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
  return student.department?.name || student.departmentName || 'N/A';
}

function locationName(student, key) {
  return student[key]?.name || student[`${key}Name`] || 'N/A';
}

function studentFullName(student) {
  return [student.firstName, student.middleName, student.lastName]
    .filter(Boolean)
    .join(' ')
    .trim() || 'N/A';
}

function studentExportValues(student, index) {
  return [
    index + 1,
    studentFullName(student),
    student.firstName || 'N/A',
    student.middleName || 'N/A',
    student.lastName || 'N/A',
    student.email || 'N/A',
    student.phoneNumber || 'N/A',
    genderLabel(student.gender) === 'Not provided' ? 'N/A' : genderLabel(student.gender),
    departmentName(student),
    student.yearLevel || 'N/A',
    locationName(student, 'region'),
    locationName(student, 'zone'),
    locationName(student, 'woreda'),
  ];
}

const STUDENT_EXPORT_HEADERS = [
  'No.', 'Full Name', 'First Name', 'Middle Name', 'Last Name', 'Email', 'Mobile Number', 'Gender',
  'Department', 'Year Level', 'Region', 'Zone', 'Woreda',
];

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
    children: [new Paragraph({
      children: [new TextRun({
        text: String(value ?? 'N/A'),
        bold: header,
        color: header ? 'FFFFFF' : '1E293B',
        size: 14,
      })],
      spacing: { before: 0, after: 0 },
    })],
    shading: header ? { fill: '17365D' } : undefined,
    verticalAlign: 'center',
  });
}

export async function createStudentsWordBlob(students, departmentLabel) {
  const printDate = new Intl.DateTimeFormat('en', { dateStyle: 'long' }).format(new Date());
  const wordColumnWidths = [420, 1600, 1150, 1150, 1150, 1750, 1300, 700, 1400, 1000, 1050, 1050, 1050];
  const contentWidth = 16838 - (360 * 2);
  const widthScale = contentWidth / wordColumnWidths.reduce((total, width) => total + width, 0);
  const rows = [
    new TableRow({
      tableHeader: true,
      children: STUDENT_EXPORT_HEADERS.map((label) => cell(label, true)),
    }),
    ...students.map((student, index) => new TableRow({
      children: studentExportValues(student, index).map((value) => cell(value)),
    })),
  ];

  const documentFile = new Document({
    sections: [{
      properties: {
        page: {
          size: { width: 16838, height: 11906, orientation: PageOrientation.LANDSCAPE },
          margin: { top: 420, right: 360, bottom: 600, left: 360, header: 180, footer: 240 },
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
          text: 'Student Information',
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
        }),
        new Paragraph({
          text: `${departmentLabel || 'All Departments'} · Print date: ${printDate}`,
          alignment: AlignmentType.CENTER,
          spacing: { after: 180 },
        }),
        new Table({
          rows,
          width: { size: 100, type: WidthType.PERCENTAGE },
          columnWidths: wordColumnWidths.map((width) => Math.round(width * widthScale)),
        }),
      ],
    }],
  });

  return Packer.toBlob(documentFile);
}

export async function exportStudentsToWord(students, departmentLabel) {
  saveBlob(await createStudentsWordBlob(students, departmentLabel), 'mekdela-student-information.docx');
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
  return studentExportValues(student, index);
}

function createStudentWorkbookSheets(students, departmentLabel) {
  const exportDate = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: 'short' }).format(new Date());
  const studentHeaders = STUDENT_EXPORT_HEADERS;
  const studentRows = [
    ['Student Information'],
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
      widths: [8, 24, 18, 18, 18, 30, 19, 12, 24, 18, 20, 20, 20],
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

function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function createStudentsCsv(students) {
  const rows = [
    STUDENT_EXPORT_HEADERS,
    ...students.map(studentExportValues),
  ];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

export function createStudentsPrintableHtml(students, departmentLabel) {
  const printDate = new Intl.DateTimeFormat('en', { dateStyle: 'long' }).format(new Date());
  const columnWidths = [3, 10, 6, 6, 6, 12, 9, 5, 9, 7, 6, 6, 6];
  const totalColumnWidth = columnWidths.reduce((total, width) => total + width, 0);
  const headerCells = STUDENT_EXPORT_HEADERS.map((label) => `<th scope="col">${xmlEscape(label)}</th>`).join('');
  const rows = students.map((student, index) => (
    `<tr>${studentExportValues(student, index).map((value) => (
      `<td title="${xmlEscape(value)}"><span>${xmlEscape(value)}</span></td>`
    )).join('')}</tr>`
  )).join('');
  const colgroup = columnWidths.map((width) => `<col style="width:${(width / totalColumnWidth) * 100}%">`).join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Student Information</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:18px;color:#1e293b;font:8pt Arial,sans-serif}
h1{margin:0;color:#17365d;font-size:18pt}body>header{margin-bottom:14px;padding-bottom:8px;border-bottom:2px solid #2563eb}
body>header p{margin:5px 0 0;color:#475569;font-size:8pt}.student-table{width:100%;table-layout:fixed;border-collapse:collapse}
thead{display:table-header-group}th{padding:6px 4px;border:1px solid #17365d;color:#fff;background:#17365d;font-size:7pt;text-align:left;white-space:nowrap}
td{height:25px;padding:4px;border:1px solid #cbd5e1;text-align:left;vertical-align:middle;white-space:nowrap}
td span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}tbody tr:nth-child(even){background:#f1f5f9}
@page{size:landscape;margin:10mm 8mm 14mm;@bottom-right{content:"Page " counter(page) " of " counter(pages);font:7pt Arial,sans-serif;color:#475569}}
@media print{body{padding:0}tr{break-inside:avoid}}
</style></head><body><header><h1>Student Information</h1><p>${xmlEscape(departmentLabel || 'All Departments')} · ${students.length} students · Print date: ${xmlEscape(printDate)}</p></header>
<table class="student-table"><colgroup>${colgroup}</colgroup><thead><tr>${headerCells}</tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

export function printStudentsToPdf(students, departmentLabel) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('Allow pop-ups to print or save this report as PDF.');
  printWindow.document.open();
  printWindow.document.write(createStudentsPrintableHtml(students, departmentLabel));
  printWindow.document.close();
  window.setTimeout(() => {
    printWindow.focus();
    printWindow.print();
  }, 300);
}

export function createStudentsSvg(students, departmentLabel) {
  const widths = [55, 170, 120, 120, 120, 210, 135, 85, 180, 120, 125, 125, 125];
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
  const header = STUDENT_EXPORT_HEADERS.map((label, index) => {
    const columnWidth = widths[index];
    const cell = `<rect x="${x}" y="${tableY}" width="${columnWidth}" height="${headerHeight}" fill="#17365d" stroke="#fff"/>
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
  <text x="${tableX}" y="${titleY}" fill="#17365d" font-family="Arial, sans-serif" font-size="22" font-weight="700">Student Information</text>
  <text x="${tableX}" y="66" fill="#475569" font-family="Arial, sans-serif" font-size="12">${xmlEscape(subtitle)}</text>
  <g font-family="Arial, sans-serif">${header}${body}</g>
</svg>`;
}

function truncateSvgText(value, width) {
  const characters = Array.from(String(value));
  const limit = Math.max(4, Math.floor((width - 12) / 5.8));
  return characters.length > limit ? `${characters.slice(0, limit - 1).join('')}…` : String(value);
}

export function exportStudentsToExcel(students, departmentLabel) {
  const archive = createStudentsExcelArchive(students, departmentLabel);
  saveBlob(new Blob([archive], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }), 'mekdela-student-information.xlsx');
}

export function exportStudentsToCsv(students) {
  saveBlob(new Blob([createStudentsCsv(students)], { type: 'text/csv;charset=utf-8' }), 'mekdela-student-information.csv');
}

export function exportStudentsToSvg(students, departmentLabel) {
  saveBlob(new Blob([createStudentsSvg(students, departmentLabel)], {
    type: 'image/svg+xml;charset=utf-8',
  }), 'mekdela-student-information.svg');
}