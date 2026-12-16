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

function cell(value, header = false) {
  return new TableCell({
    children: [new Paragraph({ text: String(value ?? '-'), bold: header })],
    shading: header ? { fill: 'E8EFE9' } : undefined,
    verticalAlign: 'center',
  });
}

export async function downloadStudentsDocx(students, departmentLabel) {
  const exportDate = new Intl.DateTimeFormat('en', { dateStyle: 'long' }).format(new Date());
  const rows = [
    new TableRow({
      tableHeader: true,
      children: [
        'No.', 'First Name', 'Last Name', 'Phone Number', 'Department', 'Region', 'Zone', 'Woreda', 'Registration Date', 'Status',
      ].map((label) => cell(label, true)),
    }),
    ...students.map((student, index) => new TableRow({
      children: [
        index + 1,
        student.firstName,
        student.lastName,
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

  saveBlob(await Packer.toBlob(documentFile), 'mekdela-student-registration.docx');
}

export function downloadStudentReport(students, departmentLabel) {
  const countsFor = (getName) => {
    const counts = new Map();
    for (const student of students) {
      const name = getName(student);
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts.entries()].sort(([first], [second]) => first.localeCompare(second));
  };
  const registeredTotal = students.filter((student) => {
    const status = String(student.registrationStatus || '').toLowerCase().replaceAll('_', ' ');
    return status.trim() === 'active' || (/\bregistered\b/.test(status) && !/\bnot registered\b|\bunregistered\b/.test(status));
  }).length;
  const exportDate = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: 'short' }).format(new Date());

  const lines = [
    'Mekdela Amba Campus Gubae',
    'መቅደላ አምባ ግቢ ጉባኤ',
    'Student Registration Report',
    `Export date: ${exportDate}`,
    `Department filter: ${departmentLabel || 'All Departments'}`,
    `Total students: ${students.length}`,
    `Total registered students: ${registeredTotal}`,
    '',
    'Department summary',
    ...countsFor(departmentName).map(([name, count]) => `${name}: ${count}`),
    '',
    'Region summary',
    ...countsFor((student) => locationName(student, 'region')).map(([name, count]) => `${name}: ${count}`),
    '',
    'Student registration information',
    'No. | First Name | Last Name | Phone Number | Department | Region | Zone | Woreda | Registration Date | Status',
    ...students.map((student, index) => [
      index + 1,
      student.firstName,
      student.lastName,
      student.phoneNumber,
      departmentName(student),
      locationName(student, 'region'),
      locationName(student, 'zone'),
      locationName(student, 'woreda'),
      registrationDate(student.registrationDate),
      student.registrationStatus || 'Pending',
    ].map((value) => String(value ?? '-').replaceAll('|', '/')).join(' | ')),
    '',
  ];

  saveBlob(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }), 'mekdela-student-report.txt');
}