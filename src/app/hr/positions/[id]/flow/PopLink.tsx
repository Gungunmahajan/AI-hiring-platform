"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

// A card that opens its settings page in a popup (an iframe with the page header hidden) instead of leaving the flow.
export function PopLink({ href, title, only, tabs, className, style, children }: { href: string; title: string; only?: string; tabs?: { label: string; href: string; only?: string; round?: string; jump?: "settings" | "questions" }[]; className?: string; style?: CSSProperties; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [ti, setTi] = useState(0);
  const cur = tabs?.[ti], src = cur?.href ?? href, curOnly = cur ? cur.only : only, curRound = cur?.round, curJump = cur?.jump;
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const close = () => { setOpen(false); router.refresh(); }; // whatever was saved in the popup shows on the flow straight away
  // After a save: Settings goes straight on to the Questions tab (the popup stays open); the last tab closes the popup.
  const afterSave = () => { router.refresh(); if (tabs && ti < tabs.length - 1) setTi(ti + 1); else setOpen(false); };
  useEffect(() => { // saving sends the page back to the flow by an in-page jump, which fires no load event: so look for it
    if (!open) return;
    const t = setInterval(() => { try { if (/\/flow\/?$/.test(frame.current?.contentWindow?.location.pathname ?? "")) afterSave(); } catch { /* other site */ } }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, router, ti]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  const onFrame = (e: SyntheticEvent<HTMLIFrameElement>) => {
    try {
      const w = e.currentTarget.contentWindow, d = e.currentTarget.contentDocument;
      if (!w || !d) return;
      if (/\/flow\/?$/.test(w.location.pathname)) { afterSave(); return; } // saved: the page sent us back to the flow
      const st = d.createElement("style");
      st.textContent = "body>header,header.sticky,nav[aria-label='Job setup steps']{display:none!important}main{padding-top:16px!important}main>a:first-child{display:none!important}";
      if (curOnly === "apply" && /\/process\/?$/.test(w.location.pathname)) { // resume screening plus the one field that says when the Round 1 invite goes out
        st.textContent += "section[id^='s-']:not(#s-CV):not(#s-R1){display:none!important}";
        const trim = () => {
          const sec = d.getElementById("s-R1"), keep = d.querySelector<HTMLElement>("[name='tBook']")?.closest("label,div,fieldset") as HTMLElement | null;
          if (!sec || !keep) return;
          const wrap = (keep.closest("div.sm\\:col-span-2") as HTMLElement | null) ?? keep;
          sec.querySelectorAll<HTMLElement>("*").forEach((x) => { if (!x.hasAttribute("data-inv") && x !== wrap && !wrap.contains(x) && !x.contains(wrap)) x.style.display = "none"; });
          if (!sec.querySelector("[data-inv]")) { const h = d.createElement("p"); h.setAttribute("data-inv", "1"); h.textContent = "Round 1 invitation"; h.style.cssText = "font-weight:800;font-size:18px;margin:0 0 8px"; wrap.parentElement?.insertBefore(h, wrap); }
        };
        setTimeout(trim, 700); setTimeout(trim, 1600);
      } else if (curOnly && /\/process\/?$/.test(w.location.pathname)) st.textContent += `section[id^='s-']:not(#s-${curOnly}){display:none!important}`; // a round shows its own settings only
      if (curOnly === "R1" && /\/process\/?$/.test(w.location.pathname)) { // "Time to book Round 1" is set in the resume screening popup, not here (the field stays on the page so it still saves)
        const hideBook = () => { const f = d.querySelector<HTMLElement>("[name='tBook']"); const box = (f?.closest("div.sm\\:col-span-2") ?? f?.closest("label,div,fieldset")) as HTMLElement | null; if (box) box.style.display = "none"; };
        setTimeout(hideBook, 600); setTimeout(hideBook, 1400);
      }
      d.head.appendChild(st);
      if (curRound) { // the questions page holds every round: show this round only and keep "Save" from jumping on to the next one
        setTimeout(() => {
          const btns = [...d.querySelectorAll<HTMLElement>("button")];
          const chip = btns.find((b) => new RegExp(`^\\s*\\d?\\s*round\\s*${curRound}(?!\\d)`, "i").test(b.textContent || ""));
          const add = btns.find((b) => /^\+?\s*add round/i.test((b.textContent || "").trim()));
          if (chip) chip.click();
          let row: HTMLElement | null = add ?? null;
          while (row && chip && !row.contains(chip)) row = row.parentElement;
          if (row && row.parentElement && row.parentElement.tagName !== "FORM" && row.parentElement.children.length <= 2) row = row.parentElement;
          if (row) { row.style.display = "none"; if (row.parentElement && row.parentElement.children.length === 1) row.parentElement.style.display = "none"; }
          const save = btns.find((b) => /^save and (continue|finish)/i.test((b.textContent || "").trim()));
          if (save) { save.textContent = `Save Round ${curRound} questions`; save.addEventListener("click", () => setTimeout(() => chip?.click(), 1500)); }
        }, 800);
        if (curJump) setTimeout(() => { // an added round keeps its settings and questions on one page: bring the one asked for into view
          const h = [...d.querySelectorAll<HTMLElement>("h3")].find((x) => (curJump === "settings" ? /round\s*\d+\s*settings/i : /^questions$/i).test((x.textContent || "").trim()));
          h?.scrollIntoView({ block: "start" });
        }, 1500);
      }
      setTimeout(() => d.querySelectorAll("a").forEach((a) => { if ((a.textContent || "").trim().startsWith("Back to")) a.style.display = "none"; }), 1200);
    } catch { /* another site: leave it as it is */ }
  };
  return (
    <>
      <button type="button" onClick={() => { setTi(0); setOpen(true); }} className={className} style={style}>{children}</button>
      {open && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onClick={close}>
          <div role="dialog" aria-modal="true" aria-label={title} className="flex h-[86vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 px-7 py-4">
              <span className="text-xl font-extrabold text-slate-900">{title}</span>
              <button type="button" onClick={close} className="rounded-full border border-slate-200 px-3.5 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Close ✕</button>
            </div>
            {tabs && tabs.length > 1 && <div className="flex gap-1 border-b border-slate-200 px-7 pt-2">{tabs.map((t, q) => <button key={t.label} type="button" onClick={() => setTi(q)} className={`rounded-t-xl px-4 py-2 text-sm font-bold ${q === ti ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{t.label}</button>)}</div>}
            <iframe ref={frame} key={src} src={src} title={title} onLoad={onFrame} className="h-full w-full flex-1 border-0" />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
