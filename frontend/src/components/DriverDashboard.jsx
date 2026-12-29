import React, { useRef, useState } from 'react';
import { Camera, UploadCloud, CheckCircle2, Clock, Eye, Trash2 } from 'lucide-react';
import { api, formatDate } from '../api';

export default function DriverDashboard({ data, currentUser, onUpload, onDeleteChallan, onOpenChallan }) {
  const [selectedTruckId, setSelectedTruckId] = useState(data.trucks[0]?.id || '');
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef();

  const pickFile = (f) => {
    setFile(f);
    if (f && f.type.startsWith('image/')) {
      const url = URL.createObjectURL(f);
      setPreview(url);
    } else {
      setPreview(null);
    }
  };

  const useSample = async (filename, label) => {
    try {
      const resp = await fetch(api.fileUrl(filename));
      if (!resp.ok) throw new Error('Sample file not available');
      const blob = await resp.blob();
      const sampleFile = new File([blob], filename, { type: blob.type || 'image/png' });
      pickFile(sampleFile);
      if (!note) setNote(label);
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (selectedTruckId) fd.append('truck_id', String(selectedTruckId));
      if (note.trim()) fd.append('note', note.trim());
      const res = await onUpload(fd);
      if (res) {
        setFile(null);
        setPreview(null);
        setNote('');
      }
    } finally {
      setUploading(false);
    }
  };

  const uploads = data.challans || [];

  return (
    <div className="clean-narrow">
      <div className="clean-card" style={{ marginBottom: 24 }}>
        <div className="clean-card-head">
          <div>
            <h2>Upload Challan Photo</h2>
            <p>Take a photo or choose a challan image — it goes straight to your Truck Owner.</p>
          </div>
        </div>

        <form className="clean-card-body" onSubmit={handleSubmit}>
          <div className="form-group" style={{ marginBottom: 16 }}>
            <label>Your Truck</label>
            <select value={selectedTruckId} onChange={(e) => setSelectedTruckId(e.target.value)}>
              {data.trucks.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.registration_number} — {tr.vehicle_type}
                </option>
              ))}
            </select>
          </div>

          <div
            className={`clean-dropzone ${drag ? 'drag' : ''}`}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              if (e.dataTransfer.files?.[0]) pickFile(e.dataTransfer.files[0]);
            }}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*,.pdf"
              capture="environment"
              hidden
              onChange={(e) => pickFile(e.target.files?.[0] || null)}
            />
            {preview ? (
              <img src={preview} alt="Preview" className="clean-preview-img" />
            ) : (
              <>
                <div className="clean-drop-icon">
                  <Camera size={24} />
                </div>
                <div className="clean-drop-title">
                  {file ? file.name : 'Tap to take a photo or choose file'}
                </div>
                <div className="clean-drop-sub">JPG, PNG, or PDF</div>
              </>
            )}
          </div>

          <div className="form-group" style={{ marginTop: 16, marginBottom: 20 }}>
            <label>Short Note (optional)</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Departure challan or stamped copy"
            />
          </div>

          <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e5e7eb' }}>
            <div className="small" style={{ fontWeight: 600, color: '#475569', marginBottom: 7 }}>
              Demo sample challans (tap to attach):
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => useSample('test_upload_valid_9005.png', 'Departure challan — Bauxite Ore')}
              >
                Sample 1: Bauxite Challan
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => useSample('sample_dual_transport_9006.png', 'Transport Challan (Stamped)')}
              >
                Sample 2: Transport Note
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => useSample('sample_dual_weighbridge_9006.png', 'Plant Weighbridge Slip')}
              >
                Sample 3: Weighbridge Slip
              </button>
            </div>
          </div>

          <button
            className="min-btn-amber"
            style={{ width: '100%', justifyContent: 'center', padding: '13px 18px', fontSize: 15, marginTop: 14 }}
            type="submit"
            disabled={!file || uploading}
          >
            <UploadCloud size={17} />
            {uploading ? 'Sending to Truck Owner…' : 'Send Challan Photo to Owner'}
          </button>
        </form>
      </div>

      <div className="clean-card">
        <div className="clean-card-head">
          <div>
            <h2>My Uploaded Challans ({uploads.length})</h2>
            <p>Track photos you have sent to {currentUser.organization}.</p>
          </div>
        </div>

        {uploads.length === 0 ? (
          <div className="clean-empty">No challan photos uploaded yet.</div>
        ) : (
          <div className="clean-upload-list">
            {uploads.map((c) => {
              const extracted =
                c.review_status !== 'DRIVER_UPLOADED' &&
                c.extraction_engine !== 'PENDING_OWNER_SCAN' &&
                c.extraction_engine !== 'Pending Owner AI Scan';
              return (
                <div key={c.id} className="clean-upload-row">
                  <img
                    src={api.fileUrl(c.file_url || c.stored_path)}
                    alt={c.file_name}
                    className="clean-thumb"
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="clean-row-title">{c.file_name}</div>
                    <div className="clean-row-sub">
                      {formatDate(c.created_at)}
                      {c.raw_text ? ` • ${c.raw_text}` : ''}
                    </div>
                  </div>
                  <span className={`clean-pill ${extracted ? 'green' : 'amber'}`}>
                    {extracted ? <><CheckCircle2 size={13} /> Processed</> : <><Clock size={13} /> Sent to Owner</>}
                  </span>
                  <button className="btn btn-outline btn-sm" onClick={() => onOpenChallan(c)}>
                    <Eye size={13} /> View
                  </button>
                  {!extracted && onDeleteChallan && (
                    <button
                      className="btn btn-outline btn-sm"
                      title="Delete accidental upload"
                      style={{ color: '#dc2626' }}
                      onClick={() => {
                        if (window.confirm('Delete this uploaded challan photo?')) {
                          onDeleteChallan(c.id);
                        }
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
