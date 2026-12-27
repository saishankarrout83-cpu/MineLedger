import React, { useState } from 'react';
import { Sparkles, Eye, QrCode, CopyCheck, ShieldAlert, Search, Plus, X } from 'lucide-react';
import { QrBadge, RiskBar, VerdictBadge } from './Badges';

export default function AiChallanLab({ data, onOpenChallan, onAddQr }) {
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrForm, setQrForm] = useState({
    qr_token: '',
    challan_number: '',
    truck_number: '',
    material: 'Iron Ore Fines',
    authorized_qty_mt: 25,
    origin_mine: 'Joda East Pit-3',
    destination_plant: 'Paradeep Steel Plant (Gate-2)',
    authority: 'State Mining Directorate (Demo Auth)',
  });

  const handleAddQr = async (e) => {
    e.preventDefault();
    const res = await onAddQr({
      ...qrForm,
      authorized_qty_mt: Number(qrForm.authorized_qty_mt),
    });
    if (res) {
      setShowQrModal(false);
      setQrForm({
        qr_token: '',
        challan_number: '',
        truck_number: '',
        material: 'Iron Ore Fines',
        authorized_qty_mt: 25,
        origin_mine: 'Joda East Pit-3',
        destination_plant: 'Paradeep Steel Plant (Gate-2)',
        authority: 'State Mining Directorate (Demo Auth)',
      });
    }
  };

  const challans = data.challans.filter((c) => {
    if (filter === 'DUPLICATE' && !c.duplicate_detected) return false;
    if (filter !== 'ALL' && filter !== 'DUPLICATE' && c.ai_verdict !== filter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const hay = [
      c.extracted_challan_no,
      c.pass_no,
      c.permit_no,
      c.gate_entry_no,
      c.po_no,
      c.trip_code,
      c.extracted_truck_no,
      c.extracted_destination,
      c.extracted_date,
      c.file_name,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>AI Scanned Challans</span>
            <div className="kpi-icon blue"><Sparkles size={18} /></div>
          </div>
          <div className="kpi-value">{data.challans.length}</div>
          <div className="kpi-foot">{data.system.ai_engine}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Flagged High-Risk</span>
            <div className="kpi-icon red"><ShieldAlert size={18} /></div>
          </div>
          <div className="kpi-value">{data.stats.flagged_challans}</div>
          <div className="kpi-foot">Mismatched plates, qty or QR</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Duplicates Caught</span>
            <div className="kpi-icon amber"><CopyCheck size={18} /></div>
          </div>
          <div className="kpi-value">{data.stats.duplicate_challans}</div>
          <div className="kpi-foot">Challan #, QR & SHA-256 hash</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Authorized QR Records</span>
            <div className="kpi-icon green"><QrCode size={18} /></div>
          </div>
          <div className="kpi-value">{data.qr_registry.length}</div>
          <div className="kpi-foot">Simulated State Mining Portal</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">AI Challan Audit Queue</h3>
            <div className="small muted">Every uploaded Departure, Stamped Received & Delivery challan verified automatically</div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search challan, pass, truck, gate entry…"
                style={{ paddingLeft: 28, width: 245 }}
              />
            </div>
            <div className="pill-tabs">
              {['ALL', 'AUTO_CLEAR', 'REVIEW_NEEDED', 'FLAGGED', 'DUPLICATE'].map((f) => (
                <button key={f} className={`pill-tab ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                  {f.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Challan No.</th>
                <th>Trip & Stage</th>
                <th>Extracted Truck</th>
                <th>Extracted Qty</th>
                <th>QR Check</th>
                <th>Risk & Verdict</th>
                <th>Inspect</th>
              </tr>
            </thead>
            <tbody>
              {challans.length === 0 ? (
                <tr><td colSpan="7" className="empty-state">No challans match this filter.</td></tr>
              ) : (
                challans.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="mono" style={{ fontWeight: 700 }}>{c.extracted_challan_no || '—'}</div>
                      <div className="small muted">{c.file_name}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.trip_code}</div>
                      <span className="badge blue">{c.stage.replace('_', ' ')}</span>
                    </td>
                    <td className="mono">{c.extracted_truck_no || '—'}</td>
                    <td className="mono">{c.extracted_qty_mt ?? '—'} MT</td>
                    <td><QrBadge status={c.qr_status} /></td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <VerdictBadge verdict={c.ai_verdict} />
                        <RiskBar score={c.risk_score} />
                      </div>
                    </td>
                    <td>
                      <button className="btn btn-outline btn-sm" onClick={() => onOpenChallan(c)}>
                        <Eye size={13} /> Inspect
                      </button>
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
          <div>
            <h3 className="card-title">Authorized e-Challan QR Registry (State Portal Integration Mock)</h3>
            <div className="small muted">AI checks every scanned QR token against this authorized source</div>
          </div>
          <button className="btn btn-accent btn-sm" onClick={() => setShowQrModal(true)}>
            <Plus size={14} /> Add Authorized QR
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>QR Token</th>
                <th>Challan No.</th>
                <th>Authorized Truck</th>
                <th>Material & Qty</th>
                <th>Destination</th>
                <th>Authority</th>
              </tr>
            </thead>
            <tbody>
              {data.qr_registry.map((q) => (
                <tr key={q.id}>
                  <td className="mono" style={{ fontWeight: 700 }}>{q.qr_token}</td>
                  <td className="mono">{q.challan_number}</td>
                  <td className="mono">{q.truck_number}</td>
                  <td>{q.material} ({q.authorized_qty_mt} MT)</td>
                  <td>{q.destination_plant}</td>
                  <td><span className="badge green">{q.authority}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showQrModal && (
        <div className="backdrop" onClick={() => setShowQrModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add Authorized QR Token</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowQrModal(false)}><X size={15} /></button>
            </div>
            <form onSubmit={handleAddQr}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-group">
                    <label>QR Token</label>
                    <input value={qrForm.qr_token} onChange={(e) => setQrForm({ ...qrForm, qr_token: e.target.value })} placeholder="e.g. QR-I3MS-9010X" required />
                  </div>
                  <div className="form-group">
                    <label>Challan Number</label>
                    <input value={qrForm.challan_number} onChange={(e) => setQrForm({ ...qrForm, challan_number: e.target.value })} placeholder="e.g. CHL-2026-9010" required />
                  </div>
                  <div className="form-group">
                    <label>Authorized Truck No.</label>
                    <input value={qrForm.truck_number} onChange={(e) => setQrForm({ ...qrForm, truck_number: e.target.value })} placeholder="e.g. OD-09-AB-4421" required />
                  </div>
                  <div className="form-group">
                    <label>Authorized Qty (MT)</label>
                    <input type="number" step="0.01" value={qrForm.authorized_qty_mt} onChange={(e) => setQrForm({ ...qrForm, authorized_qty_mt: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Material</label>
                    <input value={qrForm.material} onChange={(e) => setQrForm({ ...qrForm, material: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Origin Mine</label>
                    <input value={qrForm.origin_mine} onChange={(e) => setQrForm({ ...qrForm, origin_mine: e.target.value })} required />
                  </div>
                  <div className="form-group full">
                    <label>Destination Plant</label>
                    <input value={qrForm.destination_plant} onChange={(e) => setQrForm({ ...qrForm, destination_plant: e.target.value })} required />
                  </div>
                  <div className="form-group full">
                    <label>Issuing Authority</label>
                    <input value={qrForm.authority} onChange={(e) => setQrForm({ ...qrForm, authority: e.target.value })} required />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowQrModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent">Save Authorized QR</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
