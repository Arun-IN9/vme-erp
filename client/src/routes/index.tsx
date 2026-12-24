import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight, Factory, Truck, Receipt, ShieldCheck, Activity, Layers3,
  Users, Wallet, ClipboardCheck, Building2, LineChart, Boxes, ScanFace,
} from "lucide-react";
import logo from "@/assets/vme-precast-logo.png.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "VME Precast · ERP & Production Management" },
      { name: "description", content: "VME Precast's integrated ERP — design, planning, production, inventory, dispatch, QC, HR & billing for precast concrete manufacturing. Moulding the future." },
      { property: "og:title", content: "VME Precast · ERP & Production Management" },
      { property: "og:description", content: "End-to-end production OS for precast concrete: BBS, MRP, casting, yard, dispatch, QC, payroll and billing." },
    ],
  }),
  component: Landing,
});

const PILLARS = [
  { icon: Layers3, title: "Design & BBS", desc: "Revit element import, BOQ generation, bar bending schedules with steel density tracking and shop drawings." },
  { icon: Factory, title: "Plan & Produce", desc: "Production orders, casting tracking on a 4-bed plant, estimate-vs-actual analytics and balance reports." },
  { icon: Activity, title: "Live Status Tracker", desc: "Watch every element move Not Started → Cast → Yard → Dispatched → Erected — in real time." },
  { icon: Boxes, title: "Inventory & MRP", desc: "Material requirement planning, stock forecasting, GRN, issue notes and multi-store control." },
  { icon: Truck, title: "Yard & Dispatch", desc: "Yard occupancy, trailer loading plans, dispatch dockets and erection coordination." },
  { icon: ShieldCheck, title: "QC & Approvals", desc: "Pre-pour and post-pour checklists, mix-design control and role-based digital sign-offs." },
  { icon: Users, title: "Human Resources", desc: "Unified people model for Staff, Rathinam Engineering and Sub-Contractor workers with attendance import." },
  { icon: Wallet, title: "Payroll & Cost Sheets", desc: "Statutory PF/ESI payroll, NEFT exports, payslip PDFs and combined labour cost sheets." },
  { icon: ClipboardCheck, title: "Self-Service", desc: "Mobile-first leave, OD and permission requests with multi-step approval workflow and notifications." },
  { icon: Receipt, title: "Subcontractor Billing", desc: "RA bills, concrete/steel/labour metering, ESI/PF deductions and wage summary PDFs." },
  { icon: Building2, title: "Project Masters", desc: "Projects, cost centres, items, ledgers and contractor masters — one source of truth." },
  { icon: LineChart, title: "Management BI", desc: "Throughput, profitability and approval dashboards built for plant leadership." },
];

const ROLES = [
  "Admin", "Design Team", "Planning Team", "Production Team",
  "QC Team", "Store Team", "Billing Team", "Management",
  "HR Admin", "Employee",
];

const STATS = [
  { v: "25", l: "Integrated Modules" },
  { v: "10", l: "Role-Based Logins" },
  { v: "4", l: "Casting Beds Live" },
  { v: "PF·ESI", l: "Statutory Ready" },
];

function Landing() {
  return (
    <div className="min-h-screen relative overflow-hidden bg-background text-foreground">
      {/* Blueprint grid backdrop */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.06] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
          backgroundSize: "56px 56px",
        }}
      />
      <div aria-hidden className="absolute -top-40 -right-40 w-[640px] h-[640px] rounded-full bg-primary/10 blur-3xl" />
      <div aria-hidden className="absolute top-1/3 -left-32 w-[420px] h-[420px] rounded-full bg-[#1e3a8a]/20 blur-3xl" />

      {/* Header */}
      <header className="relative z-10 flex items-center justify-between px-6 md:px-12 py-4 border-b border-border/60 backdrop-blur-sm">
        <Link to="/" className="flex items-center gap-3">
          <img src={logo.url} alt="VME Precast" className="h-10 md:h-12 w-auto" />
        </Link>
        <nav className="hidden md:flex items-center gap-7 text-xs mono uppercase tracking-[0.18em] text-muted-foreground">
          <a href="#capabilities" className="hover:text-foreground">Capabilities</a>
          <a href="#modules" className="hover:text-foreground">Modules</a>
          <a href="#roles" className="hover:text-foreground">Roles</a>
          <a href="#access" className="hover:text-foreground">Access</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link
            to="/face-attendance"
            className="text-xs mono uppercase tracking-wider px-3.5 py-2 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30 rounded-sm hover:bg-emerald-100/60 dark:hover:bg-emerald-900/50 flex items-center gap-1.5 transition-colors font-medium"
          >
            <ScanFace className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Face Attendance
          </Link>
          <Link to="/auth" className="text-xs mono uppercase tracking-wider px-4 py-2 border border-border rounded-sm hover:bg-accent/10">
            Sign In
          </Link>
          <Link to="/auth" className="text-xs mono uppercase tracking-wider px-4 py-2 bg-primary text-primary-foreground rounded-sm hover:opacity-90 flex items-center gap-1.5">
            Launch App <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 px-6 md:px-12 pt-20 pb-20 max-w-6xl mx-auto">
        <div className="text-[11px] mono uppercase tracking-[0.22em] text-primary mb-5 flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
          VME Precast · Production OS · v1.0
        </div>
        <h1 className="display text-5xl md:text-7xl leading-[0.95] tracking-tight max-w-4xl">
          Moulding the future of <br />
          <span className="text-primary">precast concrete</span> manufacturing.
        </h1>
        <p className="mt-7 max-w-2xl text-base md:text-lg text-muted-foreground leading-relaxed">
          A single, integrated platform built for the daily reality of the VME Precast plant —
          from element design and bar bending to casting, yard, dispatch, QC, payroll and billing.
          Twenty-five modules. One source of truth.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link
            to="/face-attendance"
            className="px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-sm mono uppercase tracking-wider text-sm flex items-center gap-2 transition-colors shadow-lg shadow-emerald-900/20 font-semibold"
          >
            <ScanFace className="h-4 w-4" /> Face Attendance (Kiosk)
          </Link>
          <Link to="/auth" className="px-6 py-3 bg-primary text-primary-foreground rounded-sm mono uppercase tracking-wider text-sm flex items-center gap-2 hover:opacity-90">
            Enter the Plant <ArrowRight className="h-4 w-4" />
          </Link>
          <a href="#modules" className="px-6 py-3 border border-border rounded-sm mono uppercase tracking-wider text-sm flex items-center gap-2 hover:bg-accent/10">
            Explore Modules
          </a>
        </div>

        {/* Stat strip */}
        <div className="mt-14 grid grid-cols-2 md:grid-cols-4 gap-px bg-border border border-border rounded-sm overflow-hidden">
          {STATS.map((s) => (
            <div key={s.l} className="bg-card px-5 py-5">
              <div className="display text-3xl md:text-4xl text-primary leading-none">{s.v}</div>
              <div className="mt-2 text-[10px] mono uppercase tracking-[0.18em] text-muted-foreground">{s.l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Capabilities band */}
      <section id="capabilities" className="relative z-10 border-y border-border/60 bg-card/40">
        <div className="max-w-6xl mx-auto px-6 md:px-12 py-10 grid md:grid-cols-3 gap-8">
          <div>
            <div className="text-[10px] mono uppercase tracking-[0.2em] text-primary mb-2">Engineering Floor</div>
            <div className="display text-xl mb-1">Drawing to bar bending in one flow</div>
            <p className="text-sm text-muted-foreground">Revit-imported elements drive BOQ, BBS, steel weights and shop drawings without re-keying.</p>
          </div>
          <div>
            <div className="text-[10px] mono uppercase tracking-[0.2em] text-primary mb-2">Plant Floor</div>
            <div className="display text-xl mb-1">4 casting beds, fully observable</div>
            <p className="text-sm text-muted-foreground">Live status board, balance reports, mix designs and pre/post-pour QC built around real production cadence.</p>
          </div>
          <div>
            <div className="text-[10px] mono uppercase tracking-[0.2em] text-primary mb-2">Back Office</div>
            <div className="display text-xl mb-1">Payroll, billing and BI together</div>
            <p className="text-sm text-muted-foreground">Statutory payroll, subcontractor RA bills, cost sheets and management dashboards in one signed-in workspace.</p>
          </div>
        </div>
      </section>

      {/* Modules grid */}
      <section id="modules" className="relative z-10 px-6 md:px-12 py-20 max-w-6xl mx-auto">
        <div className="flex items-end justify-between mb-10 flex-wrap gap-4">
          <div>
            <div className="text-[11px] mono uppercase tracking-[0.22em] text-primary mb-2">▸ 12 Pillars · 25 Modules</div>
            <h2 className="display text-3xl md:text-4xl tracking-tight">Everything a precast plant runs on.</h2>
          </div>
          <p className="max-w-md text-sm text-muted-foreground">
            Built from the ground up around precast workflows — not retrofitted from a generic ERP.
          </p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-px bg-border border border-border rounded-sm overflow-hidden">
          {PILLARS.map((f) => (
            <div key={f.title} className="bg-card p-6 hover:bg-card/70 transition-colors group">
              <div className="h-10 w-10 grid place-items-center rounded-sm bg-primary/10 text-primary mb-4 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                <f.icon className="h-5 w-5" />
              </div>
              <div className="display text-lg mb-1.5">{f.title}</div>
              <div className="text-sm text-muted-foreground leading-relaxed">{f.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Roles */}
      <section id="roles" className="relative z-10 border-t border-border/60 bg-card/30">
        <div className="max-w-6xl mx-auto px-6 md:px-12 py-16">
          <div className="text-[11px] mono uppercase tracking-[0.22em] text-primary mb-2">▸ Role-Based Access</div>
          <h2 className="display text-3xl md:text-4xl tracking-tight mb-8">Ten role workspaces. One platform.</h2>
          <div className="flex flex-wrap gap-2">
            {ROLES.map((r) => (
              <span key={r} className="px-3 py-1.5 border border-border bg-background rounded-sm mono text-[11px] uppercase tracking-wider">
                {r}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Access / CTA */}
      <section id="access" className="relative z-10 px-6 md:px-12 py-20 max-w-4xl mx-auto text-center">
        <img src={logo.url} alt="VME Precast" className="h-16 w-auto mx-auto mb-6 opacity-90" />
        <h2 className="display text-3xl md:text-5xl tracking-tight">Step onto the plant floor.</h2>
        <p className="mt-4 text-muted-foreground max-w-xl mx-auto">
          Sign in with any of the ten demo role accounts and explore the full VME Precast production OS.
        </p>
        <div className="mt-8 flex justify-center">
          <Link to="/auth" className="px-8 py-3 bg-primary text-primary-foreground rounded-sm mono uppercase tracking-wider text-sm flex items-center gap-2 hover:opacity-90">
            Launch Demo <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="relative z-10 border-t border-border/60 px-6 md:px-12 py-6 text-xs mono uppercase tracking-wider text-muted-foreground flex flex-wrap justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src={logo.url} alt="" className="h-6 w-auto opacity-80" />
          <span>VME Precast · Moulding the Future</span>
        </div>
        <span>Build 2606.30</span>
      </footer>
    </div>
  );
}
