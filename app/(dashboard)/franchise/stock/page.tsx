import type { Metadata } from "next";

import { FranchisePortal } from "@/components/franchise-portal";
import { getT } from "@/lib/ui-i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT("franchise");
  return {
    title: t("metadata.stockTitle"),
    description: t("metadata.stockDescription"),
  };
}

export default function FranchiseStockPage() {
  return <FranchisePortal section="stock" />;
}
