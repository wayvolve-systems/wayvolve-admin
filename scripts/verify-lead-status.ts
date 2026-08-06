import {
  ACTIVE_LEAD_STATUSES,
  isLeadStatus,
  LEAD_SCOPE_ALL,
  LEAD_SCOPE_PIPELINE_ACTIVE,
  LEAD_STATUSES,
  NON_PIPELINE_STATUSES,
  applyLeadStatusScope,
  isNonPipelineStatus,
  leadStatusScopeSelectValue,
  normalizeLeadStatusScope,
  serializeLeadStatusScope,
} from "../src/lib/lead-status";

const assert = (condition: boolean, message: string) => {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exit(1);
  }
  console.log(`PASS: ${message}`);
};

/* ---------------------------- Status source of truth ---------------------------- */
const EXPECTED = [
  "New",
  "Contacted",
  "Qualified",
  "Meeting Booked",
  "Proposal Sent",
  "Won",
  "Lost",
  "No Response",
  "Not Ready Yet",
  "Disqualified",
  "Spam",
  "Archived",
];
assert(LEAD_STATUSES.length === 12, "LEAD_STATUSES has 12 values");
assert(
  EXPECTED.every((s, i) => LEAD_STATUSES[i] === s),
  "LEAD_STATUSES matches the database CHECK constraint order and spelling",
);

assert(NON_PIPELINE_STATUSES.length === 3, "NON_PIPELINE_STATUSES has exactly 3 values");
assert(
  ["Disqualified", "Spam", "Archived"].every((s, i) => NON_PIPELINE_STATUSES[i] === s),
  "NON_PIPELINE_STATUSES is Disqualified, Spam, Archived",
);
assert(
  !["Lost", "No Response", "Not Ready Yet"].some((s) => isNonPipelineStatus(s)),
  "Lost / No Response / Not Ready Yet remain pipeline statuses",
);

/* --------------------------------- Scope model --------------------------------- */
assert(normalizeLeadStatusScope(undefined).kind === "active", "undefined status → active scope");
assert(normalizeLeadStatusScope("").kind === "active", "empty status → active scope");
assert(normalizeLeadStatusScope("bogus").kind === "active", "invalid status → active scope");
assert(normalizeLeadStatusScope("active").kind === "active", '"active" → active scope');
assert(normalizeLeadStatusScope(LEAD_SCOPE_ALL).kind === "all", '"all" → all scope');
const exact = normalizeLeadStatusScope("Disqualified");
assert(
  exact.kind === "exact" && exact.status === "Disqualified",
  "exact status overrides the active exclusion",
);
assert(
  serializeLeadStatusScope({ kind: "active" }) === undefined,
  "active scope is omitted from the URL",
);
assert(serializeLeadStatusScope({ kind: "all" }) === "all", "all scope serializes to 'all'");
assert(
  leadStatusScopeSelectValue({ kind: "active" }) === "active",
  "select control shows 'active' by default",
);

/* ----------------------------- Query scope helper ----------------------------- */
type Call = { fn: string; args: string[] };
const makeQuery = (calls: Call[]) => {
  const q = {
    eq(column: string, value: string) {
      calls.push({ fn: "eq", args: [column, value] });
      return q;
    },
    in(column: string, values: readonly string[]) {
      calls.push({ fn: "in", args: [column, values.join(",")] });
      return q;
    },
    not(column: string, operator: string, value: string) {
      calls.push({ fn: "not", args: [column, operator, value] });
      return q;
    },
  };
  return q;
};

const activeCalls: Call[] = [];
applyLeadStatusScope(makeQuery(activeCalls), { kind: "active" });
assert(
  activeCalls.length === 1 &&
    activeCalls[0].fn === "not" &&
    activeCalls[0].args[2] === '("Disqualified","Spam","Archived")',
  "active scope excludes exactly the three non-pipeline statuses",
);

const allCalls: Call[] = [];
applyLeadStatusScope(makeQuery(allCalls), { kind: "all" });
assert(allCalls.length === 0, "all scope applies no status filter beyond RLS");

const exactCalls: Call[] = [];
applyLeadStatusScope(makeQuery(exactCalls), { kind: "exact", status: "Archived" });
assert(
  exactCalls.length === 1 && exactCalls[0].fn === "eq" && exactCalls[0].args[1] === "Archived",
  "exact scope filters on the selected status only",
);

const embeddedCalls: Call[] = [];
applyLeadStatusScope(makeQuery(embeddedCalls), { kind: "active" }, "leads.status");
assert(
  embeddedCalls[0].args[0] === "leads.status",
  "scope helper supports embedded lead status columns (dashboard task queues)",
);

const pipelineCalls: Call[] = [];
applyLeadStatusScope(makeQuery(pipelineCalls), { kind: "pipeline" });
assert(
  pipelineCalls.length === 1 &&
    pipelineCalls[0].fn === "in" &&
    pipelineCalls[0].args[1] === "Contacted,Qualified,Meeting Booked,Proposal Sent",
  "pipeline scope filters on exactly the four Active Lead statuses",
);
assert(
  ACTIVE_LEAD_STATUSES.length === 4 && ACTIVE_LEAD_STATUSES.every((s) => isLeadStatus(s)),
  "ACTIVE_LEAD_STATUSES contains four valid lead statuses",
);
assert(
  normalizeLeadStatusScope(LEAD_SCOPE_PIPELINE_ACTIVE).kind === "pipeline",
  "pipeline sentinel normalizes to the pipeline scope",
);

console.log("All lead-status verifications passed.");
