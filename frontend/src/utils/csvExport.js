import { getReports } from '../services/api';

/**
 * Escapes a cell for CSV and protects against spreadsheet formula injection.
 */
function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // Protect against formula injection in Excel/Calc:
  // Prepend single quote if cell starts with =, +, -, @, \t, or \r
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  // If cell contains commas, double quotes, or newlines, quote it and escape internal quotes
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Fetches all reports matching current filters across all pages,
 * then generates and triggers a download of a UTF-8 BOM CSV file.
 *
 * @param {object} options
 * @param {string} [options.riskFilter='all']
 * @param {string} [options.typeFilter='all']
 * @param {string} [options.searchQuery='']
 * @returns {Promise<{ totalExported: number, totalFetched: number, filename: string }>}
 */
export async function exportReportsToCsv({ riskFilter = 'all', typeFilter = 'all', searchQuery = '' } = {}) {
  const queryParams = { limit: 100, offset: 0 };
  if (riskFilter && riskFilter !== 'all') {
    queryParams.risk_level = riskFilter.toUpperCase();
  }
  if (typeFilter && typeFilter !== 'all') {
    queryParams.change_type = typeFilter.toUpperCase();
  }

  let allReports = [];
  let currentOffset = 0;
  let total = 0;

  // Pagination loop to fetch all matching reports
  do {
    queryParams.offset = currentOffset;
    const res = await getReports(queryParams);
    const fetched = res?.reports || [];
    total = Number(res?.total || 0);
    allReports = allReports.concat(fetched);
    currentOffset += fetched.length;

    if (fetched.length === 0 || currentOffset >= total) {
      break;
    }
  } while (currentOffset < total);

  // Apply in-memory text search if query is provided
  let filtered = allReports;
  const q = (searchQuery || '').trim().toLowerCase();
  if (q) {
    filtered = allReports.filter((r) => {
      const asset = (r.target_asset_name || '').toLowerCase();
      const col = (r.target_column_name || '').toLowerCase();
      const change = (r.change_type || '').toLowerCase();
      const summary = (r.summary || '').toLowerCase();
      const id = String(r.assessment_id || '');
      return asset.includes(q) || col.includes(q) || change.includes(q) || summary.includes(q) || id.includes(q);
    });
  }

  const headers = [
    'Assessment ID',
    'Target Schema',
    'Target Asset',
    'Target Column',
    'Change Operation',
    'Risk Score',
    'Risk Level',
    'Direct Impact Count',
    'Indirect Impact Count',
    'Total Impact Count',
    'Assessment Timestamp',
    'Summary',
  ];

  const rows = filtered.map((r) => [
    sanitizeCsvCell(r.assessment_id),
    sanitizeCsvCell(r.target_schema_name || 'public'),
    sanitizeCsvCell(r.target_asset_name),
    sanitizeCsvCell(r.target_column_name || '(Whole Table)'),
    sanitizeCsvCell(r.change_type),
    sanitizeCsvCell(r.risk_score),
    sanitizeCsvCell(r.risk_level),
    sanitizeCsvCell(r.direct_impact_count ?? 0),
    sanitizeCsvCell(r.indirect_impact_count ?? 0),
    sanitizeCsvCell(r.total_impact_count ?? 0),
    sanitizeCsvCell(r.assessed_at || ''),
    sanitizeCsvCell(r.summary || ''),
  ]);

  const csvContent = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.join(',')),
  ].join('\r\n');

  // Prepend UTF-8 BOM (\uFEFF) for Excel compatibility
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().split('T')[0];
  const filename = `datatrace-analysis-history-${dateStr}.csv`;
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return { totalExported: filtered.length, totalFetched: allReports.length, filename };
}
