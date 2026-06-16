import { readFileSync } from "node:fs";

const checks = [
  {
    file: "src/pages/DrawArea.tsx",
    absent: [
      "EXAMPLE_AREAS",
      "DEFAULT_VERTICES",
      "Sanje Candidate Site A",
      "example-sanje",
      "example-delhi",
    ],
  },
  {
    file: "supabase/functions/ai-report/index.ts",
    absent: [
      "successResponse",
      "legacy-vercel-fallback",
      "confidence_score: 0.25",
      "ready for the AI reporting layer",
      "deterministic-summary",
      "status = \"fallback\"",
    ],
  },
  {
    file: "src/services/api.ts",
    absent: [
      "LEGACY_BASE",
      "VITE_API_BASE_URL",
      "legacy",
    ],
  },
  {
    file: "src/pages/Overview.tsx",
    absent: [
      "HF biomass model hook",
      "Gemini report layer",
    ],
  },
];

const failures = [];

for (const check of checks) {
  const text = readFileSync(check.file, "utf8");
  for (const phrase of check.absent) {
    if (text.includes(phrase)) {
      failures.push(`${check.file} still contains ${JSON.stringify(phrase)}`);
    }
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(JSON.stringify({ ok: true, checked: checks.length }, null, 2));
