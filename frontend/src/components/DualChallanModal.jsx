import React from 'react';
import { X, CheckCircle2, AlertTriangle, Scale, FileText, ShieldAlert } from 'lucide-react';
import { api } from '../api';
import { VerdictBadge } from './Badges';

function fmtWeight(mt) {
  if (mt === null || mt === undefined || mt === '') return '—';
  const num = Number(mt);
  if (Number.isNaN(num)) return '—';
  return `${num.toFixed(3)} MT (${Math.round(num * 1000)} kg)`;
}

export default function DualChallanModal({ trip, onClose, onInspectChallan }) {
  if (!trip) return null;
  const tc = trip.transport_challan;
  const wb = trip.weighbridge_slip;
  const rec = trip.reconciliation || { status: 'INCOMPLETE', checks: [] };
  const decision = trip.decision || { decision: 'HOLD_AWAITING_DOCS', label: 'Awaiting Both Challans', can_approve: false, reasons: [] };

  const statusMeta = {
    AUTO_APPROVE_ELIGIBLE: { cls: 'success', icon: CheckCircle2, label: `Decision: ${decision.label}` },
    MANUAL_REVIEW: { cls: 'warning', icon: AlertTriangle, label: `Decision: ${decision.label}` },
    REJECT_HOLD: { cls: 'danger', icon: ShieldAlert, label: `Decision: ${decision.label}` },
    HOLD_AWAITING_DOCS: { cls: 'info', icon: FileText, label: `Decision: ${decision.label}` },
  }[decision.decision] || { cls: 'info', icon: FileText, label: decision.label };

  const StatusIcon = statusMeta.icon;

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 960 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>Dual-Challan Reconciliation Report — {trip.trip_code}</h3>
            <div className="small muted">
              {trip.truck_number} • {trip.material} • {trip.origin_mine} → {trip.destination_plant}
            </div>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose}><X size={15} /></button>
        </div>

        <div className="modal-body">
          <div className={`alert ${statusMeta.cls}`}>
            <StatusIcon size={18} />
            <div>
              <strong>{statusMeta.label}</strong>
              {decision.reasons && decision.reasons.length > 0 && (
                <ul style={{ margin: '4px 0 0 18px', padding: 0, fontSize: 12 }}>
                  {decision.reasons.map((rsn, idx) => (
                    <li key={idx}>{rsn}</li>
                  ))}
                </ul>
              )}
              {rec.has_both && rec.weight_diff_mt !== null && (
                <div className="small" style={{ marginTop: 6 }}>
                  Net Weight Diff (Weighbridge − Transport Challan):{' '}
                  <strong className="mono">
                    {rec.weight_diff_mt > 0 ? '+' : ''}{rec.weight_diff_mt.toFixed(3)} MT (
                    {rec.weight_diff_kg > 0 ? '+' : ''}{rec.weight_diff_kg} kg / {rec.weight_diff_pct}%)
                  </strong>
                </div>
              )}
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: 16 }}>
            {/* Document 1: Transport Challan */}
            <div className="card" style={{ marginBottom: 0 }}>
              <div className="card-header">
                <div>
                  <h4 className="card-title" style={{ fontSize: 13.5 }}>1. Transport Challan / Consignment Note</h4>
                  <div className="small muted">Departure & Receiving Stamped Copy</div>
                </div>
                {tc ? <VerdictBadge verdict={tc.ai_verdict} /> : <span className="badge gray">Missing</span>}
              </div>
              <div className="card-body">
                {!tc ? (
                  <div className="empty-state">No Transport Challan uploaded yet.</div>
                ) : (
                  <>
                    <img
                      src={api.fileUrl(tc.file_url || tc.stored_path)}
                      alt="Transport Challan"
                      className="challan-img"
                      style={{ maxHeight: 200, objectFit: 'contain', marginBottom: 10 }}
                    />
                    <div className="small" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 10px' }}>
                      <div><span className="muted">Challan No:</span> <strong className="mono">{tc.extracted_challan_no || '—'}</strong></div>
                      <div><span className="muted">Pass No:</span> <strong className="mono">{tc.pass_no || '—'}</strong></div>
                      <div><span className="muted">Permit No:</span> <strong className="mono">{tc.permit_no || '—'}</strong></div>
                      <div><span className="muted">Grade:</span> <strong>{tc.grade || '—'}</strong></div>
                      <div><span className="muted">Transporter:</span> <strong>{tc.transporter_name || '—'}</strong></div>
                      <div><span className="muted">Stamp:</span> <strong>{tc.has_received_stamp ? 'Received ✓' : 'Pending'}</strong></div>
                      <div style={{ gridColumn: '1 / -1' }}><span className="muted">Gross Wt:</span> <strong className="mono">{fmtWeight(tc.gross_wt_mt)}</strong></div>
                      <div style={{ gridColumn: '1 / -1' }}><span className="muted">Tare Wt:</span> <strong className="mono">{fmtWeight(tc.tare_wt_mt)}</strong></div>
                      <div style={{ gridColumn: '1 / -1' }}><span className="muted">Net Wt:</span> <strong className="mono">{fmtWeight(tc.net_wt_mt ?? tc.extracted_qty_mt)}</strong></div>
                    </div>
                    <button className="btn btn-outline btn-sm" style={{ marginTop: 10, width: '100%' }} onClick={() => onInspectChallan(tc)}>
                      Inspect Full AI Report
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Document 2: Plant Weighbridge Slip */}
            <div className="card" style={{ marginBottom: 0 }}>
              <div className="card-header">
                <div>
                  <h4 className="card-title" style={{ fontSize: 13.5 }}>2. Plant Weighbridge Slip</h4>
                  <div className="small muted">Destination Delivery Details (Raw Material By Road)</div>
                </div>
                {wb ? <VerdictBadge verdict={wb.ai_verdict} /> : <span className="badge gray">Missing</span>}
              </div>
              <div className="card-body">
                {!wb ? (
                  <div className="empty-state">No Plant Weighbridge Slip uploaded yet.</div>
                ) : (
                  <>
                    <img
                      src={api.fileUrl(wb.file_url || wb.stored_path)}
                      alt="Weighbridge Slip"
                      className="challan-img"
                      style={{ maxHeight: 200, objectFit: 'contain', marginBottom: 10 }}
                    />
                    <div className="small" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 10px' }}>
                      <div><span className="muted">Gate Entry No:</span> <strong className="mono">{wb.gate_entry_no || '—'}</strong></div>
                      <div><span className="muted">Ch.No / Pass No:</span> <strong className="mono">{wb.pass_no || wb.extracted_challan_no || '—'}</strong></div>
                      <div><span className="muted">PO No:</span> <strong className="mono">{wb.po_no || '—'}</strong></div>
                      <div><span className="muted">HSN Code:</span> <strong className="mono">{wb.hsn_code || '—'}</strong></div>
                      <div><span className="muted">WB No:</span> <strong className="mono">{wb.wb_no || '—'}</strong></div>
                      <div><span className="muted">Transporter:</span> <strong>{wb.transporter_name || '—'}</strong></div>
                      <div style={{ gridColumn: '1 / -1' }}><span className="muted">Gross Wt:</span> <strong className="mono">{fmtWeight(wb.gross_wt_mt)}</strong></div>
                      <div style={{ gridColumn: '1 / -1' }}><span className="muted">Tare Wt:</span> <strong className="mono">{fmtWeight(wb.tare_wt_mt)}</strong></div>
                      <div style={{ gridColumn: '1 / -1' }}><span className="muted">Net Wt:</span> <strong className="mono">{fmtWeight(wb.net_wt_mt ?? wb.extracted_qty_mt)}</strong></div>
                    </div>
                    <button className="btn btn-outline btn-sm" style={{ marginTop: 10, width: '100%' }} onClick={() => onInspectChallan(wb)}>
                      Inspect Full AI Report
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {rec.checks && rec.checks.length > 0 && (
            <div className="card" style={{ marginBottom: 0 }}>
              <div className="card-header">
                <h4 className="card-title"><Scale size={15} style={{ verticalAlign: 'middle', marginRight: 5 }} /> Automated Cross-Document Check</h4>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Field</th>
                      <th>Transport Challan</th>
                      <th>Plant Weighbridge Slip</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rec.checks.map((ch, i) => (
                      <tr key={i}>
                        <td style={{ fontWeight: 600 }}>{ch.field}</td>
                        <td className="mono">{ch.transport}</td>
                        <td className="mono">{ch.weighbridge}</td>
                        <td>
                          {ch.match === true && <span className="badge green">Match</span>}
                          {ch.match === false && <span className="badge red">Mismatch</span>}
                          {ch.match === null && <span className="badge gray">N/A</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>Close Report</button>
        </div>
      </div>
    </div>
  );
}
