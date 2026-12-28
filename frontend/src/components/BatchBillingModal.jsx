import React, { useMemo, useState } from 'react';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  Landmark,
  Receipt,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { formatINR } from '../api';
import { TripStatusBadge, VerdictBadge } from './Badges';

export default function BatchBillingModal({ batch, allTrips, canPay, onClose, onPayBatch }) {
  const billing = batch?.billing || {};
  const [ratePerMt, setRatePerMt] = useState(String(billing.avg_rate_per_mt || 480));
  const [deductions, setDeductions] = useState(String(billing.deductions || 0));
  const [paymentMode, setPaymentMode] = useState(billing.payment_mode || 'SIMULATED_IMPS');
  const [account, setAccount] = useState(billing.bank_account_masked || 'XXXX-XXXX-4821');
  const [notes, setNotes] = useState('');
  const [processing, setProcessing] = useState(false);

  const batchTrips = useMemo(() => {
    if (!batch) return [];
    const idSet = new Set(batch.trip_ids || []);
    return (allTrips || []).filter((t) => idSet.has(t.id));
  }, [batch, allTrips]);

  if (!batch) return null;

  const isPaid = batch.status === 'PAID';
  const rateNum = Math.max(0, Number(ratePerMt || 0));
  const dedNum = Math.max(0, Number(deductions || 0));

  const computedRows = batchTrips.map((t) => {
    const tc = t.transport_challan;
    const wb = t.weighbridge_slip;
    const grossMt = Number(tc?.gross_wt_mt ?? wb?.gross_wt_mt ?? t.dispatched_qty_mt ?? 0);
    const payableMt = Number(
      wb?.net_wt_mt ?? tc?.net_wt_mt ?? t.received_qty_mt ?? tc?.gross_wt_mt ?? t.dispatched_qty_mt ?? 0,
    );
    const effectiveRate = isPaid ? Number(t.payment?.rate_per_mt ?? t.rate_per_mt ?? rateNum) : rateNum;
    const lineGross = isPaid && t.payment ? Number(t.payment.gross_amount) : payableMt * effectiveRate;
    return {
      ...t,
      grossMt,
      payableMt,
      effectiveRate,
      lineGross,
      latestChallan: t.challans?.[0],
    };
  });

  const totalGrossMt = computedRows.reduce((s, r) => s + r.grossMt, 0);
  const totalPayableMt = computedRows.reduce((s, r) => s + r.payableMt, 0);
  const totalGrossAmt = isPaid ? Number(billing.gross_amount || 0) : computedRows.reduce((s, r) => s + r.lineGross, 0);
  const appliedDed = isPaid ? Number(billing.deductions || 0) : Math.min(dedNum, totalGrossAmt);
  const netPayable = Math.max(0, totalGrossAmt - appliedDed);

  const flaggedCount = computedRows.filter((r) => r.has_flagged_challan).length;

  const handlePay = async () => {
    setProcessing(true);
    try {
      await new Promise((r) => setTimeout(r, 700));
      await onPayBatch(batch.id, {
        rate_per_mt: rateNum > 0 ? rateNum : null,
        deductions: dedNum,
        payment_mode: paymentMode,
        bank_account_masked: account,
        notes: notes.trim() || undefined,
      });
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 920 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>
              <Sparkles size={16} style={{ verticalAlign: 'middle', color: '#d97706', marginRight: 6 }} />
              AI Billing &amp; Settlement — {batch.batch_code}
            </h3>
            <div className="small muted">
              Truck Owner: <strong>{batch.owner_name}</strong> ({batch.owner_org}) • {computedRows.length} trips
            </div>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          {isPaid ? (
            <div className="alert success" style={{ alignItems: 'center' }}>
              <CheckCircle2 size={20} />
              <div>
                <strong>Payment Completed (Simulated)</strong>
                <div className="mono small" style={{ marginTop: 2 }}>
                  <Receipt size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  UTR: <strong>{billing.reference_no || 'Generated'}</strong> • Mode: {billing.payment_mode} • Account: {billing.bank_account_masked}
                </div>
              </div>
            </div>
          ) : flaggedCount > 0 ? (
            <div className="alert warning">
              <AlertTriangle size={18} />
              <div>
                <strong>{flaggedCount} flagged / duplicate trip(s) in this batch.</strong>
                <div className="small">Review the AI verdict column below or adjust deductions before releasing payment.</div>
              </div>
            </div>
          ) : (
            <div className="alert info">
              <Landmark size={16} />
              <div>
                <strong>AI Auto-Billing Ready:</strong> Totals are calculated automatically from the uploaded challans. Adjust rate/deductions below and execute the simulated payout.
              </div>
            </div>
          )}

          {/* Trips inside this transferred batch */}
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-header">
              <h4 className="card-title">Transferred Trips in {batch.batch_code}</h4>
              <span className="small muted mono">
                Gross: {totalGrossMt.toFixed(2)} MT • Payable: {totalPayableMt.toFixed(2)} MT
              </span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Trip / Challan</th>
                    <th>Truck</th>
                    <th>From → To</th>
                    <th>Gross (MT)</th>
                    <th>Payable (MT)</th>
                    <th>Line Total</th>
                    <th>AI / Status</th>
                  </tr>
                </thead>
                <tbody>
                  {computedRows.length === 0 ? (
                    <tr><td colSpan="8" className="empty-state">No trips linked to this batch.</td></tr>
                  ) : (
                    computedRows.map((r) => (
                      <tr key={r.id}>
                        <td className="mono small">{r.dispatch_date}</td>
                        <td>
                          <div className="mono" style={{ fontWeight: 700 }}>{r.expected_challan_no || r.trip_code}</div>
                          <div className="small muted">{r.trip_code}</div>
                        </td>
                        <td className="mono">{r.truck_number}</td>
                        <td className="small">{r.origin_mine} → {r.destination_plant}</td>
                        <td className="mono">{r.grossMt.toFixed(2)}</td>
                        <td className="mono" style={{ fontWeight: 700 }}>{r.payableMt.toFixed(2)}</td>
                        <td className="mono" style={{ fontWeight: 700 }}>{formatINR(r.lineGross)}</td>
                        <td>
                          {r.latestChallan ? <VerdictBadge verdict={r.latestChallan.ai_verdict} /> : <TripStatusBadge status={r.status} />}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* AI Billing Summary */}
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 10 }}>Automatic Billing Breakdown</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13 }}>
                <span className="muted">Total Trips</span>
                <strong className="mono">{computedRows.length}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13 }}>
                <span className="muted">Total Gross Weight</span>
                <span className="mono">{totalGrossMt.toFixed(3)} MT</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13 }}>
                <span className="muted">Total Payable Weight</span>
                <span className="mono">{totalPayableMt.toFixed(3)} MT</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13 }}>
                <span className="muted">Gross Billing Amount</span>
                <span className="mono">{formatINR(totalGrossAmt)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: 13 }}>
                <span className="muted">Deductions</span>
                <span className="mono" style={{ color: '#dc2626' }}>- {formatINR(appliedDed)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid #cbd5e1', fontWeight: 800, fontSize: 17 }}>
                <span>Net Payable</span>
                <span className="mono" style={{ color: '#059669' }}>{formatINR(netPayable)}</span>
              </div>
            </div>

            {canPay && !isPaid ? (
              <div className="form-grid">
                <div className="form-group">
                  <label>Rate per MT (₹ / MT)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={ratePerMt}
                    onChange={(e) => setRatePerMt(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label>Deductions (₹)</label>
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
                  <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                    <option value="SIMULATED_IMPS">Simulated IMPS</option>
                    <option value="SIMULATED_NEFT">Simulated NEFT</option>
                    <option value="SIMULATED_RTGS">Simulated RTGS</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Owner Bank Account</label>
                  <input value={account} onChange={(e) => setAccount(e.target.value)} />
                </div>
                <div className="form-group full">
                  <label>Payment Note (optional)</label>
                  <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Verified week 4 register & paid" />
                </div>
              </div>
            ) : (
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, fontSize: 13 }}>
                <div style={{ fontWeight: 700, marginBottom: 8 }}>Settlement Details</div>
                <div className="muted" style={{ lineHeight: 1.7 }}>
                  {batch.notes || 'Waiting for Depositor review and payment.'}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-outline" onClick={onClose}>Close</button>
          {canPay && !isPaid && (
            <button className="btn btn-success" disabled={processing || computedRows.length === 0} onClick={handlePay}>
              {processing ? (
                <><Loader2 size={14} className="spin" /> Processing Payout…</>
              ) : (
                `Pay Truck Owner (${formatINR(netPayable)})`
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
