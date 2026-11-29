import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getReportById } from '../services/api';

/**
 * Generates and downloads a clean, professional A4 PDF assessment report.
 *
 * @param {number|string} assessmentId
 * @param {object} [existingDetail=null] Optional prefetched assessment detail
 * @returns {Promise<string>} The downloaded filename
 */
export async function exportReportToPdf(assessmentId, existingDetail = null) {
  let detail = existingDetail;
  if (!detail || !detail.assessment) {
    const res = await getReportById(assessmentId);
    detail = res;
  }

  const assessment = detail.assessment || detail;
  const impactedAssets = Array.isArray(detail.impacted_assets) ? detail.impacted_assets : [];

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  let y = 16;

  // Header Brand Bar
  doc.setFillColor(37, 99, 235); // Blue 600
  doc.rect(margin, y, 4, 18, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42); // Slate 900
  doc.text('DataTrace AI', margin + 7, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139); // Slate 500
  doc.text('PostgreSQL Schema Impact Intelligence Assessment Report', margin + 7, y + 12);

  doc.setFontSize(9);
  doc.text(`Generated: ${new Date().toLocaleString()}`, pageWidth - margin, y + 6, { align: 'right' });
  doc.text(`Assessment #${assessment.assessment_id}`, pageWidth - margin, y + 12, { align: 'right' });

  y += 24;

  // Horizontal divider
  doc.setDrawColor(226, 232, 240); // Slate 200
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // Risk Score Palette
  const score = Number(assessment.risk_score || 0);
  const level = String(assessment.risk_level || 'LOW').toUpperCase();

  let riskColor = [22, 163, 74]; // Green for LOW
  if (level === 'HIGH' || level === 'CRITICAL') {
    riskColor = [220, 38, 38]; // Red
  } else if (level === 'MEDIUM') {
    riskColor = [217, 119, 6]; // Amber
  }

  // Draw Assessment Summary Box
  doc.setFillColor(248, 250, 252); // Slate 50
  doc.roundedRect(margin, y, pageWidth - 2 * margin, 32, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, pageWidth - 2 * margin, 32, 2, 2, 'S');

  // Left side of box: Target object
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('TARGET OBJECT & PROPOSED CHANGE', margin + 6, y + 8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  const targetName = `${assessment.target_schema_name || 'public'}.${assessment.target_asset_name}`;
  const colName = assessment.target_column_name ? `.${assessment.target_column_name}` : '';
  doc.text(`${targetName}${colName}`, margin + 6, y + 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  const dateFormatted = new Date(assessment.assessed_at || Date.now()).toLocaleDateString();
  doc.text(`Operation: ${assessment.change_type}  |  Assessed: ${dateFormatted}`, margin + 6, y + 22);

  // Right side of box: Risk Score Callout
  const boxRight = pageWidth - margin - 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(riskColor[0], riskColor[1], riskColor[2]);
  doc.text(`${score}`, boxRight - 28, y + 16, { align: 'right' });

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('/ 100', boxRight - 18, y + 16);

  // Badge pill
  doc.setFillColor(riskColor[0], riskColor[1], riskColor[2]);
  doc.roundedRect(boxRight - 36, y + 20, 36, 6, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(`${level} RISK`, boxRight - 18, y + 24.5, { align: 'center' });

  y += 38;

  // Impact Metrics Grid Table
  const metricsData = [
    [
      'Direct Impacted Objects',
      String(assessment.direct_impact_count ?? 0),
      'Indirect (Transitive) Objects',
      String(assessment.indirect_impact_count ?? 0),
    ],
    [
      'Total Blast-Radius Scope',
      String(assessment.total_impact_count ?? 0),
      'Max Traversal Depth',
      `${assessment.max_traversal_depth ?? 0} hop(s)`,
    ],
  ];

  autoTable(doc, {
    startY: y,
    head: [['Impact Metric', 'Count', 'Cascade Metric', 'Value']],
    body: metricsData,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
      fontSize: 8.5,
      halign: 'left',
    },
    styles: {
      fontSize: 8.5,
      textColor: [15, 23, 42],
      cellPadding: 2.5,
    },
    columnStyles: {
      0: { cellWidth: 55 },
      1: { cellWidth: 35, fontStyle: 'bold' },
      2: { cellWidth: 55 },
      3: { cellWidth: 37, fontStyle: 'bold' },
    },
  });

  y = doc.lastAutoTable.finalY + 8;

  // Section: Summary & Rationale
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  doc.text('ASSESSMENT SUMMARY & RATIONALE', margin, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const summaryText = assessment.summary || 'Structural impact assessment completed across the database lineage graph.';
  const splitSummary = doc.splitTextToSize(summaryText, pageWidth - 2 * margin);
  doc.text(splitSummary, margin, y);
  y += splitSummary.length * 4.5 + 4;

  // Section: Score Breakdown
  if (assessment.score_breakdown && typeof assessment.score_breakdown === 'object') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text('RISK CALCULATION BREAKDOWN', margin, y);
    y += 5;

    const sb = assessment.score_breakdown;
    const sbRows = Object.entries(sb).map(([key, val]) => [
      key.replace(/_/g, ' ').toUpperCase(),
      typeof val === 'number' ? (Number.isInteger(val) ? val.toString() : val.toFixed(2)) : String(val),
    ]);

    autoTable(doc, {
      startY: y,
      head: [['Factor', 'Contribution / Multiplier']],
      body: sbRows,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [51, 65, 85],
        fontStyle: 'bold',
        fontSize: 8,
      },
      styles: { fontSize: 8, cellPadding: 2 },
    });

    y = doc.lastAutoTable.finalY + 8;
  }

  // Section: Impacted Assets Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  doc.text(`IMPACTED DOWNSTREAM OBJECTS (${impactedAssets.length})`, margin, y);
  y += 4;

  if (impactedAssets.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text('No downstream objects are structurally impacted by this schema change.', margin, y + 4);
    y += 10;
  } else {
    const tableBody = impactedAssets.map((ia) => {
      const pathStr = Array.isArray(ia.dependency_path) ? ia.dependency_path.join(' -> ') : (ia.dependency_path || '—');
      return [
        `${ia.asset_schema_name || 'public'}.${ia.asset_name}`,
        ia.asset_type_snapshot || 'TABLE',
        ia.impact_type || (ia.hop_distance === 1 ? 'DIRECT' : 'INDIRECT'),
        `Hop ${ia.hop_distance || 1}`,
        pathStr,
        ia.impact_reason || 'Structural dependency',
      ];
    });

    autoTable(doc, {
      startY: y,
      head: [['Impacted Asset', 'Type', 'Scope', 'Distance', 'Dependency Path', 'Impact Reason']],
      body: tableBody,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: {
        fillColor: [37, 99, 235],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
      },
      styles: {
        fontSize: 7.5,
        textColor: [15, 23, 42],
        cellPadding: 2,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: { cellWidth: 32, fontStyle: 'bold' },
        1: { cellWidth: 16 },
        2: { cellWidth: 18 },
        3: { cellWidth: 16 },
        4: { cellWidth: 46 },
        5: { cellWidth: 'auto' },
      },
    });

    y = doc.lastAutoTable.finalY + 8;
  }

  // Section: Migration Recommendations
  const recommendations = Array.isArray(assessment.recommendations) ? assessment.recommendations : [];
  if (recommendations.length > 0) {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 16;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text('MIGRATION & RISK MITIGATION RECOMMENDATIONS', margin, y);
    y += 5;

    recommendations.forEach((rec, idx) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(37, 99, 235);
      doc.text(`${idx + 1}.`, margin + 2, y);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      const splitRec = doc.splitTextToSize(rec, pageWidth - 2 * margin - 8);
      doc.text(splitRec, margin + 8, y);
      y += splitRec.length * 4.5 + 2;
    });

    y += 4;
  }

  // Disclaimer & Footer
  if (y > pageHeight - 28) {
    doc.addPage();
    y = 16;
  }

  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, pageWidth - 2 * margin, 14, 'F');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  const disclaimer = 'Notice: This simulation is entirely non-destructive and evaluates risk against cataloged metadata. Target database records and schemas were not altered.';
  doc.text(disclaimer, margin + 4, y + 6);
  doc.text('DataTrace AI • Automated Lineage & Impact Intelligence Framework', margin + 4, y + 10);

  // Add Page Numbers
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
    doc.text('CONFIDENTIAL - Internal Database Review Only', margin, pageHeight - 8);
  }

  const filename = `datatrace-assessment-${assessment.assessment_id}.pdf`;
  doc.save(filename);
  return filename;
}
