import type { Metadata } from "next";

import { FranchiseManager } from "@/components/franchise-manager";
import { SettingsPageHeader } from "@/components/settings-page-header";
import { requireSettingsPermission } from "@/lib/settings-access";
import { getT } from "@/lib/ui-i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT("settings");
  return {
    title: t("pages.franchisees.title"),
    description: t("pages.franchisees.metaDescription"),
  };
}

export default async function FranchiseesSettingsPage() {
  await requireSettingsPermission("franchise.manage");
  const { t } = await getT("settings");

  return (
    <>
      <SettingsPageHeader
        title={t("pages.franchisees.title")}
        description={t("pages.franchisees.description")}
      />
      <FranchiseManager />
    </>
  );
}
