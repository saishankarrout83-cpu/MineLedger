import React, { useState } from 'react';
import { X, CheckCircle2, Landmark, Loader2, Receipt } from 'lucide-react';
import { formatINR } from '../api';

export default function PaymentFlowModal({ payment, onClose, onApprove, onSimulatePay }) {
  const [deductions, setDeductions] = useState(payment?.deductions || 0);
  const [mode, setMode] = useState(payment?.payment_mode || 'SIMULATED_IMPS');
  const [account, setAccount] = useState(payment?.bank_account_masked || 'XXXX-XXXX-4821');
  const [notes, setNotes] = useState(payment?.notes || '');
  const [processing, setProcessing] = useState(false);

  if (!payment) return null;

  const gross = Number(payment.gross_amount || 0);
  const net = Math.max(0, gross - Number(deductions || 0));
  const step = payment.status === 'PAID' ? 3 : payment.status === 'APPROVED' ? 2 : 1;

  const handleApprove = async () => {
    setProcessing(true);
    try {
      await onApprove(payment.id, { deductions: Number(deductions || 0), payment_mode: mode, bank_account_masked: account, notes });
    } finally {
      setProcessing(false);
    }
  };

  const handleSimulate = async () => {
    setProcessing(true);
    try {
      // Brief visual simulation delay so stakeholders see the live settlement flow
      await new Promise((r) => setTimeout(r, 900));
      await onSimulatePay(payment.id, { deductions: Number(deductions || 0), payment_mode: mode, bank_account_masked: account, notes });
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>Simulated Payment Settlement</h3>
            <div className="small muted">{payment.trip_code} • {payment.truck_number} • {payment.owner_org || payment.owner_name}</div>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose}><X size={15} /></button>
        </div>

        <div className="modal-body">
          <div className="alert info">
            <Landmark size={16} />
            <div>
              <strong>Demonstration Mode:</strong> Simulates NEFT/IMPS disbursement and generates a mock UTR reference without transferring real funds.
            </div>
          </div>

          <div className="step-row">
            <div className={`step-box ${step > 1 ? 'done' : 'active'}`}>1. Review & Approve</div>
            <div className={`step-box ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}>2. Simulate Payout</div>
            <div className={`step-box ${step === 3 ? 'done' : ''}`}>3. Settled Receipt</div>
          </div>

          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: 14, marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13 }}>
              <span className="muted">Payable Quantity × Rate</span>
              <span className="mono">{payment.payable_qty_mt} MT × {formatINR(payment.rate_per_mt)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13 }}>
              <span className="muted">Gross Amount</span>
              <span className="mono">{formatINR(gross)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
              <span className="muted">Deductions (Shortage / Penalty)</span>
              <span className="mono" style={{ color: '#dc2626' }}>- {formatINR(deductions)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid #cbd5e1', fontWeight: 800, fontSize: 16 }}>
              <span>Net Payable</span>
              <span className="mono" style={{ color: '#059669' }}>{formatINR(net)}</span>
            </div>
          </div>

          {step < 3 ? (
            <div className="form-grid">
              <div className="form-group">
                <label>Deductions (INR)</label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={deductions}
                  onChange={(e) => setDeductions(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Payment Mode</label>
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="SIMULATED_IMPS">Simulated IMPS</option>
                  <option value="SIMULATED_NEFT">Simulated NEFT</option>
                  <option value="SIMULATED_RTGS">Simulated RTGS</option>
                </select>
              </div>
              <div className="form-group full">
                <label>Beneficiary Account (Masked)</label>
                <input value={account} onChange={(e) => setAccount(e.target.value)} />
              </div>
              <div className="form-group full">
                <label>Settlement Notes</label>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Verified against stamped challan & weighbridge slip" />
              </div>
            </div>
          ) : (
            <div className="alert success" style={{ alignItems: 'center' }}>
              <CheckCircle2 size={22} />
              <div>
                <div style={{ fontWeight: 800, fontSize: 14 }}>Payment Settled (Simulated)</div>
                <div className="mono small" style={{ marginTop: 3 }}>
                  <Receipt size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  UTR Ref: <strong>{payment.reference_no}</strong> • Mode: {payment.payment_mode} • Account: {payment.bank_account_masked}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-outline" onClick={onClose}>Close</button>
          {step === 1 && (
            <button className="btn btn-primary" disabled={processing} onClick={handleApprove}>
              {processing ? <Loader2 size={14} className="spin" /> : null}
              Approve Payment
            </button>
          )}
          {step === 2 && (
            <button className="btn btn-success" disabled={processing} onClick={handleSimulate}>
              {processing ? 'Processing IMPS…' : `Execute Simulated Payout (${formatINR(net)})`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
