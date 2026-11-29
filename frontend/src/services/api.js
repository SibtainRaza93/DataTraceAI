const DEFAULT_API_BASE_URL = 'http://localhost:5000';

const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL;
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'API_ERROR', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const headers = {
    Accept: 'application/json',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...options.headers,
  };

  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
    });
  } catch (err) {
    throw new ApiError('Unable to reach the DataTrace AI backend server.', {
      status: 0,
      code: 'NETWORK_ERROR',
      details: err?.message || null,
    });
  }

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errObj = payload?.error;
    const message =
      errObj?.message ||
      payload?.message ||
      `Request failed with status ${response.status}`;
    const code = errObj?.code || (response.status >= 500 ? 'SERVER_ERROR' : 'REQUEST_ERROR');
    throw new ApiError(message, {
      status: response.status,
      code,
      details: errObj?.details || payload?.databases || null,
    });
  }

  if (payload && typeof payload === 'object' && 'success' in payload) {
    if (payload.success === false) {
      throw new ApiError(payload.error?.message || 'API returned an error.', {
        status: response.status,
        code: payload.error?.code || 'API_ERROR',
        details: payload.error?.details || null,
      });
    }
    return payload.data;
  }

  return payload;
}

export function get(path, options = {}) {
  return request(path, { ...options, method: 'GET' });
}

export function post(path, body, options = {}) {
  return request(path, {
    ...options,
    method: 'POST',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function checkDbHealth() {
  return get('/api/health/db');
}

export function getDashboard() {
  return get('/api/dashboard');
}

export function getConnectionStatus() {
  return get('/api/connection/status');
}

export function getConnectionSchema(schema = 'public') {
  const query = new URLSearchParams({ schema });
  return get(`/api/connection/schema?${query.toString()}`);
}

export function syncAssets() {
  return post('/api/assets/sync');
}

export function getAssets(params = {}) {
  const filtered = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );
  const qs = new URLSearchParams(filtered).toString();
  return get(`/api/assets${qs ? '?' + qs : ''}`);
}

export function getAssetById(id) {
  return get(`/api/assets/${id}`);
}

export function getAssetColumns(id) {
  return get(`/api/assets/${id}/columns`);
}

export function getLineage() {
  return get('/api/lineage');
}

export function getAssetLineage(id) {
  return get(`/api/lineage/${id}`);
}

export function analyzeImpact(payload) {
  return post('/api/impact/analyze', payload);
}

export function getReports(params = {}) {
  const filtered = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );
  const qs = new URLSearchParams(filtered).toString();
  return get(`/api/reports${qs ? '?' + qs : ''}`);
}

export function getReportById(id) {
  return get(`/api/reports/${id}`);
}

export default {
  API_BASE_URL,
  ApiError,
  get,
  post,
  checkDbHealth,
  getDashboard,
  getConnectionStatus,
  getConnectionSchema,
  syncAssets,
  getAssets,
  getAssetById,
  getAssetColumns,
  getLineage,
  getAssetLineage,
  analyzeImpact,
  getReports,
  getReportById,
};
