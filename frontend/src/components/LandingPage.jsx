import React from 'react';
import {
  Building2,
  Truck,
  Sparkles,
  ShieldCheck,
  QrCode,
  CopyCheck,
  Scale,
  BookOpenCheck,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  Landmark,
  AlertTriangle,
} from 'lucide-react';

export default function LandingPage({ onOpenLogin, onOpenRegister }) {
  return (
    <div className="landing">
      {/* Navbar */}
      <header className="lp-nav">
        <div className="lp-container lp-nav-inner">
          <div className="lp-brand">
            <div className="brand-mark">ML</div>
            <div>
              <div className="lp-brand-name">MineLedger</div>
              <div className="lp-brand-sub">Smart Challan Verification</div>
            </div>
          </div>

          <nav className="lp-links">
            <a href="#how-it-works">How It Works</a>
            <a href="#ai-verification">Dual-Challan AI</a>
            <a href="#roles">Role Portals</a>
            <a href="#register">Digital Register</a>
          </nav>

          <div className="lp-nav-actions">
            <button className="btn btn-outline" onClick={onOpenLogin}>
              Sign In
            </button>
            <button className="btn btn-accent" onClick={onOpenRegister}>
              Get Started <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="lp-hero">
        <div className="lp-container lp-hero-grid">
          <div>
            <div className="lp-eyebrow">
              <Sparkles size={13} /> AI-Powered Mining Dispatch & Challan Platform
            </div>
            <h1 className="lp-h1">
              Replace Manual Challan Registers with <span>Verified Digital Trips.</span>
            </h1>
            <p className="lp-lead">
              Built for mining <strong>Depositors (Transport Sector)</strong> and <strong>Truck Owners</strong>.
              No separate plant login needed — truck drivers bring back both the stamped{' '}
              <strong>Transport Challan</strong> and the <strong>Destination Weighbridge Slip</strong>,
              and MineLedger reads, verifies, logs, and tracks salary payments automatically.
            </p>

            <div className="lp-hero-ctas">
              <button className="btn btn-accent lp-btn-lg" onClick={onOpenLogin}>
                Sign In to Your Portal <ArrowRight size={16} />
              </button>
              <a className="btn lp-btn-ghost lp-btn-lg" href="#how-it-works">
                See How It Works
              </a>
            </div>

            <div className="lp-trust-row">
              <span><CheckCircle2 size={14} /> Dual-Challan Verification</span>
              <span><CheckCircle2 size={14} /> Strict Role Isolation</span>
              <span><CheckCircle2 size={14} /> CSV & Excel Exports</span>
            </div>
          </div>

          {/* Live-style product preview card */}
          <div className="lp-preview">
            <div className="lp-preview-top">
              <div>
                <div className="lp-pv-kicker">LIVE RECONCILIATION PREVIEW</div>
                <div className="lp-pv-title">TRP-1006 • OD-09-AB-4421</div>
              </div>
              <span className="badge green">Reconciled</span>
            </div>

            <div className="lp-pv-pair">
              <div className="lp-pv-doc">
                <div className="lp-pv-doc-label">1. Transport Challan</div>
                <div className="mono lp-pv-val">31.990 MT</div>
                <div className="small muted">Pass: L122603998/53</div>
                <div className="lp-pv-chips">
                  <span className="badge green">QR Verified</span>
                  <span className="badge blue">Stamped</span>
                </div>
              </div>
              <div className="lp-pv-vs">
                <Scale size={18} />
                <span>+0.72%</span>
              </div>
              <div className="lp-pv-doc">
                <div className="lp-pv-doc-label">2. Weighbridge Slip</div>
                <div className="mono lp-pv-val">32.220 MT</div>
                <div className="small muted">Gate Entry: 41119006</div>
                <div className="lp-pv-chips">
                  <span className="badge green">Weighed OK</span>
                  <span className="badge gray">WB #02</span>
                </div>
              </div>
            </div>

            <div className="lp-pv-checks">
              <div><span>Pass No / Ch.No Match</span><strong className="lp-ok">Matched ✓</strong></div>
              <div><span>Vehicle Plate Check</span><strong className="lp-ok">Matched ✓</strong></div>
              <div><span>Net Weight Diff</span><strong className="mono">+230 kg (+0.230 MT)</strong></div>
              <div><span>Duplicate Detection</span><strong className="lp-ok">Unique ✓</strong></div>
            </div>

            <div className="lp-pv-footer">
              <FileCheck2 size={15} />
              <span>Both challans verified before approval & payout decision</span>
            </div>
          </div>
        </div>
      </section>

      {/* Stats Strip */}
      <section className="lp-stats">
        <div className="lp-container lp-stats-grid">
          <div className="lp-stat">
            <div className="lp-stat-num">2 Slips</div>
            <div className="lp-stat-lbl">Transport Challan + Plant Weighbridge</div>
          </div>
          <div className="lp-stat">
            <div className="lp-stat-num">2 Portals</div>
            <div className="lp-stat-lbl">Dedicated Depositor & Truck Owner Dashboards</div>
          </div>
          <div className="lp-stat">
            <div className="lp-stat-num">100%</div>
            <div className="lp-stat-lbl">Digital Audit Trail & SHA-256 Duplicate Check</div>
          </div>
          <div className="lp-stat">
            <div className="lp-stat-num">1 Click</div>
            <div className="lp-stat-lbl">Export CSV / Excel Register for Depositors</div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="lp-section">
        <div className="lp-container">
          <div className="lp-sec-head">
            <span className="lp-sec-tag">WORKFLOW</span>
            <h2>From Mine Gate to Payment — Zero Paperwork</h2>
            <p>Every step mirrors how real Indian mining transport operates, automated end-to-end.</p>
          </div>

          <div className="lp-steps">
            <div className="lp-step">
              <div className="lp-step-num">01</div>
              <h3>Order Passed & Challans Uploaded</h3>
              <p>
                The Depositor assigns a delivery order to a Truck Owner. After drivers return with the stamped
                <strong> Transport Challan</strong> and <strong>Destination Weighbridge Slip</strong>, the owner uploads both online.
              </p>
            </div>
            <div className="lp-step">
              <div className="lp-step-num">02</div>
              <h3>AI Verifies & Logs Automatically</h3>
              <p>
                AI/OCR extracts date, truck number, loading location, destination, pass no., and weights —
                checks duplicates & errors, lets the owner confirm, and logs the trip straight into the Digital Register.
              </p>
            </div>
            <div className="lp-step">
              <div className="lp-step-num">03</div>
              <h3>Depositor Verifies & Releases Pay</h3>
              <p>
                Once both challans pass verification, the Depositor approves the trip online and settles payment —
                helping truck owners and drivers get paid faster with full transparency.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* AI Verification Features */}
      <section id="ai-verification" className="lp-section lp-section-alt">
        <div className="lp-container">
          <div className="lp-sec-head">
            <span className="lp-sec-tag">AI INTELLIGENCE</span>
            <h2>Dual-Challan Verification That Protects Every Trip</h2>
            <p>Automated decisions require both documents — stopping duplicate claims and weight errors early.</p>
          </div>

          <div className="lp-features-grid">
            <div className="lp-feat-card">
              <div className="lp-feat-icon"><Sparkles size={20} /></div>
              <h3>Gemini Vision OCR</h3>
              <p>Reads Challan No, Pass No, Permit No, Truck No, Gross/Tare/Net weights, Gate Entry, PO No, and HSN Code.</p>
            </div>
            <div className="lp-feat-card">
              <div className="lp-feat-icon"><Scale size={20} /></div>
              <h3>Cross-Document Reconciliation</h3>
              <p>Matches Pass No ↔ Ch.No, converts KG to MT automatically, and computes exact weight differences between slips.</p>
            </div>
            <div className="lp-feat-card">
              <div className="lp-feat-icon"><QrCode size={20} /></div>
              <h3>Authorized QR Verification</h3>
              <p>Checks scanned QR tokens against the authorized state mining registry where integration is available.</p>
            </div>
            <div className="lp-feat-card">
              <div className="lp-feat-icon"><CopyCheck size={20} /></div>
              <h3>Duplicate Blocking</h3>
              <p>Detects already-submitted challans by challan number, QR token, and exact SHA-256 document file hash.</p>
            </div>
            <div className="lp-feat-card">
              <div className="lp-feat-icon"><AlertTriangle size={20} /></div>
              <h3>Anomaly & Risk Scoring</h3>
              <p>Flags overweight loads, mismatched truck numbers, missing receiving stamps, and unusual quantity variances.</p>
            </div>
            <div className="lp-feat-card">
              <div className="lp-feat-icon"><Landmark size={20} /></div>
              <h3>Simulated Payout Decisions</h3>
              <p>Blocks payout on hold/mismatch trips and walks verified deliveries through approval, UTR generation, and receipt.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Role Portals */}
      <section id="roles" className="lp-section">
        <div className="lp-container">
          <div className="lp-sec-head">
            <span className="lp-sec-tag">ROLE-BASED ACCESS</span>
            <h2>Two Focused Portals — Zero Extra Clutter</h2>
            <p>Each user signs in and sees only the trips, challans, and payment records belonging to their role.</p>
          </div>

          <div className="lp-roles-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', maxWidth: 880, margin: '0 auto' }}>
            <div className="lp-role-card">
              <div className="lp-role-icon navy"><Building2 size={22} /></div>
              <h3>Depositor (Transport Sector)</h3>
              <ul>
                <li>Receive mine orders & assign trucks to owners</li>
                <li>Monitor trips & review both uploaded challans</li>
                <li>Audit flagged slips in the AI Challan Lab</li>
                <li>Approve verified deliveries & settle owner payments</li>
              </ul>
              <div className="small muted mono" style={{ background: '#f8fafc', padding: '7px 10px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                Demo: dispatch@kalingamines.in / mine123
              </div>
              <button className="btn btn-primary" onClick={onOpenLogin}>
                Depositor Portal Sign In <ArrowRight size={14} />
              </button>
            </div>

            <div className="lp-role-card featured">
              <div className="lp-role-icon amber"><Truck size={22} /></div>
              <h3>Truck Owner</h3>
              <ul>
                <li>Register multiple trucks & their drivers</li>
                <li>Upload both driver challans & confirm AI details</li>
                <li>Track trips, submitted challans, earnings & pending pay</li>
                <li>Export Truck-Wise, Monthly & Full Digital Registers</li>
              </ul>
              <div className="small muted mono" style={{ background: '#fffbeb', padding: '7px 10px', borderRadius: 8, border: '1px solid #fde68a' }}>
                Demo: vikram@mohantyfleet.in / owner123
              </div>
              <button className="btn btn-accent" onClick={onOpenLogin}>
                Owner Portal Sign In <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Digital Register Banner */}
      <section id="register" className="lp-section lp-section-alt">
        <div className="lp-container lp-cta-box">
          <div>
            <div className="lp-sec-tag" style={{ marginBottom: 8 }}>ONLINE DIGITAL REGISTER</div>
            <h2 style={{ margin: '0 0 10px', fontSize: 28 }}>Submit Verified Registers in One Click</h2>
            <p style={{ margin: 0, color: '#cbd5e1', maxWidth: 560, lineHeight: 1.6 }}>
              No more late-night manual entry in paper logbooks. Export clean <strong>CSV</strong> or{' '}
              <strong>Excel (.xlsx)</strong> registers containing both challan numbers, net weights,
              reconciliation status, and payment UTR references.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-accent lp-btn-lg" onClick={onOpenRegister}>
              <BookOpenCheck size={17} /> Create Free Account
            </button>
            <button className="btn lp-btn-ghost lp-btn-lg" onClick={onOpenLogin}>
              Sign In
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <div className="lp-brand">
            <div className="brand-mark" style={{ width: 32, height: 32, fontSize: 13 }}>ML</div>
            <span style={{ fontWeight: 700, color: '#0f172a' }}>MineLedger</span>
          </div>
          <div className="small muted">
            Built with React.js • Python FastAPI • Supabase • Gemini Vision API • Simulated Payments
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <ShieldCheck size={15} color="#059669" />
            <span className="small muted">Role-Isolated Architecture</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
