const API_BASE = import.meta.env.VITE_API_BASE || '/api';
const TOKEN_KEY = 'mineledger_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = (token) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
};

async function request(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.detail || err.message || msg;
    } catch {
      // ignore json parse error
    }
    const error = new Error(msg);
    error.status = res.status;
    throw error;
  }
  return res.json();
}

export const api = {
  // Auth
  login: (email, password) =>
    request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),

  register: (payload) =>
    request('/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  me: () => request('/auth/me'),

  logout: () =>
    request('/auth/logout', {
      method: 'POST',
    }),

  // App data (role-scoped on server)
  bootstrap: () => request('/bootstrap'),
  health: () => request('/health'),

  createTruck: (payload) =>
    request('/trucks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  createTrip: (payload) =>
    request('/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  approveTrip: (tripId) =>
    request(`/trips/${tripId}/approve`, {
      method: 'POST',
    }),

  plantArrive: (tripId) =>
    request(`/trips/${tripId}/plant/arrive`, {
      method: 'POST',
    }),

  plantUnload: (tripId, payload) =>
    request(`/trips/${tripId}/plant/unload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  reportDiscrepancy: (tripId, payload) =>
    request(`/trips/${tripId}/discrepancy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  resolveDiscrepancy: (discId, payload) =>
    request(`/discrepancies/${discId}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  resolveTrip: (tripId) =>
    request(`/trips/${tripId}/resolve`, {
      method: 'POST',
    }),

  uploadChallan: (formData) =>
    request('/challans/upload', {
      method: 'POST',
      body: formData,
    }),

  scanToRegister: (formData) =>
    request('/challans/scan-to-register', {
      method: 'POST',
      body: formData,
    }),

  driverUpload: (formData) =>
    request('/driver/upload', {
      method: 'POST',
      body: formData,
    }),

  extractChallan: (challanId) =>
    request(`/challans/${challanId}/extract`, {
      method: 'POST',
    }),

  createDriver: (payload) =>
    request('/owners/drivers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateBulkRate: (ratePerMt) =>
    request('/trips/bulk-rate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rate_per_mt: Number(ratePerMt) }),
    }),

  updateTrip: (tripId, payload) =>
    request(`/trips/${tripId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteTrip: (tripId) =>
    request(`/trips/${tripId}`, {
      method: 'DELETE',
    }),

  deleteChallan: (challanId) =>
    request(`/challans/${challanId}`, {
      method: 'DELETE',
    }),

  reviewChallan: (challanId, status) =>
    request(`/challans/${challanId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),

  ownerConfirmChallan: (challanId) =>
    request(`/challans/${challanId}/owner-confirm`, {
      method: 'POST',
    }),

  addQrRecord: (payload) =>
    request('/qr-registry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  submitRegisterBatch: (payload) =>
    request('/batches/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    }),

  reviewRegisterBatch: (batchId, status = 'REVIEWED') =>
    request(`/batches/${batchId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),

  payRegisterBatch: (batchId, payload) =>
    request(`/batches/${batchId}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    }),

  approvePayment: (paymentId, payload) =>
    request(`/payments/${paymentId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  simulatePay: (paymentId, payload) =>
    request(`/payments/${paymentId}/simulate-pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  exportUrl: (format = 'csv') =>
    `${API_BASE}/register/export?format=${format}&token=${encodeURIComponent(getToken())}`,
  fileUrl: (path) => (path?.startsWith('/api') ? path : `${API_BASE}/files/${path}`),
};

export const formatINR = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(val || 0));

export const formatDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
