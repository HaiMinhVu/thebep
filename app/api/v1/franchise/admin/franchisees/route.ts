import { requireFranchiseAdmin, readJsonBody } from "@/lib/franchise-api";
import { franchiseeCreateSchema } from "@/lib/franchise-contract";
import {
  FranchiseOperationError,
  createFranchisee,
  franchiseHttpError,
} from "@/lib/franchise";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const authorization = await requireFranchiseAdmin(request);
  if (authorization.response) return authorization.response;
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = franchiseeCreateSchema.safeParse(body.payload);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid franchisee details.", details: parsed.error.flatten() },
      { status: 422 },
    );
  }
  try {
    const overview = await createFranchisee(
      authorization.identity.organizationId,
      parsed.data,
      authorization.identity.subject,
    );
    return Response.json(overview, { status: 201 });
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to create this franchisee.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to create franchisee", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
