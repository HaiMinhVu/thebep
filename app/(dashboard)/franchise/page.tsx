import { redirect } from "next/navigation";

import { getSessionIdentity } from "@/lib/api-auth";
import { organizationPath } from "@/lib/organization-path";

export const dynamic = "force-dynamic";

export default async function FranchiseIndexPage() {
  const identity = await getSessionIdentity();
  if (!identity) redirect("/login");
  redirect(organizationPath(identity.organization.slug, "/franchise/orders"));
}
