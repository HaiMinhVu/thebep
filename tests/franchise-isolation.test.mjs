import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("franchise API helpers require a session-backed franchisee identity", async () => {
  const helper = await read("lib/franchise-api.ts");

  assert.match(
    helper,
    /requireSessionPermission\(request, "franchise\.manage"\)/,
  );
  assert.match(helper, /requirePermission\(request, permission\)/);
  assert.match(helper, /authorization\.identity\.kind !== "session"/);
  assert.match(helper, /!authorization\.identity\.franchiseeId/);
  assert.match(helper, /status: 403/);
});

test("franchisee identities cannot use non-portal API endpoints", async () => {
  const auth = await read("lib/api-auth.ts");

  assert.match(auth, /identity\.franchiseeId/);
  assert.match(auth, /\/api\/v1\/franchise\//);
  assert.match(auth, /\/api\/v1\/auth\//);
  assert.match(auth, /\/api\/v1\/organizations\//);
  assert.match(auth, /Franchisee accounts can only use the franchise portal\./);
  assert.match(auth, /eq\(franchisees\.isActive, true\)/);
});

test("admin franchise routes require franchise.manage", async () => {
  const routes = await Promise.all([
    read("app/api/v1/franchise/admin/route.ts"),
    read("app/api/v1/franchise/admin/settings/route.ts"),
    read("app/api/v1/franchise/admin/franchisees/route.ts"),
    read("app/api/v1/franchise/admin/franchisees/[id]/route.ts"),
    read("app/api/v1/franchise/admin/franchisees/[id]/stores/route.ts"),
    read("app/api/v1/franchise/admin/stores/[id]/route.ts"),
  ]);
  for (const route of routes) {
    assert.match(route, /requireFranchiseAdmin\(request\)/);
    assert.match(route, /authorization\.response/);
    assert.match(route, /authorization\.identity\.organizationId/);
  }
});

test("franchisee portal routes require their specific franchisee permissions", async () => {
  const [summary, catalog, stores, stock, orders, order] = await Promise.all([
    read("app/api/v1/franchise/summary/route.ts"),
    read("app/api/v1/franchise/catalog/route.ts"),
    read("app/api/v1/franchise/stores/route.ts"),
    read("app/api/v1/franchise/stores/[storeId]/stock/route.ts"),
    read("app/api/v1/franchise/orders/route.ts"),
    read("app/api/v1/franchise/orders/[id]/route.ts"),
  ]);

  assert.match(summary, /"franchisee\.catalog\.read"/);
  assert.match(catalog, /"franchisee\.catalog\.read"/);
  assert.match(stores, /"franchisee\.stock\.read"/);
  assert.match(stock, /"franchisee\.stock\.read"/);
  assert.match(orders, /"franchisee\.orders\.manage"/);
  assert.match(order, /"franchisee\.orders\.manage"/);
  for (const route of [summary, catalog, stores, stock, orders, order]) {
    assert.match(route, /requireFranchiseePermission\(/);
    assert.match(route, /authorization\.identity\.organizationId/);
    assert.match(route, /authorization\.franchiseeId/);
  }
  assert.match(orders, /Idempotency-Key/);
});

test("portal service queries are scoped to the active franchisee and organization", async () => {
  const service = await read("lib/franchise.ts");

  assert.match(service, /eq\(franchisees\.organizationId, organizationId\)/);
  assert.match(service, /eq\(stores\.franchiseeId, franchisee\.id\)/);
  assert.match(service, /eq\(stores\.organizationId, organizationId\)/);
  assert.match(
    service,
    /context\.stores\.some\(\(store\) => store\.id === order\.storeId\)/,
  );
  assert.match(
    service,
    /context\.stores\.some\(\(store\) => store\.id === existing\.storeId\)/,
  );
  assert.match(service, /candidate\.id === input\.storeId && candidate\.isActive/);
  assert.match(
    service,
    /allowedStoreIds: context\.stores\.map\(\(store\) => store\.id\)/,
  );
  assert.match(
    service,
    /"Only unfulfilled store orders can be changed or cancelled\."/,
  );
  assert.match(
    service,
    /central warehouse cannot also be a store location/,
  );
  assert.match(service, /A store location cannot be the central warehouse/);
});

test("store order fulfilment transfers stock between warehouse and store", async () => {
  const orders = await read("lib/orders.ts");

  assert.match(orders, /executeOrderLineMovement/);
  assert.match(orders, /loadStoreOrderContext/);
  assert.match(orders, /type: "transfer"/);
  assert.match(orders, /fromLocationResourceId/);
  assert.match(orders, /toLocationResourceId/);
  assert.match(orders, /executeStoreOrderLineUnitAction/);
  assert.match(orders, /assertSerializedActionAllowed/);
  assert.match(orders, /Store orders always use the customer contact of their store/);
  assert.match(orders, /Only unfulfilled store orders can be cancelled/);
  assert.match(orders, /allowedStoreIds/);
  assert.match(orders, /storeIds/);
});

test("franchise schema migration creates tables and seeds the franchisee role", async () => {
  const migration = await read("db/migrations/0090_franchisees.sql");

  assert.match(migration, /CREATE TABLE(?: IF NOT EXISTS)? "?franchisees"?/i);
  assert.match(migration, /CREATE TABLE(?: IF NOT EXISTS)? "?stores"?/i);
  assert.match(migration, /CREATE TABLE(?: IF NOT EXISTS)? "?franchise_settings"?/i);
  assert.match(migration, /ALTER TABLE "?orders"?[\s\S]*store_id/i);
  assert.match(migration, /'franchisee'/);
  assert.match(migration, /franchise\.manage/);
  assert.match(migration, /franchisee\.orders\.manage/);
});
