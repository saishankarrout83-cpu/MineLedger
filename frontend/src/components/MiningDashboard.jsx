import React, { useState } from 'react';
import {
  Truck,
  CheckCircle2,
  IndianRupee,
  Eye,
  CreditCard,
  Search,
  Inbox,
} from 'lucide-react';
import { formatINR } from '../api';
import { PaymentBadge, TripStatusBadge } from './Badges';

export default function MiningDashboard({
  data,
  onOpenChallan,
  onOpenPayment,
  onResolveTrip,
  onReviewBatch,
  onOpenBatch,
}) {
  const [search, setSearch] = useState('');

  const filteredTrips = data.trips.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const hay = [
      t.trip_code,
      t.dispatch_date,
      t.truck_number,
      t.owner_name,
      t.owner_org,
      t.driver_name,
      t.origin_mine,
      t.destination_plant,
      t.expected_challan_no,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const batches = data.batches || [];
  const pendingBatches = batches.filter((b) => b.status !== 'PAID').length;

  return (
    <div>
      {/* Clean KPI row */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Received Registers</span>
            <div className="kpi-icon blue"><Inbox size={18} /></div>
          </div>
          <div className="kpi-value">{batches.length}</div>
          <div className="kpi-foot">{pendingBatches} awaiting payment</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Shared Trips</span>
            <div className="kpi-icon amber"><Truck size={18} /></div>
          </div>
          <div className="kpi-value">{data.stats.total_trips}</div>
          <div className="kpi-foot">Sent by Truck Owners</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Total Paid</span>
            <div className="kpi-icon green"><CheckCircle2 size={18} /></div>
          </div>
          <div className="kpi-value">{formatINR(data.stats.total_paid)}</div>
          <div className="kpi-foot">Settled payouts</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Pending Payout</span>
            <div className="kpi-icon red"><IndianRupee size={18} /></div>
          </div>
          <div className="kpi-value">{formatINR(data.stats.total_pending)}</div>
          <div className="kpi-foot">Ready for billing</div>
        </div>
      </div>

      {/* Received Registers */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Received Registers from Truck Owners</h3>
            <div className="small muted">You only see trips after a Truck Owner sends their register to you</div>
          </div>
        </div>
        {batches.length === 0 ? (
          <div className="empty-state">No registers received yet. Once a Truck Owner clicks Send Register, it will appear here.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Truck Owner</th>
                  <th>Trips</th>
                  <th>Total Gross (MT)</th>
                  <th>Calculated Amount</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{b.batch_code}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{b.owner_name}</div>
                      <div className="small muted">{b.owner_org}</div>
                    </td>
                    <td className="mono" style={{ fontWeight: 700 }}>{b.trip_count}</td>
                    <td className="mono">{Number(b.total_gross_mt || 0).toFixed(2)} MT</td>
                    <td className="mono" style={{ fontWeight: 700 }}>{formatINR(b.billing?.net_amount ?? b.total_amount)}</td>
                    <td>
                      <span className={`badge ${b.status === 'PAID' ? 'green' : b.status === 'REVIEWED' ? 'blue' : 'amber'}`}>
                        {b.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className={`btn ${b.status === 'PAID' ? 'btn-outline' : 'btn-accent'} btn-sm`}
                          onClick={() => onOpenBatch && onOpenBatch(b)}
                        >
                          <CreditCard size={13} /> {b.status === 'PAID' ? 'View Receipt' : 'Billing & Pay'}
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

      {/* Shared Trips List */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Shared Trips Database</h3>
            <div className="small muted">Search trips by date, trip number, truck, owner, or location</div>
          </div>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trip, truck, owner…"
              style={{ paddingLeft: 28, width: 240 }}
            />
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date of Delivery</th>
                <th>Trip Number</th>
                <th>Owner &amp; Truck</th>
                <th>From → To</th>
                <th>Gross (MT)</th>
                <th>Amount</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredTrips.length === 0 ? (
                <tr><td colSpan="8" className="empty-state">No shared trips yet.</td></tr>
              ) : (
                filteredTrips.map((t) => {
                  const latest = t.challans?.[0];
                  const grossMt = t.transport_challan?.gross_wt_mt ?? t.weighbridge_slip?.gross_wt_mt ?? t.dispatched_qty_mt;
                  return (
                    <tr key={t.id}>
                      <td className="mono">{t.dispatch_date}</td>
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>{t.expected_challan_no || t.trip_code}</div>
                        <div className="small muted">{t.trip_code}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{t.truck_number}</div>
                        <div className="small muted">{t.owner_name}</div>
                      </td>
                      <td className="small">{t.origin_mine} → {t.destination_plant}</td>
                      <td className="mono" style={{ fontWeight: 700 }}>{Number(grossMt || 0).toFixed(2)} MT</td>
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>{formatINR(t.payment?.net_amount ?? t.expected_amount)}</div>
                        <PaymentBadge status={t.payment?.status} />
                      </td>
                      <td><TripStatusBadge status={t.status} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {latest && (
                            <button className="btn btn-outline btn-sm" onClick={() => onOpenChallan(latest)}>
                              <Eye size={13} /> Photo
                            </button>
                          )}
                          {t.status === 'DISCREPANCY' && (
                            <button className="btn btn-success btn-sm" onClick={() => onResolveTrip && onResolveTrip(t.id)}>
                              <CheckCircle2 size={13} /> Resolve
                            </button>
                          )}
                          {t.payment && (
                            <button className="btn btn-primary btn-sm" onClick={() => onOpenPayment(t.payment)}>
                              {t.payment.status === 'PAID' ? 'Receipt' : 'Pay'}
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
    </div>
  );
}
