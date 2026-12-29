import React, { useEffect, useState } from 'react';
import { Truck, LogOut, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { api, getToken, setToken } from './api';
import LandingPage from './components/LandingPage';
import LoginPage from './components/LoginPage';
import DriverDashboard from './components/DriverDashboard';
import OwnerDashboard from './components/OwnerDashboard';
import ChallanDrawer from './components/ChallanDrawer';

const ROLE_LABEL = {
  truck_owner: 'Truck Owner',
  truck_driver: 'Truck Driver',
  mining_company: 'Depositor',
};

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authScreen, setAuthScreen] = useState('landing'); // landing | login | register
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedChallan, setSelectedChallan] = useState(null);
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
        setError(e.message || 'Unable to connect to backend.');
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
    setSelectedChallan(null);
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
    setAuthScreen('landing');
  };

  const wrap = async (fn, successMsg) => {
    try {
      const res = await fn();
      await loadData();
      if (successMsg) showToast(successMsg, 'success');
      return res;
    } catch (e) {
      showToast(e.message || 'Something went wrong', 'error');
      return null;
    }
  };

  if (!authChecked) {
    return (
      <div className="simple-auth-shell">
        <div className="muted">Loading MineLedger…</div>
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

  return (
    <div className="clean-shell">
      <header className="no-print clean-header">
        <div className="clean-container clean-header-inner">
          <div className="min-brand">
            <div className="min-brand-icon">
              <Truck size={18} strokeWidth={2.2} />
            </div>
            <div>
              <div className="min-brand-text" style={{ fontSize: 18 }}>
                Mine<span>Ledger</span>
              </div>
            </div>
          </div>

          <div className="clean-header-right">
            <span className="clean-user-meta">
              <strong>{user.name}</strong>
              <span className="clean-role-tag">{ROLE_LABEL[user.role] || user.role}</span>
            </span>
            <button className="btn btn-outline btn-sm" onClick={loadData}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button className="btn btn-outline btn-sm" onClick={handleLogout}>
              <LogOut size={14} /> Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="clean-container clean-main">
        {loading && !data ? (
          <div className="clean-card"><div className="clean-empty">Loading dashboard…</div></div>
        ) : error ? (
          <div className="clean-card">
            <div className="clean-card-body">
              <div className="alert danger" style={{ marginBottom: 0 }}>
                <AlertCircle size={17} />
                <div>{error}</div>
              </div>
            </div>
          </div>
        ) : !data ? null : (
          <>
            <div className="no-print clean-page-head">
              <h1>
                {user.role === 'truck_driver'
                  ? 'Driver Challan Upload'
                  : 'Truck Owner Dashboard'}
              </h1>
              <p>
                {user.role === 'truck_driver'
                  ? `Upload challan photos straight to ${user.organization}.`
                  : `${user.organization} — Extract driver challans, manage billing & print hardcopy statements.`}
              </p>
            </div>

            {user.role === 'truck_driver' ? (
              <DriverDashboard
                data={data}
                currentUser={user}
                onUpload={(fd) => wrap(() => api.driverUpload(fd), 'Challan photo sent to your Truck Owner!')}
                onDeleteChallan={(id) => wrap(() => api.deleteChallan(id), 'Upload deleted.')}
                onOpenChallan={(c) => setSelectedChallan(c)}
              />
            ) : (
              <OwnerDashboard
                data={data}
                currentUser={user}
                onExtractChallan={(id) => wrap(() => api.extractChallan(id), 'Challan details extracted and saved!')}
                onScanDirect={(fd) => wrap(() => api.scanToRegister(fd), 'Challan scanned and saved to register!')}
                onRegisterTruck={(payload) => wrap(() => api.createTruck(payload), 'Truck added!')}
                onCreateDriver={(payload) => wrap(() => api.createDriver(payload), 'Driver login created!')}
                onUpdateRate={(rate) => wrap(() => api.updateBulkRate(rate), 'Billing rate updated!')}
                onUpdateTrip={(id, payload) => wrap(() => api.updateTrip(id, payload), 'Trip updated!')}
                onDeleteTrip={(id) => wrap(() => api.deleteTrip(id), 'Trip deleted.')}
                onDeleteChallan={(id) => wrap(() => api.deleteChallan(id), 'Photo deleted.')}
                onOpenChallan={(c) => setSelectedChallan(c)}
              />
            )}
          </>
        )}
      </main>

      <ChallanDrawer
        challan={selectedChallan}
        onClose={() => setSelectedChallan(null)}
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
