import React, { useState } from 'react';
import { Building2, Truck, Factory, ShieldCheck, Sparkles, BookOpenCheck, AlertCircle, Lock } from 'lucide-react';
import { api, setToken } from '../api';

const DEMO_ACCOUNTS = [
  { label: 'Mining Company', sub: 'Kalinga Iron & Minerals', email: 'dispatch@kalingamines.in', pw: 'mine123', role: 'mining_company', icon: Building2 },
  { label: 'Truck Owner (1)', sub: 'Mohanty Bulk Transport', email: 'vikram@mohantyfleet.in', pw: 'owner123', role: 'truck_owner', icon: Truck },
  { label: 'Truck Owner (2)', sub: 'Swain Ore Carriers', email: 'santosh@swaincarriers.in', pw: 'owner123', role: 'truck_owner', icon: Truck },
  { label: 'Plant Gate (1)', sub: 'Paradeep Steel Plant', email: 'gate@paradeepsteel.in', pw: 'plant123', role: 'plant', icon: Factory },
  { label: 'Plant Gate (2)', sub: 'Kalinganagar Thermal', email: 'receiving@kalinganagarpower.in', pw: 'plant123', role: 'plant', icon: Factory },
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

  const quickFill = (acc) => {
    setMode('login');
    setEmail(acc.email);
    setPassword(acc.pw);
    setError('');
  };

  return (
    <div className="login-shell">
      <div className="login-hero">
        <div className="brand" style={{ borderBottom: '1px solid rgba(255,255,255,0.12)', marginBottom: 28 }}>
          <div className="brand-mark">ML</div>
          <div>
            <div className="brand-title" style={{ fontSize: 21 }}>MineLedger</div>
            <div className="brand-sub">Smart Mining Challan & Dispatch Platform</div>
          </div>
        </div>

        <h1 className="login-headline">
          Role-Based Access.<br />
          <span>Zero Manual Registers.</span>
        </h1>
        <p className="login-lead">
          Each stakeholder signs in to their dedicated workspace — Mining Companies manage dispatch & payouts,
          Truck Owners upload challans & track their own earnings, and Plants verify gate arrivals & unloading.
        </p>

        <div className="login-features">
          <div className="login-feature">
            <div className="lf-icon"><ShieldCheck size={18} /></div>
            <div>
              <div className="lf-title">Strict Role Isolation</div>
              <div className="lf-desc">Users only see trips, challans, trucks, and payments permitted for their account.</div>
            </div>
          </div>
          <div className="login-feature">
            <div className="lf-icon"><Sparkles size={18} /></div>
            <div>
              <div className="lf-title">AI Challan & QR Verification</div>
              <div className="lf-desc">Extracts fields via Gemini Vision, blocks duplicates, and flags quantity or plate mismatches.</div>
            </div>
          </div>
          <div className="login-feature">
            <div className="lf-icon"><BookOpenCheck size={18} /></div>
            <div>
              <div className="lf-title">Online Digital Register</div>
              <div className="lf-desc">Export clean CSV/Excel registers instead of maintaining handwritten trip books.</div>
            </div>
          </div>
        </div>
      </div>

      <div className="login-panel">
        <div className="login-card">
          {onBack && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ marginBottom: 14 }}
              onClick={onBack}
            >
              ← Back to Home
            </button>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Lock size={16} color="#d97706" />
            <span className="small" style={{ fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.6 }}>
              Secure Role Sign-In
            </span>
          </div>
          <h2 style={{ margin: '0 0 16px', fontSize: 22, fontWeight: 800 }}>
            {mode === 'login' ? 'Sign in to MineLedger' : 'Create your account'}
          </h2>

          <div className="pill-tabs" style={{ marginBottom: 18 }}>
            <button
              type="button"
              className={`pill-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => { setMode('login'); setError(''); }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`pill-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => { setMode('register'); setError(''); }}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="alert danger">
              <AlertCircle size={16} />
              <div>{error}</div>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {mode === 'register' && (
              <>
                <div className="form-group" style={{ marginBottom: 11 }}>
                  <label>Account Role</label>
                  <select value={role} onChange={(e) => setRole(e.target.value)} required>
                    <option value="mining_company">Mining Company / Depositor</option>
                    <option value="truck_owner">Truck Owner / Fleet Operator</option>
                    <option value="plant">Plant / Receiving Company</option>
                  </select>
                </div>
                <div className="form-grid" style={{ marginBottom: 11 }}>
                  <div className="form-group">
                    <label>Full Name</label>
                    <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" required />
                  </div>
                  <div className="form-group">
                    <label>Phone</label>
                    <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98xxx xxxxx" />
                  </div>
                </div>
                <div className="form-group" style={{ marginBottom: 11 }}>
                  <label>Company / Organization Name</label>
                  <input value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder="e.g. Sharma Ore Carriers" required />
                </div>
              </>
            )}

            <div className="form-group" style={{ marginBottom: 11 }}>
              <label>Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.in"
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: 16 }}>
              <label>Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
              />
            </div>

            <button className="btn btn-accent" style={{ width: '100%', padding: '11px 16px', fontSize: 14 }} type="submit" disabled={submitting}>
              {submitting ? 'Please wait…' : mode === 'login' ? 'Sign In to Dashboard' : 'Create Account & Sign In'}
            </button>
          </form>

          {mode === 'login' && (
            <div className="demo-box">
              <div className="small" style={{ fontWeight: 700, color: '#475569', marginBottom: 8 }}>
                Demo Accounts (click to autofill):
              </div>
              <div className="demo-grid">
                {DEMO_ACCOUNTS.map((acc) => {
                  const Icon = acc.icon;
                  return (
                    <button key={acc.email} type="button" className="demo-pill" onClick={() => quickFill(acc)}>
                      <Icon size={14} />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 12 }}>{acc.label}</div>
                        <div className="small muted">{acc.email} • <span className="mono">{acc.pw}</span></div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
