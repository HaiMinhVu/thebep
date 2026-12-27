import "server-only";

import type { AppPermission } from "@/lib/access-control-contract";
import {
  requirePermission,
  requireSessionPermission,
  type RequestIdentity,
} from "@/lib/api-auth";

export async function requireFranchiseAdmin(request: Request) {
  return requireSessionPermission(request, "franchise.manage");
}

export async function requireFranchiseePermission(
  request: Request,
  permission: AppPermission,
): Promise<
  | { identity: RequestIdentity; franchiseeId: string; response: null }
  | { identity: null; franchiseeId: null; response: Response }
> {
  const authorization = await requirePermission(request, permission);
  if (authorization.response) {
    return { identity: null, franchiseeId: null, response: authorization.response };
  }
  if (
    authorization.identity.kind !== "session" ||
    !authorization.identity.franchiseeId
  ) {
    return {
      identity: null,
      franchiseeId: null,
      response: Response.json(
        { error: "This action requires an active franchisee account." },
        { status: 403 },
      ),
    };
  }
  return {
    identity: authorization.identity,
    franchiseeId: authorization.identity.franchiseeId,
    response: null,
  };
}

export async function readJsonBody(
  request: Request,
): Promise<{ payload: unknown; response: null } | { payload: null; response: Response }> {
  try {
    return { payload: await request.json(), response: null };
  } catch {
    return {
      payload: null,
      response: Response.json(
        { error: "Expected a JSON request body." },
        { status: 400 },
      ),
    };
  }
}
