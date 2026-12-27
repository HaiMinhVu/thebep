import { z } from "zod";

import { requireFranchiseAdmin, readJsonBody } from "@/lib/franchise-api";
import { storeUpdateSchema } from "@/lib/franchise-contract";
import {
  FranchiseOperationError,
  franchiseHttpError,
  updateStore,
} from "@/lib/franchise";

type Context = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: Context) {
  const authorization = await requireFranchiseAdmin(request);
  if (authorization.response) return authorization.response;
  const id = z.string().uuid().safeParse((await context.params).id);
  if (!id.success) {
    return Response.json({ error: "Invalid store id." }, { status: 422 });
  }
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = storeUpdateSchema.safeParse(body.payload);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid store details.", details: parsed.error.flatten() },
      { status: 422 },
    );
  }
  try {
    const overview = await updateStore(
      authorization.identity.organizationId,
      id.data,
      parsed.data,
      authorization.identity.subject,
    );
    return Response.json(overview);
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to update this store.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to update store", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
