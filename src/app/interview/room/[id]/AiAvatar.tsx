// The AI interviewer: an illustrated person whose mouth moves while the AI is speaking.
export function AiAvatar({ speaking }: { speaking: boolean }) {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[300px] sm:max-w-[340px]">
      {speaking && <span className="speak-ring absolute -inset-3 rounded-full bg-blue-500/40" />}
      <div className="relative h-full w-full overflow-hidden rounded-full bg-gradient-to-b from-[#4a62ad] to-[#1b2650] shadow-2xl ring-4 ring-white/15">
        <svg viewBox="0 0 400 400" className="avatar-breathe h-full w-full" role="img" aria-label="AI interviewer">
          <Person speaking={speaking} />
        </svg>
      </div>
    </div>
  );
}

function Person({ speaking }: { speaking: boolean }) {
  return (
    <>
      {/* suit jacket, white shirt and tie */}
      <path d="M30 400c8-84 76-116 170-116s162 32 170 116z" fill="#1c2540" />
      <path d="M160 288l40 58 40-58z" fill="#f6f8fc" />
      <path d="M160 288l-34 40 22 72M240 288l34 40-22 72" stroke="#2c3a66" strokeWidth="7" fill="none" strokeLinejoin="round" />
      <path d="M192 322h16l7 62-15 14-15-14z" fill="#7c5fd6" />
      <path d="M188 306l12-10 12 10-12 14z" fill="#6a4fc0" />
      {/* neck */}
      <rect x="174" y="236" width="52" height="60" rx="20" fill="#c98f65" />
      <path d="M174 268q26 20 52 0v14q-26 20-52 0z" fill="#b57c55" opacity=".5" />
      {/* ears + head */}
      <ellipse cx="132" cy="180" rx="9" ry="15" fill="#c98f65" />
      <ellipse cx="268" cy="180" rx="9" ry="15" fill="#c98f65" />
      <ellipse cx="200" cy="172" rx="68" ry="82" fill="#d9a074" />
      {/* short neat hair */}
      <path d="M130 160c-6-56 28-88 72-88 46 0 76 30 66 88-8-24-24-40-48-44-28 4-56 6-90 44z" fill="#231c18" />
      {/* eyebrows */}
      <path d="M156 150q16-10 32-3M212 147q16-7 32 3" stroke="#231c18" strokeWidth="5.5" strokeLinecap="round" fill="none" />
      {/* eyes */}
      <g className="avatar-blink">
        <ellipse cx="174" cy="172" rx="11" ry="7.5" fill="#fff" />
        <circle cx="174" cy="172" r="5" fill="#2e2118" />
        <circle cx="176" cy="170" r="1.6" fill="#fff" />
      </g>
      <g className="avatar-blink">
        <ellipse cx="226" cy="172" rx="11" ry="7.5" fill="#fff" />
        <circle cx="226" cy="172" r="5" fill="#2e2118" />
        <circle cx="228" cy="170" r="1.6" fill="#fff" />
      </g>
      {/* glasses */}
      <g fill="none" stroke="#2b2b33" strokeWidth="3.5">
        <rect x="153" y="157" width="42" height="31" rx="12" />
        <rect x="205" y="157" width="42" height="31" rx="12" />
        <path d="M195 170h10M153 168l-20-4M247 168l20-4" />
      </g>
      {/* nose */}
      <path d="M200 182q-7 22 0 26 9 0 6-8" stroke="#b57c55" strokeWidth="3" strokeLinecap="round" fill="none" />
      {/* light stubble */}
      <path d="M150 214q50 56 100 0q-6 40-50 46q-44-6-50-46z" fill="#3a2d26" opacity=".12" />
      {/* mouth */}
      {speaking ? (
        <g className="avatar-mouth">
          <ellipse cx="200" cy="232" rx="16" ry="11" fill="#5e2430" />
          <rect x="189" y="223" width="22" height="5" rx="2" fill="#fff" />
        </g>
      ) : (
        <path d="M182 229q18 13 36 0" stroke="#8a4a3c" strokeWidth="5" strokeLinecap="round" fill="none" />
      )}
    </>
  );
}

// Wide office scene for the interview room: bookshelf, window, plant and the interviewer at a desk.
export function InterviewerScene({ speaking }: { speaking: boolean }) {
  const books = ["#c0504d", "#4f81bd", "#9bbb59", "#f2b134", "#7e6bc4", "#4aa3a2", "#d97b5e", "#5b6ea8"];
  return (
    <svg viewBox="0 0 640 360" className="h-full w-full" preserveAspectRatio="xMidYMid slice" role="img" aria-label="AI interviewer in an office">
      <defs>
        <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9edf7" />
          <stop offset="1" stopColor="#cfd6ea" />
        </linearGradient>
        <linearGradient id="win" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dff0ff" />
          <stop offset="1" stopColor="#f4f9ff" />
        </linearGradient>
      </defs>
      <rect width="640" height="360" fill="url(#wall)" />
      {/* window */}
      <rect x="440" y="36" width="150" height="170" rx="6" fill="url(#win)" stroke="#b8c2dc" strokeWidth="4" />
      <path d="M515 36v170M440 120h150" stroke="#b8c2dc" strokeWidth="3" />
      <path d="M452 200l40-46 28 30 34-54 36 70z" fill="#c9dcf0" opacity=".7" />
      {/* bookshelf */}
      <rect x="40" y="40" width="190" height="230" rx="4" fill="#8a6b4f" />
      {[0, 1, 2].map((row) => (
        <g key={row}>
          <rect x="48" y={48 + row * 74} width="174" height="64" fill="#a5835f" />
          {books.map((c, i) => (
            <rect key={i} x={54 + i * 20} y={(54 + row * 74) + (i % 3) * 3} width="14" height={52 - (i % 3) * 3} rx="1.5" fill={c} opacity={0.9 - row * 0.08} />
          ))}
        </g>
      ))}
      {/* plant */}
      <rect x="560" y="252" width="40" height="40" rx="6" fill="#b9693f" />
      <path d="M580 252c-30-20-34-52-22-78 10 26 20 44 22 78zM580 252c8-30 30-46 44-60-4 30-18 50-44 60zM580 252c-8-22-6-50 2-74 8 26 6 52-2 74z" fill="#5a9a5a" />
      {/* desk */}
      <rect x="0" y="292" width="640" height="68" fill="#b88a5c" />
      <rect x="0" y="292" width="640" height="8" fill="#9c744a" />
      {/* interviewer */}
      <g transform="translate(150 -6) scale(0.92)">
        <Person speaking={speaking} />
      </g>
      <rect x="0" y="330" width="640" height="30" fill="#000" opacity=".05" />
    </svg>
  );
}

// The same professional interviewer as a standalone portrait (used on the home page).
export function ProfessionalPortrait() {
  return (
    <svg viewBox="0 0 400 400" className="h-full w-full" role="img" aria-label="Professional interviewer">
      <Person speaking={false} />
    </svg>
  );
}
