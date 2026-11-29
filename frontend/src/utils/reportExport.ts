import type { StoredAnalysisReport } from '../types/reports';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Formats a human-readable executive summary for clipboard copying.
 */
export function formatReportSummaryText(report: StoredAnalysisReport): string {
  const target = report.target_column_name
    ? `${report.target_asset_name}.${report.target_column_name}`
    : report.target_asset_name;

  const lines: string[] = [
    `DataTrace AI — Impact Analysis Report (Run #${report.run_id})`,
    `Generated: ${new Date(report.created_at).toLocaleString()}`,
    `Target Asset: ${target}`,
    `Operation: ${report.change_type}`,
    `Risk Assessment: ${report.risk_level} (${report.risk_score}/100)`,
    `Impacted Assets: ${report.total_impact_count} total (${report.direct_impact_count} direct, ${report.indirect_impact_count} indirect)`,
    '',
    `Summary: ${report.summary}`,
    '',
    'Score Breakdown:',
    `  - Base Score: +${report.score_breakdown.base_score}`,
    `  - Primary Key Penalty: +${report.score_breakdown.primary_key_penalty}`,
    `  - Direct Impact Weight: +${report.score_breakdown.direct_impact_score}`,
    `  - Indirect Impact Weight: +${report.score_breakdown.indirect_impact_score}`,
    '',
    'Simulated DDL (Not Executed):',
    report.generated_sql,
  ];

  if (report.impacts.length > 0) {
    lines.push('', 'Impacted Assets:');
    report.impacts.forEach((imp) => {
      lines.push(
        `  - [${imp.impact_status}] ${imp.impacted_asset_name} (${imp.impacted_asset_type}, ${imp.impact_scope} Hop ${imp.hop_depth}): ${imp.reason}`,
      );
    });
  }

  if (report.precautions.length > 0) {
    lines.push('', 'Recommended Precautions:');
    report.precautions.forEach((p) => {
      lines.push(`  - ${p}`);
    });
  }

  return lines.join('\n');
}

function escapeCsvField(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports the provided analysis history records to a downloadable CSV file.
 */
export function exportReportsToCsv(
  reports: StoredAnalysisReport[],
  filename?: string,
): void {
  const headers = [
    'Run ID',
    'Schema',
    'Target Asset',
    'Target Column',
    'Change Operation',
    'Risk Score',
    'Risk Level',
    'Direct Impacts',
    'Indirect Impacts',
    'Total Impacts',
    'Created At',
    'Summary',
  ];

  const rows = reports.map((r) => [
    r.run_id,
    r.schema_name,
    r.target_asset_name,
    r.target_column_name ?? '',
    r.change_type,
    r.risk_score,
    r.risk_level,
    r.direct_impact_count,
    r.indirect_impact_count,
    r.total_impact_count,
    r.created_at,
    r.summary,
  ]);

  const csvContent = [
    headers.map(escapeCsvField).join(','),
    ...rows.map((row) => row.map(escapeCsvField).join(',')),
  ].join('\r\n');

  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(
    blob,
    filename ?? `datatrace-analysis-history-${dateStamp}.csv`,
  );
}

interface PdfLine {
  text: string;
  font: 'F1' | 'F2' | 'F3';
  size: number;
  spaceAfter?: number;
}

function sanitizeAscii(input: string): string {
  return input
    .replace(/—/g, '--')
    .replace(/–/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '*')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfText(text: string): string {
  return sanitizeAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizeAscii(text).trim();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

/**
 * Generates a valid multi-page PDF 1.4 report locally in the browser and downloads it.
 * Does not require external libraries or backend calls.
 */
export function downloadReportAsPdf(report: StoredAnalysisReport): void {
  const lines: PdfLine[] = [];
  const target = report.target_column_name
    ? `${report.target_asset_name}.${report.target_column_name}`
    : report.target_asset_name;

  const pushWrapped = (
    text: string,
    font: 'F1' | 'F2' | 'F3' = 'F1',
    size = 10,
    maxChars = 88,
    spaceAfter = 2,
  ) => {
    const wrapped = wrapText(text, maxChars);
    wrapped.forEach((w, idx) => {
      lines.push({
        text: w,
        font,
        size,
        spaceAfter: idx === wrapped.length - 1 ? spaceAfter : 1,
      });
    });
  };

  pushWrapped('DataTrace AI -- Schema Impact Analysis Report', 'F2', 16, 65, 6);
  pushWrapped(
    `Run #${report.run_id} | Generated: ${new Date(report.created_at).toLocaleString()}`,
    'F1',
    10,
    88,
    4,
  );
  pushWrapped(
    'Simulation Only -- No Database Changes Executed',
    'F2',
    10,
    88,
    10,
  );

  pushWrapped('Target & Risk Assessment', 'F2', 12, 75, 4);
  pushWrapped(`Target Asset: ${target}`, 'F1', 10, 88, 2);
  pushWrapped(`Change Operation: ${report.change_type}`, 'F1', 10, 88, 2);
  pushWrapped(
    `Risk Score: ${report.risk_score}/100 (${report.risk_level} RISK)`,
    'F2',
    10,
    88,
    2,
  );
  pushWrapped(
    `Impacted Assets: ${report.total_impact_count} total (${report.direct_impact_count} direct, ${report.indirect_impact_count} indirect)`,
    'F1',
    10,
    88,
    8,
  );

  pushWrapped('Executive Summary', 'F2', 12, 75, 4);
  pushWrapped(report.summary, 'F1', 10, 88, 8);

  pushWrapped('Deterministic Score Breakdown', 'F2', 12, 75, 4);
  pushWrapped(
    `Base Score: +${report.score_breakdown.base_score} | PK Penalty: +${report.score_breakdown.primary_key_penalty} | Direct Weight: +${report.score_breakdown.direct_impact_score} | Indirect Weight: +${report.score_breakdown.indirect_impact_score}`,
    'F1',
    10,
    88,
    8,
  );

  pushWrapped('Simulated PostgreSQL DDL (Not Executed)', 'F2', 12, 75, 4);
  report.generated_sql.split('\n').forEach((sqlLine) => {
    pushWrapped(sqlLine, 'F3', 9, 86, 2);
  });
  lines.push({ text: '', font: 'F1', size: 10, spaceAfter: 6 });

  pushWrapped(`Impacted Assets (${report.impacts.length})`, 'F2', 12, 75, 4);
  if (report.impacts.length === 0) {
    pushWrapped('No downstream dependencies impacted.', 'F1', 10, 88, 6);
  } else {
    report.impacts.forEach((imp) => {
      pushWrapped(
        `* [${imp.impact_status}] ${imp.impacted_asset_name} (${imp.impacted_asset_type}, ${imp.impact_scope} Hop ${imp.hop_depth})`,
        'F2',
        10,
        88,
        1,
      );
      pushWrapped(`  Reason: ${imp.reason}`, 'F1', 9, 90, 1);
      pushWrapped(`  Path: ${imp.dependency_path}`, 'F3', 8, 92, 4);
    });
  }

  if (report.precautions.length > 0) {
    pushWrapped('Recommended Precautions', 'F2', 12, 75, 4);
    report.precautions.forEach((p) => {
      pushWrapped(`* ${p}`, 'F1', 10, 88, 2);
    });
  }

  // Paginate lines onto US Letter (612 x 792 pt)
  const pages: PdfLine[][] = [];
  let currentPage: PdfLine[] = [];
  let cursorY = 750;
  const bottomMargin = 55;

  for (const line of lines) {
    const lineHeight = line.size + 4 + (line.spaceAfter ?? 0);
    if (cursorY - lineHeight < bottomMargin && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      cursorY = 750;
    }
    currentPage.push(line);
    cursorY -= lineHeight;
  }
  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  // Build PDF objects:
  // 1: Catalog, 2: Pages, 3: F1 (Helvetica), 4: F2 (Helvetica-Bold), 5: F3 (Courier)
  // For each page i: Page object = 6 + i*2, Content stream = 7 + i*2
  const objects: string[] = [];
  const pageObjectIds: number[] = [];

  pages.forEach((_, idx) => {
    pageObjectIds.push(6 + idx * 2);
  });

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
  );
  objects.push(
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  );

  pages.forEach((pageLines, idx) => {
    const pageId = 6 + idx * 2;
    const contentId = 7 + idx * 2;
    let streamBody = 'BT\n';
    let y = 750;

    for (const l of pageLines) {
      if (l.text.length > 0) {
        streamBody += `/${l.font} ${l.size} Tf\n1 0 0 1 50 ${y} Tm\n(${escapePdfText(l.text)}) Tj\n`;
      }
      y -= l.size + 4 + (l.spaceAfter ?? 0);
    }
    streamBody += `BT /F1 8 Tf 1 0 0 1 50 30 Tm (Page ${idx + 1} of ${pages.length} -- DataTrace AI) Tj ET\n`;
    streamBody = streamBody.replace('BT /F1 8 Tf', 'ET\nBT /F1 8 Tf');

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    );
  });

  // Assemble PDF with exact byte offsets
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    const off = String(offsets[i]).padStart(10, '0');
    pdf += `${off} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  triggerBlobDownload(blob, `datatrace-report-run-${report.run_id}.pdf`);
}
