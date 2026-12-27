import { requireFranchiseePermission } from "@/lib/franchise-api";
import {
  FranchiseOperationError,
  franchiseHttpError,
  getFranchiseeContext,
} from "@/lib/franchise";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authorization = await requireFranchiseePermission(
    request,
    "franchisee.stock.read",
  );
  if (authorization.response) return authorization.response;
  try {
    const context = await getFranchiseeContext(
      authorization.identity.organizationId,
      authorization.franchiseeId,
    );
    return Response.json({ stores: context.stores });
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to load your stores.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to load franchisee stores", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
