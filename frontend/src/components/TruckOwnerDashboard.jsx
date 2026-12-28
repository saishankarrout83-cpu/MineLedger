import React, { useMemo, useRef, useState } from 'react';
import { Truck, UploadCloud, IndianRupee, Clock, Plus, X, Sparkles, Eye, Search, Send } from 'lucide-react';
import { api, formatINR } from '../api';
import { DecisionBadge, PaymentBadge, TripStatusBadge, VerdictBadge } from './Badges';

function getSubmissionState(trip) {
  if (trip.payment?.status === 'PAID' || trip.status === 'PAID') {
    return { key: 'PAID', label: 'Paid', cls: 'green' };
  }
  if (trip.status === 'VERIFIED') {
    return { key: 'VERIFIED', label: 'Verified', cls: 'green' };
  }
  if (trip.shared_with_depositor) {
    return { key: 'SUBMITTED', label: 'Sent to Depositor', cls: 'blue' };
  }
  return { key: 'PENDING_UPLOAD', label: 'Private (Not Sent)', cls: 'amber' };
}

export default function TruckOwnerDashboard({
  data,
  currentUser,
  onRegisterTruck,
  onUploadChallan,
  onScanToRegister,
  onSubmitBatch,
  onOpenChallan,
  onOpenDual,
  onOpenBatch,
}) {
  const [batchNotes, setBatchNotes] = useState('');
  const [sendingBatch, setSendingBatch] = useState(false);
  const [showTruckModal, setShowTruckModal] = useState(false);
  const [selectedTruckId, setSelectedTruckId] = useState(data.trucks[0]?.id || '');
  const [selectedTripId, setSelectedTripId] = useState(data.trips[0]?.id || '');
  const [stage, setStage] = useState('RECEIVED_STAMPED');
  const [docType, setDocType] = useState('TRANSPORT_CHALLAN');
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [lastScanned, setLastScanned] = useState(null);
  const [uploadMode, setUploadMode] = useState('quick'); // quick (AI auto-log) | trip (attach to existing trip)
  const [search, setSearch] = useState('');
  const [truckFilter, setTruckFilter] = useState('ALL');
  const [subFilter, setSubFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [overrides, setOverrides] = useState({
    override_challan_no: '',
    override_truck_no: '',
    override_qty_mt: '',
    override_qr_token: '',
  });
  const fileRef = useRef();

  const [truckForm, setTruckForm] = useState({
    registration_number: '',
    driver_name: '',
    driver_phone: '',
    vehicle_type: '12-Wheeler Tipper',
    capacity_mt: 28,
    permit_number: '',
  });

  const ownerTrucks = data.trucks.filter((t) => t.owner_id === currentUser.id);
  const ownerTrips = data.trips.filter((t) => t.owner_id === currentUser.id);
  const ownerPayments = data.payments.filter((p) => p.owner_id === currentUser.id);
  const totalEarned = ownerPayments.filter((p) => p.status === 'PAID').reduce((s, p) => s + Number(p.net_amount || 0), 0);
  const totalPending = ownerPayments.filter((p) => p.status !== 'PAID').reduce((s, p) => s + Number(p.net_amount || 0), 0);
  const submittedCount = ownerTrips.filter((t) => (t.challan_count || 0) > 0).length;

  const perTruckSummary = useMemo(() => {
    return data.trucks.map((tr) => {
      const trTrips = data.trips.filter((t) => t.truck_id === tr.id);
      const totalMt = trTrips.reduce((s, t) => s + Number(t.received_qty_mt ?? t.dispatched_qty_mt ?? 0), 0);
      const earned = trTrips
        .filter((t) => t.payment?.status === 'PAID')
        .reduce((s, t) => s + Number(t.payment?.net_amount || 0), 0);
      const pending = trTrips
        .filter((t) => t.payment && t.payment.status !== 'PAID')
        .reduce((s, t) => s + Number(t.payment?.net_amount || 0), 0);
      const submitted = trTrips.filter((t) => (t.challan_count || 0) > 0).length;
      return {
        ...tr,
        tripCount: trTrips.length,
        submittedCount: submitted,
        totalMt: Math.round(totalMt * 100) / 100,
        earned,
        pending,
      };
    });
  }, [data.trucks, data.trips]);

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.trips.filter((t) => {
      if (truckFilter !== 'ALL' && String(t.truck_id) !== String(truckFilter)) return false;
      if (dateFilter && t.dispatch_date !== dateFilter) return false;
      const sub = getSubmissionState(t);
      if (subFilter !== 'ALL' && sub.key !== subFilter) return false;
      if (!q) return true;
      const haystack = [
        t.trip_code,
        t.truck_number,
        t.expected_challan_no,
        t.transport_challan?.pass_no,
        t.weighbridge_slip?.pass_no,
        t.material,
        t.origin_mine,
        t.destination_plant,
        t.driver_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [data.trips, search, truckFilter, subFilter, dateFilter]);

  const handleTruckSubmit = async (e) => {
    e.preventDefault();
    await onRegisterTruck({
      ...truckForm,
      owner_id: currentUser.id,
      capacity_mt: Number(truckForm.capacity_mt),
    });
    setTruckForm({ registration_number: '', driver_name: '', driver_phone: '', vehicle_type: '12-Wheeler Tipper', capacity_mt: 28, permit_number: '' });
    setShowTruckModal(false);
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      if (uploadMode === 'quick' && onScanToRegister) {
        fd.append('file', file);
        if (selectedTruckId) fd.append('truck_id', String(selectedTruckId));
        const res = await onScanToRegister(fd);
        setFile(null);
        if (res?.extracted_record) setLastScanned(res);
      } else {
        fd.append('trip_id', String(selectedTripId || data.trips[0]?.id));
        fd.append('stage', stage);
        fd.append('doc_type', docType);
        fd.append('file', file);
        Object.entries(overrides).forEach(([k, v]) => {
          if (v !== '') fd.append(k, v);
        });
        const res = await onUploadChallan(fd);
        setFile(null);
        setOverrides({ override_challan_no: '', override_truck_no: '', override_qty_mt: '', override_qr_token: '' });
        if (res) onOpenChallan(res);
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Registered Trucks</span>
            <div className="kpi-icon blue"><Truck size={18} /></div>
          </div>
          <div className="kpi-value">{ownerTrucks.length}</div>
          <div className="kpi-foot">{data.trucks.length} total trucks on platform</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Submitted Challans</span>
            <div className="kpi-icon amber"><Send size={18} /></div>
          </div>
          <div className="kpi-value">{submittedCount} / {ownerTrips.length}</div>
          <div className="kpi-foot">{Math.max(0, ownerTrips.length - submittedCount)} awaiting submission</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Total Earnings (Paid)</span>
            <div className="kpi-icon green"><IndianRupee size={18} /></div>
          </div>
          <div className="kpi-value">{formatINR(totalEarned)}</div>
          <div className="kpi-foot">Direct online settlement record</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Pending Payments</span>
            <div className="kpi-icon red"><IndianRupee size={18} /></div>
          </div>
          <div className="kpi-value">{formatINR(totalPending)}</div>
          <div className="kpi-foot">No manual register submission needed</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title"><Sparkles size={15} style={{ verticalAlign: 'middle', color: '#d97706' }} /> Scan Challan &amp; Auto-Log Trip</h3>
              <div className="small muted">AI extracts Date of Delivery, From, To, Trip Number &amp; Gross Weight straight to your register</div>
            </div>
            <div className="pill-tabs">
              <button type="button" className={`pill-tab ${uploadMode === 'quick' ? 'active' : ''}`} onClick={() => setUploadMode('quick')}>
                Quick Scan (Auto-Log)
              </button>
              <button type="button" className={`pill-tab ${uploadMode === 'trip' ? 'active' : ''}`} onClick={() => setUploadMode('trip')}>
                Attach to Trip
              </button>
            </div>
          </div>
          <form className="card-body" onSubmit={handleUploadSubmit}>
            {uploadMode === 'quick' ? (
              <div className="form-group" style={{ marginBottom: 12 }}>
                <label>Truck (optional — AI also reads it from photo)</label>
                <select value={selectedTruckId} onChange={(e) => setSelectedTruckId(e.target.value)}>
                  {data.trucks.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.registration_number} ({tr.driver_name})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
            <div className="form-grid" style={{ marginBottom: 12 }}>
              <div className="form-group">
                <label>Select Trip</label>
                <select value={selectedTripId} onChange={(e) => setSelectedTripId(e.target.value)} required>
                  {data.trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.trip_code} — {t.truck_number} ({t.expected_challan_no})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Document / Challan Type</label>
                <select
                  value={docType}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDocType(val);
                    setStage(val === 'WEIGHBRIDGE_SLIP' ? 'PLANT_DELIVERY' : 'RECEIVED_STAMPED');
                  }}
                >
                  <option value="TRANSPORT_CHALLAN">1. Transport Challan / Consignment Note</option>
                  <option value="WEIGHBRIDGE_SLIP">2. Plant Weighbridge Slip (Delivery Details)</option>
                </select>
              </div>
              <div className="form-group full">
                <label>Challan Stage</label>
                <select value={stage} onChange={(e) => setStage(e.target.value)}>
                  <option value="DEPARTURE">Departure Copy (at Mine Gate)</option>
                  <option value="RECEIVED_STAMPED">Received Stamped Copy (at Plant)</option>
                  <option value="PLANT_DELIVERY">Plant Weighbridge / Delivery Slip</option>
                </select>
              </div>
            </div>
            )}

            <div
              className={`dropzone ${drag ? 'drag' : ''}`}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                if (e.dataTransfer.files?.[0]) setFile(e.dataTransfer.files[0]);
              }}
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/*,.pdf,.txt"
                hidden
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              <UploadCloud size={28} color="#d97706" />
              <div style={{ fontWeight: 700, marginTop: 6 }}>
                {file ? file.name : 'Drop challan image / PDF here or click to browse'}
              </div>
              <div className="small muted" style={{ marginTop: 3 }}>
                Supports PNG, JPG, PDF, TXT • Automatic duplicate & QR check
              </div>
            </div>

            <details style={{ marginTop: 12 }}>
              <summary className="small muted" style={{ cursor: 'pointer', fontWeight: 600 }}>
                Optional: Test AI Anomaly Detection (override extracted fields)
              </summary>
              <div className="form-grid" style={{ marginTop: 10 }}>
                <div className="form-group">
                  <label>Challan No.</label>
                  <input value={overrides.override_challan_no} onChange={(e) => setOverrides({ ...overrides, override_challan_no: e.target.value })} placeholder="e.g. CHL-2026-9001 (duplicate test)" />
                </div>
                <div className="form-group">
                  <label>Truck No.</label>
                  <input value={overrides.override_truck_no} onChange={(e) => setOverrides({ ...overrides, override_truck_no: e.target.value })} placeholder="e.g. OD-99-ZZ-0000 (mismatch test)" />
                </div>
                <div className="form-group">
                  <label>Quantity (MT)</label>
                  <input type="number" step="0.01" value={overrides.override_qty_mt} onChange={(e) => setOverrides({ ...overrides, override_qty_mt: e.target.value })} placeholder="e.g. 42.5 (overweight test)" />
                </div>
                <div className="form-group">
                  <label>QR Token</label>
                  <input value={overrides.override_qr_token} onChange={(e) => setOverrides({ ...overrides, override_qr_token: e.target.value })} placeholder="e.g. QR-I3MS-9005E or FAKE-QR" />
                </div>
              </div>
            </details>

            <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="small muted">Upload any PNG/JPG/PDF, or test with the samples below</span>
              <button className="btn btn-accent" type="submit" disabled={!file || uploading}>
                {uploading ? 'Scanning with AI…' : uploadMode === 'quick' ? 'Scan & Save to Register' : 'Upload & Run AI Check'}
              </button>
            </div>

            {lastScanned?.extracted_record && (
              <div className={`alert ${lastScanned.duplicate_detected ? 'danger' : 'success'}`} style={{ marginTop: 12, flexDirection: 'column', gap: 6 }}>
                <strong>
                  {lastScanned.duplicate_detected
                    ? `Saved (${lastScanned.trip_code}) — Possible Duplicate Flagged!`
                    : `Auto-Logged to Digital Register (${lastScanned.trip_code})`}
                </strong>
                <div className="small" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px', width: '100%' }}>
                  <span>Date of Delivery: <strong className="mono">{lastScanned.extracted_record.date_of_delivery}</strong></span>
                  <span>Trip Number: <strong className="mono">{lastScanned.extracted_record.trip_number}</strong></span>
                  <span>From (Origin): <strong>{lastScanned.extracted_record.origin}</strong></span>
                  <span>To (Destination): <strong>{lastScanned.extracted_record.destination}</strong></span>
                  <span>Gross Weight: <strong className="mono">{lastScanned.extracted_record.gross_weight_mt} MT</strong></span>
                  <span>Truck No: <strong className="mono">{lastScanned.extracted_record.truck_number}</strong></span>
                </div>
              </div>
            )}

            <div
              style={{
                marginTop: 14,
                padding: '10px 12px',
                borderRadius: 10,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
              }}
            >
              <div className="small" style={{ fontWeight: 700, color: '#334155', marginBottom: 7 }}>
                Existing Sample Challans (preview / download to test AI):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <a className="btn btn-outline btn-sm" href={api.fileUrl('test_upload_valid_9005.png')} target="_blank" rel="noreferrer">
                  Valid Sample (TRP-1005)
                </a>
                <a className="btn btn-outline btn-sm" href={api.fileUrl('sample_dual_transport_9006.png')} target="_blank" rel="noreferrer">
                  Transport Challan (TRP-1006)
                </a>
                <a className="btn btn-outline btn-sm" href={api.fileUrl('sample_dual_weighbridge_9006.png')} target="_blank" rel="noreferrer">
                  Weighbridge Slip (TRP-1006)
                </a>
                <a className="btn btn-outline btn-sm" href={api.fileUrl('sample_9003_flagged.png')} target="_blank" rel="noreferrer">
                  Flagged Mismatch (TRP-1003)
                </a>
              </div>
            </div>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Fleet Registry ({data.trucks.length} Trucks)</h3>
            <button className="btn btn-primary btn-sm" onClick={() => setShowTruckModal(true)}>
              <Plus size={14} /> Register Truck
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Truck Number</th>
                  <th>Driver</th>
                  <th>Capacity</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.trucks.map((tr) => (
                  <tr key={tr.id}>
                    <td>
                      <div style={{ fontWeight: 700 }} className="mono">{tr.registration_number}</div>
                      <div className="small muted">{tr.vehicle_type}</div>
                    </td>
                    <td>
                      <div>{tr.driver_name}</div>
                      <div className="small muted">{tr.driver_phone || '—'}</div>
                    </td>
                    <td className="mono">{tr.capacity_mt} MT</td>
                    <td>
                      <span className={`badge ${tr.status === 'AVAILABLE' ? 'green' : 'blue'}`}>{tr.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title"><Send size={15} style={{ verticalAlign: 'middle', color: '#d97706' }} /> Send Virtual Register to Depositor</h3>
            <div className="small muted">Private by default — the Depositor can ONLY see trips after you grant permission and send them here</div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              value={batchNotes}
              onChange={(e) => setBatchNotes(e.target.value)}
              placeholder="Optional note (e.g. Week 4 trips)"
              style={{ width: 220 }}
            />
            <button
              className="btn btn-accent"
              disabled={sendingBatch || submittedCount === 0}
              onClick={async () => {
                setSendingBatch(true);
                try {
                  await onSubmitBatch({ notes: batchNotes });
                  setBatchNotes('');
                } finally {
                  setSendingBatch(false);
                }
              }}
            >
              <Send size={14} /> {sendingBatch ? 'Sending…' : `Send ${submittedCount} Recorded Trips`}
            </button>
          </div>
        </div>
        {(data.batches || []).length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Batch Code</th>
                  <th>Depositor</th>
                  <th>Trips</th>
                  <th>Total Gross (MT)</th>
                  <th>Total Amount</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.batches.map((b) => (
                  <tr key={b.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{b.batch_code}</td>
                    <td>{b.depositor_org || b.depositor_name}</td>
                    <td className="mono">{b.trip_count}</td>
                    <td className="mono">{Number(b.total_gross_mt || 0).toFixed(2)} MT</td>
                    <td className="mono" style={{ fontWeight: 700 }}>{formatINR(b.billing?.net_amount ?? b.total_amount)}</td>
                    <td>
                      <span className={`badge ${b.status === 'PAID' ? 'green' : b.status === 'REVIEWED' ? 'blue' : 'amber'}`}>
                        {b.status}
                      </span>
                    </td>
                    <td className="small muted">{b.notes || '—'}</td>
                    <td>
                      <button className="btn btn-outline btn-sm" onClick={() => onOpenBatch && onOpenBatch(b)}>
                        {b.status === 'PAID' ? 'View Receipt' : 'View Bill'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Per-Truck Trip & Earnings Summary</h3>
            <div className="small muted">Automatically calculated totals — no manual register math</div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Truck No.</th>
                <th>Driver</th>
                <th>Trips</th>
                <th>Submitted</th>
                <th>Total Weight</th>
                <th>Earned (Paid)</th>
                <th>Pending</th>
              </tr>
            </thead>
            <tbody>
              {perTruckSummary.length === 0 ? (
                <tr><td colSpan="7" className="empty-state">No trucks registered yet.</td></tr>
              ) : (
                perTruckSummary.map((s) => (
                  <tr key={s.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{s.registration_number}</td>
                    <td>{s.driver_name}</td>
                    <td className="mono" style={{ fontWeight: 700 }}>{s.tripCount}</td>
                    <td className="mono">{s.submittedCount} / {s.tripCount}</td>
                    <td className="mono">{s.totalMt.toFixed(2)} MT</td>
                    <td className="mono" style={{ color: '#059669', fontWeight: 700 }}>{formatINR(s.earned)}</td>
                    <td className="mono" style={{ color: s.pending > 0 ? '#b45309' : '#64748b', fontWeight: 600 }}>{formatINR(s.pending)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Completed & Active Trips Ledger (Online Register)</h3>
            <div className="small muted">Search past trips instantly by challan no., pass no., truck, date, or destination</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search challan, truck, destination…"
                style={{ paddingLeft: 28, width: 220 }}
              />
            </div>
            <select value={truckFilter} onChange={(e) => setTruckFilter(e.target.value)}>
              <option value="ALL">All Trucks</option>
              {data.trucks.map((tr) => (
                <option key={tr.id} value={tr.id}>{tr.registration_number}</option>
              ))}
            </select>
            <select value={subFilter} onChange={(e) => setSubFilter(e.target.value)}>
              <option value="ALL">All Submission States</option>
              <option value="PENDING_UPLOAD">Not Submitted</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="VERIFIED">Verified</option>
              <option value="PAID">Paid</option>
            </select>
            <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
            {(search || truckFilter !== 'ALL' || subFilter !== 'ALL' || dateFilter) && (
              <button
                className="btn btn-outline btn-sm"
                onClick={() => { setSearch(''); setTruckFilter('ALL'); setSubFilter('ALL'); setDateFilter(''); }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Trip / Date</th>
                <th>Truck</th>
                <th>Material & Destination</th>
                <th>Qty (MT)</th>
                <th>Submission</th>
                <th>AI Status</th>
                <th>Earnings / Payment</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredTrips.length === 0 ? (
                <tr><td colSpan="8" className="empty-state">No trips match your search or filters.</td></tr>
              ) : (
                filteredTrips.map((t) => {
                  const latest = t.challans?.[0];
                  const sub = getSubmissionState(t);
                  return (
                    <tr key={t.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{t.trip_code}</div>
                        <div className="small muted">{t.dispatch_date}</div>
                      </td>
                      <td className="mono">{t.truck_number}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{t.material}</div>
                        <div className="small muted">{t.destination_plant}</div>
                      </td>
                      <td className="mono">{t.received_qty_mt ?? t.dispatched_qty_mt} MT</td>
                      <td>
                        <span className={`badge ${sub.cls}`}>{sub.label}</span>
                      </td>
                      <td>
                        {t.decision && <div style={{ marginBottom: 4 }}><DecisionBadge decision={t.decision} /></div>}
                        {latest ? <VerdictBadge verdict={latest.ai_verdict} /> : <span className="badge gray">Pending Upload</span>}
                      </td>
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>{formatINR(t.payment?.net_amount ?? t.expected_amount)}</div>
                        <PaymentBadge status={t.payment?.status} />
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          <TripStatusBadge status={t.status} />
                          <button className="btn btn-outline btn-sm" onClick={() => onOpenDual && onOpenDual(t)}>
                            Both Challans ({t.challan_count})
                          </button>
                          {latest && (
                            <button className="btn btn-outline btn-sm" onClick={() => onOpenChallan(latest)}>
                              <Eye size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showTruckModal && (
        <div className="backdrop" onClick={() => setShowTruckModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Register New Truck</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowTruckModal(false)}><X size={15} /></button>
            </div>
            <form onSubmit={handleTruckSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-group">
                    <label>Registration Number</label>
                    <input value={truckForm.registration_number} onChange={(e) => setTruckForm({ ...truckForm, registration_number: e.target.value })} placeholder="OD-09-ZZ-5521" required />
                  </div>
                  <div className="form-group">
                    <label>Vehicle Type</label>
                    <select value={truckForm.vehicle_type} onChange={(e) => setTruckForm({ ...truckForm, vehicle_type: e.target.value })}>
                      <option>12-Wheeler Tipper</option>
                      <option>14-Wheeler Tipper</option>
                      <option>16-Wheeler Dumper</option>
                      <option>18-Wheeler Trailer</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Driver Name</label>
                    <input value={truckForm.driver_name} onChange={(e) => setTruckForm({ ...truckForm, driver_name: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Driver Phone</label>
                    <input value={truckForm.driver_phone} onChange={(e) => setTruckForm({ ...truckForm, driver_phone: e.target.value })} placeholder="+91 98xxx xxxxx" />
                  </div>
                  <div className="form-group">
                    <label>Capacity (MT)</label>
                    <input type="number" step="0.5" value={truckForm.capacity_mt} onChange={(e) => setTruckForm({ ...truckForm, capacity_mt: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Permit Number</label>
                    <input value={truckForm.permit_number} onChange={(e) => setTruckForm({ ...truckForm, permit_number: e.target.value })} placeholder="PER-OD-2026-xxxx" />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowTruckModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent">Save Truck</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
