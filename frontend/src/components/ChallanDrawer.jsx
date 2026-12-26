import React from 'react';
import { X, ShieldAlert, CheckCircle2, AlertTriangle, QrCode, CopyCheck, FileCheck2 } from 'lucide-react';
import { api, formatDate } from '../api';
import { QrBadge, RiskBar, VerdictBadge } from './Badges';

export default function ChallanDrawer({ challan, onClose, onReview, canReview, canOwnerConfirm, onOwnerConfirm }) {
  if (!challan) return null;
  const cmp = challan.comparison || {};
  const anomalies = challan.anomalies || [];

  const rows = [
    { key: 'challan_number', label: 'Challan Number' },
    { key: 'truck_number', label: 'Truck Number' },
    { key: 'quantity_mt', label: 'Quantity (MT)' },
    { key: 'destination', label: 'Destination' },
    { key: 'date', label: 'Issue Date' },
  ];

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.6 }}>
              AI Challan Verification Report
            </div>
            <h3 style={{ margin: '2px 0 0', fontSize: 18 }}>
              {challan.extracted_challan_no || challan.file_name}
            </h3>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose}>
            <X size={16} /> Close
          </button>
        </div>

        <div className="drawer-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
            <VerdictBadge verdict={challan.ai_verdict} />
            <QrBadge status={challan.qr_status} />
            <span className="badge purple">
              {challan.doc_type === 'WEIGHBRIDGE_SLIP' ? 'Plant Weighbridge Slip' : 'Transport Challan'}
            </span>
            <span className="badge blue">{challan.stage.replace('_', ' ')}</span>
            {challan.duplicate_detected && (
              <span className="badge red">
                <CopyCheck size={12} /> Duplicate Detected
              </span>
            )}
            <span className="badge gray">Match {challan.assignment_match_score}%</span>
            <span className="badge gray">OCR {Math.round((challan.ocr_confidence || 0.9) * 100)}%</span>
          </div>

          <div style={{ marginBottom: 16 }}>
            <img
              src={api.fileUrl(challan.file_url || challan.stored_path)}
              alt={challan.file_name}
              className="challan-img"
            />
            <div className="muted small" style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
              <span>Engine: {challan.extraction_engine}</span>
              <span className="mono">SHA-256: {(challan.file_sha256 || '').slice(0, 16)}…</span>
            </div>
          </div>

          <div className="card" style={{ marginBottom: 14 }}>
            <div className="card-header">
              <span className="card-title">Risk Assessment</span>
              <RiskBar score={challan.risk_score} />
            </div>
            <div className="card-body">
              {anomalies.length === 0 ? (
                <div className="alert success" style={{ marginBottom: 0 }}>
                  <CheckCircle2 size={16} />
                  <div>All AI checks passed. Extracted fields match the transport assignment with no duplicates or anomalies.</div>
                </div>
              ) : (
                anomalies.map((a, idx) => (
                  <div
                    key={idx}
                    className={`alert ${a.severity === 'CRITICAL' || a.severity === 'HIGH' ? 'danger' : 'warning'}`}
                  >
                    {a.severity === 'CRITICAL' ? <ShieldAlert size={16} /> : <AlertTriangle size={16} />}
                    <div>
                      <strong>{a.code} ({a.severity})</strong>
                      <div>{a.message}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card" style={{ marginBottom: 14 }}>
            <div className="card-header">
              <span className="card-title">Extracted vs Original Assignment</span>
              <span className="small muted">{challan.trip_code}</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Expected (Assignment)</th>
                    <th>AI Extracted</th>
                    <th>Check</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const entry = cmp[r.key];
                    if (!entry) return null;
                    return (
                      <tr key={r.key}>
                        <td style={{ fontWeight: 600 }}>{r.label}</td>
                        <td className="mono">{entry.expected ?? '—'}</td>
                        <td className="mono">
                          {entry.extracted ?? '—'}
                          {entry.variance_mt !== undefined && entry.variance_mt !== 0 && (
                            <span className="small" style={{ display: 'block', color: Math.abs(entry.variance_pct) > 5 ? '#dc2626' : '#64748b' }}>
                              Variance: {entry.variance_mt > 0 ? '+' : ''}{entry.variance_mt} MT ({entry.variance_pct}%)
                            </span>
                          )}
                        </td>
                        <td>
                          {entry.match ? (
                            <span className="badge green">Match</span>
                          ) : (
                            <span className="badge red">Mismatch</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td style={{ fontWeight: 600 }}>QR Token</td>
                    <td className="mono">Authorized Registry</td>
                    <td className="mono">
                      <QrCode size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      {challan.extracted_qr_token || 'Not detected'}
                    </td>
                    <td><QrBadge status={challan.qr_status} /></td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 600 }}>Receiving Stamp</td>
                    <td className="mono">{challan.stage === 'RECEIVED_STAMPED' ? 'Required' : 'Optional'}</td>
                    <td>{challan.has_received_stamp ? 'Detected' : 'Not Detected'}</td>
                    <td>
                      <span className={`badge ${challan.has_received_stamp ? 'green' : 'amber'}`}>
                        {challan.has_received_stamp ? 'Stamped' : 'Pending'}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="muted small" style={{ marginBottom: 14 }}>
            Uploaded by <strong>{challan.uploaded_by_name}</strong> on {formatDate(challan.created_at)} • Review Status:{' '}
            <span className={`badge ${challan.review_status === 'APPROVED' ? 'green' : challan.review_status === 'REJECTED' ? 'red' : challan.review_status === 'OWNER_CONFIRMED' ? 'blue' : 'gray'}`}>
              {challan.review_status.replace('_', ' ')}
            </span>
          </div>

          {canOwnerConfirm && challan.review_status === 'PENDING' && (
            <div className="alert info" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong>Review Extracted Details</strong>
                <div className="small">Confirm that the AI-read challan details look right before mining company verification.</div>
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => onOwnerConfirm(challan.id)}>
                <CheckCircle2 size={14} /> Confirm Details
              </button>
            </div>
          )}

          {canReview && (challan.review_status === 'PENDING' || challan.review_status === 'OWNER_CONFIRMED') && (
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-success" style={{ flex: 1 }} onClick={() => onReview(challan.id, 'APPROVED')}>
                <FileCheck2 size={15} /> Approve Challan
              </button>
              <button className="btn btn-danger" style={{ flex: 1 }} onClick={() => onReview(challan.id, 'REJECTED')}>
                <X size={15} /> Reject Challan
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
