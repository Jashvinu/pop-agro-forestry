import { existsSync, readFileSync } from "node:fs";

const failures = [];

function assertAbsent(file, phrases) {
  const text = readFileSync(file, "utf8");
  for (const phrase of phrases) {
    if (text.includes(phrase)) failures.push(`${file} still contains ${JSON.stringify(phrase)}`);
  }
}

if (existsSync("api")) failures.push("legacy api/ directory still exists");
if (existsSync("vercel.json")) failures.push("vercel.json still exists");

assertAbsent("src/services/api.ts", [
  "LEGACY_BASE",
  "VITE_API_BASE_URL",
  "/api/",
  "legacy",
]);

assertAbsent("src/vite-env.d.ts", ["VITE_API_BASE_URL"]);
assertAbsent("package.json", ["@vercel/node", "vercel:dev", "vercel dev"]);
assertAbsent("README.md", ["Vercel serverless", "Legacy Vercel", "vercel dev", "VITE_API_BASE_URL"]);
assertAbsent("backend_plan.md", ["Vercel serverless", "local/on-demand fallback", "VITE_API_BASE_URL"]);
assertAbsent("env.example", ["VITE_API_BASE_URL", "vercel dev"]);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(JSON.stringify({ ok: true, checked: "supabase-only-runtime" }, null, 2));
