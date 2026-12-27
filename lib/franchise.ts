import "server-only";

import { hash } from "bcryptjs";
import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNull,
  ne,
  sql,
} from "drizzle-orm";

import {
  accessRoles,
  apiTokens,
  contacts,
  franchisees,
  franchiseSettings,
  inventoryTypeDefinitions,
  organizationMemberships,
  resources,
  stockLocationBalances,
  stockSettings,
  stockUnits,
  stores,
  users,
  type OrderStatus,
} from "@/db/schema";
import { builtinRolePermissions } from "@/lib/access-control-contract";
import { db } from "@/lib/db";
import type {
  FranchiseAdminFranchisee,
  FranchiseAdminOverview,
  FranchiseAdminStore,
  FranchiseCatalog,
  FranchiseCatalogItem,
  FranchiseOrderCreateRequest,
  FranchiseOrderPatchRequest,
  FranchiseStoreStock,
  FranchiseStoreStockItem,
  FranchiseeCreateRequest,
  FranchiseePortalSummary,
  FranchiseeUpdateRequest,
  FranchiseSettingsRequest,
  StoreCreateRequest,
  StoreUpdateRequest,
} from "@/lib/franchise-contract";
import {
  createStoreOrder,
  getOrder,
  listOrders,
  updateOrder,
} from "@/lib/orders";
import { listStockLocationResources } from "@/lib/stock-locations";

export class FranchiseOperationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 | 422 = 409,
  ) {
    super(message);
    this.name = "FranchiseOperationError";
  }
}

export function franchiseHttpError(error: unknown, fallback: string) {
  if (error instanceof FranchiseOperationError) {
    return { status: error.status, message: error.message };
  }
  const unique = uniqueViolation(error);
  if (unique) {
    if (unique.includes("franchisees_organization_user_unique")) {
      return {
        status: 409 as const,
        message: "This user already belongs to a franchisee in this workspace.",
      };
    }
    if (unique.includes("stores_organization_location_unique")) {
      return {
        status: 409 as const,
        message: "That location is already assigned to a store.",
      };
    }
    if (unique.includes("users_email_unique")) {
      return {
        status: 409 as const,
        message: "A user with this email already exists.",
      };
    }
  }
  return { status: 500 as const, message: fallback };
}

type FranchiseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function uniqueViolation(
  error: unknown,
  depth = 0,
): string | null {
  if (!error || typeof error !== "object" || depth > 4) return null;
  const record = error as {
    code?: unknown;
    constraint?: unknown;
    constraint_name?: unknown;
    message?: unknown;
    cause?: unknown;
  };
  if (record.code === "23505") {
    if (typeof record.constraint === "string") return record.constraint;
    if (typeof record.constraint_name === "string") return record.constraint_name;
    if (typeof record.message === "string") return record.message;
    return "23505";
  }
  return "cause" in record ? uniqueViolation(record.cause, depth + 1) : null;
}

async function ensureFranchiseeRole(
  transaction: FranchiseTransaction,
  organizationId: string,
  actor: string,
) {
  await transaction
    .insert(accessRoles)
    .values({
      organizationId,
      key: "franchisee",
      name: "Franchisee",
      description:
        "Orders stock from the central warehouse for their own stores and views the catalog and store stock.",
      permissions: [...builtinRolePermissions.franchisee],
      isSystem: true,
      createdBy: actor,
      updatedBy: actor,
    })
    .onConflictDoNothing({
      target: [accessRoles.organizationId, accessRoles.key],
    });
}

export async function getFranchiseAdminOverview(
  organizationId: string,
): Promise<FranchiseAdminOverview> {
  const [
    settingsRows,
    locations,
    contactRows,
    franchiseeRows,
    storeRows,
  ] = await Promise.all([
    db
      .select({
        centralWarehouseResourceId:
          franchiseSettings.centralWarehouseResourceId,
      })
      .from(franchiseSettings)
      .where(eq(franchiseSettings.organizationId, organizationId))
      .limit(1),
    listStockLocationResources(organizationId),
    db
      .select({
        id: contacts.id,
        name: contacts.name,
        company: contacts.company,
        email: contacts.email,
      })
      .from(contacts)
      .where(
        and(
          eq(contacts.organizationId, organizationId),
          isNull(contacts.archivedAt),
          sql`${contacts.roles} @> ARRAY['customer']::text[]`,
        ),
      )
      .orderBy(asc(contacts.name), asc(contacts.id)),
    db
      .select({
        id: franchisees.id,
        name: franchisees.name,
        isActive: franchisees.isActive,
        userId: users.id,
        email: users.email,
        userName: users.name,
        userIsActive: users.isActive,
        membershipActive: organizationMemberships.isActive,
        createdAt: franchisees.createdAt,
        updatedAt: franchisees.updatedAt,
      })
      .from(franchisees)
      .innerJoin(users, eq(users.id, franchisees.userId))
      .leftJoin(
        organizationMemberships,
        and(
          eq(organizationMemberships.organizationId, franchisees.organizationId),
          eq(organizationMemberships.userId, franchisees.userId),
        ),
      )
      .where(eq(franchisees.organizationId, organizationId))
      .orderBy(asc(franchisees.name), asc(franchisees.id)),
    db
      .select({
        id: stores.id,
        franchiseeId: stores.franchiseeId,
        name: stores.name,
        isActive: stores.isActive,
        locationResourceId: stores.locationResourceId,
        locationName: resources.name,
        contactId: stores.contactId,
        contactName: contacts.name,
        createdAt: stores.createdAt,
        updatedAt: stores.updatedAt,
      })
      .from(stores)
      .innerJoin(
        resources,
        and(
          eq(resources.organizationId, organizationId),
          eq(resources.id, stores.locationResourceId),
        ),
      )
      .innerJoin(
        contacts,
        and(
          eq(contacts.organizationId, organizationId),
          eq(contacts.id, stores.contactId),
        ),
      )
      .where(eq(stores.organizationId, organizationId))
      .orderBy(asc(stores.name), asc(stores.id)),
  ]);

  let centralWarehouse: { id: string; name: string } | null = null;
  const settings = settingsRows[0];
  if (settings) {
    const [warehouse] = await db
      .select({ id: resources.id, name: resources.name })
      .from(resources)
      .where(
        and(
          eq(resources.organizationId, organizationId),
          eq(resources.id, settings.centralWarehouseResourceId),
        ),
      )
      .limit(1);
    if (warehouse) centralWarehouse = warehouse;
  }

  const mappedStores: FranchiseAdminStore[] = storeRows.map((store) => ({
    ...store,
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString(),
  }));

  const mappedFranchisees: FranchiseAdminFranchisee[] = franchiseeRows.map(
    (row) => ({
      ...row,
      membershipActive: row.membershipActive ?? false,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      stores: mappedStores.filter((store) => store.franchiseeId === row.id),
    }),
  );

  return {
    centralWarehouse,
    locations,
    contacts: contactRows,
    franchisees: mappedFranchisees,
  };
}

export async function createFranchisee(
  organizationId: string,
  input: FranchiseeCreateRequest,
  actor: string,
): Promise<FranchiseAdminOverview> {
  const passwordHash = await hash(input.password, 12);
  try {
    await db.transaction(async (transaction) => {
      await ensureFranchiseeRole(transaction, organizationId, actor);
      const [existingUser] = await transaction
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, input.email))
        .limit(1);
      if (existingUser) {
        throw new FranchiseOperationError(
          "A user with this email already exists. Use a different email or reactivate the existing franchisee.",
          409,
        );
      }
      const [user] = await transaction
        .insert(users)
        .values({
          email: input.email,
          name: input.name,
          passwordHash,
          role: "franchisee",
          createdBy: actor,
          updatedBy: actor,
        })
        .returning();
      await transaction.insert(organizationMemberships).values({
        organizationId,
        userId: user.id,
        roleKey: "franchisee",
        isActive: true,
        createdBy: actor,
      });
      await transaction.insert(franchisees).values({
        organizationId,
        userId: user.id,
        name: input.name,
        isActive: true,
        createdBy: actor,
        updatedBy: actor,
      });
    });
  } catch (error) {
    throw error;
  }
  return getFranchiseAdminOverview(organizationId);
}

export async function updateFranchisee(
  organizationId: string,
  franchiseeId: string,
  input: FranchiseeUpdateRequest,
  actor: string,
): Promise<FranchiseAdminOverview> {
  const passwordHash = input.password
    ? await hash(input.password, 12)
    : undefined;
  await db.transaction(async (transaction) => {
    const [franchisee] = await transaction
      .select()
      .from(franchisees)
      .where(
        and(
          eq(franchisees.organizationId, organizationId),
          eq(franchisees.id, franchiseeId),
        ),
      )
      .limit(1)
      .for("update");
    if (!franchisee) {
      throw new FranchiseOperationError("Franchisee not found.", 404);
    }
    const now = new Date();
    if (input.name !== undefined || input.isActive !== undefined) {
      await transaction
        .update(franchisees)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          updatedBy: actor,
          updatedAt: now,
        })
        .where(
          and(
            eq(franchisees.organizationId, organizationId),
            eq(franchisees.id, franchiseeId),
          ),
        );
    }
    if (input.isActive !== undefined) {
      const updatedMembership = await transaction
        .update(organizationMemberships)
        .set({ isActive: input.isActive, updatedAt: now })
        .where(
          and(
            eq(organizationMemberships.organizationId, organizationId),
            eq(organizationMemberships.userId, franchisee.userId),
          ),
        )
        .returning({ userId: organizationMemberships.userId });
      if (!updatedMembership.length) {
        await ensureFranchiseeRole(transaction, organizationId, actor);
        await transaction.insert(organizationMemberships).values({
          organizationId,
          userId: franchisee.userId,
          roleKey: "franchisee",
          isActive: input.isActive,
          createdBy: actor,
        });
      }
    }
    if (input.name !== undefined || passwordHash) {
      await transaction
        .update(users)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(passwordHash
            ? {
                passwordHash,
                passwordUpdatedAt: now,
                sessionVersion: sql`"session_version" + 1`,
              }
            : {}),
          updatedBy: actor,
          updatedAt: now,
        })
        .where(eq(users.id, franchisee.userId));
    }
    if (passwordHash) {
      await transaction
        .update(apiTokens)
        .set({ revokedAt: now })
        .where(eq(apiTokens.userId, franchisee.userId));
    }
  });
  return getFranchiseAdminOverview(organizationId);
}

export async function createStore(
  organizationId: string,
  franchiseeId: string,
  input: StoreCreateRequest,
  actor: string,
): Promise<FranchiseAdminOverview> {
  try {
    await db.transaction(async (transaction) => {
      const [franchisee] = await transaction
        .select({ id: franchisees.id, name: franchisees.name })
        .from(franchisees)
        .where(
          and(
            eq(franchisees.organizationId, organizationId),
            eq(franchisees.id, franchiseeId),
          ),
        )
        .limit(1);
      if (!franchisee) {
        throw new FranchiseOperationError("Franchisee not found.", 404);
      }
      const [settings] = await transaction
        .select({
          centralWarehouseResourceId:
            franchiseSettings.centralWarehouseResourceId,
        })
        .from(franchiseSettings)
        .where(eq(franchiseSettings.organizationId, organizationId))
        .limit(1);

      let locationId: string;
      if (input.locationResourceId) {
        const [location] = await transaction
          .select({ id: resources.id })
          .from(resources)
          .innerJoin(
            inventoryTypeDefinitions,
            and(
              eq(inventoryTypeDefinitions.organizationId, organizationId),
              eq(inventoryTypeDefinitions.key, resources.type),
              eq(inventoryTypeDefinitions.canContain, true),
              isNull(inventoryTypeDefinitions.archivedAt),
            ),
          )
          .where(
            and(
              eq(resources.organizationId, organizationId),
              eq(resources.id, input.locationResourceId),
              ne(resources.status, "archived"),
            ),
          )
          .limit(1);
        if (!location) {
          throw new FranchiseOperationError(
            "Choose an active stock location for this store.",
            422,
          );
        }
        if (settings?.centralWarehouseResourceId === location.id) {
          throw new FranchiseOperationError(
            "The central warehouse cannot also be a store location.",
            422,
          );
        }
        const [occupied] = await transaction
          .select({ id: stores.id })
          .from(stores)
          .where(
            and(
              eq(stores.organizationId, organizationId),
              eq(stores.locationResourceId, location.id),
            ),
          )
          .limit(1);
        if (occupied) {
          throw new FranchiseOperationError(
            "That location is already assigned to a store.",
            409,
          );
        }
        locationId = location.id;
      } else {
        const [locationType] = await transaction
          .select({ key: inventoryTypeDefinitions.key })
          .from(inventoryTypeDefinitions)
          .where(
            and(
              eq(inventoryTypeDefinitions.organizationId, organizationId),
              eq(inventoryTypeDefinitions.canContain, true),
              isNull(inventoryTypeDefinitions.archivedAt),
            ),
          )
          .orderBy(
            sql`case when ${inventoryTypeDefinitions.key} = 'place' then 0 else 1 end`,
            asc(inventoryTypeDefinitions.position),
            asc(inventoryTypeDefinitions.key),
          )
          .limit(1);
        if (!locationType) {
          throw new FranchiseOperationError(
            "Create a stock location type before adding stores.",
            422,
          );
        }
        const [createdLocation] = await transaction
          .insert(resources)
          .values({
            organizationId,
            name: input.name,
            type: locationType.key,
            status: "available",
            createdBy: actor,
          })
          .returning({ id: resources.id });
        locationId = createdLocation.id;
      }

      let contactId: string;
      if (input.contactId) {
        const [contact] = await transaction
          .select({ id: contacts.id })
          .from(contacts)
          .where(
            and(
              eq(contacts.organizationId, organizationId),
              eq(contacts.id, input.contactId),
              isNull(contacts.archivedAt),
              sql`${contacts.roles} @> ARRAY['customer']::text[]`,
            ),
          )
          .limit(1);
        if (!contact) {
          throw new FranchiseOperationError(
            "Choose an active customer contact for this store.",
            422,
          );
        }
        contactId = contact.id;
      } else {
        const [createdContact] = await transaction
          .insert(contacts)
          .values({
            organizationId,
            name: input.name,
            company: franchisee.name,
            roles: ["customer"],
            createdBy: actor,
            updatedBy: actor,
          })
          .returning({ id: contacts.id });
        contactId = createdContact.id;
      }

      await transaction.insert(stores).values({
        organizationId,
        franchiseeId,
        name: input.name,
        locationResourceId: locationId,
        contactId,
        isActive: true,
        createdBy: actor,
        updatedBy: actor,
      });
    });
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to create this store.");
    if (failure.status !== 500) {
      throw new FranchiseOperationError(failure.message, failure.status);
    }
    throw error;
  }
  return getFranchiseAdminOverview(organizationId);
}

export async function updateStore(
  organizationId: string,
  storeId: string,
  input: StoreUpdateRequest,
  actor: string,
): Promise<FranchiseAdminOverview> {
  await db.transaction(async (transaction) => {
    const [store] = await transaction
      .select()
      .from(stores)
      .where(
        and(
          eq(stores.organizationId, organizationId),
          eq(stores.id, storeId),
        ),
      )
      .limit(1)
      .for("update");
    if (!store) {
      throw new FranchiseOperationError("Store not found.", 404);
    }
    const now = new Date();
    if (input.name !== undefined && input.name !== store.name) {
      await transaction
        .update(contacts)
        .set({ name: input.name, updatedBy: actor, updatedAt: now })
        .where(
          and(
            eq(contacts.organizationId, organizationId),
            eq(contacts.id, store.contactId),
            eq(contacts.name, store.name),
          ),
        );
      await transaction
        .update(resources)
        .set({ name: input.name, updatedAt: now })
        .where(
          and(
            eq(resources.organizationId, organizationId),
            eq(resources.id, store.locationResourceId),
            eq(resources.name, store.name),
          ),
        );
    }
    await transaction
      .update(stores)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actor,
        updatedAt: now,
      })
      .where(
        and(
          eq(stores.organizationId, organizationId),
          eq(stores.id, storeId),
        ),
      );
  });
  return getFranchiseAdminOverview(organizationId);
}

export async function updateFranchiseSettings(
  organizationId: string,
  input: FranchiseSettingsRequest,
  actor: string,
): Promise<FranchiseAdminOverview> {
  const [warehouse] = await db
    .select({ id: resources.id })
    .from(resources)
    .innerJoin(
      inventoryTypeDefinitions,
      and(
        eq(inventoryTypeDefinitions.organizationId, organizationId),
        eq(inventoryTypeDefinitions.key, resources.type),
        eq(inventoryTypeDefinitions.canContain, true),
        isNull(inventoryTypeDefinitions.archivedAt),
      ),
    )
    .where(
      and(
        eq(resources.organizationId, organizationId),
        eq(resources.id, input.centralWarehouseResourceId),
        ne(resources.status, "archived"),
      ),
    )
    .limit(1);
  if (!warehouse) {
    throw new FranchiseOperationError(
      "Choose an active stock location as the central warehouse.",
      422,
    );
  }
  const [storeOnLocation] = await db
    .select({ id: stores.id })
    .from(stores)
    .where(
      and(
        eq(stores.organizationId, organizationId),
        eq(stores.locationResourceId, warehouse.id),
      ),
    )
    .limit(1);
  if (storeOnLocation) {
    throw new FranchiseOperationError(
      "A store location cannot be the central warehouse.",
      422,
    );
  }
  const now = new Date();
  await db
    .insert(franchiseSettings)
    .values({
      organizationId,
      centralWarehouseResourceId: warehouse.id,
      updatedBy: actor,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: franchiseSettings.organizationId,
      set: {
        centralWarehouseResourceId: warehouse.id,
        updatedBy: actor,
        updatedAt: now,
      },
    });
  return getFranchiseAdminOverview(organizationId);
}

export type FranchiseeContext = {
  franchisee: { id: string; name: string; userId: string };
  centralWarehouse: { id: string; name: string } | null;
  stores: Array<{
    id: string;
    name: string;
    isActive: boolean;
    locationResourceId: string;
    contactId: string;
  }>;
};

export async function getFranchiseeContext(
  organizationId: string,
  franchiseeId: string,
): Promise<FranchiseeContext> {
  const [franchisee] = await db
    .select({
      id: franchisees.id,
      name: franchisees.name,
      userId: franchisees.userId,
      isActive: franchisees.isActive,
    })
    .from(franchisees)
    .where(
      and(
        eq(franchisees.organizationId, organizationId),
        eq(franchisees.id, franchiseeId),
      ),
    )
    .limit(1);
  if (!franchisee || !franchisee.isActive) {
    throw new FranchiseOperationError(
      "This franchisee account is not active.",
      403,
    );
  }
  const [settingsRows, storeRows] = await Promise.all([
    db
      .select({
        centralWarehouseResourceId:
          franchiseSettings.centralWarehouseResourceId,
      })
      .from(franchiseSettings)
      .where(eq(franchiseSettings.organizationId, organizationId))
      .limit(1),
    db
      .select({
        id: stores.id,
        name: stores.name,
        isActive: stores.isActive,
        locationResourceId: stores.locationResourceId,
        contactId: stores.contactId,
      })
      .from(stores)
      .where(
        and(
          eq(stores.organizationId, organizationId),
          eq(stores.franchiseeId, franchisee.id),
        ),
      )
      .orderBy(asc(stores.name), asc(stores.id)),
  ]);
  let centralWarehouse: { id: string; name: string } | null = null;
  const settings = settingsRows[0];
  if (settings) {
    const [warehouse] = await db
      .select({ id: resources.id, name: resources.name })
      .from(resources)
      .where(
        and(
          eq(resources.organizationId, organizationId),
          eq(resources.id, settings.centralWarehouseResourceId),
        ),
      )
      .limit(1);
    if (warehouse) centralWarehouse = warehouse;
  }
  return {
    franchisee: {
      id: franchisee.id,
      name: franchisee.name,
      userId: franchisee.userId,
    },
    centralWarehouse,
    stores: storeRows,
  };
}

export async function getFranchiseePortalSummary(
  organizationId: string,
  franchiseeId: string,
): Promise<FranchiseePortalSummary> {
  const context = await getFranchiseeContext(organizationId, franchiseeId);
  return {
    franchisee: {
      id: context.franchisee.id,
      name: context.franchisee.name,
    },
    centralWarehouse: context.centralWarehouse,
    stores: context.stores,
  };
}

export async function getFranchiseCatalog(
  organizationId: string,
  franchiseeId: string,
): Promise<FranchiseCatalog> {
  const context = await getFranchiseeContext(organizationId, franchiseeId);
  const itemRows = await db
    .select({
      id: resources.id,
      name: resources.name,
      subtitle: resources.subtitle,
      sku: resources.sku,
      type: resources.type,
      trackingMode: stockSettings.trackingMode,
      unitName: stockSettings.unitName,
    })
    .from(resources)
    .innerJoin(
      inventoryTypeDefinitions,
      and(
        eq(inventoryTypeDefinitions.organizationId, organizationId),
        eq(inventoryTypeDefinitions.key, resources.type),
        eq(inventoryTypeDefinitions.canContain, false),
        isNull(inventoryTypeDefinitions.archivedAt),
      ),
    )
    .leftJoin(
      stockSettings,
      and(
        eq(stockSettings.organizationId, organizationId),
        eq(stockSettings.resourceId, resources.id),
      ),
    )
    .where(
      and(
        eq(resources.organizationId, organizationId),
        ne(resources.status, "archived"),
      ),
    )
    .orderBy(asc(resources.name), asc(resources.id));

  const bulkIds = itemRows
    .filter((row) => (row.trackingMode ?? "bulk") !== "serialized")
    .map((row) => row.id);
  const serializedIds = itemRows
    .filter((row) => (row.trackingMode ?? "bulk") === "serialized")
    .map((row) => row.id);
  const warehouseId = context.centralWarehouse?.id ?? null;

  const bulkAvailability = new Map<string, number>();
  if (warehouseId && bulkIds.length) {
    const rows = await db
      .select({
        resourceId: stockLocationBalances.resourceId,
        quantity: stockLocationBalances.quantity,
      })
      .from(stockLocationBalances)
      .where(
        and(
          eq(stockLocationBalances.organizationId, organizationId),
          eq(stockLocationBalances.locationResourceId, warehouseId),
          inArray(stockLocationBalances.resourceId, bulkIds),
        ),
      );
    for (const row of rows) {
      bulkAvailability.set(row.resourceId, row.quantity);
    }
  }

  const serializedAvailability = new Map<string, number>();
  if (warehouseId && serializedIds.length) {
    const rows = await db
      .select({
        resourceId: stockUnits.resourceId,
        quantity: count(),
      })
      .from(stockUnits)
      .where(
        and(
          eq(stockUnits.organizationId, organizationId),
          eq(stockUnits.locationResourceId, warehouseId),
          eq(stockUnits.status, "available"),
          inArray(stockUnits.resourceId, serializedIds),
        ),
      )
      .groupBy(stockUnits.resourceId);
    for (const row of rows) {
      serializedAvailability.set(row.resourceId, Number(row.quantity));
    }
  }

  const items: FranchiseCatalogItem[] = itemRows.map((row) => {
    const trackingMode =
      (row.trackingMode ?? "bulk") === "serialized" ? "serialized" : "bulk";
    const available =
      trackingMode === "serialized"
        ? (serializedAvailability.get(row.id) ?? 0)
        : Math.max(0, bulkAvailability.get(row.id) ?? 0);
    return {
      id: row.id,
      name: row.name,
      subtitle: row.subtitle,
      sku: row.sku,
      type: row.type,
      trackingMode,
      unitName: row.unitName ?? "unit",
      availableQuantity: available,
    };
  });

  return {
    centralWarehouse: context.centralWarehouse,
    items,
  };
}

export async function getFranchiseStoreStock(
  organizationId: string,
  franchiseeId: string,
  storeId: string,
): Promise<FranchiseStoreStock> {
  const context = await getFranchiseeContext(organizationId, franchiseeId);
  const store = context.stores.find((candidate) => candidate.id === storeId);
  if (!store) {
    throw new FranchiseOperationError("Store not found.", 404);
  }

  const [bulkRows, unitRows] = await Promise.all([
    db
      .select({
        resourceId: resources.id,
        name: resources.name,
        subtitle: resources.subtitle,
        sku: resources.sku,
        unitName: stockSettings.unitName,
        quantity: stockLocationBalances.quantity,
      })
      .from(stockLocationBalances)
      .innerJoin(
        resources,
        and(
          eq(resources.organizationId, organizationId),
          eq(resources.id, stockLocationBalances.resourceId),
        ),
      )
      .leftJoin(
        stockSettings,
        and(
          eq(stockSettings.organizationId, organizationId),
          eq(stockSettings.resourceId, resources.id),
        ),
      )
      .where(
        and(
          eq(stockLocationBalances.organizationId, organizationId),
          eq(stockLocationBalances.locationResourceId, store.locationResourceId),
          ne(stockLocationBalances.quantity, 0),
          ne(resources.status, "archived"),
          sql`coalesce(${stockSettings.trackingMode}, 'bulk') <> 'serialized'`,
        ),
      )
      .orderBy(asc(resources.name), asc(resources.id)),
    db
      .select({
        id: stockUnits.id,
        code: stockUnits.code,
        status: stockUnits.status,
        resourceId: resources.id,
        name: resources.name,
        subtitle: resources.subtitle,
        sku: resources.sku,
        unitName: stockSettings.unitName,
      })
      .from(stockUnits)
      .innerJoin(
        resources,
        and(
          eq(resources.organizationId, organizationId),
          eq(resources.id, stockUnits.resourceId),
        ),
      )
      .innerJoin(
        stockSettings,
        and(
          eq(stockSettings.organizationId, organizationId),
          eq(stockSettings.resourceId, resources.id),
          eq(stockSettings.trackingMode, "serialized"),
        ),
      )
      .where(
        and(
          eq(stockUnits.organizationId, organizationId),
          eq(stockUnits.locationResourceId, store.locationResourceId),
          ne(resources.status, "archived"),
        ),
      )
      .orderBy(asc(resources.name), asc(resources.id), asc(stockUnits.code)),
  ]);

  const items: FranchiseStoreStockItem[] = bulkRows.map((row) => ({
    resourceId: row.resourceId,
    name: row.name,
    subtitle: row.subtitle,
    sku: row.sku,
    trackingMode: "bulk" as const,
    unitName: row.unitName ?? "unit",
    quantity: row.quantity,
    units: [],
  }));

  const serializedByResource = new Map<string, FranchiseStoreStockItem>();
  for (const unit of unitRows) {
    let item = serializedByResource.get(unit.resourceId);
    if (!item) {
      item = {
        resourceId: unit.resourceId,
        name: unit.name,
        subtitle: unit.subtitle,
        sku: unit.sku,
        trackingMode: "serialized",
        unitName: unit.unitName ?? "unit",
        quantity: 0,
        units: [],
      };
      serializedByResource.set(unit.resourceId, item);
    }
    if (unit.status === "available") item.quantity += 1;
    item.units.push({ id: unit.id, code: unit.code, status: unit.status });
  }
  items.push(...serializedByResource.values());
  items.sort((left, right) => left.name.localeCompare(right.name));

  return {
    store: {
      id: store.id,
      name: store.name,
      locationResourceId: store.locationResourceId,
    },
    items,
  };
}

export async function listFranchiseeOrders(
  organizationId: string,
  franchiseeId: string,
  options: { status?: OrderStatus; limit?: number } = {},
) {
  const context = await getFranchiseeContext(organizationId, franchiseeId);
  return listOrders(organizationId, {
    type: "sale",
    storeIds: context.stores.map((store) => store.id),
    status: options.status,
    limit: options.limit ?? 100,
  });
}

export async function getFranchiseeOrder(
  organizationId: string,
  franchiseeId: string,
  orderId: string,
) {
  const context = await getFranchiseeContext(organizationId, franchiseeId);
  const order = await getOrder(organizationId, orderId);
  if (
    !order ||
    !order.storeId ||
    !context.stores.some((store) => store.id === order.storeId)
  ) {
    return null;
  }
  return order;
}

export async function createFranchiseeOrder(
  organizationId: string,
  franchiseeId: string,
  input: FranchiseOrderCreateRequest,
  actor: string,
  idempotency: { key: string; requestHash: string },
) {
  const context = await getFranchiseeContext(organizationId, franchiseeId);
  const store = context.stores.find(
    (candidate) => candidate.id === input.storeId && candidate.isActive,
  );
  if (!store) {
    throw new FranchiseOperationError(
      "Choose one of your active stores for this order.",
      422,
    );
  }
  return createStoreOrder(
    organizationId,
    {
      storeId: store.id,
      contactId: store.contactId,
      reference: input.reference ?? null,
      note: input.note,
      lines: input.lines.map((line) => ({
        resourceId: line.resourceId,
        quantity: line.quantity,
        note: line.note,
      })),
    },
    actor,
    idempotency,
  );
}

export async function updateFranchiseeOrder(
  organizationId: string,
  franchiseeId: string,
  orderId: string,
  patch: FranchiseOrderPatchRequest,
) {
  const context = await getFranchiseeContext(organizationId, franchiseeId);
  const existing = await getOrder(organizationId, orderId);
  if (
    !existing ||
    !existing.storeId ||
    !context.stores.some((store) => store.id === existing.storeId)
  ) {
    return null;
  }
  const hasProgress = existing.lines.some(
    (line) => line.fulfilledQuantity > 0 || line.returnedQuantity > 0,
  );
  if (
    existing.status === "cancelled" ||
    hasProgress ||
    !["confirmed", "draft"].includes(existing.status)
  ) {
    throw new FranchiseOperationError(
      "Only unfulfilled store orders can be changed or cancelled.",
      409,
    );
  }
  return updateOrder(organizationId, orderId, patch, {
    allowedStoreIds: context.stores.map((store) => store.id),
  });
}
