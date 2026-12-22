import { ProfessionalPortrait } from "@/app/interview/room/[id]/AiAvatar";
import { HeroPhoto } from "./HeroPhoto";

// Centre illustration (a student with a laptop) with floating step cards around it. Hidden on small screens.
const CARDS = [
  { t: "Your resume", d: "Upload it and get your match score", pos: "left-0 top-6", appear: "0.2s", float: "0s", icon: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" },
  { t: "AI interview", d: "Skill Showcase, then Discovery Call", pos: "right-0 top-2", appear: "0.45s", float: "0.4s", icon: "M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM6 11a6 6 0 0012 0M12 17v4" },
  { t: "Pick a time", d: "Choose a date that suits you", pos: "left-6 bottom-4", appear: "0.9s", float: "0.8s", icon: "M5 5h14v15H5zM5 10h14M9 3v4M15 3v4" },
  { t: "Clear result", d: "Score and feedback after each round", pos: "right-6 bottom-6", appear: "1.15s", float: "1.2s", icon: "M4 19V9M10 19V5M16 19v-8M22 19H2" },
];

export function HeroCluster() {
  return (
    <div className="relative mx-auto mt-10 hidden h-[400px] max-w-4xl lg:block" aria-hidden>
      <div className="rise absolute left-1/2 top-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full bg-slate-100 shadow-md ring-4 ring-white">
        <HeroPhoto>
          <ProfessionalPortrait />
        </HeroPhoto>
      </div>
      {CARDS.map((c) => (
        <div key={c.t} className={`rise absolute ${c.pos}`} style={{ animationDelay: c.appear }}>
          <div className="w-60 rounded-xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-200">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={c.icon} /></svg>
            </span>
            <p className="mt-2 text-sm font-bold text-slate-900">{c.t}</p>
            <p className="mt-0.5 text-xs text-slate-500">{c.d}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
