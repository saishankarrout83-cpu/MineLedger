# MineLedger — Mining Challan Verification & Dispatch Platform

**MineLedger** eliminates manual paper registers for mining truck drivers, truck owners, mining companies (depositors), and plant/receiving teams. It digitizes departure challans, stamped received challans, weighbridge verification, AI-powered document auditing, and simulated payouts.

## Technology Stack

- **Frontend:** React.js (Vite + JSX + Lucide Icons)
- **Backend:** Python FastAPI (`backend/main.py`)
- **Database:** Supabase PostgreSQL (`backend/supabase_schema.sql`) with automatic local SQLite fallback when `.env` keys are blank
- **AI / OCR:** Gemini Vision API (`GEMINI_API_KEY`) with built-in OCR parser fallback for offline demos
- **Payment Demonstration:** Simulated IMPS / NEFT / RTGS workflow (Approve → Simulate Payout → Generate Mock UTR Receipt)

## Key Features

1. **Mining Company Dashboard**
   - Assign trucks & create dispatch trips
   - Monitor live trips with filters (`ASSIGNED`, `ARRIVED_PLANT`, `UNLOADED`, `DISCREPANCY`, `VERIFIED`, `PAID`, `FLAGGED`)
   - Inspect AI-verified challans side-by-side against assignments
   - Approve verified deliveries (auto-creates payment records)
   - Resolve discrepancies & execute simulated payouts

2. **Truck Owner Dashboard**
   - Register fleet trucks & drivers
   - Drag-and-drop challan uploads (`DEPARTURE`, `RECEIVED_STAMPED`, `PLANT_DELIVERY`)
   - Automatic AI OCR + duplicate + QR + anomaly verification report
   - Optional anomaly-test overrides (simulate duplicates, truck plate mismatch, overweight qty, fake QR)
   - Track completed trips, paid earnings & pending payments

3. **Plant / Receiving Dashboard**
   - Incoming trucks queue & gate-in arrival confirmation
   - Weighbridge received quantity verification & unloading confirmation
   - Automatic discrepancy flagging when variance exceeds ±5%
   - Manual discrepancy reporting (shortage, overage, truck mismatch, moisture/quality, missing stamp)

4. **AI Challan Verification Lab**
   - Extracts `challan_number`, `truck_number`, `quantity_mt`, `date`, `destination`, `qr_token`, and receiving stamp status
   - Compares extracted fields against original transport assignment
   - Checks QR token against the authorized `qr_registry` table (state portal integration mock)
   - Detects duplicate submissions via challan number, QR token, **and** file SHA-256 hash
   - Flags unusual quantities, overweight loads, mismatched truck numbers, missing stamps, and inconsistent dates

5. **Digital Register & Export**
   - Online replacement for manual registers
   - One-click **CSV**, **Excel (`.xlsx`)**, and **Print** export ready to submit to depositors

---

## Project Structure

```
mineledger/
├── backend/
│   ├── main.py                # FastAPI REST API server
│   ├── database.py            # Supabase REST repository + SQLite fallback
│   ├── supabase_schema.sql    # PostgreSQL schema for Supabase SQL Editor
│   ├── ai_verifier.py         # Gemini Vision API OCR + verification & risk engine
│   ├── seed.py                # Seed data + realistic sample challan PNG generator
│   ├── config.py              # Environment configuration loader
│   ├── requirements.txt       # Python dependencies
│   └── .env.example           # Supabase & Gemini API keys template
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── App.jsx
        ├── api.js
        ├── main.jsx
        ├── styles.css
        └── components/
            ├── Badges.jsx
            ├── ChallanDrawer.jsx
            ├── PaymentFlowModal.jsx
            ├── MiningDashboard.jsx
            ├── TruckOwnerDashboard.jsx
            ├── PlantDashboard.jsx
            ├── AiChallanLab.jsx
            └── DigitalRegister.jsx
```

---

## Setup & Running Locally

### 1. Configure Supabase (Optional — falls back to local SQLite automatically)
1. Create a Supabase project at https://supabase.com.
2. Open **SQL Editor** and run [`backend/supabase_schema.sql`](backend/supabase_schema.sql).
3. Copy `backend/.env.example` to `backend/.env` and set:
   ```env
   SUPABASE_URL=https://your-project-ref.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   ```

### 2. Configure Gemini Vision API (Optional — falls back to built-in OCR demo parser)
In `backend/.env`, set:
```env
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-2.0-flash
```

### 3. Start the FastAPI Backend
```powershell
cd d:\Projects\mineledger\backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
API docs will be live at `http://127.0.0.1:8000/docs`.

### 4. Start the React.js Frontend
*(Requires Node.js LTS — install from https://nodejs.org if not already installed.)*
```powershell
cd d:\Projects\mineledger\frontend
npm install
npm run dev
```
Open `http://localhost:5173`.
