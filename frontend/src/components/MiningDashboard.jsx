import React, { useState } from 'react';
import {
  Truck,
  CheckCircle2,
  AlertTriangle,
  IndianRupee,
  Plus,
  Eye,
  ShieldCheck,
  X,
  CreditCard,
  Search,
} from 'lucide-react';
import { formatINR } from '../api';
import { DecisionBadge, PaymentBadge, RiskBar, TripStatusBadge, VerdictBadge } from './Badges';

export default function MiningDashboard({
  data,
  currentUser,
  onCreateTrip,
  onApproveTrip,
  onResolveDiscrepancy,
  onOpenChallan,
  onOpenPayment,
  onOpenDual,
  onReviewBatch,
  onOpenBatch,
}) {
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [showAssign, setShowAssign] = useState(false);
  const [form, setForm] = useState({
    truck_id: data.trucks[0]?.id || '',
    destination_plant: 'Paradeep Steel Plant (Gate-2)',
    material: 'Iron Ore Fines',
    origin_mine: 'Joda East Pit-3',
    dispatched_qty_mt: 25.0,
    rate_per_mt: 480,
    expected_challan_no: '',
    notes: '',
  });

  const filteredTrips = data.trips.filter((t) => {
    if (filter === 'FLAGGED' && !(t.has_flagged_challan || t.status === 'DISCREPANCY')) return false;
    if (filter !== 'ALL' && filter !== 'FLAGGED' && t.status !== filter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const hay = [
      t.trip_code,
      t.dispatch_date,
      t.truck_number,
      t.owner_name,
      t.owner_org,
      t.driver_name,
      t.material,
      t.origin_mine,
      t.destination_plant,
      t.expected_challan_no,
      t.transport_challan?.pass_no,
      t.weighbridge_slip?.pass_no,
      t.weighbridge_slip?.gate_entry_no,
      t.weighbridge_slip?.po_no,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    await onCreateTrip({
      ...form,
      truck_id: Number(form.truck_id),
      dispatched_qty_mt: Number(form.dispatched_qty_mt),
      rate_per_mt: Number(form.rate_per_mt),
    });
    setShowAssign(false);
  };

  const openDiscs = data.discrepancies.filter((d) => d.status === 'OPEN');

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Total Trips</span>
            <div className="kpi-icon blue"><Truck size={18} /></div>
          </div>
          <div className="kpi-value">{data.stats.total_trips}</div>
          <div className="kpi-foot">{data.stats.active_trips} currently active</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Verified Deliveries</span>
            <div className="kpi-icon green"><CheckCircle2 size={18} /></div>
          </div>
          <div className="kpi-value">{data.stats.verified_trips}</div>
          <div className="kpi-foot">{data.stats.total_dispatched_mt} MT total dispatched</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>AI Flags / Discrepancies</span>
            <div className="kpi-icon red"><AlertTriangle size={18} /></div>
          </div>
          <div className="kpi-value">{data.stats.discrepancy_count + data.stats.flagged_challans}</div>
          <div className="kpi-foot">{data.stats.duplicate_challans} duplicate challans blocked</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Settled Payouts (Sim)</span>
            <div className="kpi-icon amber"><IndianRupee size={18} /></div>
          </div>
          <div className="kpi-value">{formatINR(data.stats.total_paid)}</div>
          <div className="kpi-foot">{formatINR(data.stats.total_pending)} pending approval/pay</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Received Registers from Truck Owners ({(data.batches || []).length})</h3>
            <div className="small muted">Privacy enforced — you only see trips &amp; challans after a Truck Owner sends their register to you</div>
          </div>
        </div>
        {(data.batches || []).length === 0 ? (
          <div className="empty-state">No register batches sent by truck owners yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Batch Code</th>
                  <th>Truck Owner</th>
                  <th>Trips</th>
                  <th>Total Gross (MT)</th>
                  <th>Total Amount</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.batches.map((b) => (
                  <tr key={b.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{b.batch_code}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{b.owner_name}</div>
                      <div className="small muted">{b.owner_org}</div>
                    </td>
                    <td className="mono" style={{ fontWeight: 700 }}>{b.trip_count}</td>
                    <td className="mono">{Number(b.total_gross_mt || 0).toFixed(2)} MT</td>
                    <td className="mono" style={{ fontWeight: 700 }}>{formatINR(b.total_amount)}</td>
                    <td>
                      <span className={`badge ${b.status === 'PAID' ? 'green' : b.status === 'REVIEWED' ? 'blue' : 'amber'}`}>
                        {b.status}
                      </span>
                    </td>
                    <td className="small muted">{b.notes || '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className={`btn ${b.status === 'PAID' ? 'btn-outline' : 'btn-accent'} btn-sm`}
                          onClick={() => onOpenBatch && onOpenBatch(b)}
                        >
                          <CreditCard size={13} /> {b.status === 'PAID' ? 'View Receipt' : 'AI Billing & Pay'}
                        </button>
                        {b.status === 'SUBMITTED' && (
                          <button className="btn btn-primary btn-sm" onClick={() => onReviewBatch && onReviewBatch(b.id, 'REVIEWED')}>
                            Mark Reviewed
                          </button>
                        )}
                      </div>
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
            <h3 className="card-title">Trip Monitor & Dispatch Assignments</h3>
            <div className="small muted">Assign trucks, review AI-verified challans, approve deliveries, and manage payouts</div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search trip, challan, pass, truck, owner…"
                style={{ paddingLeft: 28, width: 250 }}
              />
            </div>
            <div className="pill-tabs">
              {['ALL', 'ASSIGNED', 'ARRIVED_PLANT', 'UNLOADED', 'DISCREPANCY', 'VERIFIED', 'PAID', 'FLAGGED'].map((f) => (
                <button key={f} className={`pill-tab ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                  {f.replace('_', ' ')}
                </button>
              ))}
            </div>
            <button className="btn btn-accent" onClick={() => setShowAssign(true)}>
              <Plus size={15} /> Assign Truck
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Trip / Challan</th>
                <th>Truck & Driver</th>
                <th>Route & Material</th>
                <th>Dispatched / Recv</th>
                <th>AI Verification</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTrips.length === 0 ? (
                <tr><td colSpan="7" className="empty-state">No trips match this filter.</td></tr>
              ) : (
                filteredTrips.map((t) => {
                  const latestChallan = t.challans?.[0];
                  return (
                    <tr key={t.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{t.trip_code}</div>
                        <div className="small mono muted">{t.expected_challan_no}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{t.truck_number}</div>
                        <div className="small muted">{t.driver_name} • {t.owner_name}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{t.material}</div>
                        <div className="small muted">{t.origin_mine} → {t.destination_plant}</div>
                      </td>
                      <td className="mono">
                        <div>{t.dispatched_qty_mt} MT</div>
                        <div className="small muted">
                          Recv: {t.received_qty_mt !== null && t.received_qty_mt !== undefined ? `${t.received_qty_mt} MT` : 'Pending'}
                        </div>
                      </td>
                      <td>
                        {t.decision && <div style={{ marginBottom: 4 }}><DecisionBadge decision={t.decision} /></div>}
                        {latestChallan ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <VerdictBadge verdict={latestChallan.ai_verdict} />
                            <RiskBar score={t.max_risk_score} />
                          </div>
                        ) : (
                          <span className="badge gray">No challan yet</span>
                        )}
                      </td>
                      <td>
                        <TripStatusBadge status={t.status} />
                        {t.payment && (
                          <div style={{ marginTop: 4 }}><PaymentBadge status={t.payment.status} /></div>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {latestChallan && (
                            <button className="btn btn-outline btn-sm" onClick={() => onOpenChallan(latestChallan)}>
                              <Eye size={13} /> AI Report
                            </button>
                          )}
                          <button className="btn btn-outline btn-sm" onClick={() => onOpenDual && onOpenDual(t)}>
                            Both Challans ({t.challan_count})
                          </button>
                          {(t.status === 'UNLOADED' || t.status === 'ARRIVED_PLANT') && (
                            <button
                              className="btn btn-success btn-sm"
                              disabled={!t.decision?.can_approve}
                              title={t.decision?.can_approve ? 'Approve verified delivery' : (t.decision?.reasons || []).join(' ')}
                              onClick={() => onApproveTrip(t.id)}
                            >
                              <ShieldCheck size={13} /> Approve
                            </button>
                          )}
                          {t.payment && (
                            <button className="btn btn-primary btn-sm" onClick={() => onOpenPayment(t.payment)}>
                              <CreditCard size={13} /> {t.payment.status === 'PAID' ? 'Receipt' : 'Pay (Sim)'}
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

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Open Discrepancies ({openDiscs.length})</h3>
          </div>
          <div className="card-body">
            {openDiscs.length === 0 ? (
              <div className="empty-state">No open discrepancies right now.</div>
            ) : (
              openDiscs.map((d) => (
                <div key={d.id} className="alert danger" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{d.trip_code} • {d.category} ({d.severity})</strong>
                    <div className="small" style={{ marginTop: 2 }}>{d.description}</div>
                  </div>
                  <button className="btn btn-outline btn-sm" onClick={() => onResolveDiscrepancy(d.id)}>
                    Resolve
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Recent Payment Records (Simulated)</h3>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Trip</th>
                  <th>Owner</th>
                  <th>Net Amount</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{p.trip_code}</td>
                    <td>{p.owner_name}</td>
                    <td className="mono" style={{ fontWeight: 700 }}>{formatINR(p.net_amount)}</td>
                    <td><PaymentBadge status={p.status} /></td>
                    <td>
                      <button className="btn btn-outline btn-sm" onClick={() => onOpenPayment(p)}>
                        {p.status === 'PAID' ? 'Receipt' : 'Process'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showAssign && (
        <div className="backdrop" onClick={() => setShowAssign(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Assign Truck & Create Dispatch Trip</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowAssign(false)}><X size={15} /></button>
            </div>
            <form onSubmit={handleAssignSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-group">
                    <label>Select Truck</label>
                    <select value={form.truck_id} onChange={(e) => setForm({ ...form, truck_id: e.target.value })} required>
                      {data.trucks.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.registration_number} ({tr.capacity_mt} MT — {tr.driver_name})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Destination Plant</label>
                    <input
                      value={form.destination_plant}
                      onChange={(e) => setForm({ ...form, destination_plant: e.target.value })}
                      placeholder="e.g. Jindal Steel & Power Ltd., Barbil"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Material / Ore</label>
                    <input value={form.material} onChange={(e) => setForm({ ...form, material: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Origin Mine / Pit</label>
                    <input value={form.origin_mine} onChange={(e) => setForm({ ...form, origin_mine: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Dispatched Quantity (MT)</label>
                    <input type="number" step="0.01" value={form.dispatched_qty_mt} onChange={(e) => setForm({ ...form, dispatched_qty_mt: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Rate per MT (INR)</label>
                    <input type="number" step="1" value={form.rate_per_mt} onChange={(e) => setForm({ ...form, rate_per_mt: e.target.value })} required />
                  </div>
                  <div className="form-group full">
                    <label>Expected Challan Number (optional auto-generated)</label>
                    <input value={form.expected_challan_no} onChange={(e) => setForm({ ...form, expected_challan_no: e.target.value })} placeholder="e.g. CHL-2026-9006" />
                  </div>
                  <div className="form-group full">
                    <label>Notes</label>
                    <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Gate instructions or transit notes" />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowAssign(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent">Create Dispatch</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
