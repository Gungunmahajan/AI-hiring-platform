"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { DEFAULT_CONFIG, INTERVIEW_LANGUAGES, SLOT_MINUTES, TIMEZONES } from "@/lib/hrConfig";
import type { Position } from "@/lib/positions";
import { experienceText, salaryText } from "@/lib/hrConfig";
import { buildJd, savePosition } from "./actions";
import { Info } from "./Info";
import { JobPage } from "./JobPage";

const input = "mt-1.5 min-h-11 w-full resize-none appearance-none rounded-lg border border-ink/20 [scrollbar-width:thin] bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink/35 hover:border-ink/25 focus:border-brand-500 focus:border-brand-600";
const label = "block text-[13px] font-semibold text-ink/80";
const hint = "mt-1 text-xs text-ink/45";

// The HR flow splits this one form over three pages: builder = job details (+ AI writes the JD), jd = review and publish, flow = screening and rounds.
export type FormMode = "builder" | "jd" | "flow";
const DEPARTMENTS = ["Tech", "Engineering", "Design", "Product", "Management", "Finance", "Analyst", "Sales", "Marketing", "HR", "Operations", "Customer Support", "Legal", "Education", "Healthcare", "Intern", "Other"];
/** The department that fits a job title, so HR does not have to pick it. */
const DEPT_WORDS: [string, RegExp][] = [
  ["Intern", /\bintern(ship)?\b|\btrainee\b/i],
  ["Design", /\b(design\w*|ui|ux|graphic|creative|illustrat\w*|animator|video editor|photograph\w*)\b/i],
  ["Sales", /\b(sales|business development|bdm|bde|account\s+(manag\w*|exec\w*|lead)|key account|client (servicing|partner)|relationship manag\w*|inside sales)\b/i],
  ["Tech", /\b(ai|ml|machine learning|data scien\w*|developer|software|devops|full.?stack|front.?end|back.?end|web|mobile|android|ios|python|java|react|node|cloud|qa|tester|cyber\w*|engineer\w*|programmer|architect)\b/i],
  ["Marketing", /\b(marketing|seo|aeo|geo|content|social media|brand|copywriter|growth|digital|performance|campaign\w*|ppc|ads?)\b/i],
  ["HR", /\b(hr|human resources?|recruit\w*|talent|people|payroll executive)\b/i],
  ["Finance", /\b(finance|financial|accountant|accounts?|audit\w*|tax|payroll|bookkeep\w*|treasury)\b/i],
  ["Analyst", /\b(analyst|analytics|bi|research\w*)\b/i],
  ["Customer Support", /\b(support|customer (success|care|service)|helpdesk|call cent(re|er)|chat agent)\b/i],
  ["Healthcare", /\b(nurse|doctor|medical|clinical|pharma\w*|health\w*)\b/i],
  ["Operations", /\b(operations?|logistics|supply|procurement|admin\w*|office|coordinator|warehouse)\b/i],
  ["Management", /\b(manag\w*|director|head|lead|ceo|cto|coo|vp|chief|founder)\b/i],
];
/** Maps whatever the AI wrote ("Technology", "Human Resources"...) to one of our departments. */
const toDept = (t: string) => {
  const x = t.trim().toLowerCase();
  if (!x) return "";
  const exact = DEPARTMENTS.find((d) => d.toLowerCase() === x);
  if (exact) return exact;
  const map: [RegExp, string][] = [[/tech|software|it\b|data|ai\b/, "Tech"], [/engineer/, "Engineering"], [/human|people|talent|recruit/, "HR"], [/support|service|care/, "Customer Support"], [/market|brand|growth|content/, "Marketing"], [/sale|business dev|account|client/, "Sales"], [/financ|account/, "Finance"], [/operat|admin|logist/, "Operations"], [/design|creative/, "Design"], [/manage|lead|exec/, "Management"], [/health|medic/, "Healthcare"], [/analy|research/, "Analyst"]];
  return map.find(([re]) => re.test(x))?.[1] ?? "";
};
const guessDept = (title: string) => DEPT_WORDS.find(([, re]) => re.test(title))?.[0] ?? "";
const NAMES = ["Job", "Job description", "Interview settings", "Resume screening", "Round 1", "Round 2 (optional)"];
const VISIBLE: Record<FormMode, number[]> = { builder: [1], jd: [2], flow: [3, 4, 5, 6] };

/** Department: filled in from the job title, but HR can pick any other from the list or add their own. */
function DeptField({ def }: { def: string }) {
  const [own, setOwn] = useState(!!def && !DEPARTMENTS.includes(def));
  return (
    <label className={label}>
      <span>Department</span>
      {own ? (
        <div className="flex items-center gap-1.5">
          <input name="team" autoFocus defaultValue={DEPARTMENTS.includes(def) ? "" : def} placeholder="Type the department" className={input} />
          <button type="button" onClick={(e) => { setOwn(false); const f = e.currentTarget.closest("form"); const el = f?.elements.namedItem("team") as HTMLInputElement | null; if (el) el.value = ""; }} className="mt-1.5 shrink-0 rounded-lg border border-ink/20 px-3 py-2.5 text-xs font-semibold text-ink/60 hover:bg-slate-50">List</button>
        </div>
      ) : (
        <select name="team" defaultValue={def} onChange={(e) => { if (e.target.value === "__own") { setOwn(true); e.target.value = ""; } }} className={input}>
          <option value="">Fills in from the job title</option>
          {DEPARTMENTS.map((x) => <option key={x} value={x}>{x}</option>)}
          <option value="__own">✎ Add my own…</option>
        </select>
      )}
      <span className="mt-1.5 block text-xs text-ink/50">Filled in from the job title. Pick another or add your own.</span>
    </label>
  );
}

/** A value worked out from the question blocks (not typed in). */
function Total({ title, value, help, info }: { title: string; value: string; help?: string; info?: string }) {
  return (
    <div className={label}>
      <span>{title}{info && <Info title={title}>{info}</Info>}</span>
      <div className={`${input} flex items-center justify-between bg-slate-50 font-semibold`}>{value}<span className="text-[10px] font-bold uppercase tracking-wide text-brand-600">Auto</span></div>
      {help && <span className="mt-1.5 block text-xs text-ink/50">{help}</span>}
    </div>
  );
}

/** A labelled group of fields inside a section. */
export function Group({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3 sm:col-span-2 [&:not(:first-child)]:mt-2">
      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">{title}</span>
      <span className="h-px flex-1 bg-ink/10" />
    </div>
  );
}

/** A short instruction at the top of a step: light, with a small "i", so it is read but never shouts. */
export function Tip({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 text-[13px] leading-relaxed text-ink/75 sm:col-span-2">
      <span aria-hidden className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-amber-300 bg-white font-serif text-xs font-bold italic text-amber-700">i</span>
      <div><p className="font-semibold text-ink">{title}</p><div className="mt-0.5">{children}</div></div>
    </div>
  );
}

// In the interview flow every stage is shown at once, one under the other on a vertical line (like a workflow canvas).
const FLOW_ORDER: Record<number, number> = { 4: 1, 3: 2, 5: 3, 6: 4 };
function FlowRail({ order, tag, title, children }: { order: number; tag: string; title: string; children?: React.ReactNode }) {
  return (
    <div style={{ order }} className="relative pb-8 pl-14">
      <span aria-hidden className="absolute bottom-0 left-[19px] top-10 w-0.5 bg-gradient-to-b from-brand-300 to-brand-100" />
      <span className="absolute left-0 top-1 grid h-10 w-10 place-items-center rounded-full bg-brand-600 text-[11px] font-bold text-white shadow-md shadow-brand-600/30 ring-4 ring-white">{tag}</span>
      {children ?? <div className="rounded-2xl border border-dashed border-brand-200 bg-white/70 px-5 py-4 text-sm font-semibold text-ink/70">{title}</div>}
    </div>
  );
}

function Section({ n, title, sub, active, badge, tag, flat, flow, children }: { n: number; title: string; sub: string; active: number; badge?: string; tag?: string; flat?: boolean; flow?: string; children: React.ReactNode }) {
  const card = (
    <section id={flow ? `s-${flow}` : undefined} style={{ scrollMarginTop: 90 }} hidden={!flow && n !== active} className={flat ? "px-1 py-2" : "rounded-3xl border border-brand-100/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_18px_40px_-18px_rgba(79,70,229,0.18)] sm:p-9"}>
      <div className={`flex items-start gap-3 ${flat ? "hidden" : ""}`}>
        {badge !== "" && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-600 text-sm font-bold text-white shadow-sm">{badge ?? n}</span>}
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{title}</h2>
          {sub && <p className="text-sm text-ink/55">{sub}</p>}
        </div>
        {tag && <span className="shrink-0 rounded-full bg-brand-50 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700 ring-1 ring-brand-200">{tag}</span>}
      </div>
      <div className={flat ? "grid gap-5" : "mt-7 grid gap-x-5 gap-y-5 border-t border-ink/8 pt-7 sm:grid-cols-2"}>{children}</div>
    </section>
  );
  return card;
}

export function Field({ name, title, def, type = "text", help, wide, step, min, max, info, digits, placeholder }: {
  name: string; title: string; def?: string | number; type?: string; help?: string; wide?: boolean; step?: string; min?: number; max?: number; info?: string; digits?: number; placeholder?: string;
}) {
  return (
    <label className={`${label} ${wide ? "sm:col-span-2" : ""}`}>
      <span>{title}{info && <Info title={title}>{info}</Info>}</span>
      {digits ? (
        // a plain whole-number box: no up/down arrows, digits only, so typing 8 gives 8
        <input name={name} type="text" inputMode="numeric" autoComplete="off" maxLength={digits} defaultValue={def} placeholder={placeholder} onFocus={(e) => e.currentTarget.select()} onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, "").slice(0, digits); }} className={input} />
      ) : (
        <input name={name} type={type} defaultValue={def} step={step} min={min} max={max} placeholder={placeholder} className={input} />
      )}
      {help && <span className={hint}>{help}</span>}
    </label>
  );
}

function Area({ name, title, def, help, rows = 3 }: { name: string; title: string; def?: string; help?: string; rows?: number }) {
  return (
    <label className={`${label} sm:col-span-2`}>
      {title}
      <textarea name={name} rows={rows + 1} defaultValue={def} className={input} />
      {help && <span className={hint}>{help}</span>}
    </label>
  );
}

export function Choice({ name, title, def, options, info }: { name: string; title: string; def: string; options: [string, string][]; info?: string }) {
  return (
    <label className={label}>
      <span>{title}{info && <Info title={title}>{info}</Info>}</span>
      <span className="relative block">
        <select name={name} defaultValue={def} className={`${input} pr-10`}>
          {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute right-3.5 top-1/2 mt-[3px] -translate-y-1/2 text-ink/45" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </span>
    </label>
  );
}

/** A length of time HR can set in hours or days. The form sends it as (fractional) days in a hidden field; 0 = `zero` label. */
export function Duration({ name, title, def, info, zero, maxDays }: { name: string; title: string; def: string; info?: string; zero: string; maxDays: number }) {
  const d = Number(def) || 0;
  const startHours = d > 0 && !Number.isInteger(d);
  const [unit, setUnit] = useState<"hours" | "days">(startHours ? "hours" : "days");
  const [n, setN] = useState<string>(String(startHours ? Math.round(d * 24) : d));
  const v = Math.max(0, Math.min(Number(n) || 0, unit === "hours" ? maxDays * 24 : maxDays));
  const days = unit === "hours" ? v / 24 : v;
  return (
    <label className={label}>
      <span>{title}{info && <Info title={title}>{info}</Info>}</span>
      <input type="hidden" name={name} value={String(Math.round(days * 24) / 24)} />
      <span className="grid grid-cols-[minmax(0,1fr)_9rem] gap-2">
        <span className="relative block">
          <input type="number" min={0} max={unit === "hours" ? maxDays * 24 : maxDays} step={1} value={n} onChange={(e) => setN(e.target.value)} className={`${input} [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`} aria-label={`${title} (amount)`} />
          {/* the chosen unit is written right after the number, inside the box: "3 days", "12 hours" */}
          {n !== "" && v > 0 && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 mt-1.5 flex items-center whitespace-pre text-sm text-ink"><span className="invisible">{n}</span><span className="ml-1.5">{unit === "hours" ? (v === 1 ? "hour" : "hours") : (v === 1 ? "day" : "days")}</span></span>}
        </span>
        <span className="relative block">
          <select value={unit} onChange={(e) => setUnit(e.target.value as "hours" | "days")} className={`${input} pr-10`} aria-label={`${title} (unit)`}>
            <option value="hours">Hours</option>
            <option value="days">Days</option>
          </select>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute right-3.5 top-1/2 mt-[3px] -translate-y-1/2 text-ink/45" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
        </span>
      </span>
      {v === 0 && <span className={hint}>{zero}</span>}
    </label>
  );
}

/** A plain card of related fields in the JD Builder: a title, a hairline, the fields in two columns. */
function FormCard({ title, sub, children }: { icon?: string; title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="py-7 first:pt-0 last:pb-0">
      <h3 className="text-base font-bold text-ink">{title}</h3>
      <p className="mt-0.5 text-sm text-ink/50">{sub}</p>
      <div className="mt-5 grid gap-x-5 gap-y-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

const plain = "h-11 w-full rounded-lg border border-ink/20 bg-white px-3 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink/35 hover:border-ink/35 focus:border-brand-600";

/** A number box with its unit written inside on the right as soon as a number is typed: "3 years", "6 LPA". */
function UnitInput({ value, unit, ...rest }: { value: string; unit: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value">) {
  return (
    <div className="relative">
      <input {...rest} value={value} className={plain} />
      {/* the unit sits right after the number, in the same colour: an invisible copy of the number pushes it into place */}
      {value && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center whitespace-pre text-sm text-ink"><span className="invisible">{value}</span><span className="ml-1.5">{unit}</span></span>}
    </div>
  );
}

const CITIES: [string, number, number][] = [
  ["Delhi", 28.61, 77.21], ["Gurugram", 28.46, 77.03], ["Noida", 28.54, 77.39], ["Mumbai", 19.08, 72.88], ["Pune", 18.52, 73.86],
  ["Bengaluru", 12.97, 77.59], ["Hyderabad", 17.39, 78.49], ["Chennai", 13.08, 80.27], ["Kolkata", 22.57, 88.36], ["Ahmedabad", 23.02, 72.57],
  ["Jaipur", 26.91, 75.79], ["Chandigarh", 30.73, 76.78], ["Lucknow", 26.85, 80.95], ["Indore", 22.72, 75.86], ["Kochi", 9.93, 76.27],
  ["Coimbatore", 11.02, 76.96], ["Nagpur", 21.15, 79.09], ["Bhopal", 23.26, 77.41], ["Surat", 21.17, 72.83], ["Vadodara", 22.31, 73.18],
  ["Visakhapatnam", 17.69, 83.22], ["Patna", 25.59, 85.14], ["Bhubaneswar", 20.3, 85.82], ["Thiruvananthapuram", 8.52, 76.94], ["Mysuru", 12.3, 76.64],
];
function nearestCity(lat: number, lon: number): string {
  const rad = (d: number) => (d * Math.PI) / 180;
  let best = CITIES[0][0], bd = Infinity;
  for (const [n, la, lo] of CITIES) {
    const a = Math.sin(rad(la - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(la)) * Math.sin(rad(lo - lon) / 2) ** 2;
    if (a < bd) { bd = a; best = n; }
  }
  return best;
}

/** Job location with a city list and a "use my current location" button (nearest main city; the position is not sent anywhere). */
function LocationField({ def }: { def: string }) {
  const [v, setV] = useState(def);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const locate = () => {
    if (!navigator.geolocation) { setMsg("This browser cannot share a location."); return; }
    setBusy(true); setMsg("");
    navigator.geolocation.getCurrentPosition(
      (p) => { setV(nearestCity(p.coords.latitude, p.coords.longitude)); setBusy(false); setMsg("Nearest city filled in. Change it if the job is elsewhere."); },
      () => { setBusy(false); setMsg("Location is blocked. Allow it in the browser, or type the city."); },
      { timeout: 10000 },
    );
  };
  return (
    <div className="sm:col-span-2">
      <span className={label}>Job location *</span>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <input name="location" list="hr-cities" value={v} onChange={(e) => setV(e.target.value)} placeholder="e.g. Gurugram" className={`${plain} min-w-0 flex-1`} />
        <button type="button" onClick={locate} disabled={busy} className="inline-flex h-11 items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-4 text-sm font-semibold text-brand-700 transition hover:bg-brand-100 disabled:opacity-60">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="8" /></svg>
          {busy ? "Finding…" : "Use my current location"}
        </button>
      </div>
      <datalist id="hr-cities">{CITIES.map(([n]) => <option key={n} value={n} />)}</datalist>
      <p className="mt-1 text-xs text-ink/50">{msg || "Pick from the list, type any place, or use your current location."}</p>
    </div>
  );
}

/** Ready-made salary amounts in rupees: lakhs per year (LPA) or rupees per month. A value typed earlier stays in the list. */
const CURRENCIES: [string, string][] = [["INR", "₹"], ["USD", "$"], ["EUR", "€"], ["GBP", "£"], ["AED", "AED"], ["SAR", "SAR"], ["QAR", "QAR"], ["KWD", "KWD"], ["OMR", "OMR"], ["BHD", "BHD"], ["SGD", "S$"], ["MYR", "RM"], ["AUD", "A$"], ["NZD", "NZ$"], ["CAD", "C$"], ["CHF", "CHF"], ["JPY", "¥"], ["CNY", "CN¥"], ["HKD", "HK$"], ["KRW", "₩"], ["THB", "฿"], ["IDR", "Rp"], ["PHP", "₱"], ["VND", "₫"], ["LKR", "Rs"], ["NPR", "NPR"], ["BDT", "৳"], ["PKR", "PKR"], ["ZAR", "R"], ["NGN", "₦"], ["KES", "KSh"], ["EGP", "E£"], ["TRY", "₺"], ["RUB", "₽"], ["BRL", "R$"], ["MXN", "MX$"], ["SEK", "SEK"], ["NOK", "NOK"], ["DKK", "DKK"], ["PLN", "zł"], ["ILS", "₪"]];
function SalarySelect({ value, onChange, per, cur, label: l, empty }: { value: string; onChange: (v: string) => void; per: string; cur: string; label: string; empty: string }) {
  const sym = CURRENCIES.find((x) => x[0] === cur)?.[1] ?? cur;
  const opts = cur !== "INR"
    ? (per === "yearly" ? [10000, 20000, 30000, 40000, 50000, 60000, 70000, 80000, 90000, 100000, 120000, 150000, 200000, 250000, 300000, 500000] : [1000, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 15000, 20000, 25000, 30000, 40000]).map(String)
    : per === "yearly"
    ? [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10, 12, 14, 15, 16, 18, 20, 22, 25, 28, 30, 35, 40, 45, 50, 60, 75, 100].map((l) => String(Math.round(l * 100000)))
    : [10000, 15000, 20000, 25000, 30000, 35000, 40000, 50000, 60000, 75000, 90000, 100000, 125000, 150000, 200000, 300000, 500000].map(String);
  const all = value && !opts.includes(value) ? [...opts, value].sort((x, y) => Number(x) - Number(y)) : opts;
  const show = (o: string) => (cur !== "INR" ? `${sym} ${Number(o).toLocaleString("en-US")} / ${per === "yearly" ? "year" : "month"}` : `₹ ${Number(o).toLocaleString("en-IN")} / ${per === "yearly" ? "year" : "month"}`);
  const [typing, setTyping] = useState(false);
  if (typing) {
    return (
      <div className="flex items-center gap-1.5">
        <input autoFocus inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, "").slice(0, 9))} placeholder={`${empty} amount`} aria-label={l} className={plain} />
        <button type="button" onClick={() => setTyping(false)} className="shrink-0 rounded-lg border border-ink/20 px-2.5 py-2.5 text-xs font-semibold text-ink/60 hover:bg-slate-50">List</button>
      </div>
    );
  }
  return (
    <select value={value} onChange={(e) => (e.target.value === "__own" ? (onChange(""), setTyping(true)) : onChange(e.target.value))} aria-label={l} className={plain}>
      <option value="">{empty}</option>
      {all.map((o) => <option key={o} value={o}>{show(o)}</option>)}
      <option value="__own">✎ Type my own amount…</option>
    </select>
  );
}

/** Salary the way job sites ask for it: a currency, a from and to amount, and per year or per month. Saved as the same text as before. */
function SalaryRange({ def, period }: { def: string; period: string }) {
  const lpa = /lpa|lakh|lac/i.test(def);
  const nums = (def.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((x) => x.replace(/,/g, "")).map((x) => (lpa ? String(Math.round(Number(x) * 100000)) : x));
  const [lo, setLo] = useState(nums[0] ?? "");
  const [hi, setHi] = useState(nums[1] ?? "");
  const [per, setPer] = useState(period === "monthly" ? "monthly" : "yearly");
  const [cur, setCur] = useState(CURRENCIES.find((x) => def.trim().toUpperCase().startsWith(x[0]))?.[0] ?? "INR");
  const num = (v: string) => v.replace(/[^\d.]/g, "").slice(0, 9);
  const tail = ` per ${per === "yearly" ? "year" : "month"}`;
  const body = lo && hi ? `${lo}–${hi}` : lo || hi;
  const text = body ? `${cur === "INR" ? "" : cur + " "}${body}${tail}` : "";
  return (
    <div className="sm:col-span-2">
      <span className={label}>Salary range <span className="font-normal text-ink/40">(optional)</span></span>
      <div className="mt-1.5 grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-2 max-sm:grid-cols-2">
        <select value={cur} onChange={(e) => { setCur(e.target.value); setLo(""); setHi(""); }} aria-label="Currency" className={`${plain} max-sm:col-span-2`}>{CURRENCIES.map(([k, sy]) => <option key={k} value={k}>{k} ({sy})</option>)}</select>
        <SalarySelect value={lo} onChange={setLo} per={per} cur={cur} label="Minimum salary" empty="Minimum" />
        <span className="text-sm text-ink/45 max-sm:hidden">to</span>
        <SalarySelect value={hi} onChange={setHi} per={per} cur={cur} label="Maximum salary" empty="Maximum" />
        <select value={per} onChange={(e) => { setPer(e.target.value); setLo(""); setHi(""); }} aria-label="Salary period" className={`${plain} max-sm:col-span-2`}>
          <option value="yearly">Per year</option>
          <option value="monthly">Per month</option>
        </select>
      </div>
      <input type="hidden" name="salary" value={text} />
      <input type="hidden" name="salaryPeriod" value={per} />
    </div>
  );
}

/** Experience as a from to range with the unit beside it, like most job sites. */
function ExperienceRange({ unit, min, max }: { unit: string; min: string | number; max: string | number }) {
  const [u, setU] = useState(unit === "months" ? "months" : "years");
  const [lo, setLo] = useState(String(min ?? ""));
  const [hi, setHi] = useState(String(max ?? ""));
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 3);
  const unitText = (v: string) => (u === "months" ? (v === "1" ? "month" : "months") : v === "1" ? "year" : "years");
  return (
    <div className="sm:col-span-2">
      <span className={label}>Experience required</span>
      <div className="mt-1.5 grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2 max-sm:grid-cols-2">
        <UnitInput name="expMin" inputMode="numeric" value={lo} unit={unitText(lo)} onChange={(e) => setLo(digits(e.target.value))} placeholder="Min, e.g. 0" aria-label="Minimum experience" />
        <span className="text-sm text-ink/45 max-sm:hidden">to</span>
        <UnitInput name="expMax" inputMode="numeric" value={hi} unit={unitText(hi)} onChange={(e) => setHi(digits(e.target.value))} placeholder="Max, e.g. 3" aria-label="Maximum experience" />
        <select name="expUnit" value={u} onChange={(e) => setU(e.target.value)} aria-label="Experience unit" className={plain}>
          <option value="years">Years</option>
          <option value="months">Months</option>
        </select>
      </div>
    </div>
  );
}

/** A row of toggle buttons (one choice): quicker to use than a drop-down when there are only a few options. */
function Segmented({ name, title, def, options, wide }: { name: string; title: string; def: string; options: [string, string][]; wide?: boolean }) {
  return (
    <fieldset className={wide ? "sm:col-span-2" : ""}>
      <legend className={label}>{title}</legend>
      <div className="mt-1.5 inline-flex h-11 max-w-full items-stretch gap-1 rounded-lg border border-ink/20 bg-slate-50 p-1">
        {options.map(([v, t]) => (
          <label key={v} className="cursor-pointer">
            <input type="radio" name={name} value={v} defaultChecked={v === def} className="peer sr-only" />
            <span className="flex h-full items-center rounded-md px-4 text-sm font-medium text-ink/60 transition hover:text-ink peer-checked:bg-brand-600 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand-300">{t}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function PositionForm({ position, seed, mode = "flow" }: { position?: Position; seed?: Partial<Position>; mode?: FormMode }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const vis = VISIBLE[mode];
  const [step, setStep] = useState(vis[0]);
  const teamTouched = useRef(false); // HR picked the department by hand: stop guessing it
  const publishRef = useRef(false); // which button of the JD step submitted: Save draft or Publish
  const [publishing, setPublishing] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState(""); // what the AI is doing now (reading the website, writing the JD)

  const [pending, start] = useTransition();
  const p = position;
  const d = position ?? seed; // defaults shown in the fields (a seed prefills a new position without making it an edit)
  const c = p?.config ?? DEFAULT_CONFIG;
  // "Auto" duration: the total time of every saved question (Round 1, Round 2 and extra rounds), in minutes
  const autoMin = Math.ceil([...c.blocks, ...c.extraRounds.flatMap((r) => r.blocks ?? [])].reduce((t, b) => t + b.questions.reduce((u, q) => u + (q.seconds ?? 120), 0), 0) / 60);
  const t = c.rounds.technical;
  const h = c.rounds.hr;

  /** First field that is still empty (in the order HR fills them). Returns null when the form is complete. */
  function firstMissing(fd: FormData, names: [string, string][]): [string, string] | null {
    for (const [name, label] of names) {
      const v = String(fd.get(name) ?? "").trim();
      if (!v || (["openings"].includes(name) && Number(v) < 1)) return [name, label];
    }
    return null;
  }
  /** Show what is missing, and take HR to that field (focus + scroll) instead of saving. */
  function stopAt([name, label]: [string, string]) {
    setErr(`Please fill in “${label}” to continue.`);
    window.setTimeout(() => {
      const box = document.querySelector<HTMLElement>(`[data-for="${name}"]`); // the JD page edits in place: go to that part
      const el = box?.querySelector<HTMLElement>("textarea:not([hidden])") ?? document.querySelector<HTMLElement>(`[name="${name}"]`);
      (box ?? el)?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
    }, 50);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setErr("");
    setSaved(false);
    if (mode === "builder") return void build(fd);
    const publish = mode === "jd" && publishRef.current;
    if (publish) {
      // Publishing needs a complete JD: nothing is saved or published until every part is filled.
      const m = firstMissing(fd, [["summary", "Job description"], ["required", "Key skills"], ["responsibilities", "Roles & responsibilities"], ["requirements", "Requirements"], ["benefits", "Benefits"]]);
      if (m) return stopAt(m);
    }
    setPublishing(publish);
    if (publish) fd.set("status", "open");
    start(async () => {
      const r = await savePosition(fd);
      if (!r.ok) return setErr(r.error);
      setSaved(true);
      if (publish) return router.push(`/hr/positions/${r.id}/questions`);
      if (mode === "flow") {
        return router.push(`/hr/positions/${r.id}/flow`); // settings saved: see how it all runs as a workflow
      }
      router.refresh();
    });
  }

  // JD Builder: HR gives the job details and two lines about the role; the AI writes the JD, saved as a draft to review.
  async function build(fd: FormData) {
    const title = String(fd.get("title") ?? "").trim();
    const m = firstMissing(fd, [["company", "Company name"], ["title", "Job title"], ["openings", "Job openings"], ["location", "Job location"]]);
    if (m) return stopAt(m);
    if (title.length < 2) return stopAt(["title", "Job title"]);
    if (!String(fd.get("team") ?? "").trim()) fd.set("team", guessDept(title)); // not picked: take it from the job title
    setAiBusy(true);
    try {
      let summary = String(fd.get("summary") ?? "").trim();
      if (!summary) {
        const company = String(fd.get("company") ?? "").trim();
        const site = String(fd.get("website") ?? "").trim();
        const bits = [
          `The hiring company is "${company}"${site ? ` (website: ${site})` : ""}. Write the JD for what this company does and needs.${site ? "" : " No website was given: if you know this company (what it does, its products, scale, culture), use that knowledge to fit the duties, tools and tone; if you do not know it, write a general JD and do not invent facts."}`,
          `Department: ${fd.get("team")}. ${fd.get("employmentType")}, ${fd.get("workMode")}, ${fd.get("location")}. Experience ${String(fd.get("expMin") ?? "").trim() || 0}–${String(fd.get("expMax") ?? "").trim() || 3} years. ${fd.get("openings")} opening(s).`,
          String(fd.get("describe") ?? "").trim(),
        ].filter(Boolean);
        setAiNote(site ? "Reading the company website…" : "");
        const r = await buildJd(title, bits.join("\n"), site, company);
        setAiNote("");
        if (!r.ok) return setErr(r.error);
        const dr = r.draft;
        // The website said who the company is and how to reach it: fill those in unless HR already typed them.
        if (r.contact?.about && !String(fd.get("aboutCompany") ?? "").trim()) fd.set("aboutCompany", r.contact.about);
        if (r.contact?.phone && !String(fd.get("hrPhone") ?? "").trim()) fd.set("hrPhone", r.contact.phone);
        // The AI gave nothing back (no credit, offline...): save nothing, keep HR on this form.
        if (!dr.summary.trim() || !dr.responsibilities.length || !dr.requirements.length) return setErr("The AI could not write the JD right now, so nothing was saved. Add a few lines under “Describe the role” and try again in a moment.");
        fd.set("summary", dr.summary);
        fd.set("responsibilities", dr.responsibilities.join("\n"));
        fd.set("requirements", dr.requirements.join("\n"));
        fd.set("benefits", dr.benefits.join("\n"));
        fd.set("required", (dr.required.length ? dr.required : [title]).join(", "));
        fd.set("preferred", "");
        if (!teamTouched.current && !p) { const ai = toDept(dr.team); if (ai) fd.set("team", ai); } // the AI read the whole role: its department is the best guess unless HR picked one by hand
        summary = dr.summary;
      }
      if (!String(fd.get("required") ?? "").trim()) fd.set("required", title); // HR adds the real key skills on the JD step
      fd.set("status", p?.status ?? "closed"); // a new job is a draft until HR publishes it; an edited one keeps its status
      const r = await savePosition(fd);
      if (!r.ok) return setErr(r.error);
      router.push(`/hr/positions/${r.id}`);
    } finally {
      setAiBusy(false);
    }
  }

  const last = vis[vis.length - 1];
  function next() {
    if (step === 1 && mode !== "builder") {
      const title = (document.querySelector('input[name="title"]') as HTMLInputElement | null)?.value.trim();
      if (!title) return setErr("Enter the job title first.");
    }
    setErr("");
    setStep((v) => vis[Math.min(vis.length - 1, vis.indexOf(v) + 1)]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function back() {
    setErr("");
    setStep((v) => vis[Math.max(0, vis.indexOf(v) - 1)]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <form
      onInput={(e) => {
        const t = e.target as HTMLInputElement;
        if (mode !== "builder") return;
        if (t.name === "team") teamTouched.current = true;
        if (t.name === "title" && !teamTouched.current) {
          const sel = e.currentTarget.elements.namedItem("team") as HTMLInputElement | null;
          const g = guessDept(t.value);
          if (sel && g) sel.value = g;
        }
      }}
      onSubmit={submit}
      onKeyDown={(e) => { if (e.key === "Enter" && step < last && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); next(); } }} className="mt-8">
      {vis.length > 1 && mode !== "flow" && (
        <>
          <ol className="mb-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
            {vis.map((n, i) => {
              const on = n === step;
              return (
                <li key={n} className="shrink-0">
                  <button type="button" onClick={() => setStep(n)} className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${on ? "bg-ink text-white" : n < step ? "bg-brand-50 text-brand-700" : "bg-white text-ink/55 ring-1 ring-ink/10 hover:ring-brand-300"}`}>
                    <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${on ? "bg-white/25" : "bg-white"}`}>{i + 1}</span>
                    {NAMES[n - 1]}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-ink/10"><div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${((vis.indexOf(step) + 1) / vis.length) * 100}%` }} /></div>
        </>
      )}
      <div className="space-y-6">
      <input type="hidden" name="id" value={p?.id ?? ""} />

      <Section active={step} n={1} badge="" flat title="Job details" sub="">
        <div className="divide-y divide-ink/10 rounded-2xl border border-ink/10 bg-white px-4 py-6 shadow-sm sm:px-9 sm:py-9">
        <FormCard icon="M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M9 13h.01M9 17h.01M15 9h.01M15 13h.01M15 17h.01" title="Company" sub="The AI reads the website so the JD fits what you do.">
          <Field name="company" title="Company name *" def={c.company} />
          <Field name="website" title="Company website" def={c.website} help="Optional. Adds company context to the JD." />
        </FormCard>

        <FormCard icon="M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2zM16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2" title="The role" sub="What you are hiring for.">
          <Field name="title" title="Job title *" def={d?.title} wide />
          {mode === "builder" && !p && (
            <label className={`${label} sm:col-span-2`}>
              <span>Describe the role <span className="font-normal text-ink/40">(optional, but it makes the JD better)</span></span>
              <textarea name="describe" rows={3} placeholder="e.g. Manage digital marketing for assigned clients, run campaigns and reports, 5-day week, flexible timings." className={input} />
            </label>
          )}
          <DeptField def={d?.team ?? ""} />
          <Segmented name="employmentType" title="Employment type" def={d?.employmentType ?? "Full-time"} options={[["Full-time", "Full-time"], ["Part-time", "Part-time"], ["Contract", "Contract"], ["Internship", "Internship"]]} />
        </FormCard>

        <FormCard icon="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" title="Work details" sub="Where the job is and the experience you need.">
          <Segmented name="workMode" title="Work mode" def={c.workMode} options={[["On-site", "On-site"], ["Hybrid", "Hybrid"], ["Remote", "Remote"]]} />
          <Field name="openings" title="Job openings *" digits={3} def={c.openings} placeholder="1" />
          <LocationField def={c.location} />
          <ExperienceRange unit={c.experienceUnit} min={c.experienceUnit === "months" ? c.experienceFrom : d?.experienceMin ?? ""} max={c.experienceUnit === "months" ? c.experienceTo : d?.experienceMax ?? ""} />
        </FormCard>

        <FormCard icon="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" title="Compensation" sub="Optional. Shown to candidates on the job.">
          <SalaryRange def={c.salary} period={c.salaryPeriod} />
        </FormCard>
        </div>

        {mode === "builder" ? <input type="hidden" name="status" value={p?.status ?? "closed"} /> : <Choice name="status" title="Status" def={p?.status ?? "closed"} options={[["open", "Open: accepting applications"], ["closed", "Draft / closed"]]} />}
        {mode === "builder" && (
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-ink/12 bg-white p-5">
            <div className="min-w-0 flex-1 text-sm text-ink/65"><b className="text-ink">Next:</b> the AI writes the job description from these details. You review and edit it on the next page.</div>
            <button disabled={aiBusy} className="btn-sheen inline-flex items-center gap-2 rounded-lg bg-brand-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60">
              {false && <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" /></svg>}
              {aiBusy ? (p ? "Saving…" : aiNote || "Writing the JD…") : p ? "Save and continue →" : "Generate JD with AI"}
            </button>
            {err && <p className="w-full text-sm text-red-600">{err}</p>}
          </div>
        )}
      </Section>

      <Section active={step} n={2} badge="" flat title="Job description" sub="Written by the AI from the job details. Edit it right on the page, then publish.">
        {mode === "jd" && p ? (
          <div className="sm:col-span-2">
            <JobPage
              title={p.title}
              company={c.company}
              department={p.team}
              employmentType={p.employmentType}
              workMode={c.workMode}
              location={c.location}
              experience={experienceText(p.experienceMin, p.experienceMax, c)}
              salary={salaryText(c)}
              openings={String(c.openings ?? "")}
              status={p.status}
              builderHref={`/hr/positions/${p.id}/builder`}
              summary={d?.summary ?? ""}
              skills={d?.requiredSkills?.join(", ") ?? ""}
              duties={d?.responsibilities ?? []}
              reqs={c.requirements}
              perks={c.benefits}
              about={c.aboutCompany}
              hrPhone={c.hrPhone}
              website={c.website}
            />
          </div>
        ) : (
          <>
            <Area name="summary" title="Job description (2–3 lines)" def={d?.summary} rows={3} help="Short and clear: what the person does and what you need." />
            <Area name="required" title="Key skills *" def={d?.requiredSkills?.join(", ")} help="Comma separated. The resume is matched against these." rows={1} />
            <Area name="responsibilities" title="Roles & responsibilities" def={d?.responsibilities?.join("\n")} rows={7} help="One per line; they are numbered for candidates." />
            <Area name="requirements" title="Requirements" def={c.requirements.join("\n")} rows={4} help="One per line: experience, skills, qualities." />
            <Area name="benefits" title="Benefits" def={c.benefits.join("\n")} rows={3} help="One per line." />
          </>
        )}
        {/* kept in the form so nothing is lost, but the JD step does not show these */}
        <div className="hidden">
          <Area name="preferred" title="Good-to-have skills" def={d?.preferredSkills?.join(", ")} rows={1} />
          <Area name="synonyms" title="Synonyms" def={c.synonyms.map((g) => g.join(", ")).join("\n")} rows={1} />
          <Choice name="education" title="Minimum education" def={c.education} options={[["any", "Any"], ["diploma", "Diploma"], ["bachelor", "Bachelor's"], ["master", "Master's"]]} />
        </div>
      </Section>

      <Section flow={mode === "flow" ? "CV" : undefined} active={step} n={4} badge="" tag="Criteria" title="Resume screening" sub="Before the interview: every resume gets a score out of 10, and that score decides who can book Round 1.">
        <Tip title="How resume screening works">
          Each resume is scored out of 10 against your JD. Resumes at or above the <b>cutoff</b> can book Round 1 straight away. Resumes between <b>HR review from</b> and the cutoff wait for you to decide. Anything lower is not shortlisted. The four <b>weights</b> say what matters most when the score is worked out.
        </Tip>
        <Group title="Who gets shortlisted" />
        <Field name="cutoff10" title="Cutoff score" info="Resumes with this score (out of 10) or higher are shortlisted and see the “Schedule interview” button. Example: 7 means 7/10 and above can book Round 1." type="number" step="0.5" min={0} max={10} def={c.screening.cutoff10} help="e.g. 7 → 7/10 and above can book Round 1." />
        <Field name="reviewFrom10" title="HR review from" info="Resumes scoring from this number up to just below the cutoff are sent to you to review by hand. Below this number the applicant is not shortlisted." type="number" step="0.5" min={0} max={10} def={c.screening.reviewFrom10} help="Between this and the cutoff: HR reviews. Below: not shortlisted." />
        <Group title="What counts in the score (weights)" />
        <Field name="wSkills" title="Skills" info="How much the match with the key skills of your JD counts. A higher weight means skills decide more of the score." type="number" min={0} max={100} def={c.screening.weights.skills} />
        <Field name="wExperience" title="Experience" info="How much the years of experience, compared with the range in your JD, count." type="number" min={0} max={100} def={c.screening.weights.experience} />
        <Field name="wProjects" title="Projects and JD keywords" info="How much projects and words from your JD found in the resume count." type="number" min={0} max={100} def={c.screening.weights.projects} />
        <Field name="wEducation" title="Education" info="How much the education counts, against the minimum education you chose." type="number" min={0} max={100} def={c.screening.weights.education} />
      </Section>

      <Section flow={mode === "flow" ? "R1" : undefined} active={step} n={5} badge="" tag="Criteria" title={`Round 1 · ${c.roundNames.technical}`} sub="The AI interview on the skills of this job.">
        <Tip title="Round 1 criteria">
          Choose <b>how</b> the interview is held, <b>when</b> the applicant has to book it, and <b>what happens after</b>. The number of questions and the time come from your Interview Questions, and the difficulty level comes from the Question settings, so you do not set them here.
        </Tip>
        <Group title="How and when" />
        <Choice name="tMode" title="Interview type" info="Video: the AI interviewer talks to the candidate on camera. Telephonic: a voice-only call. Survey form: the candidate types the answers in a form, with no live interviewer." def={c.rounds.technical.mode} options={[["video", "Video"], ["phone", "Phone call"], ["form", "Survey form"]]} />
        <Duration name="tBook" title="Time to book Round 1" info="After the applicant is shortlisted, how long (hours or days) they get to pick a time slot for this round. “Any time” means no limit." def={String(c.rounds.technical.bookWithinDays)} zero="Any time (no limit)" maxDays={30} />
        {c.blocks.some((b) => b.round === "technical" && b.questions.length) ? (
          <>
            <Total title="Questions" info="Counted from your question blocks on the Interview Questions page (Skill-based and Technical)." value={String(t.questions)} />
            <Total title="Interview time" info="The sum of the time set on each question. It is also the booking length and the timer in the interview." value={`${t.minutes} min`} />
          </>
        ) : (
          <>
            <Field name="tQuestions" title="Number of questions" type="number" min={1} max={40} def={t.questions} />
            <Field name="tMinutes" title="Interview time (minutes)" type="number" min={1} max={240} def={t.minutes} help="Booking length and the timer in the AI interview." />
          </>
        )}
        <Group title="Passing" />
        <Field name="tPassMark" title="Passing score (/10)" info="The weighted average of all answers in this round. Below this number the applicant is rejected." type="number" step="0.5" min={0} max={10} def={t.passMark} />
        <Group title="Round 2 invite (after Round 1)" />
        <Choice name="tNextRound" title="Who sends the Round 2 invite?" info="Automatic: a passing applicant gets the Round 2 invite by email on their own. HR approves: nobody moves on until you approve them on the Applicants page." def={t.nextRound} options={[["auto", "Sent automatically to those who pass"], ["hr_approves", "Only after I approve the applicant"]]} />
        <Duration name="tNext" title="Send the Round 2 mail" info="How long after the Round 1 result the Round 2 invite mail goes out. “Right away” sends it as soon as the result is in; a delay in hours or days gives you time to look at the results first." def={String(c.rounds.technical.nextDelayDays)} zero="Right away" maxDays={14} />
        <input type="hidden" name="reqMilestones" value={c.nextInterview.requireMilestones ? "on" : "off"} />
        <input type="hidden" name="reqMins" value={c.nextInterview.requireQuestionMins ? "on" : "off"} />
      </Section>

      <Section flow={mode === "flow" ? "R2" : undefined} active={step} n={6} badge="" tag="Criteria" title={`Round 2 · ${c.roundNames.hr}`} sub="Communication, motivation, notice period, salary and culture fit. You can switch it off.">
        <Tip title="Round 2 criteria">
          The Discovery Call is the HR round. Choose <b>how</b> it is held and <b>when</b> the applicant has to book it. Round 2 is the last round, so the pass mark decides Selected or Rejected. Switch it <b>Off</b> to skip it.
        </Tip>
        <Group title="How and when" />
        <Choice name="hEnabled" title="Round 2" info="On: the applicant gets this round after Round 1. Off: Round 2 is skipped." def={h.enabled === false ? "off" : "on"} options={[["on", "On: run the Discovery Call"], ["off", "Off: skip Round 2"]]} />
        <Choice name="hMode" title="Interview type" info="Video: the AI interviewer talks to the candidate on camera. Telephonic: a voice-only call. Survey form: the candidate types the answers in a form." def={c.rounds.hr.mode} options={[["video", "Video"], ["phone", "Phone call"], ["form", "Survey form"]]} />
        <Duration name="hResult" title="Send result after" info="After HR selects or rejects an applicant, how long (hours or days) before the result mail goes to them. A selection mail says the company HR will contact them for the next steps and onboarding." def={String(c.rounds.hr.resultDelayDays)} zero="At once" maxDays={14} />
        {c.blocks.some((b) => b.round === "hr" && b.questions.length) ? (
          <>
            <Total title="Number of questions" info="Counted from your question blocks on the Interview Questions page." value={String(h.questions)} />
            <Total title="Interview time" info="The sum of the time set on each question." value={`${h.minutes} min`} />
          </>
        ) : (
          <>
            <Field name="hQuestions" title="Number of questions" type="number" min={1} max={40} def={h.questions} />
            <Field name="hMinutes" title="Interview time (minutes)" type="number" min={1} max={240} def={h.minutes} />
          </>
        )}
        <Group title="Passing" />
        <Field name="hPassMark" title="Pass mark (/10)" info="The weighted average of all answers in this round. At or above it the applicant is Selected, below it Rejected. You can still change the result on the dashboard." type="number" step="0.5" min={0} max={10} def={h.passMark} />
        {c.extraRounds[0] && (
          <>
            <Group title="Round 3 invite (after Round 2)" />
            <Duration name="x1Invite" title="Send the Round 3 mail" info="How long after the Round 2 result the Round 3 invite mail goes out. “Right away” sends it as soon as the result is in." def={String(c.extraRounds[0].inviteDays)} zero="Right away" maxDays={14} />
          </>
        )}
      </Section>

      <Section flow={mode === "flow" ? "Slot" : undefined} active={step} n={3} badge="" tag="Setup" title="Interview settings" sub="The language, time zone and length of the interviews, for Round 1 and Round 2.">
        <Tip title="Interview settings">
          Choose the <b>language</b> the interview is held in, the <b>time zone</b> your interview hours are set in, and how long each interview is. Candidates see the slots in their own time zone, so HR in any country can use this. Set your working days and hours on the <a href="/hr/availability" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">Availability page ↗</a>.
        </Tip>
        <Group title="Language and time" />
        <Choice name="interviewLanguage" title="Interview language" info="The language the AI asks and the candidate answers in." def={c.interviewLanguage} options={INTERVIEW_LANGUAGES.map((x) => [x, x])} />
        <Choice name="timezone" title="Time zone" info="The time zone new interview hours start in. Candidates see slots in their own time zone." def={c.timezone} options={TIMEZONES} />
        <Choice name="slotMinutes" title="Interview duration" info="A fixed length for every interview booking. Auto uses the total time of your questions." def={String(c.slotMinutes)} options={SLOT_MINUTES.map((m) => [String(m), m === 0 ? (autoMin ? `Auto: ${autoMin} minutes (total of your questions)` : "Auto (from the questions)") : `${m} minutes`])} />
      </Section>

      </div>

      <div hidden={mode === "builder"} className="sticky bottom-4 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-ink/10 bg-white/95 p-4 shadow-[0_8px_30px_-8px_rgba(16,24,40,0.18)] backdrop-blur">
        {mode !== "flow" && step !== vis[0] && <button type="button" onClick={back} className="rounded-xl border border-ink/15 px-5 py-3 text-sm font-semibold text-ink/70 transition hover:border-brand-300">← Back</button>}
        <div className="mr-auto min-w-0">
          {err && <p className="text-sm text-red-600">{err}</p>}
          {saved && !err && <p className="text-sm text-emerald-700">Saved.</p>}
        </div>
        {mode === "jd" && (
          <>
            <button disabled={pending} onClick={() => { publishRef.current = false; }} className="rounded-xl border border-ink/15 px-5 py-3 text-sm font-semibold text-ink/80 transition hover:border-brand-300 disabled:opacity-60">{pending && !publishing ? "Saving…" : "Save draft"}</button>
            <button disabled={pending} onClick={() => { publishRef.current = true; }} className="btn-sheen rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-60">{pending && publishing ? "Publishing…" : "Publish JD & continue →"}</button>
          </>
        )}
        {mode === "flow" && (
          <>
            <button disabled={pending} className="btn-sheen rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-60">{pending ? "Saving…" : "Save interview flow"}</button>
          </>
        )}
      </div>
    </form>
  );
}
