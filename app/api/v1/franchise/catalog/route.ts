import { requireFranchiseePermission } from "@/lib/franchise-api";
import {
  FranchiseOperationError,
  franchiseHttpError,
  getFranchiseCatalog,
} from "@/lib/franchise";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authorization = await requireFranchiseePermission(
    request,
    "franchisee.catalog.read",
  );
  if (authorization.response) return authorization.response;
  try {
    return Response.json(
      await getFranchiseCatalog(
        authorization.identity.organizationId,
        authorization.franchiseeId,
      ),
    );
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to load the catalog.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to load franchise catalog", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
