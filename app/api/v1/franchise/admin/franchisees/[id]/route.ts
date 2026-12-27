import { z } from "zod";

import { requireFranchiseAdmin, readJsonBody } from "@/lib/franchise-api";
import { franchiseeUpdateSchema } from "@/lib/franchise-contract";
import {
  FranchiseOperationError,
  franchiseHttpError,
  updateFranchisee,
} from "@/lib/franchise";

type Context = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: Context) {
  const authorization = await requireFranchiseAdmin(request);
  if (authorization.response) return authorization.response;
  const id = z.string().uuid().safeParse((await context.params).id);
  if (!id.success) {
    return Response.json({ error: "Invalid franchisee id." }, { status: 422 });
  }
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = franchiseeUpdateSchema.safeParse(body.payload);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid franchisee details.", details: parsed.error.flatten() },
      { status: 422 },
    );
  }
  try {
    const overview = await updateFranchisee(
      authorization.identity.organizationId,
      id.data,
      parsed.data,
      authorization.identity.subject,
    );
    return Response.json(overview);
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to update this franchisee.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to update franchisee", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
