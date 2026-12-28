import React, { useState } from 'react';
import { Truck, Camera, ArrowLeft, AlertCircle } from 'lucide-react';
import { api, setToken } from '../api';

const DEMO_ACCOUNTS = [
  { label: 'Truck Owner (Mohanty Fleet)', email: 'vikram@mohantyfleet.in', pw: 'owner123', icon: Truck },
  { label: 'Truck Driver (Ramesh)', email: 'ramesh@mohantyfleet.in', pw: 'driver123', icon: Camera },
];

export default function LoginPage({ onAuthenticated, initialMode = 'login', onBack }) {
  const [mode, setMode] = useState(initialMode); // login | register
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('truck_owner');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({ name, email, password, role, organization, phone });
      setToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (acc) => {
    setError('');
    setSubmitting(true);
    try {
      const res = await api.login(acc.email, acc.pw);
      setToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message || 'Demo login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="simple-auth-shell">
      <div className="simple-auth-top">
        <div className="min-brand">
          <div className="min-brand-icon">
            <Truck size={18} strokeWidth={2.2} />
          </div>
          <span className="min-brand-text">
            Mine<span>Ledger</span>
          </span>
        </div>
        {onBack && (
          <button type="button" className="btn btn-outline btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Home
          </button>
        )}
      </div>

      <div className="simple-auth-card">
        <h2 className="simple-auth-title">
          {mode === 'login' ? 'Welcome back' : 'Create your account'}
        </h2>
        <p className="simple-auth-sub">
          {mode === 'login'
            ? 'Sign in as a Truck Owner or Truck Driver.'
            : 'Choose your role to get started.'}
        </p>

        <div className="simple-auth-tabs">
          <button
            type="button"
            className={`simple-auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => { setMode('login'); setError(''); }}
          >
            Login
          </button>
          <button
            type="button"
            className={`simple-auth-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => { setMode('register'); setError(''); }}
          >
            Sign up
          </button>
        </div>

        {error && (
          <div className="alert danger">
            <AlertCircle size={15} />
            <div>{error}</div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <div className="form-group" style={{ marginBottom: 12 }}>
                <label>Role</label>
                <select value={role} onChange={(e) => setRole(e.target.value)} required>
                  <option value="truck_owner">Truck Owner</option>
                  <option value="truck_driver">Truck Driver</option>
                </select>
              </div>
              <div className="form-grid" style={{ marginBottom: 12 }}>
                <div className="form-group">
                  <label>Full Name</label>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" required />
                </div>
                <div className="form-group">
                  <label>Phone</label>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98xxx xxxxx" />
                </div>
              </div>
              <div className="form-group" style={{ marginBottom: 12 }}>
                <label>Fleet / Company Name</label>
                <input
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder={role === 'truck_driver' ? 'Same fleet name as your Truck Owner' : 'e.g. Mohanty Bulk Transport'}
                  required
                />
              </div>
            </>
          )}

          <div className="form-group" style={{ marginBottom: 12 }}>
            <label>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
            />
          </div>

          <div className="form-group" style={{ marginBottom: 18 }}>
            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              required
            />
          </div>

          <button
            className="min-btn-amber"
            style={{ width: '100%', padding: '12px 16px', fontSize: 14.5, justifyContent: 'center' }}
            type="submit"
            disabled={submitting}
          >
            {submitting ? 'Please wait…' : mode === 'login' ? 'Login' : 'Sign up'}
          </button>
        </form>

        {mode === 'login' && (
          <div className="simple-demo">
            <div className="small muted" style={{ fontWeight: 600, marginBottom: 8, textAlign: 'center' }}>
              Quick demo login
            </div>
            <div className="demo-grid">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    className="demo-pill"
                    disabled={submitting}
                    onClick={() => quickLogin(acc)}
                  >
                    <Icon size={15} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{acc.label}</div>
                      <div className="small muted">{acc.email} • {acc.pw}</div>
                    </div>
                    <span className="small" style={{ color: '#d97706', fontWeight: 700 }}>Enter →</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
