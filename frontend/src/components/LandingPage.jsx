import React from 'react';
import { Truck, ClipboardList, FileCheck2, ArrowUpRight, ShieldCheck } from 'lucide-react';

export default function LandingPage({ onOpenLogin, onOpenRegister }) {
  return (
    <div className="min-lp">
      {/* Minimal Top Navbar */}
      <header className="min-nav">
        <div className="min-container min-nav-inner">
          <div className="min-brand">
            <div className="min-brand-icon">
              <Truck size={19} strokeWidth={2.2} />
            </div>
            <span className="min-brand-text">
              Mine<span>Ledger</span>
            </span>
          </div>

          <div className="min-nav-actions">
            <button className="min-btn-text" onClick={onOpenLogin}>
              Login
            </button>
            <button className="min-btn-amber" onClick={onOpenRegister}>
              Sign up
            </button>
          </div>
        </div>
      </header>

      {/* Full-Bleed Hero */}
      <section className="min-hero">
        <img src="/hero-mine.jpg" alt="Mining haul truck" className="min-hero-bg" />
        <div className="min-hero-overlay" />
        <div className="min-container min-hero-inner">
          <div className="min-hero-content">
            <div className="min-eyebrow">
              <span className="min-eyebrow-line" />
              BUILT FOR MINING TRANSPORT
            </div>
            <h1 className="min-h1">
              Smarter Challan
              <br />
              Management.
              <br />
              <span>Simpler Transportation</span>
              <br />
              <span>Tracking.</span>
            </h1>
            <p className="min-lead">
              Manage mining challans, organise transportation records and keep
              track of your business in one place.
            </p>
            <div className="min-hero-ctas">
              <button className="min-btn-amber min-btn-lg" onClick={onOpenRegister}>
                Get Started <ArrowUpRight size={17} />
              </button>
              <button className="min-btn-outline-dark min-btn-lg" onClick={onOpenLogin}>
                Login
              </button>
            </div>
          </div>

          <div className="min-hero-foot">
            <div className="min-hero-trust">
              <ShieldCheck size={16} />
              <span>One organised place for your transport operations</span>
            </div>
            <div className="min-hero-index">
              <span>01</span>
              <i />
            </div>
          </div>
        </div>
      </section>

      {/* Clean 3-Card Section */}
      <section className="min-section">
        <div className="min-container">
          <div className="min-sec-row">
            <div>
              <div className="min-sec-kicker">ONE PLATFORM. BETTER CONTROL.</div>
              <h2 className="min-h2">Keep every trip in order.</h2>
            </div>
            <p className="min-sec-desc">
              Less paperwork to chase. More clarity across your transportation business.
            </p>
          </div>

          <div className="min-grid-3">
            <div className="min-feat">
              <div className="min-feat-top">
                <div className="min-feat-icon"><ClipboardList size={20} /></div>
                <span className="min-feat-num">01</span>
              </div>
              <h3>Digital Challan Management</h3>
              <p>Organise and manage mining transportation challans digitally.</p>
            </div>

            <div className="min-feat">
              <div className="min-feat-top">
                <div className="min-feat-icon"><Truck size={20} /></div>
                <span className="min-feat-num">02</span>
              </div>
              <h3>Truck &amp; Driver Management</h3>
              <p>Manage your trucks and driver accounts from one platform.</p>
            </div>

            <div className="min-feat">
              <div className="min-feat-top">
                <div className="min-feat-icon"><FileCheck2 size={20} /></div>
                <span className="min-feat-num">03</span>
              </div>
              <h3>Transportation Records</h3>
              <p>Maintain clear records and monitor transportation activity.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Minimal Footer */}
      <footer className="min-footer">
        <div className="min-container min-footer-inner">
          <div className="min-brand">
            <div className="min-brand-icon dark">
              <Truck size={16} strokeWidth={2.2} />
            </div>
            <span className="min-brand-text white">
              Mine<span>Ledger</span>
            </span>
          </div>
          <div className="min-footer-mid">Clear records. Confident operations.</div>
          <div className="min-footer-copy">© 2026 MineLedger</div>
        </div>
      </footer>
    </div>
  );
}
