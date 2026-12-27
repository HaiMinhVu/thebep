import { z } from "zod";

import { requireFranchiseAdmin, readJsonBody } from "@/lib/franchise-api";
import { storeCreateSchema } from "@/lib/franchise-contract";
import {
  FranchiseOperationError,
  createStore,
  franchiseHttpError,
} from "@/lib/franchise";

type Context = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: Context) {
  const authorization = await requireFranchiseAdmin(request);
  if (authorization.response) return authorization.response;
  const id = z.string().uuid().safeParse((await context.params).id);
  if (!id.success) {
    return Response.json({ error: "Invalid franchisee id." }, { status: 422 });
  }
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = storeCreateSchema.safeParse(body.payload);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid store details.", details: parsed.error.flatten() },
      { status: 422 },
    );
  }
  try {
    const overview = await createStore(
      authorization.identity.organizationId,
      id.data,
      parsed.data,
      authorization.identity.subject,
    );
    return Response.json(overview, { status: 201 });
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to create this store.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to create store", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
