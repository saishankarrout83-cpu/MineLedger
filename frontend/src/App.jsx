import React, { useEffect, useState } from 'react';
import {
  Building2,
  Truck,
  Sparkles,
  BookOpenCheck,
  RefreshCw,
  Database,
  CheckCircle2,
  AlertCircle,
  LogOut,
} from 'lucide-react';
import { api, getToken, setToken } from './api';
import LandingPage from './components/LandingPage';
import LoginPage from './components/LoginPage';
import MiningDashboard from './components/MiningDashboard';
import TruckOwnerDashboard from './components/TruckOwnerDashboard';
import AiChallanLab from './components/AiChallanLab';
import DigitalRegister from './components/DigitalRegister';
import ChallanDrawer from './components/ChallanDrawer';
import PaymentFlowModal from './components/PaymentFlowModal';
import DualChallanModal from './components/DualChallanModal';
import BatchBillingModal from './components/BatchBillingModal';

const ROLE_NAV = {
  mining_company: [
    { id: 'mining', label: 'Depositor Dashboard', icon: Building2 },
    { id: 'ai', label: 'AI Challan Lab', icon: Sparkles },
    { id: 'register', label: 'Digital Register', icon: BookOpenCheck },
  ],
  truck_owner: [
    { id: 'owner', label: 'Truck Owner', icon: Truck },
    { id: 'register', label: 'Digital Register', icon: BookOpenCheck },
  ],
};

const ROLE_LABEL = {
  mining_company: 'Depositor (Transport Sector)',
  truck_owner: 'Truck Owner',
};

const DEFAULT_VIEW = {
  mining_company: 'mining',
  truck_owner: 'owner',
};

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authScreen, setAuthScreen] = useState('landing'); // landing | login | register
  const [view, setView] = useState('mining');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedChallan, setSelectedChallan] = useState(null);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [selectedDualTrip, setSelectedDualTrip] = useState(null);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      setError(null);
      const res = await api.bootstrap();
      setData(res);
      setUser(res.user);
    } catch (e) {
      if (e.status === 401) {
        setToken('');
        setUser(null);
        setData(null);
      } else {
        setError(e.message || 'Unable to connect to FastAPI backend.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const checkSession = async () => {
      if (!getToken()) {
        setAuthChecked(true);
        return;
      }
      try {
        const res = await api.me();
        setUser(res.user);
        setView(DEFAULT_VIEW[res.user.role] || 'mining');
        await loadData();
      } catch {
        setToken('');
        setUser(null);
      } finally {
        setAuthChecked(true);
      }
    };
    checkSession();
  }, []);

  const handleAuthenticated = async (loggedInUser) => {
    setUser(loggedInUser);
    setView(DEFAULT_VIEW[loggedInUser.role] || 'mining');
    setSelectedChallan(null);
    setSelectedPayment(null);
    await loadData();
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setToken('');
    setUser(null);
    setData(null);
    setSelectedChallan(null);
    setSelectedPayment(null);
  };

  if (!authChecked) {
    return (
      <div className="login-shell" style={{ placeItems: 'center', display: 'grid' }}>
        <div style={{ color: '#e2e8f0', fontSize: 15 }}>Loading MineLedger…</div>
      </div>
    );
  }

  if (!user) {
    if (authScreen === 'landing') {
      return (
        <LandingPage
          onOpenLogin={() => setAuthScreen('login')}
          onOpenRegister={() => setAuthScreen('register')}
        />
      );
    }
    return (
      <LoginPage
        initialMode={authScreen}
        onBack={() => setAuthScreen('landing')}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const allowedNav = ROLE_NAV[user.role] || [];
  const activeView = allowedNav.some((n) => n.id === view) ? view : DEFAULT_VIEW[user.role];

  const wrap = async (fn, successMsg) => {
    try {
      const res = await fn();
      await loadData();
      if (successMsg) showToast(successMsg, 'success');
      return res;
    } catch (e) {
      showToast(e.message || 'Action failed', 'error');
      return null;
    }
  };

  const titles = {
    mining: ['Depositor Dashboard (Transport Sector)', 'Pass mine orders to truck owners, verify both uploaded challans & release payments'],
    owner: ['Truck Owner Dashboard', 'Manage trucks & drivers, upload both challans, confirm AI details & track earnings'],
    ai: ['AI Challan Verification Lab', 'OCR extraction, QR registry check, duplicate blocking & anomaly alerts'],
    register: ['Digital Register & Reports', 'Full trip ledger, truck-wise & monthly reports — CSV, Excel & print ready'],
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">ML</div>
          <div>
            <div className="brand-title">MineLedger</div>
            <div className="brand-sub">{ROLE_LABEL[user.role] || user.role} Portal</div>
          </div>
        </div>

        <div className="nav-section-label">Your Workspace</div>
        {allowedNav.map((item) => {
          const Icon = item.icon;
          const badge =
            item.id === 'mining' && data?.stats?.discrepancy_count > 0
              ? data.stats.discrepancy_count
              : item.id === 'ai' && data?.stats?.flagged_challans > 0
              ? data.stats.flagged_challans
              : null;
          return (
            <button
              key={item.id}
              className={`nav-item ${activeView === item.id ? 'active' : ''}`}
              onClick={() => setView(item.id)}
            >
              <Icon size={17} />
              <span>{item.label}</span>
              {badge ? <span className="nav-badge">{badge}</span> : null}
            </button>
          );
        })}

        <div className="sidebar-footer">
          <div className="sys-pill" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
            <div style={{ fontWeight: 700, color: '#fff' }}>{user.name}</div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>{user.organization}</div>
          </div>
          <div className="sys-pill">
            <span className={`dot ${data?.system?.database_mode === 'supabase' ? 'green' : 'amber'}`} />
            <Database size={13} />
            <span>{data?.system?.database_mode === 'supabase' ? 'Supabase Postgres' : 'Local SQLite Fallback'}</span>
          </div>
          <div className="sys-pill">
            <span className={`dot ${data?.system?.gemini_live ? 'green' : 'amber'}`} />
            <Sparkles size={13} />
            <span>{data?.system?.gemini_live ? 'Gemini Vision Live' : 'AI OCR Demo Mode'}</span>
          </div>
          <button className="nav-item" style={{ marginTop: 4, color: '#fca5a5' }} onClick={handleLogout}>
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div>
            <h1 className="page-title">{titles[activeView][0]}</h1>
            <div className="page-subtitle">{titles[activeView][1]}</div>
          </div>
          <div className="topbar-actions">
            <span className="badge blue">{ROLE_LABEL[user.role]}</span>
            <span className="badge gray">{user.organization}</span>
            <button className="btn btn-outline btn-sm" onClick={loadData}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button className="btn btn-outline btn-sm" onClick={handleLogout}>
              <LogOut size={14} /> Sign Out
            </button>
          </div>
        </header>

        <main className="content">
          {loading && !data ? (
            <div className="card">
              <div className="empty-state">Loading your role dashboard…</div>
            </div>
          ) : error ? (
            <div className="card">
              <div className="card-body">
                <div className="alert danger">
                  <AlertCircle size={18} />
                  <div>
                    <strong>Cannot reach FastAPI backend.</strong>
                    <div>{error}</div>
                  </div>
                </div>
              </div>
            </div>
          ) : !data ? null : (
            <>
              {activeView === 'mining' && user.role === 'mining_company' && (
                <MiningDashboard
                  data={data}
                  currentUser={user}
                  onCreateTrip={(payload) => wrap(() => api.createTrip(payload), 'Truck assigned & trip created')}
                  onApproveTrip={(id) => wrap(() => api.approveTrip(id), 'Delivery approved — payment record created')}
                  onResolveDiscrepancy={(id) => wrap(() => api.resolveDiscrepancy(id, { resolution_notes: 'Resolved by mining company.' }), 'Discrepancy resolved')}
                  onOpenChallan={(c) => setSelectedChallan(c)}
                  onOpenPayment={(p) => setSelectedPayment(p)}
                  onOpenDual={(t) => setSelectedDualTrip(t)}
                  onReviewBatch={(id, status) => wrap(() => api.reviewRegisterBatch(id, status), `Register batch marked ${status}`)}
                  onOpenBatch={(b) => setSelectedBatch(b)}
                />
              )}

              {activeView === 'owner' && user.role === 'truck_owner' && (
                <TruckOwnerDashboard
                  data={data}
                  currentUser={user}
                  onRegisterTruck={(payload) => wrap(() => api.createTruck(payload), 'Truck registered successfully')}
                  onUploadChallan={(fd) => wrap(() => api.uploadChallan(fd), 'Challan scanned & verified by AI')}
                  onScanToRegister={(fd) => wrap(() => api.scanToRegister(fd), 'Challan scanned & added to your digital register!')}
                  onSubmitBatch={(payload) => wrap(() => api.submitRegisterBatch(payload), 'Register sent to Depositor successfully!')}
                  onOpenChallan={(c) => setSelectedChallan(c)}
                  onOpenDual={(t) => setSelectedDualTrip(t)}
                  onOpenBatch={(b) => setSelectedBatch(b)}
                />
              )}

              {activeView === 'ai' && user.role === 'mining_company' && (
                <AiChallanLab
                  data={data}
                  onOpenChallan={(c) => setSelectedChallan(c)}
                  onAddQr={(payload) => wrap(() => api.addQrRecord(payload), 'Authorized QR token registered!')}
                />
              )}

              {activeView === 'register' && (user.role === 'mining_company' || user.role === 'truck_owner') && (
                <DigitalRegister data={data} />
              )}
            </>
          )}
        </main>
      </div>

      <ChallanDrawer
        challan={selectedChallan}
        canReview={user.role === 'mining_company'}
        canOwnerConfirm={user.role === 'truck_owner'}
        onClose={() => setSelectedChallan(null)}
        onReview={async (id, status) => {
          await wrap(() => api.reviewChallan(id, status), `Challan marked ${status}`);
          setSelectedChallan(null);
        }}
        onOwnerConfirm={async (id) => {
          await wrap(() => api.ownerConfirmChallan(id), 'Extracted challan details confirmed!');
          setSelectedChallan((prev) => (prev ? { ...prev, review_status: 'OWNER_CONFIRMED' } : null));
        }}
      />

      {user.role === 'mining_company' && (
        <PaymentFlowModal
          payment={selectedPayment}
          onClose={() => setSelectedPayment(null)}
          onApprove={async (id, payload) => {
            const updated = await wrap(() => api.approvePayment(id, payload), 'Payment approved for simulated payout');
            if (updated) setSelectedPayment((prev) => ({ ...prev, ...updated }));
          }}
          onSimulatePay={async (id, payload) => {
            const updated = await wrap(() => api.simulatePay(id, payload), 'Simulated IMPS payout settled!');
            if (updated) setSelectedPayment((prev) => ({ ...prev, ...updated }));
          }}
        />
      )}

      <DualChallanModal
        trip={selectedDualTrip}
        onClose={() => setSelectedDualTrip(null)}
        onInspectChallan={(c) => {
          setSelectedDualTrip(null);
          setSelectedChallan(c);
        }}
      />

      <BatchBillingModal
        batch={selectedBatch ? (data?.batches?.find((x) => x.id === selectedBatch.id) || selectedBatch) : null}
        allTrips={data?.trips || []}
        canPay={user.role === 'mining_company'}
        onClose={() => setSelectedBatch(null)}
        onPayBatch={async (batchId, payload) => {
          const res = await wrap(() => api.payRegisterBatch(batchId, payload), 'Simulated payout completed for register batch!');
          if (res?.receipt) {
            setSelectedBatch((prev) =>
              prev
                ? {
                    ...prev,
                    status: 'PAID',
                    billing: {
                      ...(prev.billing || {}),
                      payment_status: 'PAID',
                      reference_no: res.receipt.reference_no,
                      payment_mode: res.receipt.payment_mode,
                      bank_account_masked: res.receipt.bank_account_masked,
                      gross_amount: res.receipt.gross_amount,
                      deductions: res.receipt.deductions,
                      net_amount: res.receipt.net_amount,
                    },
                  }
                : null,
            );
          }
        }}
      />

      {toast && (
        <div className={`toast ${toast.type}`}>
          {toast.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          {toast.msg}
        </div>
      )}
    </div>
  );
}
