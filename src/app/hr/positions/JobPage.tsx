"use client";
// The JD as candidates will read it, laid out like a real job page. Every part is edited in place:
// click any text and type. The values go to the form through hidden fields, so saving works as before.
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { Info } from "./Info";

/** A text box that looks like plain text and grows with what is typed. */
function AutoText({ value, onChange, placeholder, className = "", inputRef, ...rest }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; inputRef?: (el: HTMLTextAreaElement | null) => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => { el.style.height = "0px"; el.style.height = `${el.scrollHeight + 2}px`; };
    fit();
    const ro = new ResizeObserver(fit); // the width changes (window, fonts): fit the height again so no text is cut
    ro.observe(el);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [value]);
  return (
    <textarea
      ref={(el) => { ref.current = el; inputRef?.(el); }}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      {...rest}
      className={`block w-full resize-none overflow-hidden rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 outline-none transition placeholder:text-ink/30 hover:border-brand-200 hover:bg-brand-50/40 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-100 ${className}`}
    />
  );
}

/** A bullet list where each point is edited in place: Enter adds a point, Backspace on an empty one removes it. */
function PointList({ name, title, items, setItems, hint, info }: { name: string; title: string; items: string[]; setItems: (v: string[]) => void; hint: string; info: string }) {
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const focusAt = (i: number) => window.setTimeout(() => refs.current[i]?.focus(), 30);
  const set = (i: number, v: string) => setItems(items.map((x, j) => (j === i ? v : x)));
  const add = (at: number) => { const n = [...items]; n.splice(at, 0, ""); setItems(n); focusAt(at); };
  return (
    <section data-for={name} className="mt-10">
      <h2 className="flex items-center text-[15px] font-extrabold uppercase tracking-wide text-ink">{title}:<Info title={title}>{info}</Info></h2>
      <span className="mt-1.5 block h-1 w-9 rounded-full bg-brand-600" />
      <ul className="mt-4 space-y-1">
        {items.map((it, i) => (
          <li key={i} className="group relative flex items-start gap-1">
            <span aria-hidden className="mt-[0.95rem] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
            <AutoText
              value={it}
              onChange={(v) => set(i, v)}
              placeholder="Type a point"
              aria-label={`${title} point ${i + 1}`}
              className="text-[15px] leading-relaxed text-ink/80"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); add(i + 1); }
                if (e.key === "Backspace" && !it && items.length > 1) { e.preventDefault(); setItems(items.filter((_, j) => j !== i)); focusAt(Math.max(0, i - 1)); }
              }}
              inputRef={(el) => { refs.current[i] = el; }}
            />
            <button type="button" onClick={() => setItems(items.length > 1 ? items.filter((_, j) => j !== i) : [""])} aria-label="Remove this point" title="Remove this point" className="mt-2 grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink/30 opacity-0 transition hover:bg-red-50 hover:text-red-600 focus:opacity-100 group-hover:opacity-100">×</button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => add(items.length)} className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-100"><span className="leading-none">+</span> Add point</button>
        <span className="text-[11px] text-ink/40">{hint}</span>
      </div>
      <textarea hidden readOnly name={name} value={items.map((x) => x.trim()).filter(Boolean).join("\n")} />
    </section>
  );
}

/** Copies a typed value into the form's own field of the same name (they sit hidden on this page), so Save keeps it. */
function mirror(name: string, v: string) {
  const el = document.querySelector<HTMLInputElement>(`form input[name="${name}"]`);
  if (el) el.value = v;
}

/** A plain one-line box that sits inside a card. */
function Box({ value, onChange, placeholder, label, inputMode }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; inputMode?: "tel" | "numeric" }) {
  return <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} inputMode={inputMode} className="mt-1 w-full rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 text-[15px] text-ink/80 outline-none transition placeholder:text-ink/35 hover:border-brand-200 focus:border-brand-500 focus:bg-white" />;
}

export function JobPage({ title, company, department, employmentType, workMode, location, experience, salary, openings, status, builderHref, summary: summary0, skills: skills0, duties, reqs, perks, about, hrPhone, website }: {
  title: string; company: string; department: string; employmentType: string; workMode: string; location: string; experience: string; salary: string; openings: string; status: "open" | "closed"; builderHref: string;
  summary: string; skills: string; duties: string[]; reqs: string[]; perks: string[]; about: string; hrPhone: string; website: string;
}) {
  const [phone, setPhone] = useState(hrPhone);
  const [web, setWeb] = useState(website);
  const [open, setOpen] = useState(openings);
  const [loc, setLoc] = useState(location);
  const [summary, setSummary] = useState(summary0);
  const [skills, setSkills] = useState(skills0);
  const [d, setD] = useState(duties.length ? duties : [""]);
  const [r, setR] = useState(reqs.length ? reqs : [""]);
  const [b, setB] = useState(perks.length ? perks : [""]);
  const chips = skills.split(",").map((x) => x.trim()).filter(Boolean);
  const meta = [department, employmentType, workMode, experience, salary].filter(Boolean);

  return (
    <div className="mt-6 overflow-hidden rounded-3xl border border-brand-100/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_18px_40px_-18px_rgba(79,70,229,0.18)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-100/70 bg-brand-50/50 px-6 py-3 text-[13px] text-ink/65 sm:px-10">
        <span />
        <Link href={builderHref} className="font-semibold text-brand-700 hover:underline">Change job details →</Link>
      </div>

      <div className="px-6 pb-10 pt-8 sm:px-10">
        <header className="mb-8 border-b border-brand-100/70 pb-6">
          {company && <p className="text-sm font-bold uppercase tracking-[0.14em] text-brand-600">{company}</p>}
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{title}</h1>
          {meta.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{meta.map((m) => <span key={m} className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700 ring-1 ring-brand-100">{m}</span>)}</div>}
        </header>
        <div data-for="summary">
          <AutoText name="summary" value={summary} onChange={setSummary} placeholder="Write 2–3 lines: what the person does and what the team needs." aria-label="Job description" className="text-[17px] leading-relaxed text-ink/85" />
        </div>

        <PointList name="responsibilities" title="Roles & Responsibilities" items={d} setItems={setD} hint="Start each point with an action verb." info="What the person will do every day. Candidates read this list, so keep each point short and clear." />
        <PointList name="requirements" title="Requirements" items={r} setItems={setR} hint="Experience, skills and qualities you need." info="What the candidate must bring: years of experience, tools, skills and one soft skill." />
        <section data-for="required" className="mt-10">
          <h2 className="flex flex-wrap items-center gap-x-3 text-[15px] font-extrabold uppercase tracking-wide text-ink">Key skills<Info title="Key skills">The must-have skills. Every resume is matched against these, so write the real ones, separated by commas.</Info></h2>
          <span className="mt-1.5 block h-1 w-9 rounded-full bg-brand-600" />
          <div className="mt-4 flex flex-wrap gap-2">
            {chips.length === 0 && <span className="text-sm text-ink/40">No skills yet.</span>}
            {chips.map((c) => <span key={c} className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700 ring-1 ring-brand-100">{c}</span>)}
          </div>
          <AutoText name="required" value={skills} onChange={setSkills} placeholder="e.g. Python, SQL, client handling" aria-label="Key skills, separated by commas" className="mt-3 text-sm text-ink/80" />
          <p className="px-2.5 text-xs text-ink/45">Separate with commas. Resumes are matched against these.</p>
        </section>

        <PointList name="benefits" title="Benefits" items={b} setItems={setB} hint="Only perks you really offer." info="What the company offers: pay, learning, culture, flexibility. Write only what is true." />

        {about && (
          <section className="mt-10">
            <h2 className="text-[15px] font-extrabold uppercase tracking-wide text-ink">About the company:</h2>
            <span className="mt-1.5 block h-1 w-9 rounded-full bg-brand-600" />
            <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-ink/75">{about}</p>
          </section>
        )}
        <section className="mt-6 rounded-2xl border border-brand-100 bg-brand-50/40 px-5 py-4">
          <h2 className="text-[15px] font-extrabold uppercase tracking-wide text-ink">HR contact:</h2>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <Box value={phone} onChange={(v) => { setPhone(v); mirror("hrPhone", v); }} placeholder="HR phone number" label="HR phone number" inputMode="tel" />
            <Box value={web} onChange={(v) => { setWeb(v); mirror("website", v); }} placeholder="Company website" label="Company website" />
          </div>
          <input type="hidden" name="hrPhone" value={phone} />
        </section>
        <section className="mt-4 rounded-2xl border border-brand-100 bg-brand-50/40 px-5 py-4">
          <h2 className="text-[15px] font-extrabold uppercase tracking-wide text-ink">No. of Openings:</h2>
          <Box value={open} onChange={(v) => { const x = v.replace(/\D/g, "").slice(0, 3); setOpen(x); mirror("openings", x); }} placeholder="e.g. 3" label="Number of openings" inputMode="numeric" />
        </section>
        <section className="mt-4 rounded-2xl border border-brand-100 bg-brand-50/40 px-5 py-4">
          <h2 className="text-[15px] font-extrabold uppercase tracking-wide text-ink">Job Location:</h2>
          <Box value={loc} onChange={(v) => { setLoc(v); mirror("location", v); }} placeholder="e.g. Gurugram" label="Job location" />
        </section>
      </div>
    </div>
  );
}
