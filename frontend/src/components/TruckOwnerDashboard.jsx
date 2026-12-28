import React, { useMemo, useRef, useState } from 'react';
import { Truck, UploadCloud, IndianRupee, Plus, X, Sparkles, Eye, Search, Send } from 'lucide-react';
import { api, formatINR } from '../api';
import { PaymentBadge, TripStatusBadge } from './Badges';

function getSubmissionState(trip) {
  if (trip.payment?.status === 'PAID' || trip.status === 'PAID') {
    return { key: 'PAID', label: 'Paid', cls: 'green' };
  }
  if (trip.shared_with_depositor) {
    return { key: 'SENT', label: 'Sent to Depositor', cls: 'blue' };
  }
  return { key: 'PRIVATE', label: 'Not Sent', cls: 'amber' };
}

export default function TruckOwnerDashboard({
  data,
  currentUser,
  onRegisterTruck,
  onScanToRegister,
  onSubmitBatch,
  onOpenChallan,
  onOpenBatch,
}) {
  const [showTruckModal, setShowTruckModal] = useState(false);
  const [selectedTruckId, setSelectedTruckId] = useState(data.trucks[0]?.id || '');
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [lastScanned, setLastScanned] = useState(null);
  const [batchNotes, setBatchNotes] = useState('');
  const [sendingBatch, setSendingBatch] = useState(false);
  const [search, setSearch] = useState('');
  const [truckFilter, setTruckFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const fileRef = useRef();

  const [truckForm, setTruckForm] = useState({
    registration_number: '',
    driver_name: '',
    driver_phone: '',
    vehicle_type: '12-Wheeler Tipper',
    capacity_mt: 28,
    permit_number: '',
  });

  const ownerTrips = data.trips;
  const ownerPayments = data.payments;
  const totalEarned = ownerPayments.filter((p) => p.status === 'PAID').reduce((s, p) => s + Number(p.net_amount || 0), 0);
  const totalPending = ownerPayments.filter((p) => p.status !== 'PAID').reduce((s, p) => s + Number(p.net_amount || 0), 0);
  const recordableCount = ownerTrips.filter((t) => (t.challan_count || 0) > 0).length;

  const perTruckSummary = useMemo(() => {
    return data.trucks.map((tr) => {
      const trTrips = data.trips.filter((t) => t.truck_id === tr.id);
      const totalMt = trTrips.reduce((s, t) => {
        const g = t.transport_challan?.gross_wt_mt ?? t.weighbridge_slip?.gross_wt_mt ?? t.dispatched_qty_mt ?? 0;
        return s + Number(g);
      }, 0);
      const earned = trTrips
        .filter((t) => t.payment?.status === 'PAID')
        .reduce((s, t) => s + Number(t.payment?.net_amount || 0), 0);
      const pending = trTrips
        .filter((t) => t.payment && t.payment.status !== 'PAID')
        .reduce((s, t) => s + Number(t.payment?.net_amount || 0), 0);
      return {
        ...tr,
        tripCount: trTrips.length,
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
      if (!q) return true;
      const hay = [
        t.trip_code,
        t.dispatch_date,
        t.truck_number,
        t.expected_challan_no,
        t.transport_challan?.pass_no,
        t.origin_mine,
        t.destination_plant,
        t.driver_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [data.trips, search, truckFilter, dateFilter]);

  const handleTruckSubmit = async (e) => {
    e.preventDefault();
    await onRegisterTruck({
      ...truckForm,
      capacity_mt: Number(truckForm.capacity_mt),
    });
    setTruckForm({ registration_number: '', driver_name: '', driver_phone: '', vehicle_type: '12-Wheeler Tipper', capacity_mt: 28, permit_number: '' });
    setShowTruckModal(false);
  };

  const handleScanSubmit = async (e) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (selectedTruckId) fd.append('truck_id', String(selectedTruckId));
      const res = await onScanToRegister(fd);
      setFile(null);
      if (res?.extracted_record) setLastScanned(res);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      {/* Simple KPI row */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>My Trucks</span>
            <div className="kpi-icon blue"><Truck size={18} /></div>
          </div>
          <div className="kpi-value">{data.trucks.length}</div>
          <div className="kpi-foot">Registered fleet</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Recorded Trips</span>
            <div className="kpi-icon amber"><Send size={18} /></div>
          </div>
          <div className="kpi-value">{ownerTrips.length}</div>
          <div className="kpi-foot">{ownerTrips.filter((t) => t.shared_with_depositor).length} sent to Depositor</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Earnings Received</span>
            <div className="kpi-icon green"><IndianRupee size={18} /></div>
          </div>
          <div className="kpi-value">{formatINR(totalEarned)}</div>
          <div className="kpi-foot">Paid by Depositor</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Pending Payments</span>
            <div className="kpi-icon red"><IndianRupee size={18} /></div>
          </div>
          <div className="kpi-value">{formatINR(totalPending)}</div>
          <div className="kpi-foot">Awaiting settlement</div>
        </div>
      </div>

      {/* Scan + Fleet side by side */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title"><Sparkles size={15} style={{ verticalAlign: 'middle', color: '#d97706' }} /> Scan Challan to Save Trip</h3>
              <div className="small muted">Extracts Date of Delivery, From, To, Trip Number &amp; Gross Weight automatically</div>
            </div>
          </div>
          <form className="card-body" onSubmit={handleScanSubmit}>
            <div className="form-group" style={{ marginBottom: 12 }}>
              <label>Truck (optional — also extracted from challan)</label>
              <select value={selectedTruckId} onChange={(e) => setSelectedTruckId(e.target.value)}>
                {data.trucks.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.registration_number} ({tr.driver_name})
                  </option>
                ))}
              </select>
            </div>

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
                {file ? file.name : 'Upload challan photo or PDF'}
              </div>
              <div className="small muted" style={{ marginTop: 3 }}>
                PNG, JPG, PDF — saved straight into your digital register
              </div>
            </div>

            <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-accent" type="submit" disabled={!file || uploading}>
                {uploading ? 'Extracting details…' : 'Scan & Save to Register'}
              </button>
            </div>

            {lastScanned?.extracted_record && (
              <div className="alert success" style={{ marginTop: 12, flexDirection: 'column', gap: 6 }}>
                <strong>Saved to Digital Register ({lastScanned.trip_code})</strong>
                <div className="small" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px', width: '100%' }}>
                  <span>Date of Delivery: <strong className="mono">{lastScanned.extracted_record.date_of_delivery}</strong></span>
                  <span>Trip Number: <strong className="mono">{lastScanned.extracted_record.trip_number}</strong></span>
                  <span>From: <strong>{lastScanned.extracted_record.origin}</strong></span>
                  <span>To: <strong>{lastScanned.extracted_record.destination}</strong></span>
                  <span>Gross Weight: <strong className="mono">{lastScanned.extracted_record.gross_weight_mt} MT</strong></span>
                  <span>Truck No: <strong className="mono">{lastScanned.extracted_record.truck_number}</strong></span>
                </div>
              </div>
            )}

            <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div className="small" style={{ fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                Sample Challan Images:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <a className="btn btn-outline btn-sm" href={api.fileUrl('test_upload_valid_9005.png')} target="_blank" rel="noreferrer">
                  Sample Challan 1
                </a>
                <a className="btn btn-outline btn-sm" href={api.fileUrl('sample_dual_transport_9006.png')} target="_blank" rel="noreferrer">
                  Sample Transport Note
                </a>
                <a className="btn btn-outline btn-sm" href={api.fileUrl('sample_dual_weighbridge_9006.png')} target="_blank" rel="noreferrer">
                  Sample Weighbridge Slip
                </a>
              </div>
            </div>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">My Trucks &amp; Drivers ({data.trucks.length})</h3>
            <button className="btn btn-primary btn-sm" onClick={() => setShowTruckModal(true)}>
              <Plus size={14} /> Add Truck
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Truck No.</th>
                  <th>Driver</th>
                  <th>Trips</th>
                  <th>Gross (MT)</th>
                  <th>Earned</th>
                </tr>
              </thead>
              <tbody>
                {perTruckSummary.length === 0 ? (
                  <tr><td colSpan="5" className="empty-state">No trucks added yet.</td></tr>
                ) : (
                  perTruckSummary.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div style={{ fontWeight: 700 }} className="mono">{s.registration_number}</div>
                        <div className="small muted">{s.vehicle_type}</div>
                      </td>
                      <td>
                        <div>{s.driver_name}</div>
                        <div className="small muted">{s.driver_phone || '—'}</div>
                      </td>
                      <td className="mono" style={{ fontWeight: 700 }}>{s.tripCount}</td>
                      <td className="mono">{s.totalMt.toFixed(2)} MT</td>
                      <td className="mono" style={{ color: '#059669', fontWeight: 700 }}>{formatINR(s.earned)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Send Register to Depositor */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title"><Send size={15} style={{ verticalAlign: 'middle', color: '#d97706' }} /> Send Register to Depositor</h3>
            <div className="small muted">Private by default — the Depositor only sees trips after you send them</div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              value={batchNotes}
              onChange={(e) => setBatchNotes(e.target.value)}
              placeholder="Optional note (e.g. Week 4)"
              style={{ width: 200 }}
            />
            <button
              className="btn btn-accent"
              disabled={sendingBatch || recordableCount === 0}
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
              <Send size={14} /> {sendingBatch ? 'Sending…' : `Send ${recordableCount} Trips`}
            </button>
          </div>
        </div>
        {(data.batches || []).length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Depositor</th>
                  <th>Trips</th>
                  <th>Gross (MT)</th>
                  <th>Amount</th>
                  <th>Status</th>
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

      {/* Simple Trips Register */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">My Recorded Trips</h3>
            <div className="small muted">Search past trips by date, trip number, truck, or location</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search trip, truck, place…"
                style={{ paddingLeft: 28, width: 210 }}
              />
            </div>
            <select value={truckFilter} onChange={(e) => setTruckFilter(e.target.value)}>
              <option value="ALL">All Trucks</option>
              {data.trucks.map((tr) => (
                <option key={tr.id} value={tr.id}>{tr.registration_number}</option>
              ))}
            </select>
            <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
            {(search || truckFilter !== 'ALL' || dateFilter) && (
              <button className="btn btn-outline btn-sm" onClick={() => { setSearch(''); setTruckFilter('ALL'); setDateFilter(''); }}>
                Clear
              </button>
            )}
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date of Delivery</th>
                <th>Trip Number</th>
                <th>From → To</th>
                <th>Truck</th>
                <th>Gross Weight</th>
                <th>Status</th>
                <th>Payment</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredTrips.length === 0 ? (
                <tr><td colSpan="8" className="empty-state">No trips found.</td></tr>
              ) : (
                filteredTrips.map((t) => {
                  const latest = t.challans?.[0];
                  const sub = getSubmissionState(t);
                  const grossMt = t.transport_challan?.gross_wt_mt ?? t.weighbridge_slip?.gross_wt_mt ?? t.dispatched_qty_mt;
                  return (
                    <tr key={t.id}>
                      <td className="mono">{t.dispatch_date}</td>
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>{t.expected_challan_no || t.trip_code}</div>
                        <div className="small muted">{t.trip_code}</div>
                      </td>
                      <td className="small">{t.origin_mine} → {t.destination_plant}</td>
                      <td className="mono">{t.truck_number}</td>
                      <td className="mono" style={{ fontWeight: 700 }}>{Number(grossMt || 0).toFixed(2)} MT</td>
                      <td><span className={`badge ${sub.cls}`}>{sub.label}</span></td>
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>{formatINR(t.payment?.net_amount ?? t.expected_amount)}</div>
                        <PaymentBadge status={t.payment?.status} />
                      </td>
                      <td>
                        {latest && (
                          <button className="btn btn-outline btn-sm" onClick={() => onOpenChallan(latest)}>
                            <Eye size={13} /> Photo
                          </button>
                        )}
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
              <h3>Add Truck &amp; Driver</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowTruckModal(false)}><X size={15} /></button>
            </div>
            <form onSubmit={handleTruckSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-group">
                    <label>Truck Number</label>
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
                    <input value={truckForm.permit_number} onChange={(e) => setTruckForm({ ...truckForm, permit_number: e.target.value })} placeholder="Optional" />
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
