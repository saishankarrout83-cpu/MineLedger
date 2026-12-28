-- =========================================================================
-- MineLedger — Supabase (PostgreSQL) Schema
-- Mining Dispatch, Challan Verification & Simulated Payment Platform
-- Run this script in Supabase SQL Editor.
-- =========================================================================

create extension if not exists "pgcrypto";

-- 1. Users / Stakeholders
create table if not exists public.users (
  id bigserial primary key,
  name text not null,
  email text not null unique,
  role text not null check (role in ('mining_company', 'truck_owner', 'truck_driver', 'plant')),
  organization text not null,
  phone text,
  password_hash text,
  created_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id bigserial primary key,
  token text not null unique,
  user_id bigint not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 2. Trucks Fleet Registry
create table if not exists public.trucks (
  id bigserial primary key,
  registration_number text not null unique,
  owner_id bigint not null references public.users(id) on delete cascade,
  driver_name text not null,
  driver_phone text,
  vehicle_type text not null default '12-Wheeler Tipper',
  capacity_mt numeric(10, 2) not null default 25.00,
  permit_number text,
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE', 'ON_TRIP', 'MAINTENANCE')),
  created_at timestamptz not null default now()
);

-- 3. Authorized e-Challan QR Registry (simulates state portal integration, e.g. i3MS)
create table if not exists public.qr_registry (
  id bigserial primary key,
  qr_token text not null unique,
  challan_number text not null,
  truck_number text not null,
  material text not null,
  authorized_qty_mt numeric(10, 2) not null,
  origin_mine text not null,
  destination_plant text not null,
  issued_date text not null,
  authority text not null default 'State Mining Directorate (i3MS Auth)',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Trips / Transport Assignments
create table if not exists public.trips (
  id bigserial primary key,
  trip_code text not null unique,
  mining_company_id bigint not null references public.users(id),
  plant_id bigint not null references public.users(id),
  truck_id bigint not null references public.trucks(id),
  driver_name text not null,
  material text not null,
  origin_mine text not null,
  destination_plant text not null,
  expected_challan_no text,
  dispatched_qty_mt numeric(10, 2) not null,
  received_qty_mt numeric(10, 2),
  rate_per_mt numeric(10, 2) not null default 420.00,
  status text not null default 'ASSIGNED'
    check (status in ('ASSIGNED', 'IN_TRANSIT', 'ARRIVED_PLANT', 'UNLOADED', 'DISCREPANCY', 'VERIFIED', 'PAID')),
  dispatch_date text not null,
  arrived_at timestamptz,
  unloaded_at timestamptz,
  verified_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

-- 5. Uploaded Challans + Gemini Vision AI Verification Results
create table if not exists public.challans (
  id bigserial primary key,
  trip_id bigint not null references public.trips(id) on delete cascade,
  stage text not null check (stage in ('DEPARTURE', 'RECEIVED_STAMPED', 'PLANT_DELIVERY')),
  uploaded_by_id bigint not null references public.users(id),
  file_name text not null,
  stored_path text not null,
  file_sha256 text not null,
  raw_text text,

  -- Extracted Fields
  extracted_challan_no text,
  extracted_truck_no text,
  extracted_qty_mt numeric(10, 2),
  extracted_date text,
  extracted_destination text,
  extracted_material text,
  extracted_qr_token text,
  has_received_stamp boolean not null default false,

  -- Dual-challan structured fields (Transport Challan + Plant Weighbridge Slip)
  doc_type text not null default 'TRANSPORT_CHALLAN'
    check (doc_type in ('TRANSPORT_CHALLAN', 'WEIGHBRIDGE_SLIP')),
  pass_no text,
  permit_no text,
  eway_bill text,
  transporter_name text,
  grade text,
  gross_wt_mt numeric(10, 3),
  tare_wt_mt numeric(10, 3),
  net_wt_mt numeric(10, 3),
  gate_entry_no text,
  po_no text,
  hsn_code text,
  wb_no text,
  extra_fields_json text not null default '{}',

  -- AI Verification Results
  qr_status text not null default 'NOT_PRESENT'
    check (qr_status in ('VERIFIED', 'INVALID_TOKEN', 'NOT_FOUND', 'NOT_PRESENT')),
  duplicate_detected boolean not null default false,
  duplicate_of_id bigint references public.challans(id) on delete set null,
  assignment_match_score integer not null default 100,
  ocr_confidence numeric(4, 2) not null default 0.94,
  risk_score integer not null default 0,
  ai_verdict text not null default 'AUTO_CLEAR'
    check (ai_verdict in ('AUTO_CLEAR', 'REVIEW_NEEDED', 'FLAGGED')),
  anomalies_json text not null default '[]',
  comparison_json text not null default '{}',
  extraction_engine text not null default 'Gemini Vision API',
  review_status text not null default 'PENDING'
    check (review_status in ('PENDING', 'DRIVER_UPLOADED', 'OWNER_CONFIRMED', 'EXTRACTED', 'APPROVED', 'REJECTED')),
  created_at timestamptz not null default now()
);

-- 6. Payments (Simulated NEFT/IMPS Settlement Workflow)
create table if not exists public.payments (
  id bigserial primary key,
  trip_id bigint not null unique references public.trips(id) on delete cascade,
  owner_id bigint not null references public.users(id),
  payable_qty_mt numeric(10, 2) not null,
  rate_per_mt numeric(10, 2) not null,
  gross_amount numeric(12, 2) not null,
  deductions numeric(12, 2) not null default 0.00,
  net_amount numeric(12, 2) not null,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'APPROVED', 'PROCESSING', 'PAID')),
  payment_mode text not null default 'SIMULATED_IMPS',
  reference_no text,
  bank_account_masked text default 'XXXX-XXXX-4821',
  notes text,
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- 7. Discrepancies
create table if not exists public.discrepancies (
  id bigserial primary key,
  trip_id bigint not null references public.trips(id) on delete cascade,
  reported_by_id bigint not null references public.users(id),
  category text not null,
  severity text not null default 'MEDIUM' check (severity in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  description text not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'RESOLVED')),
  resolution_notes text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- 8. Audit Activity Log
create table if not exists public.activity_logs (
  id bigserial primary key,
  actor_name text not null,
  actor_role text not null,
  action text not null,
  summary text not null,
  trip_id bigint references public.trips(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Helpful Indexes
create index if not exists idx_trips_status on public.trips(status);
create index if not exists idx_trips_truck_id on public.trips(truck_id);
create index if not exists idx_challans_trip_id on public.challans(trip_id);
create index if not exists idx_challans_no on public.challans(extracted_challan_no);
create index if not exists idx_challans_sha256 on public.challans(file_sha256);
create index if not exists idx_challans_qr on public.challans(extracted_qr_token);
create index if not exists idx_payments_status on public.payments(status);
create index if not exists idx_discrepancies_status on public.discrepancies(status);

-- 9. Submitted Register Batches (Truck Owner -> Depositor)
create table if not exists public.register_batches (
  id bigserial primary key,
  batch_code text not null unique,
  owner_id bigint not null references public.users(id),
  depositor_id bigint not null references public.users(id),
  trip_ids_json text not null default '[]',
  trip_count integer not null default 0,
  total_gross_mt numeric(12, 3) not null default 0.000,
  total_amount numeric(14, 2) not null default 0.00,
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'REVIEWED', 'PAID')),
  notes text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
