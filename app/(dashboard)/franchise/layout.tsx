import { redirect } from "next/navigation";

import { getSessionIdentity } from "@/lib/api-auth";
import { organizationPath } from "@/lib/organization-path";

export default async function FranchiseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const identity = await getSessionIdentity();
  if (!identity) redirect("/login");
  if (!identity.franchiseeId) {
    redirect(organizationPath(identity.organization.slug, "/inventory"));
  }
  return <>{children}</>;
}
