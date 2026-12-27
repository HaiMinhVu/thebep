import assert from "node:assert/strict";
import test from "node:test";

import {
  appPermissions,
  builtinRolePermissions,
  franchiseePermissions,
  isFranchiseePermission,
  permissionScope,
  permissionsForScopes,
} from "../lib/access-control-contract.ts";
import {
  franchiseOrderCreateSchema,
  franchiseOrderPatchSchema,
  franchiseSettingsSchema,
  franchiseeCreateSchema,
  franchiseeUpdateSchema,
  storeCreateSchema,
  storeUpdateSchema,
} from "../lib/franchise-contract.ts";
import {
  isOrganizationScopedPagePath,
  organizationPath,
  stripOrganizationPathname,
} from "../lib/organization-path.ts";

const uuid = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const otherUuid = "3f2504e0-4f89-41d3-9a0c-0305e82c3302";

test("franchise permissions are isolated to the franchisee role and admin", () => {
  assert.deepEqual([...franchiseePermissions], [
    "franchisee.orders.manage",
    "franchisee.catalog.read",
    "franchisee.stock.read",
  ]);
  assert.deepEqual(builtinRolePermissions.franchisee, [...franchiseePermissions]);
  for (const permission of franchiseePermissions) {
    assert.equal(isFranchiseePermission(permission), true);
    assert.equal(builtinRolePermissions.admin.includes(permission), true);
    assert.equal(builtinRolePermissions.editor.includes(permission), false);
    assert.equal(builtinRolePermissions.viewer.includes(permission), false);
    assert.equal(permissionsForScopes(["read", "write", "ai"]).includes(permission), false);
  }
  assert.equal(isFranchiseePermission("franchise.manage"), false);
  assert.equal(builtinRolePermissions.admin.includes("franchise.manage"), true);
  assert.equal(builtinRolePermissions.editor.includes("franchise.manage"), false);
  assert.equal(builtinRolePermissions.viewer.includes("franchise.manage"), false);
  assert.equal(permissionsForScopes(["read", "write"]).includes("franchise.manage"), false);
  assert.equal(appPermissions.includes("franchise.manage"), true);
  assert.equal(permissionScope("franchisee.orders.manage"), "write");
  assert.equal(permissionScope("franchisee.catalog.read"), "read");
  assert.equal(permissionScope("franchisee.stock.read"), "read");
  assert.equal(permissionScope("franchise.manage"), "write");
});

test("franchisee accounts validate identity, email, and passwords", () => {
  const parsed = franchiseeCreateSchema.safeParse({
    name: "  Nordstadt GmbH  ",
    email: "  OWNER@Example.COM ",
    password: "secret",
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.name, "Nordstadt GmbH");
  assert.equal(parsed.data.email, "owner@example.com");

  assert.equal(
    franchiseeCreateSchema.safeParse({
      name: "Owner",
      email: "owner@example.com",
      password: "12345",
    }).success,
    false,
  );
  assert.equal(
    franchiseeCreateSchema.safeParse({
      name: "Owner",
      email: "owner@example.com",
      password: "x".repeat(73),
    }).success,
    false,
  );
  assert.equal(
    franchiseeCreateSchema.safeParse({
      name: "Owner",
      email: "owner@example.com",
      password: "ä".repeat(40),
    }).success,
    false,
  );
  assert.equal(
    franchiseeCreateSchema.safeParse({
      name: "",
      email: "owner@example.com",
      password: "secret",
    }).success,
    false,
  );
  assert.equal(
    franchiseeCreateSchema.safeParse({
      name: "Owner",
      email: "not-an-email",
      password: "secret",
    }).success,
    false,
  );
  assert.equal(
    franchiseeCreateSchema.safeParse({
      name: "Owner",
      email: "owner@example.com",
      password: "secret",
      role: "admin",
    }).success,
    false,
  );

  assert.equal(franchiseeUpdateSchema.safeParse({}).success, false);
  assert.equal(franchiseeUpdateSchema.safeParse({ isActive: false }).success, true);
  assert.equal(franchiseeUpdateSchema.safeParse({ password: "12345" }).success, false);
  assert.equal(
    franchiseeUpdateSchema.safeParse({ email: "new@example.com" }).success,
    false,
  );
});

test("stores and franchise settings validate locations and contacts", () => {
  assert.equal(
    storeCreateSchema.safeParse({ name: "  Downtown  " }).success,
    true,
  );
  assert.equal(
    storeCreateSchema.safeParse({
      name: "Downtown",
      locationResourceId: uuid,
      contactId: otherUuid,
    }).success,
    true,
  );
  assert.equal(
    storeCreateSchema.safeParse({ name: "Downtown", locationResourceId: "nope" })
      .success,
    false,
  );
  assert.equal(storeCreateSchema.safeParse({ name: "Downtown", isActive: true }).success, false);
  assert.equal(storeUpdateSchema.safeParse({}).success, false);
  assert.equal(storeUpdateSchema.safeParse({ isActive: true }).success, true);
  assert.equal(
    franchiseSettingsSchema.safeParse({ centralWarehouseResourceId: uuid }).success,
    true,
  );
  assert.equal(franchiseSettingsSchema.safeParse({}).success, false);
});

test("franchisee orders require a store and unique positive integer lines", () => {
  const valid = {
    storeId: uuid,
    reference: "Weekly restock",
    note: "Deliver before noon",
    lines: [{ resourceId: otherUuid, quantity: 3, note: "Blue" }],
  };
  assert.equal(franchiseOrderCreateSchema.safeParse(valid).success, true);
  assert.equal(
    franchiseOrderCreateSchema.safeParse({
      ...valid,
      lines: [{ resourceId: otherUuid, quantity: 0 }],
    }).success,
    false,
  );
  assert.equal(
    franchiseOrderCreateSchema.safeParse({
      ...valid,
      lines: [{ resourceId: otherUuid, quantity: 1.5 }],
    }).success,
    false,
  );
  assert.equal(
    franchiseOrderCreateSchema.safeParse({
      ...valid,
      lines: [
        { resourceId: otherUuid, quantity: 1 },
        { resourceId: otherUuid, quantity: 2 },
      ],
    }).success,
    false,
  );
  assert.equal(
    franchiseOrderCreateSchema.safeParse({ ...valid, lines: [] }).success,
    false,
  );
  assert.equal(
    franchiseOrderCreateSchema.safeParse({ ...valid, storeId: null }).success,
    false,
  );
  assert.equal(
    franchiseOrderCreateSchema.safeParse({ ...valid, status: "fulfilled" })
      .success,
    false,
  );
  assert.equal(
    franchiseOrderCreateSchema.safeParse({ ...valid, contactId: otherUuid })
      .success,
    false,
  );

  assert.equal(franchiseOrderPatchSchema.safeParse({}).success, false);
  assert.equal(
    franchiseOrderPatchSchema.safeParse({ status: "cancelled" }).success,
    true,
  );
  assert.equal(
    franchiseOrderPatchSchema.safeParse({ status: "fulfilled" }).success,
    false,
  );
  assert.equal(
    franchiseOrderPatchSchema.safeParse({ lines: valid.lines }).success,
    true,
  );
  assert.equal(
    franchiseOrderPatchSchema.safeParse({ lines: [] }).success,
    false,
  );
  assert.equal(
    franchiseOrderPatchSchema.safeParse({ storeId: otherUuid }).success,
    false,
  );
});

test("franchise routes are organization scoped", () => {
  const slug = "workshop-berlin";
  assert.equal(
    organizationPath(slug, "/franchise/orders"),
    `/${slug}/franchise/orders`,
  );
  assert.equal(
    stripOrganizationPathname(`/${slug}/franchise/catalog`),
    "/franchise/catalog",
  );
  assert.equal(
    stripOrganizationPathname(`/${slug}/franchise/stock`),
    "/franchise/stock",
  );
  assert.equal(isOrganizationScopedPagePath(`/${slug}/franchise/orders`), true);
  assert.equal(
    organizationPath(slug, "/franchise/orders?store=abc"),
    `/${slug}/franchise/orders?store=abc`,
  );
});
