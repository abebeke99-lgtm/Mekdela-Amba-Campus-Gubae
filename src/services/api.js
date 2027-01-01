import { translateText } from '../i18n/TranslationProvider.jsx';

const API_REQUEST_TIMEOUT_MS = 15_000;
const STARTUP_REQUEST_TIMEOUT_MS = 30_000;
const STARTUP_RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 8_000];
const SERVER_STARTING_MESSAGE = 'Server is starting, please wait a moment...';
const SERVER_OFFLINE_MESSAGE = 'Unable to reach the backend API. Check that it is running and that the frontend API URL is correct.';

const configuredApiUrl = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL;
const API_ORIGIN = !import.meta.env.DEV && configuredApiUrl
  ? configuredApiUrl.replace(/\/api\/?$/, '').replace(/\/$/, '')
  : '';

function apiUrl(path) {
  return `${API_ORIGIN}${path}`;
}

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
  const { timeoutMs = API_REQUEST_TIMEOUT_MS, ...requestOptions } = options;
  const method = (requestOptions.method || 'GET').toUpperCase();
  const controller = new AbortController();
  const callerSignal = requestOptions.signal;
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const abortRequest = () => controller.abort();
  if (callerSignal?.aborted) abortRequest();
  else callerSignal?.addEventListener('abort', abortRequest, { once: true });

  try {
    let response;
    try {
      response = await fetch(apiUrl(path), {
        ...requestOptions,
        signal: controller.signal,
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(typeof requestOptions.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
          ...requestOptions.headers,
        },
      });
    } catch (error) {
      if (callerSignal?.aborted) throw error;
      if (timedOut) throw new ApiError('The request timed out. Please try again.', 0);
      if (error?.name === 'AbortError') throw error;
      throw new ApiError(SERVER_OFFLINE_MESSAGE, 0);
    }

    if (response.status === 204 || response.status === 205) return null;

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.toLowerCase().includes('json');
    let payload = null;
    if (isJson) {
      try {
        payload = await response.json();
      } catch (error) {
        if (callerSignal?.aborted) throw error;
        if (timedOut) throw new ApiError('The request timed out. Please try again.', 0);
      }
    }

    if (timedOut) throw new ApiError('The request timed out. Please try again.', 0);

    if (!response.ok) {
      if ([502, 503, 504].includes(response.status)) {
        const message = payload?.message || payload?.error
          || 'The API backend is unavailable. Verify that the backend service is running.';
        console.error(`[api] ${response.status} for ${method} ${path}.`, {
          status: response.status,
          message,
        });
        throw new ApiError(message, response.status, payload?.details);
      }
      if (!isJson && response.status === 404) {
        console.error(`[api] Non-JSON 404 for ${method} ${path}; verify the backend route and API proxy target.`);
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
      throw new ApiError('The server returned an invalid API response. Check the API proxy and response format.', response.status);
    }
    return payload;
  } finally {
    clearTimeout(timeoutId);
    callerSignal?.removeEventListener('abort', abortRequest);
  }
}

async function requestWithStartupRetries(path, options = {}) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await request(path, { ...options, timeoutMs: STARTUP_REQUEST_TIMEOUT_MS });
    } catch (error) {
      if (error?.name === 'AbortError' || options.signal?.aborted) throw error;
      const retryable = error?.status === 0 || [502, 503, 504].includes(error?.status);
      if (!retryable) throw error;
      if (attempt >= STARTUP_RETRY_DELAYS_MS.length) {
        const message = error.status === 0 ? SERVER_STARTING_MESSAGE : error.message;
        throw new ApiError(message, error.status, error.details);
      }
      await new Promise((resolve) => setTimeout(resolve, STARTUP_RETRY_DELAYS_MS[attempt]));
    }
  }
}

function getCollection(payload, key) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.[key])) return payload[key];
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.[key])) return payload.data[key];
  return [];
}

export const api = {
  async unifiedLogin(identifier, password) {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
  },

  async currentUser(signal) {
    try {
      return await requestWithStartupRetries('/api/auth/me', { signal });
    } catch (error) {
      if (error?.status === 401) return { user: null };
      throw error;
    }
  },

  async publicLogo(signal) {
    return request('/api/settings/logo', { signal });
  },

  assetUrl(imagePath) {
    if (!imagePath) return '';
    if (/^(?:https?:|data:|blob:)/i.test(imagePath)) return imagePath;
    return apiUrl(imagePath.startsWith('/') ? imagePath : `/${imagePath}`);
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

  async publicDepartments(signal) {
    const payload = await request('/api/departments', { signal });
    return getCollection(payload, 'items');
  },

  async publicYears(signal) {
    const payload = await request('/api/years', { signal });
    return getCollection(payload, 'items');
  },

  async submitContactMessage(values) {
    return request('/api/contact/messages', {
      method: 'POST',
      body: JSON.stringify(values),
    });
  },

  async requestPhoneOtp(mobilePhone) {
    return request('/api/contact/verify/phone/request', {
      method: 'POST',
      body: JSON.stringify({ mobilePhone }),
    });
  },

  async verifyPhoneOtp(mobilePhone, code) {
    return request('/api/contact/verify/phone', {
      method: 'POST',
      body: JSON.stringify({ mobilePhone, code }),
    });
  },

  async requestEmailOtp(email) {
    return request('/api/contact/verify/email/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async verifyEmailOtp(email, code) {
    return request('/api/contact/verify/email', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
  },

  async studentMe(signal) {
    return request('/api/students/me', { signal });
  },

  async updateStudentMe(values) {
    return request('/api/students/me', {
      method: 'PATCH',
      body: JSON.stringify(values),
    });
  },

  async updateStudentMeName(values) {
    return request('/api/students/me/name', {
      method: 'PATCH',
      body: JSON.stringify(values),
    });
  },

  async updateStudentMePassword(values) {
    return request('/api/students/me/password', {
      method: 'PATCH',
      body: JSON.stringify(values),
    });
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

  async years(signal) {
    const payload = await request('/api/admin/years', { signal });
    return getCollection(payload, 'items');
  },

  async createYear(year, isActive = true) {
    return request('/api/admin/years', {
      method: 'POST',
      body: JSON.stringify({ year, isActive }),
    });
  },

  async updateYear(id, year, isActive) {
    const values = { year };
    if (typeof isActive === 'boolean') values.isActive = isActive;
    return request(`/api/admin/years/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async setYearStatus(id, isActive) {
    return request(`/api/admin/years/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  },

  async deleteYear(id) {
    return request(`/api/admin/years/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async dashboardStatistics(signal) {
    return request('/api/admin/dashboard/statistics', { signal });
  },

  async dashboardAnalytics(signal) {
    return request('/api/admin/dashboard/analytics', { signal });
  },

  async adminContactMessages({ page = 1, pageSize = 25, search = '', status = '', signal } = {}) {
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (search.trim()) query.set('search', search.trim());
    if (status) query.set('status', status);
    const payload = await request(`/api/admin/contact-messages?${query}`, { signal });
    return {
      items: getCollection(payload, 'items'),
      total: Number(payload?.total ?? payload?.data?.total ?? 0),
      unread: Number(payload?.unread ?? 0),
    };
  },

  async setAdminContactMessageStatus(id, messageStatus) {
    return request(`/api/admin/contact-messages/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ messageStatus }),
    });
  },

  async replyAdminContactMessage(id, message) {
    return request(`/api/admin/contact-messages/${encodeURIComponent(id)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  },

  async deleteAdminContactMessage(id) {
    return request(`/api/admin/contact-messages/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async adminUserSummary(signal) {
    const payload = await request('/api/admin/users/summary', { signal });
    return payload?.summary || payload;
  },

  async adminProfile(signal) {
    return request('/api/admin/settings/profile', { signal });
  },

  async adminAccountProfile(signal) {
    return request('/api/admin/profile', { signal });
  },

  async updateAdminAccountProfile(values) {
    return request('/api/admin/profile', {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async uploadAdminAvatar(file) {
    const formData = new FormData();
    formData.append('image', file);
    return request('/api/admin/avatar', { method: 'POST', body: formData });
  },

  async uploadAdminLogo(file) {
    const formData = new FormData();
    formData.append('image', file);
    return request('/api/admin/logo', { method: 'POST', body: formData });
  },

  async resetAdminLogo() {
    return request('/api/admin/logo', { method: 'DELETE' });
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
    return request('/api/admin/password', {
      method: 'PUT',
      body: JSON.stringify(values),
    });
  },

  async systemStatus(signal) {
    return requestWithStartupRetries('/api/system/status', { signal });
  },

  async adminSocialLinks(signal) {
    const payload = await request('/api/admin/settings/social-links', { signal });
    return payload?.socialLinks || {};
  },

  async updateAdminSocialLinks(socialLinks) {
    return request('/api/admin/settings/social-links', {
      method: 'PUT',
      body: JSON.stringify({ socialLinks }),
    });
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

  async users({ page = 1, pageSize = 10, search = '', role = '', status = '', departmentId = '', gender = '', year = '', sortBy = 'registrationDate', sortOrder = 'desc', signal } = {}) {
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
    if (gender) query.set('gender', gender);
    if (year) query.set('year', year);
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

  async createUser(values) {
    return request('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(values),
    });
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

  async bulkUserAction(action, users) {
    if (!['activate', 'deactivate', 'delete'].includes(action)) {
      throw new TypeError('Unsupported bulk user action.');
    }
    return request(`/api/admin/users/bulk/${action}`, {
      method: 'POST',
      body: JSON.stringify({ users }),
    });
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

  async students({ departmentId = '', year = '', yearLevel = '', gender = '', search = '', page = 1, pageSize = 50, sortBy = 'registrationDate', sortOrder = 'desc', signal } = {}) {
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sortBy,
      sortOrder,
    });
    if (departmentId) query.set('departmentId', departmentId);
    if (year) query.set('year', year);
    if (yearLevel) query.set('yearLevel', yearLevel);
    if (gender) query.set('gender', gender);
    if (search.trim()) query.set('search', search.trim());

    const payload = await request(`/api/admin/students?${query}`, { signal });
    const items = getCollection(payload, 'items');
    const total = payload?.total ?? payload?.data?.total;
    return {
      items,
      total: Number.isFinite(Number(total)) ? Number(total) : items.length,
    };
  },

  async allStudents({ departmentId = '', year = '', yearLevel = '', gender = '', search = '', sortBy = 'registrationDate', sortOrder = 'desc' } = {}) {
    const pageSize = 200;
    let page = 1;
    let total = Infinity;
    const students = [];
    const seenIds = new Set();

    while (students.length < total && page <= Math.ceil(total)) {
      const result = await api.students({ departmentId, year, yearLevel, gender, search, sortBy, sortOrder, page, pageSize });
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