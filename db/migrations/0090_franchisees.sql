-- Franchisee ordering: one login per franchisee, stores mapped to stock
-- locations, and one central warehouse per organization that fulfils orders
-- by transferring stock to a store location.
CREATE TABLE IF NOT EXISTS "franchisees" (
  "organization_id" uuid NOT NULL
    REFERENCES "organizations"("id") ON DELETE CASCADE,
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL
    REFERENCES "users"("id") ON DELETE RESTRICT,
  "name" varchar(240) NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_by" varchar(320),
  "updated_by" varchar(320),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "franchisees_name_nonempty" CHECK (length(btrim("name")) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS "franchisees_organization_id_id_unique"
  ON "franchisees" ("organization_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "franchisees_organization_user_unique"
  ON "franchisees" ("organization_id", "user_id");
CREATE INDEX IF NOT EXISTS "franchisees_organization_idx"
  ON "franchisees" ("organization_id");

CREATE TABLE IF NOT EXISTS "stores" (
  "organization_id" uuid NOT NULL
    REFERENCES "organizations"("id") ON DELETE CASCADE,
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "franchisee_id" uuid NOT NULL,
  "name" varchar(240) NOT NULL,
  "location_resource_id" uuid NOT NULL,
  "contact_id" uuid NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_by" varchar(320),
  "updated_by" varchar(320),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "stores_name_nonempty" CHECK (length(btrim("name")) > 0),
  CONSTRAINT "stores_organization_franchisee_fk"
    FOREIGN KEY ("organization_id", "franchisee_id")
    REFERENCES "franchisees"("organization_id", "id") ON DELETE RESTRICT,
  CONSTRAINT "stores_organization_location_fk"
    FOREIGN KEY ("organization_id", "location_resource_id")
    REFERENCES "resources"("organization_id", "id") ON DELETE RESTRICT,
  CONSTRAINT "stores_organization_contact_fk"
    FOREIGN KEY ("organization_id", "contact_id")
    REFERENCES "contacts"("organization_id", "id") ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "stores_organization_id_id_unique"
  ON "stores" ("organization_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "stores_organization_location_unique"
  ON "stores" ("organization_id", "location_resource_id");
CREATE INDEX IF NOT EXISTS "stores_organization_franchisee_idx"
  ON "stores" ("organization_id", "franchisee_id");

CREATE TABLE IF NOT EXISTS "franchise_settings" (
  "organization_id" uuid PRIMARY KEY NOT NULL
    REFERENCES "organizations"("id") ON DELETE CASCADE,
  "central_warehouse_resource_id" uuid NOT NULL,
  "updated_by" varchar(320),
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "franchise_settings_organization_warehouse_fk"
    FOREIGN KEY ("organization_id", "central_warehouse_resource_id")
    REFERENCES "resources"("organization_id", "id") ON DELETE RESTRICT
);

ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "store_id" uuid;

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_organization_store_fk"
  FOREIGN KEY ("organization_id", "store_id")
  REFERENCES "stores"("organization_id", "id") ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS "orders_store_id_idx"
  ON "orders" ("organization_id", "store_id");

-- The franchisee portal role is available in every existing organization.
INSERT INTO "access_roles" (
  "organization_id", "key", "name", "description", "permissions",
  "is_system", "created_by", "updated_by"
)
SELECT
  org."id",
  'franchisee',
  'Franchisee',
  'Orders stock from the central warehouse for their own stores and views the catalog and store stock.',
  ARRAY[
    'franchisee.orders.manage',
    'franchisee.catalog.read',
    'franchisee.stock.read'
  ]::text[],
  true,
  'system',
  'system'
FROM "organizations" AS org
ON CONFLICT ("organization_id", "key") DO NOTHING;

-- Existing administrators receive the new franchise management permission.
UPDATE "access_roles"
SET
  "permissions" = array_append("permissions", 'franchise.manage'),
  "updated_at" = now()
WHERE "key" = 'admin'
  AND NOT ('franchise.manage' = ANY("permissions"));
