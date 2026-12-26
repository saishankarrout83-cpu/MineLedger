import React, { useState } from 'react';
import { Sparkles, Eye, QrCode, CopyCheck, ShieldAlert } from 'lucide-react';
import { QrBadge, RiskBar, VerdictBadge } from './Badges';

export default function AiChallanLab({ data, onOpenChallan }) {
  const [filter, setFilter] = useState('ALL');

  const challans = data.challans.filter((c) => {
    if (filter === 'ALL') return true;
    if (filter === 'DUPLICATE') return c.duplicate_detected;
    return c.ai_verdict === filter;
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
          <div className="pill-tabs">
            {['ALL', 'AUTO_CLEAR', 'REVIEW_NEEDED', 'FLAGGED', 'DUPLICATE'].map((f) => (
              <button key={f} className={`pill-tab ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                {f.replace('_', ' ')}
              </button>
            ))}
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
    </div>
  );
}
