// Reads contact details from resume text: name, email, phone. Rule-based, no API key needed.
// Anything not found comes back as "" (the apply form then asks the candidate for it).

const NOT_NAME =
  /resume|curriculum|vitae|\bcv\b|profile|summary|objective|contact|email|phone|mobile|address|developer|engineer|manager|analyst|executive|designer|consultant|intern|accountant|university|college|institute|school|academy|campus|education|bachelor|master|diploma|technolog|solutions|pvt|private|limited|ltd|\binc\b|computer|science|b\.?tech|company|corporation|services|systems|software|labs?|group|bank|hospital|chandigarh|delhi|mumbai|bengaluru|bangalore|pune|hyderabad|chennai|kolkata|gurugram|gurgaon|noida|india|@|\d|http|www/i;
const HEADINGS = new Set(["education", "experience", "skills", "projects", "about", "career", "personal", "details", "work", "employment", "achievements", "certifications", "languages", "hobbies", "references", "declaration"]);

export function findEmail(text: string): string {
  const m = text.match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/);
  return m ? m[0].toLowerCase().replace(/\.$/, "") : "";
}

export function findPhone(text: string): string {
  for (const m of text.matchAll(/(?<![\w])(\+?\d[\d\s\-().]{8,17}\d)(?![\w])/g)) {
    const raw = m[1];
    const digits = raw.replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 13 && !/^(19|20)\d{2}\D+(19|20)\d{2}$/.test(raw.trim())) return raw.replace(/\s+/g, " ").trim();
  }
  return "";
}

const cap = (w: string) => (w === w.toUpperCase() && w.length <= 2 ? w : w[0].toUpperCase() + w.slice(1).toLowerCase());

export function findName(text: string, email: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s|•·,:\-]+|[\s|•·,:\-]+$/g, ""))
    .filter(Boolean);
  const ok = (line: string) => {
    let s = line.replace(/^name\s*[:\-]\s*/i, "").trim();
    s = s.split(/\s[-–|,]\s/)[0].trim(); // "Asha Verma - Frontend Developer" -> "Asha Verma"
    const words = s.split(/\s+/);
    if (words.length >= 2 && words.length <= 4 && !NOT_NAME.test(s) && words.every((w) => /^[A-Za-z][A-Za-z.'\-]*$/.test(w))) return words.map(cap).join(" ");
    return "";
  };
  const cands = lines.slice(0, 12).map(ok).filter(Boolean);
  // Several lines can look like a name (a university, a city...). Prefer the one that matches the email address.
  const local = email.split("@")[0].replace(/[^a-z]/gi, "").toLowerCase();
  if (local) {
    const hit = cands.find((n) => n.toLowerCase().split(" ").filter((w) => w.length > 2).some((w) => local.includes(w)));
    if (hit) return hit;
  }
  if (cands[0]) return cands[0];
  const first = (lines[0] ?? "").replace(/^name\s*[:\-]\s*/i, "").trim();
  if (/^[A-Za-z]{3,20}$/.test(first) && !NOT_NAME.test(first) && !HEADINGS.has(first.toLowerCase())) return cap(first);
  if (email) {
    const parts = email.split("@")[0].split(/[._\-]/).filter((p) => /^[a-z]{2,}$/i.test(p));
    if (parts.length >= 2) return parts.slice(0, 3).map(cap).join(" ");
  }
  return "";
}

export function contactDetails(text: string) {
  const email = findEmail(text);
  return { name: findName(text, email), email, phone: findPhone(text) };
}
