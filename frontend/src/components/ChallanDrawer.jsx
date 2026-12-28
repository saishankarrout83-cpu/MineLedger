import React from 'react';
import { X } from 'lucide-react';
import { api, formatDate } from '../api';

export default function ChallanDrawer({ challan, onClose }) {
  if (!challan) return null;

  const fields = [
    { label: 'Date of Delivery', value: challan.extracted_date || '—', mono: true },
    { label: 'Trip / Challan Number', value: challan.extracted_challan_no || challan.trip_code || '—', mono: true },
    { label: 'Pass No.', value: challan.pass_no || '—', mono: true },
    { label: 'Truck Number', value: challan.extracted_truck_no || '—', mono: true },
    { label: 'Destination (To)', value: challan.extracted_destination || '—' },
    { label: 'Material', value: challan.extracted_material || '—' },
    {
      label: 'Gross Weight (MT)',
      value: challan.gross_wt_mt !== null && challan.gross_wt_mt !== undefined ? `${Number(challan.gross_wt_mt).toFixed(3)} MT` : '—',
      mono: true,
    },
    {
      label: 'Net Weight (MT)',
      value: challan.net_wt_mt !== null && challan.net_wt_mt !== undefined ? `${Number(challan.net_wt_mt).toFixed(3)} MT` : (challan.extracted_qty_mt ? `${Number(challan.extracted_qty_mt).toFixed(3)} MT` : '—'),
      mono: true,
    },
  ];

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <div className="small muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6 }}>
              Extracted Challan Details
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
          <div style={{ marginBottom: 16 }}>
            <img
              src={api.fileUrl(challan.file_url || challan.stored_path)}
              alt={challan.file_name}
              className="challan-img"
            />
            <div className="muted small" style={{ marginTop: 6 }}>
              Uploaded by <strong>{challan.uploaded_by_name}</strong> on {formatDate(challan.created_at)}
            </div>
          </div>

          <div className="card" style={{ marginBottom: 0 }}>
            <div className="card-header">
              <span className="card-title">Saved to Digital Register</span>
              <span className="small muted">{challan.trip_code}</span>
            </div>
            <div className="table-wrap">
              <table>
                <tbody>
                  {fields.map((f) => (
                    <tr key={f.label}>
                      <td style={{ fontWeight: 600, width: '42%', color: '#475569' }}>{f.label}</td>
                      <td className={f.mono ? 'mono' : ''} style={{ fontWeight: 600 }}>{f.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
