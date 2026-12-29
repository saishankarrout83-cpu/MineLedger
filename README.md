# MineLedger — Smart Mining Challan & Billing Register Platform

**MineLedger** eliminates manual paper registers for mining truck owners and drivers. Instead of drivers handing over physical challans for owners to copy by hand into paper logbooks, drivers simply upload challan photos from their phone—and owners extract the details with **Gemini Vision AI**, manage their online **Transport Contractor Bill Register**, track **Paid / Pending** status on every trip, and **Print** a clean hardcopy statement to submit to the Depositor for payment.

---

## Live Deployment

- **Frontend:** Vercel (`frontend/`)
- **Backend API:** https://mineledger.onrender.com (Render)
- **Database:** Supabase PostgreSQL

---

## How It Works

1. **Truck Driver Uploads Photo** — Driver signs in to a simple mobile-friendly portal and uploads a photo of the challan (no billing or register clutter).
2. **Truck Owner Runs AI Extraction** — Incoming driver photos appear under **Photos from Drivers**. Clicking **Scan with AI** uses **Gemini Vision (`gemini-2.0-flash`)** to extract:
   - `Date of Delivery`
   - `Book / Pass No.` & `Truck Number`
   - `From (Origin)` & `To (Destination)`
   - `Gross Weight` & `Net Weight` (auto-converting KG → MT)
3. **Online Contractor Bill Register** — Extracted entries populate the exact real-world bill format:
   - `Date | Book / Pass No. | From | To | Trips | Tonnes | Kg | Rate / Tonne | Rs. | P. | Payment`
   - Unscanned `"Pending AI Scan"` placeholders are strictly excluded from the register, totals, and exports.
   - Owners can **Edit** any extracted field, **Delete** accidental/duplicate uploads, and click **`Paid` / `Pending`** to toggle payment status on every trip.
4. **Print Hardcopy / Export** — At the end of the week/month, fill the optional **Bill header details** (`To`, `Bank A/c No.`, `IFSC`, `PAN`, `Week Ending`) and click **Print** for a clean A4 hardcopy with `TOTAL`, `Rupees (in words)`, `Encl. (s)`, `E. & O. E.`, and **signature lines**—or export **CSV / Excel (`.xlsx`)**.

---

## Technology Stack

- **Frontend:** React.js (Vite) + custom CSS + Lucide Icons (hosted on **Vercel**)
- **Backend:** Python FastAPI + Uvicorn + Pydantic + Pillow + OpenPyXL (hosted on **Render**)
- **Database:** Supabase PostgreSQL via REST API (with automatic local SQLite fallback for offline demos)
- **AI / OCR:** Gemini Vision API (`gemini-2.0-flash`) with offline metadata parser fallback
- **Security:** Salted PBKDF2 password hashing, server-side Bearer session tokens, strict role & fleet isolation, Supabase Row Level Security (RLS)

---

## Project Structure

```
mineledger/
├── backend/
│   ├── main.py                # FastAPI REST API server
│   ├── auth.py                # Password hashing, sessions & role guards
│   ├── database.py            # Supabase REST repository + SQLite fallback
│   ├── supabase_schema.sql    # PostgreSQL schema for Supabase
│   ├── ai_verifier.py         # Gemini Vision OCR extraction engine
│   ├── seed.py                # Demo accounts & synthetic sample challan generator
│   ├── config.py              # Environment config loader
│   ├── requirements.txt       # Python dependencies
│   └── .env.example           # Env variables template
├── frontend/
│   ├── public/hero-mine.jpg   # Minimal landing page hero image
│   ├── vercel.json            # SPA rewrite config for Vercel
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── api.js
│       ├── main.jsx
│       ├── styles.css
│       └── components/
│           ├── LandingPage.jsx
│           ├── LoginPage.jsx
│           ├── DriverDashboard.jsx
│           ├── OwnerDashboard.jsx
│           └── ChallanDrawer.jsx
├── docs/
│   └── mineledger_workflow_diagram.jpg
├── render.yaml                # Render backend deployment blueprint
└── start-mineledger.bat       # 1-click Windows local launcher
```

---

## Running Locally

### Option 1: 1-Click Launcher (Windows)
After installing dependencies once, double-click **`start-mineledger.bat`**.

### Option 2: Manual Commands

**Backend:**
```bat
cd /d d:\Projects\mineledger\backend
copy .env.example .env
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

**Frontend:**
```bat
cd /d d:\Projects\mineledger\frontend
npm install
npm run dev
```
Open **`http://localhost:5173`**.

*(Leave `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` blank in `.env` to use automatic local SQLite fallback; add `GEMINI_API_KEY` for live OCR reading of real camera photos.)*
