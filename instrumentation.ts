import { checkEnv, envReport } from "@/lib/env-check";

// When a server starts, write any environment problems to the log (Vercel →
// Logs). Messages name the variable, never its value. The build already
// stopped for errors; this catches variables changed without a new build.
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const check = checkEnv(process.env, process.env.VERCEL === "1");
  const report = envReport(check);
  if (check.errors.length) console.error(report);
  else if (report) console.warn(report);
}
