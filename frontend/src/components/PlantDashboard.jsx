import React, { useState } from 'react';
import { Factory, Scale, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { TripStatusBadge } from './Badges';

export default function PlantDashboard({
  data,
  currentUser,
  onArrive,
  onUnload,
  onReportDiscrepancy,
}) {
  const [unloadTrip, setUnloadTrip] = useState(null);
  const [receivedQty, setReceivedQty] = useState('');
  const [unloadNotes, setUnloadNotes] = useState('');

  const [discTrip, setDiscTrip] = useState(null);
  const [discForm, setDiscForm] = useState({ category: 'SHORTAGE', severity: 'HIGH', description: '' });

  const incoming = data.trips.filter((t) => ['ASSIGNED', 'IN_TRANSIT', 'ARRIVED_PLANT'].includes(t.status));
  const processed = data.trips.filter((t) => ['UNLOADED', 'DISCREPANCY', 'VERIFIED', 'PAID'].includes(t.status));

  const submitUnload = async (e) => {
    e.preventDefault();
    await onUnload(unloadTrip.id, {
      received_qty_mt: Number(receivedQty),
      actor_id: currentUser.id,
      notes: unloadNotes,
    });
    setUnloadTrip(null);
    setReceivedQty('');
    setUnloadNotes('');
  };

  const submitDisc = async (e) => {
    e.preventDefault();
    await onReportDiscrepancy(discTrip.id, {
      ...discForm,
      reported_by_id: currentUser.id,
    });
    setDiscTrip(null);
    setDiscForm({ category: 'SHORTAGE', severity: 'HIGH', description: '' });
  };

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Incoming Trucks</span>
            <div className="kpi-icon blue"><Factory size={18} /></div>
          </div>
          <div className="kpi-value">{incoming.length}</div>
          <div className="kpi-foot">Awaiting gate-in or unloading</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>At Plant Gate</span>
            <div className="kpi-icon amber"><Scale size={18} /></div>
          </div>
          <div className="kpi-value">{data.trips.filter((t) => t.status === 'ARRIVED_PLANT').length}</div>
          <div className="kpi-foot">Ready for weighbridge entry</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Unloaded / Verified</span>
            <div className="kpi-icon green"><CheckCircle2 size={18} /></div>
          </div>
          <div className="kpi-value">{processed.length}</div>
          <div className="kpi-foot">Weighbridge quantity recorded</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Open Discrepancies</span>
            <div className="kpi-icon red"><AlertTriangle size={18} /></div>
          </div>
          <div className="kpi-value">{data.stats.discrepancy_count}</div>
          <div className="kpi-foot">Shortage / seal / quality alerts</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Incoming Trucks & Weighbridge Queue</h3>
            <div className="small muted">Confirm arrival, verify received quantity, confirm unloading, or report discrepancies</div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Trip / Challan</th>
                <th>Truck & Driver</th>
                <th>Material & Origin</th>
                <th>Dispatched Qty</th>
                <th>Status</th>
                <th>Plant Actions</th>
              </tr>
            </thead>
            <tbody>
              {incoming.length === 0 ? (
                <tr><td colSpan="6" className="empty-state">All incoming trucks have been unloaded!</td></tr>
              ) : (
                incoming.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{t.trip_code}</div>
                      <div className="small mono muted">{t.expected_challan_no}</div>
                    </td>
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>{t.truck_number}</div>
                      <div className="small muted">{t.driver_name}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{t.material}</div>
                      <div className="small muted">{t.origin_mine}</div>
                    </td>
                    <td className="mono" style={{ fontWeight: 700 }}>{t.dispatched_qty_mt} MT</td>
                    <td><TripStatusBadge status={t.status} /></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {t.status !== 'ARRIVED_PLANT' && (
                          <button className="btn btn-primary btn-sm" onClick={() => onArrive(t.id, currentUser.id)}>
                            Confirm Arrival
                          </button>
                        )}
                        <button
                          className="btn btn-success btn-sm"
                          onClick={() => { setUnloadTrip(t); setReceivedQty(String(t.dispatched_qty_mt)); }}
                        >
                          <Scale size={13} /> Verify Qty & Unload
                        </button>
                        <button className="btn btn-outline btn-sm" onClick={() => setDiscTrip(t)}>
                          <AlertTriangle size={13} /> Report Issue
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Completed Unloading Log</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Trip</th>
                <th>Truck</th>
                <th>Material</th>
                <th>Dispatched</th>
                <th>Received</th>
                <th>Variance</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {processed.map((t) => (
                <tr key={t.id}>
                  <td style={{ fontWeight: 700 }}>{t.trip_code}</td>
                  <td className="mono">{t.truck_number}</td>
                  <td>{t.material}</td>
                  <td className="mono">{t.dispatched_qty_mt} MT</td>
                  <td className="mono" style={{ fontWeight: 700 }}>{t.received_qty_mt ?? '—'} MT</td>
                  <td className="mono" style={{ color: t.quantity_variance_mt < -1 ? '#dc2626' : '#059669', fontWeight: 600 }}>
                    {t.quantity_variance_mt !== null && t.quantity_variance_mt !== undefined
                      ? `${t.quantity_variance_mt > 0 ? '+' : ''}${t.quantity_variance_mt} MT`
                      : '—'}
                  </td>
                  <td><TripStatusBadge status={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {unloadTrip && (
        <div className="backdrop" onClick={() => setUnloadTrip(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Confirm Weighbridge Qty & Unloading — {unloadTrip.trip_code}</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setUnloadTrip(null)}><X size={15} /></button>
            </div>
            <form onSubmit={submitUnload}>
              <div className="modal-body">
                <div className="alert info">
                  <Scale size={16} />
                  <div>
                    Dispatched Quantity: <strong>{unloadTrip.dispatched_qty_mt} MT</strong>. Variances above ±5% automatically flag a Discrepancy for Mining Company review.
                  </div>
                </div>
                <div className="form-group" style={{ marginBottom: 12 }}>
                  <label>Received Weighbridge Quantity (MT)</label>
                  <input type="number" step="0.01" value={receivedQty} onChange={(e) => setReceivedQty(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label>Unloading / Quality Notes</label>
                  <textarea rows="3" value={unloadNotes} onChange={(e) => setUnloadNotes(e.target.value)} placeholder="Seal intact, moisture check OK, unloaded at Yard-B" />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setUnloadTrip(null)}>Cancel</button>
                <button type="submit" className="btn btn-success">Confirm Unloading</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {discTrip && (
        <div className="backdrop" onClick={() => setDiscTrip(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Report Discrepancy — {discTrip.trip_code}</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setDiscTrip(null)}><X size={15} /></button>
            </div>
            <form onSubmit={submitDisc}>
              <div className="modal-body">
                <div className="form-grid" style={{ marginBottom: 12 }}>
                  <div className="form-group">
                    <label>Category</label>
                    <select value={discForm.category} onChange={(e) => setDiscForm({ ...discForm, category: e.target.value })}>
                      <option value="SHORTAGE">Quantity Shortage</option>
                      <option value="OVERAGE">Quantity Overage</option>
                      <option value="TRUCK_MISMATCH">Truck Number Mismatch</option>
                      <option value="QUALITY">Ore Quality / Moisture</option>
                      <option value="STAMP_MISSING">Seal Broken / Stamp Missing</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Severity</label>
                    <select value={discForm.severity} onChange={(e) => setDiscForm({ ...discForm, severity: e.target.value })}>
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="CRITICAL">Critical</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>Description</label>
                  <textarea rows="3" value={discForm.description} onChange={(e) => setDiscForm({ ...discForm, description: e.target.value })} placeholder="Describe discrepancy observed at gate/weighbridge..." required />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setDiscTrip(null)}>Cancel</button>
                <button type="submit" className="btn btn-danger">Submit Discrepancy</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
