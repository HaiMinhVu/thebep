import { requireFranchiseAdmin } from "@/lib/franchise-api";
import {
  FranchiseOperationError,
  franchiseHttpError,
  getFranchiseAdminOverview,
} from "@/lib/franchise";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authorization = await requireFranchiseAdmin(request);
  if (authorization.response) return authorization.response;
  try {
    return Response.json(
      await getFranchiseAdminOverview(authorization.identity.organizationId),
    );
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to load franchise settings.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to load franchise settings", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
