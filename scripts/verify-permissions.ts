import type { RecognizedRole } from "../src/lib/auth";
import {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  hasPermission,
  canAccessRoute,
} from "../src/lib/permissions";

const assert = (condition: boolean, message: string) => {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exit(1);
  }
  console.log(`PASS: ${message}`);
};

const ownerPerms = ROLE_PERMISSIONS.owner;
assert(ownerPerms.length === PERMISSIONS.length, "owner has every permission");
assert(
  PERMISSIONS.every((p) => ownerPerms.includes(p)),
  "owner includes all defined permissions",
);

const adminPerms = ROLE_PERMISSIONS.administrator;
assert(!adminPerms.includes("users.manage"), "administrator does not have users.manage");
assert(!adminPerms.includes("roles.manage"), "administrator does not have roles.manage");

const salesPerms = ROLE_PERMISSIONS.sales;
assert(salesPerms.includes("leads.view"), "sales has leads.view");
assert(salesPerms.includes("leads.update"), "sales has leads.update");
assert(!salesPerms.includes("leads.create"), "sales does not have leads.create");
assert(!salesPerms.includes("automation.view"), "sales does not have automation.view");

const editorPerms = ROLE_PERMISSIONS.content_editor;
assert(!editorPerms.includes("content.delete"), "content_editor does not have content.delete");

const viewerPerms = ROLE_PERMISSIONS.viewer;
assert(!viewerPerms.includes("leads.view"), "viewer does not have leads.view");
const mutating = ["create", "update", "delete"];
assert(
  !viewerPerms.some((p) => mutating.some((m) => p.endsWith(`.${m}`))),
  "viewer has no create, update or delete permission",
);

assert(
  !hasPermission("unknown_role" as unknown as RecognizedRole, "dashboard.view"),
  "unknown roles have no permissions",
);

assert(canAccessRoute("owner", "/admin/automation"), "owner can access /admin/automation");
assert(
  canAccessRoute("administrator", "/admin/automation"),
  "administrator can access /admin/automation",
);
assert(!canAccessRoute("sales", "/admin/automation"), "sales cannot access /admin/automation");
assert(
  !canAccessRoute("content_editor", "/admin/automation"),
  "content_editor cannot access /admin/automation",
);
assert(!canAccessRoute("viewer", "/admin/automation"), "viewer cannot access /admin/automation");

console.log("\nAll permission alignment checks passed.");
