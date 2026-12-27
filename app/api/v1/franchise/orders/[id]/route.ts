import { z } from "zod";

import { requireFranchiseePermission, readJsonBody } from "@/lib/franchise-api";
import { franchiseOrderPatchSchema } from "@/lib/franchise-contract";
import {
  FranchiseOperationError,
  franchiseHttpError,
  getFranchiseeOrder,
  updateFranchiseeOrder,
} from "@/lib/franchise";
import { orderHttpError } from "@/lib/orders";

type Context = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: Context) {
  const authorization = await requireFranchiseePermission(
    request,
    "franchisee.orders.manage",
  );
  if (authorization.response) return authorization.response;
  const id = z.string().uuid().safeParse((await context.params).id);
  if (!id.success) {
    return Response.json({ error: "Invalid order id." }, { status: 422 });
  }
  try {
    const order = await getFranchiseeOrder(
      authorization.identity.organizationId,
      authorization.franchiseeId,
      id.data,
    );
    return order
      ? Response.json({ order })
      : Response.json({ error: "Order not found." }, { status: 404 });
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to load this order.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to load franchisee order", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}

export async function PATCH(request: Request, context: Context) {
  const authorization = await requireFranchiseePermission(
    request,
    "franchisee.orders.manage",
  );
  if (authorization.response) return authorization.response;
  const id = z.string().uuid().safeParse((await context.params).id);
  if (!id.success) {
    return Response.json({ error: "Invalid order id." }, { status: 422 });
  }
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = franchiseOrderPatchSchema.safeParse(body.payload);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid order update.", details: parsed.error.flatten() },
      { status: 422 },
    );
  }
  try {
    const order = await updateFranchiseeOrder(
      authorization.identity.organizationId,
      authorization.franchiseeId,
      id.data,
      parsed.data,
    );
    return order
      ? Response.json({ order })
      : Response.json({ error: "Order not found." }, { status: 404 });
  } catch (error) {
    const failure =
      error instanceof FranchiseOperationError
        ? franchiseHttpError(error, "Unable to update this order.")
        : orderHttpError(error, "Unable to update this order.");
    if (failure.status === 500) {
      console.error("Failed to update franchisee order", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
