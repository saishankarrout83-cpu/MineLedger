import React, { useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Printer,
  Download,
  FileSpreadsheet,
  Truck,
  Users,
  Plus,
  X,
  Eye,
  UploadCloud,
  Search,
  CheckCircle2,
  Loader2,
  Pencil,
  Trash2,
} from 'lucide-react';
import { api, formatDate, formatINR } from '../api';

function splitTonnesKg(mt) {
  const totalKg = Math.round(Math.max(0, Number(mt || 0)) * 1000);
  return {
    tonnes: Math.floor(totalKg / 1000),
    kg: totalKg % 1000,
    totalKg,
  };
}

function splitRsP(amount) {
  const totalPaise = Math.round(Math.max(0, Number(amount || 0)) * 100);
  return {
    rs: Math.floor(totalPaise / 100),
    p: String(totalPaise % 100).padStart(2, '0'),
  };
}

function numberToIndianWords(num) {
  const n = Math.floor(Math.max(0, Number(num || 0)));
  if (n === 0) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (x) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? ' ' + a[x % 10] : ''}`);
  const threeDigits = (x) => {
    if (x < 100) return twoDigits(x);
    return `${a[Math.floor(x / 100)]} Hundred${x % 100 ? ' ' + twoDigits(x % 100) : ''}`;
  };
  let rem = n;
  const parts = [];
  if (rem >= 10000000) { parts.push(`${twoDigits(Math.floor(rem / 10000000))} Crore`); rem %= 10000000; }
  if (rem >= 100000) { parts.push(`${twoDigits(Math.floor(rem / 100000))} Lakh`); rem %= 100000; }
  if (rem >= 1000) { parts.push(`${twoDigits(Math.floor(rem / 1000))} Thousand`); rem %= 1000; }
  if (rem > 0) parts.push(threeDigits(rem));
  return parts.join(' ');
}

export default function OwnerDashboard({
  data,
  currentUser,
  onExtractChallan,
  onScanDirect,
  onRegisterTruck,
  onCreateDriver,
  onUpdateRate,
  onUpdateTrip,
  onDeleteTrip,
  onDeleteChallan,
  onOpenChallan,
}) {
  const [tab, setTab] = useState('overview'); // overview | fleet
  const [search, setSearch] = useState('');
  const [ratePerMt, setRatePerMt] = useState(
    String(data.trips[0]?.rate_per_mt || 480),
  );
  const [extractingId, setExtractingId] = useState(null);
  const [savingRate, setSavingRate] = useState(false);
  const [showTruckModal, setShowTruckModal] = useState(false);
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [editingTrip, setEditingTrip] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [billMeta, setBillMeta] = useState({
    to_party: '',
    bank_ac: '',
    ifsc: '',
    pan: '',
    material_desc: 'Iron / Mn Ore / Fines',
    week_ending: new Date().toISOString().slice(0, 10),
  });
  const [uploadingDirect, setUploadingDirect] = useState(false);
  const [lastExtracted, setLastExtracted] = useState(null);
  const directFileRef = useRef();

  const [truckForm, setTruckForm] = useState({
    registration_number: '',
    driver_name: '',
    driver_phone: '',
    vehicle_type: '12-Wheeler Tipper',
    capacity_mt: 28,
  });

  const [driverForm, setDriverForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
  });

  const pendingPhotos = data.driver_uploads || [];
  const rateNum = Math.max(0, Number(ratePerMt || 0));

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.trips.filter((t) => {
      if (
        (t.expected_challan_no || '').toUpperCase() === 'PENDING' ||
        t.origin_mine === 'Pending AI Scan' ||
        t.destination_plant === 'Pending AI Scan'
      ) {
        return false;
      }
      if (!q) return true;
      return [
        t.trip_code,
        t.dispatch_date,
        t.expected_challan_no,
        t.truck_number,
        t.driver_name,
        t.origin_mine,
        t.destination_plant,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [data.trips, search]);

  const rows = filteredTrips.map((t) => {
    const grossMt = Number(
      t.transport_challan?.gross_wt_mt ??
        t.weighbridge_slip?.gross_wt_mt ??
        t.dispatched_qty_mt ??
        0,
    );
    const payableMt = Number(
      t.weighbridge_slip?.net_wt_mt ??
        t.transport_challan?.net_wt_mt ??
        t.received_qty_mt ??
        grossMt,
    );
    const lineRate = rateNum > 0 ? rateNum : Number(t.rate_per_mt || 480);
    const amount = payableMt * lineRate;
    const isPaid = t.status === 'PAID' || t.payment?.status === 'PAID';
    const wt = splitTonnesKg(payableMt);
    const amt = splitRsP(amount);
    const bookPass = t.transport_challan?.pass_no || t.weighbridge_slip?.pass_no || t.expected_challan_no || t.trip_code;
    return { ...t, grossMt, payableMt, lineRate, amount, isPaid, wt, amt, bookPass };
  });

  const totalGrossMt = rows.reduce((s, r) => s + r.grossMt, 0);
  const totalPayableKg = rows.reduce((s, r) => s + r.wt.totalKg, 0);
  const totalTKg = { tonnes: Math.floor(totalPayableKg / 1000), kg: totalPayableKg % 1000 };
  const totalPayableMt = totalPayableKg / 1000;
  const totalBilling = rows.reduce((s, r) => s + r.amount, 0);
  const totalAmtParts = splitRsP(totalBilling);
  const totalPaidAmt = rows.filter((r) => r.isPaid).reduce((s, r) => s + r.amount, 0);
  const totalPendingAmt = rows.filter((r) => !r.isPaid).reduce((s, r) => s + r.amount, 0);

  const openEditTrip = (r) => {
    setEditingTrip(r);
    setEditForm({
      dispatch_date: r.dispatch_date || '',
      expected_challan_no: r.expected_challan_no || '',
      truck_id: r.truck_id || '',
      origin_mine: r.origin_mine || '',
      destination_plant: r.destination_plant || '',
      gross_wt_mt: r.grossMt.toFixed(3),
      net_wt_mt: r.payableMt.toFixed(3),
      rate_per_mt: String(r.rate_per_mt || rateNum || 480),
      payment_status: r.isPaid ? 'PAID' : 'PENDING',
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingTrip) return;
    setSavingEdit(true);
    try {
      const res = await onUpdateTrip(editingTrip.id, {
        dispatch_date: editForm.dispatch_date,
        expected_challan_no: editForm.expected_challan_no,
        truck_id: Number(editForm.truck_id),
        origin_mine: editForm.origin_mine,
        destination_plant: editForm.destination_plant,
        gross_wt_mt: Number(editForm.gross_wt_mt),
        net_wt_mt: Number(editForm.net_wt_mt),
        rate_per_mt: Number(editForm.rate_per_mt),
        payment_status: editForm.payment_status,
      });
      if (res) setEditingTrip(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const togglePaymentStatus = (r) => {
    const next = r.isPaid ? 'PENDING' : 'PAID';
    onUpdateTrip(r.id, { payment_status: next });
  };

  const handleExtract = async (challanId) => {
    setExtractingId(challanId);
    try {
      const res = await onExtractChallan(challanId);
      if (res?.extracted_record) setLastExtracted(res);
    } finally {
      setExtractingId(null);
    }
  };

  const handleDirectUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDirect(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (data.trucks[0]?.id) fd.append('truck_id', String(data.trucks[0].id));
      const res = await onScanDirect(fd);
      if (res?.extracted_record) setLastExtracted(res);
    } finally {
      setUploadingDirect(false);
      e.target.value = '';
    }
  };

  const handleSaveRate = async () => {
    if (!rateNum) return;
    setSavingRate(true);
    try {
      await onUpdateRate(rateNum);
    } finally {
      setSavingRate(false);
    }
  };

  const handleTruckSubmit = async (e) => {
    e.preventDefault();
    await onRegisterTruck({
      ...truckForm,
      capacity_mt: Number(truckForm.capacity_mt),
    });
    setTruckForm({ registration_number: '', driver_name: '', driver_phone: '', vehicle_type: '12-Wheeler Tipper', capacity_mt: 28 });
    setShowTruckModal(false);
  };

  const handleDriverSubmit = async (e) => {
    e.preventDefault();
    const res = await onCreateDriver(driverForm);
    if (res) {
      setDriverForm({ name: '', email: '', password: '', phone: '' });
      setShowDriverModal(false);
    }
  };

  const downloadCsv = () => {
    const headers = [
      'Date',
      'Book / Pass No.',
      'From',
      'To',
      'Truck No.',
      'Trips',
      'Tonnes',
      'Kg',
      'Rate per Tonne (INR)',
      'Amount (Rs.)',
      'Amount (P.)',
      'Payment Status',
    ];
    const body = rows.map((r) => [
      r.dispatch_date,
      r.bookPass,
      r.origin_mine,
      r.destination_plant,
      r.truck_number,
      1,
      r.wt.tonnes,
      String(r.wt.kg).padStart(3, '0'),
      r.lineRate.toFixed(2),
      r.amt.rs,
      r.amt.p,
      r.isPaid ? 'Paid' : 'Pending',
    ]);
    body.push([
      'TOTAL',
      '',
      '',
      '',
      '',
      rows.length,
      totalTKg.tonnes,
      String(totalTKg.kg).padStart(3, '0'),
      '',
      totalAmtParts.rs,
      totalAmtParts.p,
      `Paid: ${totalPaidAmt.toFixed(2)} | Pending: ${totalPendingAmt.toFixed(2)}`,
    ]);
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(escape).join(','), ...body.map((r) => r.map(escape).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MineLedger_Billing_Statement_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      {/* Print-Only Formal Transport Contractor Bill Header */}
      <div className="print-only print-bill-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
          <div><strong>To:</strong> {billMeta.to_party || '____________________________________'}</div>
          <div><strong>Dr.</strong></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '4px 20px', fontSize: 12.5, paddingBottom: 10, borderBottom: '1px solid #334155' }}>
          <div><strong>Transport Contractor:</strong> {currentUser.organization} ({currentUser.name})</div>
          <div><strong>Mob.:</strong> {currentUser.phone || '______________________'}</div>
          <div><strong>BANK A/c No.:</strong> {billMeta.bank_ac || '______________________'}</div>
          <div><strong>Date:</strong> {new Date().toLocaleDateString('en-IN')}</div>
          <div><strong>IFSC CODE:</strong> {billMeta.ifsc || '______________________'}</div>
          <div><strong>Truck No.:</strong> {data.trucks.map((t) => t.registration_number).join(', ') || '—'}</div>
          <div><strong>PAN:</strong> {billMeta.pan || '______________________'}</div>
          <div><strong>Week Ending:</strong> {billMeta.week_ending || '—'}</div>
        </div>
        <div style={{ fontSize: 12, marginTop: 8, textAlign: 'center', color: '#334155' }}>
          Being the charges for Transporting <strong>{billMeta.material_desc}</strong> (Including charges for loading and unloading of Truck)
        </div>
      </div>

      {/* Calm Tab Bar */}
      <div className="no-print clean-subtabs">
        <button className={`clean-subtab ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>
          Challans &amp; Billing Register
          {pendingPhotos.length > 0 && <span className="clean-count">{pendingPhotos.length}</span>}
        </button>
        <button className={`clean-subtab ${tab === 'fleet' ? 'active' : ''}`} onClick={() => setTab('fleet')}>
          Trucks &amp; Drivers ({data.trucks.length})
        </button>
      </div>

      {tab === 'overview' && (
        <>
          {/* Clean 3-Stat Strip */}
          <div className="no-print clean-stats">
            <div className="clean-stat">
              <span>Driver Photos Waiting</span>
              <strong>{pendingPhotos.length}</strong>
              <small>{pendingPhotos.length > 0 ? 'Ready for AI scan' : 'All caught up'}</small>
            </div>
            <div className="clean-stat">
              <span>Recorded Trips</span>
              <strong>{rows.length}</strong>
              <small>{totalGrossMt.toFixed(2)} MT total gross</small>
            </div>
            <div className="clean-stat highlight">
              <span>Total Billing Amount</span>
              <strong>{formatINR(totalBilling)}</strong>
              <small>At {formatINR(rateNum)} / MT</small>
            </div>
          </div>

          {/* Last Extracted Banner */}
          {lastExtracted?.extracted_record && (
            <div className="no-print clean-banner-ok">
              <CheckCircle2 size={18} />
              <div style={{ flex: 1 }}>
                <strong>Extracted &amp; Saved ({lastExtracted.trip_code})</strong>
                <div className="small">
                  {lastExtracted.extracted_record.date_of_delivery} •{' '}
                  {lastExtracted.extracted_record.trip_number} •{' '}
                  {lastExtracted.extracted_record.origin} → {lastExtracted.extracted_record.destination} •{' '}
                  <strong>{lastExtracted.extracted_record.gross_weight_mt} MT</strong>
                </div>
              </div>
              <button className="btn btn-outline btn-sm" onClick={() => setLastExtracted(null)}>Dismiss</button>
            </div>
          )}

          {/* Incoming Driver Photos */}
          <div className="no-print clean-card" style={{ marginBottom: 24 }}>
            <div className="clean-card-head">
              <div>
                <h2>Photos from Drivers ({pendingPhotos.length})</h2>
                <p>Click <strong>Scan with AI</strong> to extract challan details into your register.</p>
              </div>
              <div>
                <input
                  ref={directFileRef}
                  type="file"
                  accept="image/*,.pdf"
                  hidden
                  onChange={handleDirectUpload}
                />
                <button
                  className="btn btn-outline btn-sm"
                  disabled={uploadingDirect}
                  onClick={() => directFileRef.current?.click()}
                >
                  <UploadCloud size={14} /> {uploadingDirect ? 'Scanning…' : 'Upload & Scan Directly'}
                </button>
              </div>
            </div>

            {pendingPhotos.length === 0 ? (
              <div className="clean-empty">
                No pending driver photos right now. When your driver uploads a challan photo, it appears here.
              </div>
            ) : (
              <div className="clean-photo-grid">
                {pendingPhotos.map((c) => (
                  <div key={c.id} className="clean-photo-card">
                    <img
                      src={api.fileUrl(c.file_url || c.stored_path)}
                      alt={c.file_name}
                      onClick={() => onOpenChallan(c)}
                    />
                    <div className="clean-photo-info">
                      <div className="clean-row-title">{c.uploaded_by_name || 'Driver'}</div>
                      <div className="clean-row-sub">{formatDate(c.created_at)}</div>
                      {c.raw_text && <div className="clean-row-note">"{c.raw_text}"</div>}
                      <div className="clean-photo-actions">
                        <button
                          className="min-btn-amber"
                          style={{ flex: 1, justifyContent: 'center', padding: '8px 12px', fontSize: 13 }}
                          disabled={extractingId === c.id}
                          onClick={() => handleExtract(c.id)}
                        >
                          {extractingId === c.id ? (
                            <><Loader2 size={14} className="spin" /> Scanning…</>
                          ) : (
                            <><Sparkles size={14} /> Scan with AI</>
                          )}
                        </button>
                        <button className="btn btn-outline btn-sm" onClick={() => onOpenChallan(c)}>
                          <Eye size={14} />
                        </button>
                        {onDeleteChallan && (
                          <button
                            className="btn btn-outline btn-sm"
                            title="Delete accidental/duplicate photo"
                            style={{ color: '#dc2626' }}
                            onClick={() => {
                              if (window.confirm('Delete this driver challan photo?')) {
                                onDeleteChallan(c.id);
                              }
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Digital Register & Billing Statement (Printable Hardcopy!) */}
          <div className="clean-card">
            <div className="clean-card-head no-print">
              <div>
                <h2>Digital Register &amp; Billing Statement</h2>
                <p>Ready to print as a hardcopy and submit to the Depositor for payment.</p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-outline btn-sm" onClick={downloadCsv}>
                  <Download size={14} /> CSV
                </button>
                <a className="btn btn-outline btn-sm" style={{ textDecoration: 'none' }} href={api.exportUrl('xlsx')} download>
                  <FileSpreadsheet size={14} /> Excel
                </a>
                <button className="min-btn-amber" style={{ padding: '8px 16px', fontSize: 13 }} onClick={() => window.print()}>
                  <Printer size={15} /> Print
                </button>
              </div>
            </div>

            <div className="no-print clean-toolbar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search date, pass no., from, to…"
                    style={{ paddingLeft: 30, width: 250 }}
                  />
                </div>

                <div className="clean-rate-box">
                  <label>Rate per Tonne (₹)</label>
                  <input
                    type="number"
                    min="1"
                    value={ratePerMt}
                    onChange={(e) => setRatePerMt(e.target.value)}
                    style={{ width: 96 }}
                  />
                  <button className="btn btn-outline btn-sm" disabled={savingRate} onClick={handleSaveRate}>
                    {savingRate ? 'Saving…' : 'Save Rate'}
                  </button>
                </div>
              </div>

              <details>
                <summary className="small muted" style={{ cursor: 'pointer', fontWeight: 600 }}>
                  Bill header details for Print (To party, Bank A/c, IFSC, PAN, Week Ending)
                </summary>
                <div className="form-grid" style={{ marginTop: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                  <div className="form-group">
                    <label>To (Depositor / Party)</label>
                    <input value={billMeta.to_party} onChange={(e) => setBillMeta({ ...billMeta, to_party: e.target.value })} placeholder="Company / Depositor name" />
                  </div>
                  <div className="form-group">
                    <label>Bank A/c No.</label>
                    <input value={billMeta.bank_ac} onChange={(e) => setBillMeta({ ...billMeta, bank_ac: e.target.value })} placeholder="Optional" />
                  </div>
                  <div className="form-group">
                    <label>IFSC Code</label>
                    <input value={billMeta.ifsc} onChange={(e) => setBillMeta({ ...billMeta, ifsc: e.target.value })} placeholder="Optional" />
                  </div>
                  <div className="form-group">
                    <label>PAN</label>
                    <input value={billMeta.pan} onChange={(e) => setBillMeta({ ...billMeta, pan: e.target.value })} placeholder="Optional" />
                  </div>
                  <div className="form-group">
                    <label>Week Ending</label>
                    <input type="date" value={billMeta.week_ending} onChange={(e) => setBillMeta({ ...billMeta, week_ending: e.target.value })} />
                  </div>
                </div>
              </details>
            </div>

            <div className="table-wrap">
              <table className="clean-table bill-table">
                <thead>
                  <tr>
                    <th rowSpan="2">Date</th>
                    <th rowSpan="2">Book / Pass No.</th>
                    <th rowSpan="2">From</th>
                    <th rowSpan="2">To</th>
                    <th colSpan="3" style={{ textAlign: 'center', borderBottom: '1px solid #e5e7eb' }}>Quantity Transported</th>
                    <th rowSpan="2" style={{ textAlign: 'right' }}>Rate /<br />Tonne</th>
                    <th colSpan="2" style={{ textAlign: 'center', borderBottom: '1px solid #e5e7eb' }}>Amount</th>
                    <th rowSpan="2" style={{ textAlign: 'center' }} className="no-print">Payment</th>
                    <th rowSpan="2" className="no-print" style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                  <tr>
                    <th style={{ textAlign: 'center' }}>Trips</th>
                    <th style={{ textAlign: 'right' }}>Tonnes</th>
                    <th style={{ textAlign: 'right' }}>Kg</th>
                    <th style={{ textAlign: 'right' }}>Rs.</th>
                    <th style={{ textAlign: 'right' }}>P.</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr><td colSpan="12" className="clean-empty">No extracted trips yet. Scan a driver challan photo above!</td></tr>
                  ) : (
                    rows.map((r) => {
                      const latest = r.challans?.[0];
                      return (
                        <tr key={r.id}>
                          <td className="mono">{r.dispatch_date}</td>
                          <td>
                            <div className="mono" style={{ fontWeight: 600 }}>{r.bookPass}</div>
                            <div className="small muted mono">{r.truck_number}</div>
                          </td>
                          <td>{r.origin_mine}</td>
                          <td>{r.destination_plant}</td>
                          <td className="mono" style={{ textAlign: 'center' }}>1</td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{r.wt.tonnes}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{String(r.wt.kg).padStart(3, '0')}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{r.lineRate.toFixed(0)}</td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{r.amt.rs.toLocaleString('en-IN')}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{r.amt.p}</td>
                          <td style={{ textAlign: 'center' }} className="no-print">
                            <button
                              type="button"
                              className={`clean-pill ${r.isPaid ? 'green' : 'amber'}`}
                              style={{ border: 0, cursor: 'pointer' }}
                              title="Click to toggle Paid / Pending"
                              onClick={() => togglePaymentStatus(r)}
                            >
                              {r.isPaid ? 'Paid' : 'Pending'}
                            </button>
                          </td>
                          <td className="no-print" style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 5 }}>
                              {latest && (
                                <button className="btn btn-outline btn-sm" title="View challan photo" onClick={() => onOpenChallan(latest)}>
                                  <Eye size={13} />
                                </button>
                              )}
                              <button className="btn btn-outline btn-sm" title="Edit trip details" onClick={() => openEditTrip(r)}>
                                <Pencil size={13} />
                              </button>
                              <button
                                className="btn btn-outline btn-sm"
                                title="Delete accidental/duplicate trip"
                                style={{ color: '#dc2626' }}
                                onClick={() => {
                                  if (window.confirm(`Delete trip ${r.bookPass}? This cannot be undone.`)) {
                                    onDeleteTrip(r.id);
                                  }
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {rows.length > 0 && (
                  <tfoot>
                    <tr className="clean-total-row">
                      <td colSpan="4">
                        TOTAL
                        <span className="small muted no-print" style={{ fontWeight: 500, marginLeft: 10 }}>
                          Paid: {formatINR(totalPaidAmt)} • Pending: {formatINR(totalPendingAmt)}
                        </span>
                      </td>
                      <td className="mono" style={{ textAlign: 'center' }}>{rows.length}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{totalTKg.tonnes}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{String(totalTKg.kg).padStart(3, '0')}</td>
                      <td />
                      <td className="mono" style={{ textAlign: 'right', fontSize: 15.5, color: '#059669' }}>
                        {totalAmtParts.rs.toLocaleString('en-IN')}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', color: '#059669' }}>{totalAmtParts.p}</td>
                      <td colSpan="2" className="no-print" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {rows.length > 0 && (
              <div style={{ padding: '12px 24px', borderTop: '1px solid #f1f5f9', fontSize: 13, color: '#334155', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span>
                  <strong>Rupees:</strong>{' '}
                  {numberToIndianWords(totalAmtParts.rs)}
                  {totalAmtParts.p !== '00' ? ` and ${numberToIndianWords(Number(totalAmtParts.p))} Paise` : ''} Only
                </span>
                <span className="muted">
                  <strong>Encl. (s):</strong> {rows.length} Challan Copies &nbsp;•&nbsp; <strong>E. &amp; O. E.</strong>
                </span>
              </div>
            )}

            {/* Print-Only Signature Block for Depositor Hardcopy Submission */}
            <div className="print-only print-signatures">
              <div>
                <div className="sig-line" />
                <div><strong>Truck Owner Signature</strong></div>
                <div className="small muted">{currentUser.name} ({currentUser.organization})</div>
              </div>
              <div>
                <div className="sig-line" />
                <div><strong>Depositor Signature &amp; Stamp</strong></div>
                <div className="small muted">Verified for payment of {formatINR(totalBilling)}</div>
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'fleet' && (
        <div className="grid-2">
          <div className="clean-card">
            <div className="clean-card-head">
              <div>
                <h2><Truck size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} /> My Trucks ({data.trucks.length})</h2>
                <p>Manage registered vehicles and capacities.</p>
              </div>
              <button className="min-btn-amber" style={{ padding: '8px 14px', fontSize: 13 }} onClick={() => setShowTruckModal(true)}>
                <Plus size={14} /> Add Truck
              </button>
            </div>
            <div className="table-wrap">
              <table className="clean-table">
                <thead>
                  <tr>
                    <th>Truck No.</th>
                    <th>Driver</th>
                    <th>Type</th>
                    <th>Capacity</th>
                  </tr>
                </thead>
                <tbody>
                  {data.trucks.map((tr) => (
                    <tr key={tr.id}>
                      <td className="mono" style={{ fontWeight: 700 }}>{tr.registration_number}</td>
                      <td>{tr.driver_name}</td>
                      <td className="small muted">{tr.vehicle_type}</td>
                      <td className="mono">{tr.capacity_mt} MT</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="clean-card">
            <div className="clean-card-head">
              <div>
                <h2><Users size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Driver Logins ({(data.drivers || []).length})</h2>
                <p>Drivers sign in to upload challan photos directly to you.</p>
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => setShowDriverModal(true)}>
                <Plus size={14} /> Add Driver Login
              </button>
            </div>
            <div className="table-wrap">
              <table className="clean-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.drivers || []).length === 0 ? (
                    <tr><td colSpan="3" className="clean-empty">No driver logins yet. Click Add Driver Login!</td></tr>
                  ) : (
                    data.drivers.map((d) => (
                      <tr key={d.id}>
                        <td style={{ fontWeight: 600 }}>{d.name}</td>
                        <td className="mono small">{d.email}</td>
                        <td className="small muted">{d.phone || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Edit Trip Modal */}
      {editingTrip && (
        <div className="backdrop" onClick={() => setEditingTrip(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Edit Trip — {editingTrip.trip_code}</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setEditingTrip(null)}><X size={15} /></button>
            </div>
            <form onSubmit={handleEditSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-group">
                    <label>Date of Delivery</label>
                    <input type="date" value={editForm.dispatch_date} onChange={(e) => setEditForm({ ...editForm, dispatch_date: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Trip / Challan No.</label>
                    <input value={editForm.expected_challan_no} onChange={(e) => setEditForm({ ...editForm, expected_challan_no: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Truck</label>
                    <select value={editForm.truck_id} onChange={(e) => setEditForm({ ...editForm, truck_id: e.target.value })}>
                      {data.trucks.map((tr) => (
                        <option key={tr.id} value={tr.id}>{tr.registration_number} ({tr.driver_name})</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Payment Status</label>
                    <select value={editForm.payment_status} onChange={(e) => setEditForm({ ...editForm, payment_status: e.target.value })}>
                      <option value="PENDING">Pending</option>
                      <option value="PAID">Paid</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>From (Origin)</label>
                    <input value={editForm.origin_mine} onChange={(e) => setEditForm({ ...editForm, origin_mine: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>To (Destination)</label>
                    <input value={editForm.destination_plant} onChange={(e) => setEditForm({ ...editForm, destination_plant: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Gross Weight (MT)</label>
                    <input type="number" step="0.001" value={editForm.gross_wt_mt} onChange={(e) => setEditForm({ ...editForm, gross_wt_mt: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Net Weight (MT)</label>
                    <input type="number" step="0.001" value={editForm.net_wt_mt} onChange={(e) => setEditForm({ ...editForm, net_wt_mt: e.target.value })} required />
                  </div>
                  <div className="form-group full">
                    <label>Rate (₹ / MT)</label>
                    <input type="number" step="1" min="1" value={editForm.rate_per_mt} onChange={(e) => setEditForm({ ...editForm, rate_per_mt: e.target.value })} required />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setEditingTrip(null)}>Cancel</button>
                <button type="submit" className="min-btn-amber" disabled={savingEdit}>
                  {savingEdit ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Truck Modal */}
      {showTruckModal && (
        <div className="backdrop" onClick={() => setShowTruckModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add Truck</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowTruckModal(false)}><X size={15} /></button>
            </div>
            <form onSubmit={handleTruckSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-group">
                    <label>Truck Number</label>
                    <input value={truckForm.registration_number} onChange={(e) => setTruckForm({ ...truckForm, registration_number: e.target.value })} placeholder="OD-09-ZZ-5521" required />
                  </div>
                  <div className="form-group">
                    <label>Vehicle Type</label>
                    <select value={truckForm.vehicle_type} onChange={(e) => setTruckForm({ ...truckForm, vehicle_type: e.target.value })}>
                      <option>12-Wheeler Tipper</option>
                      <option>14-Wheeler Tipper</option>
                      <option>16-Wheeler Dumper</option>
                      <option>18-Wheeler Trailer</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Driver Name</label>
                    <input value={truckForm.driver_name} onChange={(e) => setTruckForm({ ...truckForm, driver_name: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Driver Phone</label>
                    <input value={truckForm.driver_phone} onChange={(e) => setTruckForm({ ...truckForm, driver_phone: e.target.value })} />
                  </div>
                  <div className="form-group full">
                    <label>Capacity (MT)</label>
                    <input type="number" step="0.5" value={truckForm.capacity_mt} onChange={(e) => setTruckForm({ ...truckForm, capacity_mt: e.target.value })} required />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowTruckModal(false)}>Cancel</button>
                <button type="submit" className="min-btn-amber">Save Truck</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Driver Login Modal */}
      {showDriverModal && (
        <div className="backdrop" onClick={() => setShowDriverModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add Driver Login</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowDriverModal(false)}><X size={15} /></button>
            </div>
            <form onSubmit={handleDriverSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-group">
                    <label>Driver Name</label>
                    <input value={driverForm.name} onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Phone</label>
                    <input value={driverForm.phone} onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Email</label>
                    <input type="email" value={driverForm.email} onChange={(e) => setDriverForm({ ...driverForm, email: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Password</label>
                    <input type="password" value={driverForm.password} onChange={(e) => setDriverForm({ ...driverForm, password: e.target.value })} required />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowDriverModal(false)}>Cancel</button>
                <button type="submit" className="min-btn-amber">Create Login</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
