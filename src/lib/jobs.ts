// Job type + the starter jobs that are seeded into the database on first run.
// After that, HR creates and manages jobs from the dashboard (/hr/jobs).

export type Job = {
  id: string;
  title: string;
  team: string;
  location: string;
  mode: "On-site" | "Hybrid" | "Remote";
  employmentType?: "Full-time" | "Part-time" | "Contract" | "Internship"; // shown on the scheduling page
  experience: { min: number; max: number };
  salary: string;
  requiredSkills: string[];
  preferredSkills: string[];
  summary: string;
  responsibilities: string[];
  postedDaysAgo: number;
  status?: "open" | "closed";
};

export const SEED_JOBS: Job[] = [
  {
    id: "ai-engineer",
    title: "AI Engineer",
    team: "AI & Research",
    location: "Gurugram, India",
    mode: "Hybrid",
    employmentType: "Full-time",
    experience: { min: 0, max: 2 },
    salary: "₹6 – 10 LPA",
    requiredSkills: ["Python", "Machine Learning", "LLM"],
    preferredSkills: ["NLP", "SQL", "LangChain"],
    summary:
      "Build LLM-powered features: resume understanding, adaptive interview agents and evidence-based scoring.",
    responsibilities: [
      "Design prompts, chains and evaluation sets for LLM features",
      "Train and fine-tune ML models for ranking and classification",
      "Ship production APIs with the backend team",
    ],
    postedDaysAgo: 2,
  },
  {
    id: "data-analyst",
    title: "Data Analyst",
    team: "Analytics",
    location: "Gurugram, India",
    mode: "On-site",
    employmentType: "Full-time",
    experience: { min: 0, max: 2 },
    salary: "₹4 – 7 LPA",
    requiredSkills: ["SQL", "Excel", "Statistics"],
    preferredSkills: ["Python", "Power BI", "Tableau"],
    summary:
      "Turn hiring data into insight: funnels, skill-gap trends and job-wise candidate quality dashboards.",
    responsibilities: [
      "Own the HR analytics dashboard metrics",
      "Write SQL to analyse hiring funnels",
      "Present findings to recruiters and leadership",
    ],
    postedDaysAgo: 5,
  },
  {
    id: "full-stack-developer",
    title: "Full Stack Developer",
    team: "Product Engineering",
    location: "Gurugram, India",
    mode: "Hybrid",
    employmentType: "Full-time",
    experience: { min: 1, max: 3 },
    salary: "₹8 – 14 LPA",
    requiredSkills: ["React", "TypeScript", "Node.js"],
    preferredSkills: ["Next.js", "PostgreSQL", "Tailwind CSS"],
    summary:
      "Build the candidate and recruiter experience end to end with Next.js, TypeScript and a modern API layer.",
    responsibilities: [
      "Build polished, accessible UI in React / Next.js",
      "Design REST APIs and database schemas",
      "Own features from design to production",
    ],
    postedDaysAgo: 1,
  },
  {
    id: "python-developer",
    title: "Python Backend Developer",
    team: "Platform",
    location: "Gurugram, India",
    mode: "On-site",
    employmentType: "Full-time",
    experience: { min: 1, max: 3 },
    salary: "₹7 – 12 LPA",
    requiredSkills: ["Python", "SQL", "FastAPI"],
    preferredSkills: ["Django", "Docker", "Redis"],
    summary:
      "Build the scalable backend: resume parsing pipelines, interview sessions, scoring jobs and integrations.",
    responsibilities: [
      "Build FastAPI services and background workers",
      "Model data in PostgreSQL",
      "Containerise and deploy services",
    ],
    postedDaysAgo: 3,
  },
  {
    id: "ui-ux-designer",
    title: "UI / UX Designer",
    team: "Design",
    location: "Gurugram, India",
    mode: "Hybrid",
    employmentType: "Full-time",
    experience: { min: 0, max: 2 },
    salary: "₹5 – 8 LPA",
    requiredSkills: ["Figma", "UI Design", "Prototyping"],
    preferredSkills: ["User Research", "Design Systems", "Illustrator"],
    summary:
      "Design a hiring experience candidates actually enjoy — from the first application screen to feedback reports.",
    responsibilities: [
      "Design flows, wireframes and high-fidelity UI",
      "Run usability tests with candidates and recruiters",
      "Grow our design system",
    ],
    postedDaysAgo: 6,
  },
  {
    id: "qa-engineer",
    title: "QA Automation Engineer",
    team: "Quality",
    location: "Gurugram, India",
    mode: "On-site",
    employmentType: "Full-time",
    experience: { min: 0, max: 2 },
    salary: "₹4 – 7 LPA",
    requiredSkills: ["Testing", "Selenium", "API Testing"],
    preferredSkills: ["Python", "Playwright", "SQL"],
    summary:
      "Make sure every score, screen and interview works perfectly — automate tests across web and APIs.",
    responsibilities: [
      "Write and maintain automated UI and API tests",
      "Report and track defects",
      "Improve release quality gates",
    ],
    postedDaysAgo: 4,
  },
];

// Read helpers (static seed for now; swap for DB reads when /hr/jobs lands).
export const jobs: Job[] = SEED_JOBS.filter((j) => j.status !== "closed");
export function getJob(id: string): Job | undefined {
  return SEED_JOBS.find((j) => j.id === id);
}
