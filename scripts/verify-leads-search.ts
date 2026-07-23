/**
 * Verifies that Leads search input is safely quoted for PostgREST `.or()`
 * and cannot inject additional filter conditions.
 *
 * Run: bun run scripts/verify-leads-search.ts
 */
import { buildIlikeOrExpression, MAX_SEARCH_LENGTH } from "../src/lib/leads.functions";

const COLUMNS = ["name", "business_name", "email", "phone_normalized"] as const;

const cases: string[] = [
  "Acme, Inc.",
  "A.B Systems",
  "Company (India)",
  "O'Reilly",
  "100% Growth",
  "underscore_test",
  "backslash\\",
  'double"quote',
  "x),status.eq.Won",
];

let failures = 0;

function check(name: string, ok: boolean, detail?: string) {
  const tag = ok ? "PASS" : "FAIL";
  if (!ok) failures++;
  console.log(`${tag}  ${name}${detail ? `  — ${detail}` : ""}`);
}

function splitTopLevelCommas(expr: string): string[] {
  const parts: string[] = [];
  let buf = "";
  let inQuotes = false;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]!;
    if (inQuotes) {
      buf += ch;
      if (ch === "\\" && i + 1 < expr.length) {
        buf += expr[++i];
      } else if (ch === '"') {
        inQuotes = false;
      }
    } else if (ch === '"') {
      inQuotes = true;
      buf += ch;
    } else if (ch === ",") {
      parts.push(buf);
      buf = "";
    } else {
      buf += ch;
    }
  }
  parts.push(buf);
  return parts;
}

for (const term of cases) {
  const expr = buildIlikeOrExpression(term, COLUMNS);
  const clauses = splitTopLevelCommas(expr);

  // Every column contributes one clause; injection would produce extras.
  check(
    `[${JSON.stringify(term)}] clause count = ${COLUMNS.length}`,
    clauses.length === COLUMNS.length,
    `got ${clauses.length}: ${expr}`,
  );

  // Each clause must match `col.ilike."<quoted pattern>"` with no unquoted
  // reserved characters leaking outside the double-quoted value.
  for (let i = 0; i < COLUMNS.length; i++) {
    const clause = clauses[i]!;
    const prefix = `${COLUMNS[i]}.ilike.`;
    const rest = clause.startsWith(prefix) ? clause.slice(prefix.length) : "";
    const startsQuoted = rest.startsWith('"');
    const endsQuoted = rest.endsWith('"');
    check(
      `[${JSON.stringify(term)}] ${COLUMNS[i]} clause is quoted`,
      startsQuoted && endsQuoted,
      clause,
    );
  }

  // No unquoted PostgREST-reserved OR separators outside the quoted values.
  // Reconstruct with quoted regions stripped, then look for `,`.
  const stripped = expr.replace(/"(?:\\.|[^"\\])*"/g, "");
  check(
    `[${JSON.stringify(term)}] no unquoted commas after strip`,
    !stripped.includes(",") ||
      // commas that separate the N clauses are expected: exactly N-1
      stripped.split(",").length - 1 === COLUMNS.length - 1,
    `stripped=${stripped}`,
  );
}

// Injection payload must NOT introduce eq / status literals outside quotes.
const injection = buildIlikeOrExpression("x),status.eq.Won", COLUMNS);
const strippedInj = injection.replace(/"(?:\\.|[^"\\])*"/g, "");
check(
  "injection payload cannot introduce status.eq outside quotes",
  !/status\.eq/i.test(strippedInj) && !/[()]/.test(strippedInj),
  strippedInj,
);

// Max length constant is exported and sensible.
check("MAX_SEARCH_LENGTH is 100", MAX_SEARCH_LENGTH === 100);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll leads-search checks passed.");
