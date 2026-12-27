import { z } from "zod";

import { requireFranchiseePermission } from "@/lib/franchise-api";
import {
  FranchiseOperationError,
  franchiseHttpError,
  getFranchiseStoreStock,
} from "@/lib/franchise";

type Context = { params: Promise<{ storeId: string }> };

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: Context) {
  const authorization = await requireFranchiseePermission(
    request,
    "franchisee.stock.read",
  );
  if (authorization.response) return authorization.response;
  const storeId = z.string().uuid().safeParse((await context.params).storeId);
  if (!storeId.success) {
    return Response.json({ error: "Invalid store id." }, { status: 422 });
  }
  try {
    const stock = await getFranchiseStoreStock(
      authorization.identity.organizationId,
      authorization.franchiseeId,
      storeId.data,
    );
    return Response.json(stock);
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to load store stock.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to load franchisee store stock", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
