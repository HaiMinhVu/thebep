import { z } from "zod";

import { orderStatuses } from "@/db/schema";
import { requireFranchiseePermission, readJsonBody } from "@/lib/franchise-api";
import { franchiseOrderCreateSchema } from "@/lib/franchise-contract";
import {
  FranchiseOperationError,
  createFranchiseeOrder,
  franchiseHttpError,
  listFranchiseeOrders,
} from "@/lib/franchise";
import {
  hashIdempotentPayload,
  idempotencyResponseHeaders,
  readIdempotencyKey,
} from "@/lib/idempotency";
import { orderHttpError } from "@/lib/orders";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authorization = await requireFranchiseePermission(
    request,
    "franchisee.orders.manage",
  );
  if (authorization.response) return authorization.response;
  const url = new URL(request.url);
  const rawStatus = url.searchParams.get("status");
  const status = rawStatus ? z.enum(orderStatuses).safeParse(rawStatus) : null;
  const limit = Number(url.searchParams.get("limit") ?? "100");
  if (
    (status && !status.success) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    return Response.json({ error: "Invalid order query." }, { status: 422 });
  }
  try {
    return Response.json(
      await listFranchiseeOrders(
        authorization.identity.organizationId,
        authorization.franchiseeId,
        {
          status: status?.success ? status.data : undefined,
          limit,
        },
      ),
    );
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to load orders.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to load franchisee orders", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}

export async function POST(request: Request) {
  const authorization = await requireFranchiseePermission(
    request,
    "franchisee.orders.manage",
  );
  if (authorization.response) return authorization.response;
  const idempotency = readIdempotencyKey(request);
  if (idempotency.error) return idempotency.error;
  if (!idempotency.key) {
    return Response.json(
      { error: "Idempotency-Key is required for an order." },
      { status: 400 },
    );
  }
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = franchiseOrderCreateSchema.safeParse(body.payload);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid order.", details: parsed.error.flatten() },
      { status: 422 },
    );
  }
  try {
    const result = await createFranchiseeOrder(
      authorization.identity.organizationId,
      authorization.franchiseeId,
      parsed.data,
      authorization.identity.subject,
      {
        key: idempotency.key,
        requestHash: hashIdempotentPayload({
          actor: authorization.identity.subject,
          order: parsed.data,
        }),
      },
    );
    return Response.json(result.response, {
      status: result.replayed ? 200 : 201,
      headers: idempotencyResponseHeaders(idempotency.key, result.replayed),
    });
  } catch (error) {
    const failure =
      error instanceof FranchiseOperationError
        ? franchiseHttpError(error, "Unable to create this order.")
        : orderHttpError(error, "Unable to create this order.");
    if (failure.status === 500) {
      console.error("Failed to create franchisee order", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
