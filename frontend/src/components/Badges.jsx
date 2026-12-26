import React from 'react';

const TRIP_STATUS_MAP = {
  ASSIGNED: { label: 'Assigned', cls: 'gray' },
  IN_TRANSIT: { label: 'In Transit', cls: 'blue' },
  ARRIVED_PLANT: { label: 'At Plant Gate', cls: 'amber' },
  UNLOADED: { label: 'Unloaded', cls: 'purple' },
  DISCREPANCY: { label: 'Discrepancy', cls: 'red' },
  VERIFIED: { label: 'Verified', cls: 'green' },
  PAID: { label: 'Paid', cls: 'green' },
};

const VERDICT_MAP = {
  AUTO_CLEAR: { label: 'AI Clear', cls: 'green' },
  REVIEW_NEEDED: { label: 'Review Needed', cls: 'amber' },
  FLAGGED: { label: 'AI Flagged', cls: 'red' },
};

const QR_MAP = {
  VERIFIED: { label: 'QR Verified', cls: 'green' },
  INVALID_TOKEN: { label: 'QR Invalid', cls: 'red' },
  NOT_FOUND: { label: 'QR Unknown', cls: 'red' },
  NOT_PRESENT: { label: 'No QR', cls: 'gray' },
};

export function TripStatusBadge({ status }) {
  const cfg = TRIP_STATUS_MAP[status] || { label: status, cls: 'gray' };
  return <span className={`badge ${cfg.cls}`}>{cfg.label}</span>;
}

export function VerdictBadge({ verdict }) {
  const cfg = VERDICT_MAP[verdict] || { label: verdict, cls: 'gray' };
  return <span className={`badge ${cfg.cls}`}>{cfg.label}</span>;
}

export function QrBadge({ status }) {
  const cfg = QR_MAP[status] || { label: status, cls: 'gray' };
  return <span className={`badge ${cfg.cls}`}>{cfg.label}</span>;
}

export function PaymentBadge({ status }) {
  const map = {
    PENDING: { label: 'Pending', cls: 'amber' },
    APPROVED: { label: 'Approved', cls: 'blue' },
    PROCESSING: { label: 'Processing', cls: 'purple' },
    PAID: { label: 'Paid (Sim)', cls: 'green' },
  };
  const cfg = map[status] || { label: status || 'Not Initiated', cls: 'gray' };
  return <span className={`badge ${cfg.cls}`}>{cfg.label}</span>;
}

export function RiskBar({ score = 0 }) {
  const color = score >= 40 ? '#dc2626' : score >= 15 ? '#d97706' : '#059669';
  return (
    <div style={{ minWidth: 86 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 700, marginBottom: 3 }}>
        <span style={{ color }}>{score}/100</span>
      </div>
      <div className="risk-meter">
        <div className="risk-fill" style={{ width: `${Math.min(100, Math.max(4, score))}%`, background: color }} />
      </div>
    </div>
  );
}

export function DecisionBadge({ decision }) {
  if (!decision) return null;
  const map = {
    AUTO_APPROVE_ELIGIBLE: { label: 'Ready to Approve', cls: 'green' },
    MANUAL_REVIEW: { label: 'Manual Review', cls: 'amber' },
    REJECT_HOLD: { label: 'Blocked — Hold', cls: 'red' },
    HOLD_AWAITING_DOCS: { label: 'Awaiting Both Slips', cls: 'gray' },
  };
  const cfg = map[decision.decision] || { label: decision.label || decision.decision, cls: 'gray' };
  return (
    <span className={`badge ${cfg.cls}`} title={(decision.reasons || []).join(' ')}>
      {cfg.label}
    </span>
  );
}
