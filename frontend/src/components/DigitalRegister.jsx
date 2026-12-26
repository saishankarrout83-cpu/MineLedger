import React, { useMemo, useState } from 'react';
import { Download, Printer, FileSpreadsheet, Search } from 'lucide-react';
import { api, formatINR } from '../api';
import { PaymentBadge, TripStatusBadge } from './Badges';

function submissionBadge(trip) {
  if (trip.payment?.status === 'PAID' || trip.status === 'PAID') return { label: 'Paid', cls: 'green' };
  if (trip.status === 'VERIFIED') return { label: 'Verified', cls: 'green' };
  if ((trip.challan_count || 0) > 0) return { label: 'Submitted', cls: 'blue' };
  return { label: 'Not Submitted', cls: 'amber' };
}

export default function DigitalRegister({ data }) {
  const [reportTab, setReportTab] = useState('ledger'); // ledger | truck | monthly
  const [search, setSearch] = useState('');
  const [truckFilter, setTruckFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');

  const truckReport = useMemo(() => {
    const map = {};
    data.trips.forEach((t) => {
      const key = t.truck_number || `Truck-${t.truck_id}`;
      if (!map[key]) {
        map[key] = {
          truck_number: key,
          owner: t.owner_org || t.owner_name || '—',
          trips: 0,
          submitted: 0,
          verified: 0,
          total_mt: 0,
          earned: 0,
          pending: 0,
        };
      }
      const row = map[key];
      row.trips += 1;
      if ((t.challan_count || 0) > 0) row.submitted += 1;
      if (t.status === 'VERIFIED' || t.status === 'PAID') row.verified += 1;
      row.total_mt += Number(t.received_qty_mt ?? t.dispatched_qty_mt ?? 0);
      if (t.payment?.status === 'PAID') row.earned += Number(t.payment?.net_amount || 0);
      else if (t.payment) row.pending += Number(t.payment?.net_amount || 0);
    });
    return Object.values(map).sort((a, b) => b.trips - a.trips);
  }, [data.trips]);

  const monthlyReport = useMemo(() => {
    const map = {};
    data.trips.forEach((t) => {
      const ym = (t.dispatch_date || '').slice(0, 7) || 'Unknown';
      if (!map[ym]) {
        map[ym] = {
          month: ym,
          trips: 0,
          submitted: 0,
          verified: 0,
          total_mt: 0,
          earned: 0,
          pending: 0,
        };
      }
      const row = map[ym];
      row.trips += 1;
      if ((t.challan_count || 0) > 0) row.submitted += 1;
      if (t.status === 'VERIFIED' || t.status === 'PAID') row.verified += 1;
      row.total_mt += Number(t.received_qty_mt ?? t.dispatched_qty_mt ?? 0);
      if (t.payment?.status === 'PAID') row.earned += Number(t.payment?.net_amount || 0);
      else if (t.payment) row.pending += Number(t.payment?.net_amount || 0);
    });
    return Object.values(map).sort((a, b) => b.month.localeCompare(a.month));
  }, [data.trips]);

  const downloadCsv = (filename, headers, rows) => {
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.trips.filter((t) => {
      if (truckFilter !== 'ALL' && String(t.truck_id) !== String(truckFilter)) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (dateFilter && t.dispatch_date !== dateFilter) return false;
      if (!q) return true;
      const hay = [
        t.trip_code,
        t.truck_number,
        t.expected_challan_no,
        t.transport_challan?.pass_no,
        t.weighbridge_slip?.pass_no,
        t.weighbridge_slip?.gate_entry_no,
        t.material,
        t.origin_mine,
        t.destination_plant,
        t.owner_name,
        t.owner_org,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [data.trips, search, truckFilter, statusFilter, dateFilter]);

  const totalMt = filteredTrips.reduce(
    (s, t) => s + Number(t.received_qty_mt ?? t.dispatched_qty_mt ?? 0),
    0,
  );
  const totalAmt = filteredTrips.reduce(
    (s, t) => s + Number(t.payment?.net_amount ?? t.expected_amount ?? 0),
    0,
  );

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Digital Challan & Payment Register</h3>
            <div className="small muted">
              Replaces manual paper registers — search, filter, and export directly as CSV/Excel or print
            </div>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {reportTab === 'ledger' && (
              <>
                <a className="btn btn-outline" href={api.exportUrl('csv')} download>
                  <Download size={15} /> Export CSV
                </a>
                <a className="btn btn-success" href={api.exportUrl('xlsx')} download>
                  <FileSpreadsheet size={15} /> Export Excel (.xlsx)
                </a>
              </>
            )}
            {reportTab === 'truck' && (
              <button
                className="btn btn-success"
                onClick={() =>
                  downloadCsv(
                    'MineLedger_Truck_Wise_Report.csv',
                    ['Truck No', 'Owner', 'Trips', 'Submitted', 'Verified', 'Total Weight (MT)', 'Earned (INR)', 'Pending (INR)'],
                    truckReport.map((r) => [r.truck_number, r.owner, r.trips, r.submitted, r.verified, r.total_mt.toFixed(2), r.earned.toFixed(2), r.pending.toFixed(2)]),
                  )
                }
              >
                <Download size={15} /> Export Truck-Wise CSV
              </button>
            )}
            {reportTab === 'monthly' && (
              <button
                className="btn btn-success"
                onClick={() =>
                  downloadCsv(
                    'MineLedger_Monthly_Report.csv',
                    ['Month', 'Trips', 'Submitted', 'Verified', 'Total Weight (MT)', 'Earned (INR)', 'Pending (INR)'],
                    monthlyReport.map((r) => [r.month, r.trips, r.submitted, r.verified, r.total_mt.toFixed(2), r.earned.toFixed(2), r.pending.toFixed(2)]),
                  )
                }
              >
                <Download size={15} /> Export Monthly CSV
              </button>
            )}
            <button className="btn btn-primary" onClick={() => window.print()}>
              <Printer size={15} /> Print Report
            </button>
          </div>
        </div>

        <div className="no-print" style={{ padding: '10px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className={`pill-tab ${reportTab === 'ledger' ? 'active' : ''}`} onClick={() => setReportTab('ledger')}>
            Full Trip Register
          </button>
          <button className={`pill-tab ${reportTab === 'truck' ? 'active' : ''}`} onClick={() => setReportTab('truck')}>
            Truck-Wise Report ({truckReport.length})
          </button>
          <button className={`pill-tab ${reportTab === 'monthly' ? 'active' : ''}`} onClick={() => setReportTab('monthly')}>
            Monthly Report ({monthlyReport.length})
          </button>
        </div>

        {reportTab === 'truck' && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Truck No.</th>
                  <th>Owner</th>
                  <th>Trips</th>
                  <th>Submitted</th>
                  <th>Verified</th>
                  <th>Total Weight (MT)</th>
                  <th>Earned (Paid)</th>
                  <th>Pending</th>
                </tr>
              </thead>
              <tbody>
                {truckReport.length === 0 ? (
                  <tr><td colSpan="8" className="empty-state">No truck records available.</td></tr>
                ) : (
                  truckReport.map((r) => (
                    <tr key={r.truck_number}>
                      <td className="mono" style={{ fontWeight: 700 }}>{r.truck_number}</td>
                      <td>{r.owner}</td>
                      <td className="mono" style={{ fontWeight: 700 }}>{r.trips}</td>
                      <td className="mono">{r.submitted} / {r.trips}</td>
                      <td className="mono">{r.verified}</td>
                      <td className="mono">{r.total_mt.toFixed(2)} MT</td>
                      <td className="mono" style={{ color: '#059669', fontWeight: 700 }}>{formatINR(r.earned)}</td>
                      <td className="mono" style={{ color: r.pending > 0 ? '#b45309' : '#64748b', fontWeight: 600 }}>{formatINR(r.pending)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {reportTab === 'monthly' && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Total Trips</th>
                  <th>Submitted Challans</th>
                  <th>Verified / Paid</th>
                  <th>Total Weight (MT)</th>
                  <th>Earned (Paid)</th>
                  <th>Pending</th>
                </tr>
              </thead>
              <tbody>
                {monthlyReport.length === 0 ? (
                  <tr><td colSpan="7" className="empty-state">No monthly records available.</td></tr>
                ) : (
                  monthlyReport.map((r) => (
                    <tr key={r.month}>
                      <td className="mono" style={{ fontWeight: 700 }}>{r.month}</td>
                      <td className="mono" style={{ fontWeight: 700 }}>{r.trips}</td>
                      <td className="mono">{r.submitted} / {r.trips}</td>
                      <td className="mono">{r.verified}</td>
                      <td className="mono">{r.total_mt.toFixed(2)} MT</td>
                      <td className="mono" style={{ color: '#059669', fontWeight: 700 }}>{formatINR(r.earned)}</td>
                      <td className="mono" style={{ color: r.pending > 0 ? '#b45309' : '#64748b', fontWeight: 600 }}>{formatINR(r.pending)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {reportTab === 'ledger' && (
        <>

        <div
          className="no-print"
          style={{
            padding: '12px 18px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search trip, challan, pass, truck…"
                style={{ paddingLeft: 28, width: 230 }}
              />
            </div>
            <select value={truckFilter} onChange={(e) => setTruckFilter(e.target.value)}>
              <option value="ALL">All Trucks</option>
              {data.trucks.map((tr) => (
                <option key={tr.id} value={tr.id}>{tr.registration_number}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">All Trip Statuses</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="ARRIVED_PLANT">At Plant Gate</option>
              <option value="UNLOADED">Unloaded</option>
              <option value="DISCREPANCY">Discrepancy</option>
              <option value="VERIFIED">Verified</option>
              <option value="PAID">Paid</option>
            </select>
            <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
            {(search || truckFilter !== 'ALL' || statusFilter !== 'ALL' || dateFilter) && (
              <button
                className="btn btn-outline btn-sm"
                onClick={() => { setSearch(''); setTruckFilter('ALL'); setStatusFilter('ALL'); setDateFilter(''); }}
              >
                Clear
              </button>
            )}
          </div>

          <div className="small" style={{ display: 'flex', gap: 14, fontWeight: 600 }}>
            <span>Trips: <strong className="mono">{filteredTrips.length}</strong></span>
            <span>Weight: <strong className="mono">{totalMt.toFixed(2)} MT</strong></span>
            <span>Amount: <strong className="mono" style={{ color: '#059669' }}>{formatINR(totalAmt)}</strong></span>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Trip</th>
                <th>Date</th>
                <th>Truck No.</th>
                <th>Pass No / Ch.No</th>
                <th>Trans. Net (MT)</th>
                <th>WB Gate Entry</th>
                <th>WB Net (MT)</th>
                <th>Submission</th>
                <th>Dual Status</th>
                <th>Amount</th>
                <th>Trip Status</th>
                <th>Payment / UTR</th>
              </tr>
            </thead>
            <tbody>
              {filteredTrips.length === 0 ? (
                <tr><td colSpan="12" className="empty-state">No records match your search or filters.</td></tr>
              ) : (
                filteredTrips.map((t) => {
                  const tc = t.transport_challan;
                  const wb = t.weighbridge_slip;
                  const rec = t.reconciliation || {};
                  const sub = submissionBadge(t);
                  const recCls = rec.status === 'RECONCILED' ? 'green' : rec.status === 'MISMATCH' ? 'red' : rec.status === 'MINOR_VARIANCE' ? 'amber' : 'gray';
                  return (
                    <tr key={t.id}>
                      <td style={{ fontWeight: 700 }}>{t.trip_code}</td>
                      <td>{t.dispatch_date}</td>
                      <td className="mono">{t.truck_number}</td>
                      <td className="mono">{tc?.pass_no || wb?.pass_no || t.expected_challan_no}</td>
                      <td className="mono">{tc ? (tc.net_wt_mt ?? tc.extracted_qty_mt) : t.dispatched_qty_mt}</td>
                      <td className="mono">{wb?.gate_entry_no || '—'}</td>
                      <td className="mono">{wb ? (wb.net_wt_mt ?? wb.extracted_qty_mt) : (t.received_qty_mt ?? '—')}</td>
                      <td><span className={`badge ${sub.cls}`}>{sub.label}</span></td>
                      <td><span className={`badge ${recCls}`}>{rec.status || 'INCOMPLETE'}</span></td>
                      <td className="mono" style={{ fontWeight: 700 }}>{formatINR(t.payment?.net_amount ?? t.expected_amount)}</td>
                      <td><TripStatusBadge status={t.status} /></td>
                      <td>
                        <PaymentBadge status={t.payment?.status} />
                        {t.payment?.reference_no && (
                          <div className="mono small muted" style={{ marginTop: 2 }}>{t.payment.reference_no}</div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        </>
        )}
      </div>

      <div className="card no-print">
        <div className="card-header">
          <h3 className="card-title">System Audit Log</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Actor</th>
                <th>Role</th>
                <th>Event</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {data.activity_logs.slice(0, 15).map((log) => (
                <tr key={log.id}>
                  <td style={{ fontWeight: 600 }}>{log.actor_name}</td>
                  <td><span className="badge gray">{log.actor_role}</span></td>
                  <td className="mono small">{log.action}</td>
                  <td>{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
