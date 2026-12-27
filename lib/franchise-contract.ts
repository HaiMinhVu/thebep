import { z } from "zod";

export const franchisePasswordSchema = z
  .string()
  .min(6, "Password must contain at least 6 characters.")
  .max(72, "Password must contain at most 72 characters.")
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "Password must contain at most 72 UTF-8 bytes.",
  );

const franchiseeNameSchema = z.string().trim().min(1).max(160);
const storeNameSchema = z.string().trim().min(1).max(240);

export const franchiseeCreateSchema = z
  .object({
    name: franchiseeNameSchema,
    email: z.string().trim().toLowerCase().email().max(320),
    password: franchisePasswordSchema,
  })
  .strict();

export const franchiseeUpdateSchema = z
  .object({
    name: franchiseeNameSchema.optional(),
    isActive: z.boolean().optional(),
    password: franchisePasswordSchema.optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
    message: "Provide at least one franchisee change.",
  });

export const storeCreateSchema = z
  .object({
    name: storeNameSchema,
    locationResourceId: z.string().uuid().nullable().optional(),
    contactId: z.string().uuid().nullable().optional(),
  })
  .strict();

export const storeUpdateSchema = z
  .object({
    name: storeNameSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
    message: "Provide at least one store change.",
  });

export const franchiseSettingsSchema = z
  .object({
    centralWarehouseResourceId: z.string().uuid(),
  })
  .strict();

export const franchiseOrderLineSchema = z
  .object({
    resourceId: z.string().uuid(),
    quantity: z.number().int().min(1).max(2_000_000_000),
    note: z.string().trim().max(20_000).optional(),
  })
  .strict();

const uniqueLines = (
  lines: Array<{ resourceId: string }>,
  context: z.RefinementCtx,
) => {
  if (new Set(lines.map((line) => line.resourceId)).size !== lines.length) {
    context.addIssue({
      code: "custom",
      path: ["lines"],
      message: "Each inventory item may appear only once in an order.",
    });
  }
};

export const franchiseOrderCreateSchema = z
  .object({
    storeId: z.string().uuid(),
    reference: z.string().trim().max(160).nullable().optional(),
    note: z.string().trim().max(20_000).optional(),
    lines: z.array(franchiseOrderLineSchema).min(1).max(100),
  })
  .strict()
  .superRefine((value, context) => uniqueLines(value.lines, context));

export const franchiseOrderPatchSchema = z
  .object({
    reference: z.string().trim().max(160).nullable().optional(),
    note: z.string().trim().max(20_000).optional(),
    status: z.literal("cancelled").optional(),
    lines: z.array(franchiseOrderLineSchema).min(1).max(100).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.lines) uniqueLines(value.lines, context);
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one order change.",
  });

export type FranchiseAdminStore = {
  id: string;
  franchiseeId: string;
  name: string;
  isActive: boolean;
  locationResourceId: string;
  locationName: string;
  contactId: string;
  contactName: string;
  createdAt: string;
  updatedAt: string;
};

export type FranchiseAdminFranchisee = {
  id: string;
  name: string;
  userId: string;
  email: string;
  userName: string;
  isActive: boolean;
  userIsActive: boolean;
  membershipActive: boolean;
  createdAt: string;
  updatedAt: string;
  stores: FranchiseAdminStore[];
};

export type FranchiseAdminLocation = {
  id: string;
  name: string;
  subtitle: string | null;
  type: string;
  status: string;
};

export type FranchiseAdminContact = {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
};

export type FranchiseAdminOverview = {
  centralWarehouse: { id: string; name: string } | null;
  locations: FranchiseAdminLocation[];
  contacts: FranchiseAdminContact[];
  franchisees: FranchiseAdminFranchisee[];
};

export type FranchiseeStore = {
  id: string;
  name: string;
  isActive: boolean;
  locationResourceId: string;
  contactId: string;
};

export type FranchiseePortalSummary = {
  franchisee: { id: string; name: string };
  centralWarehouse: { id: string; name: string } | null;
  stores: FranchiseeStore[];
};

export type FranchiseCatalogItem = {
  id: string;
  name: string;
  subtitle: string;
  sku: string | null;
  type: string;
  trackingMode: "bulk" | "serialized";
  unitName: string;
  availableQuantity: number;
};

export type FranchiseCatalog = {
  centralWarehouse: { id: string; name: string } | null;
  items: FranchiseCatalogItem[];
};

export type FranchiseStoreStockItem = {
  resourceId: string;
  name: string;
  subtitle: string;
  sku: string | null;
  trackingMode: "bulk" | "serialized";
  unitName: string;
  quantity: number;
  units: Array<{ id: string; code: string; status: string }>;
};

export type FranchiseStoreStock = {
  store: { id: string; name: string; locationResourceId: string };
  items: FranchiseStoreStockItem[];
};

export type FranchiseeCreateRequest = z.infer<typeof franchiseeCreateSchema>;
export type FranchiseeUpdateRequest = z.infer<typeof franchiseeUpdateSchema>;
export type StoreCreateRequest = z.infer<typeof storeCreateSchema>;
export type StoreUpdateRequest = z.infer<typeof storeUpdateSchema>;
export type FranchiseSettingsRequest = z.infer<typeof franchiseSettingsSchema>;
export type FranchiseOrderCreateRequest = z.infer<
  typeof franchiseOrderCreateSchema
>;
export type FranchiseOrderPatchRequest = z.infer<
  typeof franchiseOrderPatchSchema
>;
