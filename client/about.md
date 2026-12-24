# Precast Flow Forge — Comprehensive Project Documentation & Workflow Guide Testing

> **VME Precast — Moulding the Future**  
> *End-to-End Enterprise Resource Planning (ERP) & Manufacturing Execution System (MES) for Precast Concrete Construction & Engineering.*

---

## 📋 Executive Overview

**Precast Flow Forge** is an industrial-grade, full-stack ERP and MES platform engineered specifically for **Precast Concrete Manufacturing Facilities and Construction Engineering Projects**. Unlike generic ERP systems, Precast Flow Forge treats precast structural components (Beams, Columns, Slabs, Walls, Staircases, Pods, Hollow Core Slabs) as unique tracked assets throughout their complete lifecycle—from initial Building Information Modeling (BIM/Revit) design down to mold casting, quality assurance, yard stacking, site logistics, erection, commercial billing, financial accounting, and workforce payroll.

### Core Value Proposition
- **3D BIM Integration**: Native conversion and interactive web-based 3D visualization of IFC/Revit models using Xeokit.
- **Traceability**: Single-source-of-truth element tracking (Design → Mold → Yard → Vehicle → Site Erection).
- **Cost & Estimate vs. Actual Control**: Real-time material, labor, and overhead cost tracking matched against baseline engineering estimates.
- **Unified Site & Factory Ecosystem**: Bridges the communication gap between off-site precast casting factories and on-site civil construction teams.
- **Role-Based Access Control (RBAC)**: Tailored workflows across 12 distinct user personas (Admins, Design, Planning, Production, QC, Store, Billing, Management, Accounts, HR Admin, Site Engineers, and Employees).

---

## 🔄 End-to-End Operational Workflow

The precast manufacturing and erection workflow in Precast Flow Forge follows an integrated 11-step lifecycle. Every module connects to this core pipeline:

```
 ┌────────────────┐       ┌─────────────────┐       ┌──────────────────┐
 │ 1. Design &    │ ────> │ 2. Planning &   │ ────> │ 3. Procurement   │
 │    BIM Import  │       │    Cost Master  │       │    & MRP         │
 └────────────────┘       └─────────────────┘       └──────────────────┘
         │                                                   │
         ▼                                                   ▼
 ┌────────────────┐       ┌─────────────────┐       ┌──────────────────┐
 │ 6. Yard &      │ <──── │ 5. Quality      │ <──── │ 4. Factory       │
 │    Stacking    │       │    Control (QC) │       │    Production    │
 └────────────────┘       └─────────────────┘       └──────────────────┘
         │
         ▼
 ┌────────────────┐       ┌─────────────────┐       ┌──────────────────┐
 │ 7. Dispatch &  │ ────> │ 8. Site Daily   │ ────> │ 9. Commercial &  │
 │    Logistics   │       │    Erection     │       │    RA Billing    │
 └────────────────┘       └─────────────────┘       └──────────────────┘
                                                             │
                                                             ▼
                                                    ┌──────────────────┐
                                                    │ 10. Financial GL │
                                                    │     & HR Payroll │
                                                    └──────────────────┘
```

---

### Step-by-Step Workflow Walkthrough

#### Step 1: Design & BIM Integration
1. **Model Ingestion**: Structural engineers upload Building Information Modeling (`.ifc` / Revit) files into **Revit Import** (`/revit-import`).
2. **3D Conversion**: The backend conversion microservice (`server/convert.ts`) processes the `.ifc` file via `xeokit-convert`, converting complex 3D geometry into web-optimized binary `.xkt` files with progress tracking.
3. **Element Extraction & BOQ**: Individual precast elements (element marks, dimensions, volumes, steel rebar weights, concrete grades) are extracted into the **Bill of Quantities (BOQ)** (`/boq`) and registered in **Project Elements** (`/project-elements`).
4. **BBS & Steel Density Analysis**: Rebar schedules are processed in **Bar Bending Schedule (BBS)** (`/bbs`), and structural weight optimization is validated in **Steel Density** (`/steel-density`).

#### Step 2: Planning & Cost Estimation
1. **Project Master Setup**: Planning teams create projects in **Project Master** (`/project-master` & `/planning-project-master`), establishing target delivery timelines, contract values, and client milestones.
2. **Cost Centre Master & Budgeting**: Projects are linked to specific financial cost centres in **Cost Centre Master** (`/cost-centre-master`). Standard rate master items (concrete per m³, rebar per MT, shuttering per m²) are assigned in **Rate Masters** (`/masters/rates`).
3. **Costing & P&L Projection**: Expected material, labor, overhead, and equipment costs are modeled in **Costing** (`/costing`) to produce initial **Profit & Loss** (`/profit-loss`) projections.

#### Step 3: Material Requirements Planning (MRP) & Procurement
1. **Material Explosion**: **MRP** (`/mrp`) cross-references the project element specifications against current inventory levels in **Inventory** (`/inventory`).
2. **Stock Forecasting**: Rebar, cement, aggregates, admixtures, lifters, and embedding hardware requirements are projected in **Stock Forecast** (`/stock-forecast`).
3. **Work/Purchase Orders**: Purchase Orders for raw materials and Service Orders for specialized subcontractors are created in **Purchase/Service Orders** (`/work-orders`).

#### Step 4: Factory Production & Daily Casting Execution
1. **Production Scheduling & Orders**: Planning engineers schedule casting sequences in **Production Planning** (`/planning`) and issue formal **Production Orders** (`/production-orders`).
2. **Daily Factory Log**: Production teams record daily activity in **Factory Daily Entries** (`/factory-daily/entries`), capturing shuttering set up, rebar cage placement, embedment installation, concrete pouring, and demoulding.
3. **Real-time Tracking**: Element status progresses through stages (`Scheduled` → `Rebar Ready` → `Poured` → `Cured` → `Demoulded`) in **Production Tracking** (`/production-tracking`) and **Status Tracker** (`/status-tracker`).

#### Step 5: Quality Control (QC) & Testing
1. **Inspection Logs**: QC Inspectors conduct physical inspections log results in **Quality Control** (`/qc`).
2. **Cube Test Results**: Compressive strength testing (7-day, 28-day concrete cube breaks) is recorded.
3. **Approval/Rejection**: Elements passing QC receive a quality certificate clearance stamp, permitting transfer to the stacking yard; rejected elements are flagged for repair or replacement.

#### Step 6: Yard Stacking & Inventory Management
1. **Yard Assignment**: Demoulded and approved elements are assigned to specific storage racks, bays, or stacks in **Yard Management** (`/yard`).
2. **Inventory Sync**: Stock updates automatically reflect ready-for-dispatch finished goods inventory in **Inventory** (`/inventory`).

#### Step 7: Dispatch & Logistics
1. **Dispatch Planning**: Logistics managers create dispatch plans in **Dispatch** (`/dispatch`) based on site erection demand.
2. **Delivery Challan & Gate Pass**: Vehicles (trailers, flatbeds) are assigned, maximum payload weight constraints are verified, and official Delivery Challans / Gate Passes are generated in **Dispatch Create** (`/dispatch/create`).
3. **In-Transit Tracking**: Dispatched elements are marked as `In-Transit`.

#### Step 8: Site Daily Operations & Erection
1. **Site Daily Logging**: Site engineers utilize **Site Daily Entries** (`/site-daily/entries`) to log element reception, trailer unloading, crane allocation, site weather, manpower logs, and concrete pouring for in-situ joints.
2. **Erection Tracking**: Element status is updated to `Erected` upon final structural placement on site.
3. **Reporting**: Supervisors generate daily site execution reports in **Site Daily Reports** (`/site-daily/reports`) and view aggregate metrics on **Site Daily Dashboard** (`/site-daily/dashboard`).

#### Step 9: Commercial Billing & Subcontractor Settlements
1. **Client RA Billing**: Running Account (RA) invoices are generated in **Client Billing** (`/client-billing`) and **Sales & RA Billing** (`/accounts/billing`) based on certified erection milestones.
2. **Subcontractor Work Measurement**: Labor and equipment subcontractor measurements are processed in **Subcontractor Billing** (`/subcontractor-billing`) against active work orders.

#### Step 10: Financial Accounting & General Ledger (GL) Integration
1. **Chart of Accounts**: Transactions are tied to structural accounting ledgers in **Chart of Accounts** (`/accounts/ledgers`).
2. **Purchases & Payables**: Vendor bills and raw material supplier invoices are recorded in **Purchases & Subcontract** (`/accounts/purchases`).
3. **Banking & Bank Guarantees**: Treasury, bank receipts, payments, and performance Bank Guarantees (BGs) are tracked in **Banking & BGs** (`/accounts/banking`).
4. **Fixed Assets & Depreciation**: Heavy machinery, molds, cranes, and batching plants are managed in **Fixed Assets** (`/accounts/assets`).
5. **Estimate vs. Actual & Financial Analysis**: Financial performance is analyzed in **Estimate vs Actual** (`/estimate-vs-actual`), **Balance Analysis** (`/balance-analysis`), and **Accounts Reports** (`/accounts/reports`).

#### Step 11: Human Resources (HR) & Employee Self-Service
1. **Workforce Management**: Permanent staff and subcontractor workers are maintained in **Employees** (`/hr/employees`) and **Sub-Contractors** (`/hr/sub-contractors`).
2. **Time & Attendance**: Daily attendance is logged via **Attendance** (`/hr/attendance`).
3. **Leave & Approvals**: Leave requests, overtime, and field permissions are processed in **Approvals** (`/hr/approvals`).
4. **Payroll & Cost Allocation**: Monthly payroll is generated in **Payroll** (`/hr/payroll`) and mapped directly into manufacturing cost centers in **HR Cost Sheet** (`/hr/cost-sheet`).
5. **Employee Self-Service**: Employees access personal dashboards, attendance logs, leave balances, and payslips via the **Self-Service Workspace** (`/me/*`).

---

## 🛠️ Detailed Module Reference

The application is structured into 12 functional navigation groups in the sidebar (`src/components/AppSidebar.tsx`):

| Section | Route | Description |
| :--- | :--- | :--- |
| **Overview** | `/dashboard` | Executive KPI dashboard with live metrics, plant output, and delivery stats. |
| | `/projects` | Active project portfolio view with status indicators. |
| **Design** | `/revit-import` | Upload BIM `.ifc` models, convert to 3D Xeokit format, and view element metadata. |
| | `/boq` | Bill of Quantities breakdown for project elements, concrete volume, and steel. |
| | `/bbs` | Bar Bending Schedule calculation and bar schedule generation. |
| | `/steel-density` | Steel-to-concrete density analysis and structural ratio validation. |
| **Planning & Costing** | `/planning-project-master` | Master schedule for project elements and delivery milestones. |
| | `/project-tracker` | High-level interactive timeline tracker across design, casting, and erection phases. |
| | `/costing` | Comprehensive element-wise and project-wise cost estimation tool. |
| | `/profit-loss` | Projected vs. actual profit and loss statement per project/cost centre. |
| | `/planning` | Bed planning, mold allocation, and daily production capacity scheduling. |
| | `/production-orders` | Issuance and management of daily casting shop floor orders. |
| | `/mrp` | Material Requirements Planning for raw materials and embeds. |
| **Production** | `/production-tracking` | Real-time status update interface for casting shop floors. |
| | `/factory-daily/entries` | Detailed daily log entries for factory casting, bed usage, and steel consumption. |
| | `/balance-analysis` | Remaining elements to cast vs total project targets. |
| | `/estimate-vs-actual` | Variance analysis comparing engineered estimates to physical plant actuals. |
| | `/status-tracker` | Visual grid showing phase-wise completion for every element mark. |
| | `/qc` | Quality Control inspection forms, cube test records, and defect logs. |
| **Inventory & Logistics** | `/inventory` | Raw material stock balances, store issue logs, and finished goods inventory. |
| | `/stock-forecast` | Predictive stock safety level alerts based on active production orders. |
| | `/yard` | Stacking yard mapping, rack location tracking, and element retrieval. |
| | `/dispatch` | Logistics planning, trailer loading, gate pass creation, and delivery tracking. |
| **Commercial** | `/client-billing` | Client Running Account (RA) bill creation, progress certification, and tax invoices. |
| | `/subcontractor-billing` | Subcontractor measurement book verification and billing clearances. |
| | `/products` | Catalog of standard precast product categories and structural types. |
| **Site Daily Reports** | `/site-daily/dashboard` | Overview of site erection progress, site issues, and site-consumed concrete. |
| | `/site-daily/entries` | Site engineer daily input form (manpower, equipment, erection, weather). |
| | `/site-daily/reports` | Daily Progress Report (DPR) generator and historical site logs. |
| | `/admin-legacy-backfill` | Administrative utility for backfilling historical site data. |
| **Accounts & Ledger** | `/accounts/ledgers` | Chart of Accounts, general ledger hierarchy, and account balances. |
| | `/accounts/billing` | Sales invoicing ledger and revenue recognition. |
| | `/accounts/purchases` | Vendor purchase bill entries and accounts payable tracking. |
| | `/accounts/banking` | Bank accounts, cash books, reconciliation, and Bank Guarantees (BGs). |
| | `/accounts/assets` | Fixed asset register, depreciation schedules, and equipment tracking. |
| | `/accounts/reports` | Financial statements (Balance Sheet, Trial Balance, Cash Flow). |
| **Masters** | `/project-master` | Central repository of projects, client details, and contract values. |
| | `/cost-centre-master` | Financial cost centre definitions for precise cost allocation. |
| | `/item-master` | Inventory item catalog (raw materials, hardware, consumables). |
| | `/ledger-master` | Financial ledger accounts master definitions. |
| | `/subcontractor-master` | Vendor and contractor profile registry. |
| | `/work-orders` | Formal Purchase Orders and Service Work Orders issuance. |
| | `/masters/rates` | Standard unit rates master for material, labor, and machine hour costs. |
| | `/site-daily/masters` | Master data configuration for site equipment, manpower trades, and activities. |
| **System** | `/documents` | Centralized document management system for drawings, specs, and certificates. |
| | `/reports` | Custom query builder and export center for system-wide reports. |
| | `/audit` | Audit trail logs and multi-level approval workflows. |
| **Human Resources** | `/hr` | HR executive dashboard with attendance summaries, payroll cost, and headcount. |
| | `/hr/employees` | Employee database, profiles, role assignments, and salary details. |
| | `/hr/sub-contractors` | Subcontractor labor force tracking and team allocation. |
| | `/hr/departments` | Organizational structure and department management. |
| | `/hr/attendance` | Biometric / manual attendance entry and monthly attendance registers. |
| | `/hr/approvals` | Leave requests, overtime claims, and permission approval queue. |
| | `/hr/payroll` | Monthly payroll engine, salary processing, and payslip generation. |
| | `/hr/cost-sheet` | Workforce cost allocation per project/cost centre. |
| | `/hr/reports` | HR analytics, attrition, attendance patterns, and payroll reports. |
| | `/hr/masters-settings` | HR configuration, leave rules, designation codes, and shift timing. |
| **Self-Service** | `/me/dashboard` | Personal employee homepage. |
| | `/me/profile` | Personal profile information. |
| | `/me/attendance` | Individual attendance history log. |
| | `/me/leave` | Personal leave applications and balance status. |
| | `/me/payroll` | Confidential individual payslip download portal. |
| | `/me/settings` | Personal preferences and security settings. |

---

## 🏗️ Technology Architecture & Technical Stack

Precast Flow Forge is engineered with a modern, high-performance web architecture:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           CLIENT (Browser)                              │
│  React 19 + TanStack Start (SSR/Hydration) + TanStack Router            │
│  Tailwind CSS v4 + Radix UI + Recharts + Lucide Icons                   │
│  Xeokit SDK (3D WebGL Model Viewer)                                     │
└─────────────────────────────────────────────────────────────────────────┘
                    │                                      │
                    │ REST / GraphQL / Realtime            │ Upload IFC
                    ▼                                      ▼
┌──────────────────────────────────────┐  ┌───────────────────────────────┐
│          SUPABASE BACKEND            │  │   CONVERSION MICROSERVICE     │
│  - PostgreSQL Database               │  │   (server/convert.ts)         │
│  - Row Level Security (RLS)          │  │  - Express.js + Multer        │
│  - Realtime Subscriptions            │  │  - xeokit-convert CLI         │
│  - Supabase Auth                     │  │  - Formats: .ifc ──> .xkt     │
│  - Supabase Storage                  │  │  - Background Status Polling  │
└──────────────────────────────────────┘  └───────────────────────────────┘
```

### Stack Components

1. **Frontend Architecture**:
   - **Framework**: `React 19` with `TanStack Start` (full-stack React application with SSR capabilities) & `@tanstack/react-router` for file-based type-safe routing (`src/routes/*`).
   - **State & Data Fetching**: `@tanstack/react-query` for declarative server-state management, query caching, and optimistic updates.
   - **Styling**: `Tailwind CSS v4` with modern CSS design tokens, custom glassmorphism effects, dark mode support, and Radix UI accessible primitives.
   - **Data Visualization**: `Recharts` for interactive analytical charts and real-time plant KPIs.
   - **3D BIM Rendering**: `@xeokit/xeokit-sdk` embedded viewer (`src/components/viewer/IfcViewer.tsx`) enabling 3D web-based inspection, element isolation, camera manipulation, and color-coded status mapping.

2. **3D Conversion Microservice** (`server/convert.ts`):
   - **Engine**: Node.js Express server running on port 3001.
   - **Tooling**: `@xeokit/xeokit-convert` CLI invoked asynchronously via Node's `child_process.spawn`.
   - **Functionality**: Converts uploaded BIM `.ifc` files to binary `.xkt` format, supporting large file uploads up to multi-gigabyte models with progress estimation (`/api/convert/status/:projectId`) and static asset hosting.

3. **Backend & Database (Supabase)**:
   - **Database**: PostgreSQL with custom migrations (`supabase/migrations/*`).
   - **Security**: PostgreSQL Row Level Security (RLS) policies enforcing database-level tenant and role permissions.
   - **Authentication**: Supabase Auth with custom user roles table (`public.user_roles`).

---

## 🔒 Security & Role-Based Access Control (RBAC)

Precast Flow Forge implements a strict, server-verified Role-Based Access Control system (`src/lib/roles.ts`). Client-supplied role claims are never trusted; user roles are fetched and validated directly against `public.user_roles`.

### System Roles
1. `Admin`: Full system access across all modules, settings, system backfills, and audit logs.
2. `Design Team`: Access to BIM/Revit import, BOQ, BBS, Steel Density, and document repositories.
3. `Planning Team`: Access to Project Master, Production Planning, Production Orders, MRP, and Products.
4. `Production Team`: Access to Production Orders, Factory Daily Entries, Tracking, Yard, and Status Tracker.
5. `QC Team`: Access to Quality Control forms, concrete cube test entries, and inspection approvals.
6. `Store Team`: Access to Inventory, MRP, Stock Forecasting, Yard, and Dispatch.
7. `Billing Team`: Access to Client Billing, Subcontractor Billing, Work Orders, and Costing.
8. `Management`: System-wide read-access to Dashboards, P&L, Audit, Costing, Reports, and Site DPRs.
9. `Accounts`: Access to Chart of Accounts, Sales, Purchases, Banking, Assets, and Financial Reports.
10. `HR Admin`: Full management of HR Employee directory, Attendance, Approvals, Payroll, and Cost Sheets.
11. `Site Engineer`: Access to Site Daily Dashboard, Site Daily Entries, Daily Reports, and Work Orders.
12. `Employee`: Restricted access strictly to Self-Service Workspace (`/me/*`) for personal attendance, leaves, and payslips.

---

## 💻 Development & Deployment Guide

### Prerequisites
- **Node.js**: `v20.x` or higher
- **Package Manager**: `npm` or `bun`
- **Supabase**: Active Supabase project instance

### Environment Setup (`.env`)
Create a `.env` file in the project root with the following variables:
```env
VITE_SUPABASE_URL=https://your-supabase-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

### Installation
```bash
# Install dependencies
npm install
```

### Running Locally
To launch both the 3D conversion microservice and the Vite development application concurrently:
```bash
npm run dev
```
- **Frontend App**: `http://localhost:3000` (or `http://localhost:5173`)
- **Conversion Microservice**: `http://localhost:3001`

### Build & Production Deployment
```bash
# Build the production bundle with increased Node memory limit
npm run build

# Preview production build locally
npm run preview
```

---

## 📁 Key File Structure Summary

```
precast-flow-forge/
├── server/
│   └── convert.ts              # Express microservice for IFC -> XKT 3D model conversion
├── src/
│   ├── components/
│   │   ├── AppSidebar.tsx       # Primary sidebar navigation & persona RBAC filter
│   │   ├── Topbar.tsx           # Application header bar with notifications & user menu
│   │   ├── MasterExcelActions.tsx # Excel bulk import/export utility component
│   │   └── viewer/
│   │       └── IfcViewer.tsx   # Xeokit 3D BIM model viewer component
│   ├── integrations/
│   │   └── supabase/          # Supabase client, types, and auth middleware
│   ├── lib/
│   │   ├── roles.ts            # Role definitions and module permission mapping
│   │   └── utils.ts            # Utility functions (formatting, classnames)
│   ├── routes/                 # TanStack Start file-based route handlers (75+ views)
│   │   ├── __root.tsx          # Root app shell layout
│   │   ├── revit-import.tsx    # 3D Model upload & conversion route
│   │   ├── factory-daily.entries.tsx # Factory daily production entry route
│   │   ├── site-daily.entries.tsx    # Site daily entry route
│   │   ├── hr.payroll.tsx      # HR payroll generation route
│   │   └── accounts.billing.tsx# Accounts & billing route
│   └── styles.css              # Custom Tailwind CSS v4 styling & design tokens
├── supabase/
│   └── migrations/             # PostgreSQL database migrations & RLS policies
├── package.json                # Project dependencies and script runner configurations
└── vite.config.ts              # Vite plugins & build optimization config
```

---

*Precast Flow Forge — Powered by TanStack Start, Supabase, and Xeokit 3D Engine.*
