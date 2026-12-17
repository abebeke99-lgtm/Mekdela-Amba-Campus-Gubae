import { translateText } from '../i18n/TranslationProvider.jsx';

function apiBaseUrl(value) {
  const base = (value || '').replace(/\/+$/, '');
  return base.endsWith('/api') ? base.slice(0, -4) : base;
}

const API_BASE_URL = import.meta.env.DEV
  ? ''
  : apiBaseUrl(import.meta.env.VITE_API_URL);

export class ApiError extends Error {
  constructor(message, status, details) {
    super(translateText(message));
    this.name = 'ApiError';
    this.status = status;
    this.details = details?.fieldErrors
      ? {
        ...details,
        fieldErrors: Object.fromEntries(Object.entries(details.fieldErrors).map(([field, value]) => [
          field,
          Array.isArray(value) ? value.map((message) => translateText(message)) : translateText(value),
        ])),
      }
      : details;
  }
}

async function request(path, options = {}) {
  let response;
  const method = (options.method || 'GET').toUpperCase();
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Cannot reach the server. Check the API URL and your connection.', 0);
  }

  if (response.status === 204 || response.status === 205) return null;

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.toLowerCase().includes('json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    if (response.status === 404 && path === '/api/auth/student/login') {
      console.error(`[api] Student login endpoint returned 404 for ${method} ${path}; verify backend route registration.`);
      throw new ApiError('The student authentication service is unavailable. Please contact support.', 404);
    }
    if (!isJson && response.status === 404) {
      console.error(`[api] Non-JSON 404 for ${method} ${path}; verify the backend route and Vite API proxy target.`);
      throw new ApiError('The requested authentication service is unavailable. Please try again later.', 404);
    }
    if (!isJson && response.status >= 500) {
      console.error(`[api] Non-JSON ${response.status} for ${method} ${path}; verify that the backend is running and reachable through the proxy.`);
      throw new ApiError('Unable to connect to the server. Please try again.', response.status);
    }
    const defaultMessages = {
      400: 'The server rejected the request. Check the submitted information.',
      401: 'Sign in failed or your session has expired.',
      403: 'Your account is not authorized to perform this action.',
      404: 'The requested API endpoint or record could not be found.',
      409: 'The submitted information conflicts with an existing record.',
      500: 'The server encountered an error. Try again later.',
    };
    throw new ApiError(
      payload?.message || payload?.error || defaultMessages[response.status] || `Request failed (${response.status}).`,
      response.status,
      payload?.errors || payload?.validationErrors || payload?.details,
    );
  }
  if (!isJson || payload === null) {
    throw new ApiError('The server returned an invalid API response. Check the API URL and response format.', response.status);
  }
  return payload;
}

function getCollection(payload, key) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.[key])) return payload[key];
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.[key])) return payload.data[key];
  return [];
}

export const api = {
  async studentLogin(firstName, password) {
    return request('/api/auth/student/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: firstName, password }),
    });
  },

  async unifiedLogin(identifier, password) {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
  },

  async currentUser(signal) {
    return request('/api/auth/me', { signal });
  },

  async registerStudent(values) {
    return request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(values),
    });
  },

  async publicRegions(signal) {
    const payload = await request('/api/locations/regions', { signal });
    return getCollection(payload, 'items');
  },

  async publicZones(regionId, signal) {
    const query = new URLSearchParams({ regionId });
    const payload = await request(`/api/locations/zones?${query}`, { signal });
    return getCollection(payload, 'items');
  },

  async publicWoredas(zoneId, signal) {
    const query = new URLSearchParams({ zoneId });
    const payload = await request(`/api/locations/woredas?${query}`, { signal });
    return getCollection(payload, 'items');
  },

  async currentStudent(signal) {
    return request('/api/auth/student/me', { signal });
  },

  async updateStudentAccount(values) {
    return request('/api/auth/student/account', {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async changeStudentPassword(values) {
    return request('/api/auth/student/password', {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async studentLogout() {
    return request('/api/auth/logout', { method: 'POST' });
  },

  async studentDepartments(signal) {
    const payload = await request('/api/student/departments', { signal });
    return getCollection(payload, 'items');
  },

  async publicDepartments(signal) {
    const payload = await request('/api/departments', { signal });
    return getCollection(payload, 'items');
  },

  async submitContactMessage(values) {
    return request('/api/contact/messages', {
      method: 'POST',
      body: JSON.stringify(values),
    });
  },

  async studentDashboard(signal) {
    return request('/api/student/dashboard', { signal });
  },

  async studentProfile(signal) {
    return request('/api/student/profile', { signal });
  },

  async studentInformation(signal) {
    return request('/api/student/information', { signal });
  },

  async studentRegions(signal) {
    const payload = await request('/api/student/locations/regions', { signal });
    return getCollection(payload, 'items');
  },

  async studentZones(regionId, signal) {
    const query = new URLSearchParams({ regionId });
    const payload = await request(`/api/student/locations/zones?${query}`, { signal });
    return getCollection(payload, 'items');
  },

  async studentWoredas(zoneId, signal) {
    const query = new URLSearchParams({ zoneId });
    const payload = await request(`/api/student/locations/woredas?${query}`, { signal });
    return getCollection(payload, 'items');
  },

  async updateStudentProfile(values) {
    return request('/api/student/profile', {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async login(username, password) {
    return request('/api/auth/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },

  async currentAdmin(signal) {
    return request('/api/auth/admin/me', { signal });
  },

  async logout() {
    return request('/api/auth/logout', { method: 'POST' });
  },

  async departments(signal) {
    const payload = await request('/api/admin/departments', { signal });
    return getCollection(payload, 'items');
  },

  async createDepartment(name, isActive = true) {
    return request('/api/admin/departments', {
      method: 'POST',
      body: JSON.stringify({ name, isActive }),
    });
  },

  async updateDepartment(id, name, isActive) {
    const values = { name };
    if (typeof isActive === 'boolean') values.isActive = isActive;
    return request(`/api/admin/departments/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async setDepartmentStatus(id, isActive) {
    return request(`/api/admin/departments/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  },

  async deleteDepartment(id) {
    return request(`/api/admin/departments/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async dashboardStatistics(signal) {
    return request('/api/admin/dashboard/statistics', { signal });
  },

  async dashboardAnalytics(signal) {
    return request('/api/admin/dashboard/analytics', { signal });
  },

  async adminContactMessages({ page = 1, pageSize = 25, signal } = {}) {
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    const payload = await request(`/api/admin/contact-messages?${query}`, { signal });
    return {
      items: getCollection(payload, 'items'),
      total: Number(payload?.total ?? payload?.data?.total ?? 0),
    };
  },

  async adminUserSummary(signal) {
    const payload = await request('/api/admin/users/summary', { signal });
    return payload?.summary || payload;
  },

  async adminProfile(signal) {
    return request('/api/admin/settings/profile', { signal });
  },

  async changeAdminUsername(values) {
    return request('/api/admin/settings/username', {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async updateAdminProfile(values) {
    return request('/api/admin/settings/profile', {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async changeAdminPassword(values) {
    return request('/api/auth/admin/password', {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async systemStatus(signal) {
    return request('/api/system/status', { signal });
  },

  async adminSystemStatus(signal) {
    return request('/api/admin/settings/system-status', { signal });
  },

  async updateAdminSystemStatus(values) {
    return request('/api/admin/settings/system-status', {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async users({ page = 1, pageSize = 10, search = '', role = '', status = '', departmentId = '', sortBy = 'registrationDate', sortOrder = 'desc', signal } = {}) {
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sortBy,
      sortOrder,
    });
    if (search.trim()) query.set('search', search.trim());
    if (role) query.set('role', role);
    if (status) query.set('status', status);
    if (departmentId) query.set('departmentId', departmentId);
    const payload = await request(`/api/admin/users?${query}`, { signal });
    const items = getCollection(payload, 'items');
    const total = payload?.total ?? payload?.data?.total;
    return {
      items,
      total: Number.isFinite(Number(total)) ? Number(total) : items.length,
    };
  },

  async userDetails(role, id, signal) {
    return request(`/api/admin/users/${encodeURIComponent(role)}/${encodeURIComponent(id)}`, { signal });
  },

  async updateAdminUser(id, values) {
    return request(`/api/admin/users/admin/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async setUserStatus(role, id, isActive) {
    return request(`/api/admin/users/${encodeURIComponent(role)}/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  },

  async resetUserPassword(role, id, password) {
    return request(`/api/admin/users/${encodeURIComponent(role)}/${encodeURIComponent(id)}/password-reset`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  async deleteUser(role, id) {
    return request(`/api/admin/users/${encodeURIComponent(role)}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async regions(signal) {
    const payload = await request('/api/admin/locations/regions', { signal });
    return getCollection(payload, 'items');
  },

  async zones(regionId, signal) {
    const query = new URLSearchParams({ regionId });
    const payload = await request(`/api/admin/locations/zones?${query}`, { signal });
    return getCollection(payload, 'items');
  },

  async woredas(zoneId, signal) {
    const query = new URLSearchParams({ zoneId });
    const payload = await request(`/api/admin/locations/woredas?${query}`, { signal });
    return getCollection(payload, 'items');
  },

  async students({ departmentId = '', yearLevel = '', search = '', page = 1, pageSize = 8, sortBy = 'registrationDate', sortOrder = 'desc', signal } = {}) {
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sortBy,
      sortOrder,
    });
    if (departmentId) query.set('departmentId', departmentId);
    if (yearLevel) query.set('yearLevel', yearLevel);
    if (search.trim()) query.set('search', search.trim());

    const payload = await request(`/api/admin/students?${query}`, { signal });
    const items = getCollection(payload, 'items');
    const total = payload?.total ?? payload?.data?.total;
    return {
      items,
      total: Number.isFinite(Number(total)) ? Number(total) : items.length,
    };
  },

  async allStudents({ departmentId = '', yearLevel = '', search = '', sortBy = 'registrationDate', sortOrder = 'desc' } = {}) {
    const pageSize = 200;
    let page = 1;
    let total = Infinity;
    const students = [];
    const seenIds = new Set();

    while (students.length < total && page <= Math.ceil(total)) {
      const result = await api.students({ departmentId, yearLevel, search, sortBy, sortOrder, page, pageSize });
      if (result.items.length === 0) break;
      const newItems = result.items.filter((student) => {
        if (student.id == null || seenIds.has(String(student.id))) return false;
        seenIds.add(String(student.id));
        return true;
      });
      if (newItems.length !== result.items.length) {
        throw new ApiError('Student export stopped because the server returned records without unique IDs or repeated a page.', 500);
      }
      students.push(...newItems);
      total = result.total;
      page += 1;
    }
    if (Number.isFinite(total) && students.length < total) {
      const message = translateText('Student export was incomplete: received {received} of {total} records.')
        .replace('{received}', String(students.length))
        .replace('{total}', String(total));
      throw new ApiError(message, 500);
    }
    return students;
  },

  async updateStudent(id, values) {
    return request(`/api/admin/students/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async adminStudent(id, signal) {
    return request(`/api/admin/students/${encodeURIComponent(id)}`, { signal });
  },

  async createStudent(values) {
    return request('/api/admin/students', {
      method: 'POST',
      body: JSON.stringify(values),
    });
  },

  async deleteStudent(id) {
    return request(`/api/admin/students/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};