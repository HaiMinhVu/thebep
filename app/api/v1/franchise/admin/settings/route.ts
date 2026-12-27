import { requireFranchiseAdmin, readJsonBody } from "@/lib/franchise-api";
import { franchiseSettingsSchema } from "@/lib/franchise-contract";
import {
  FranchiseOperationError,
  franchiseHttpError,
  updateFranchiseSettings,
} from "@/lib/franchise";

export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  const authorization = await requireFranchiseAdmin(request);
  if (authorization.response) return authorization.response;
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = franchiseSettingsSchema.safeParse(body.payload);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid franchise settings.", details: parsed.error.flatten() },
      { status: 422 },
    );
  }
  try {
    const overview = await updateFranchiseSettings(
      authorization.identity.organizationId,
      parsed.data,
      authorization.identity.subject,
    );
    return Response.json(overview);
  } catch (error) {
    const failure = franchiseHttpError(error, "Unable to save franchise settings.");
    if (failure.status === 500 && !(error instanceof FranchiseOperationError)) {
      console.error("Failed to save franchise settings", error);
    }
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
