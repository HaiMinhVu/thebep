"use client";

import {
  BookOpen,
  Boxes,
  ClipboardList,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingCart,
  Trash2,
  Warehouse,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "next-i18next/client";

import {
  Field,
  Input,
  NumberInput,
  SearchInput,
  Select,
  Textarea,
} from "@/components/form-controls";
import { OrganizationLink as Link } from "@/components/organization-routing";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Skeleton,
} from "@/components/ui";
import { fetchJson } from "@/lib/client-types";
import { formatDate } from "@/lib/client-formatters";
import type {
  FranchiseCatalog,
  FranchiseCatalogItem,
  FranchiseePortalSummary,
  FranchiseStoreStock,
} from "@/lib/franchise-contract";

export type FranchisePortalSection = "orders" | "catalog" | "stock";

type PortalOrderLine = {
  id: string;
  resourceId: string;
  resourceName: string;
  resourceSubtitle?: string | null;
  resourceSku: string | null;
  quantity: number;
  fulfilledQuantity: number;
  returnedQuantity: number;
  openQuantity: number;
  note: string;
  trackingMode: "bulk" | "serialized";
  unitName: string;
};

type PortalOrder = {
  id: string;
  contactName: string;
  storeId: string | null;
  storeName: string | null;
  reference: string | null;
  status: string;
  orderedAt: string;
  note: string;
  lines: PortalOrderLine[];
  totalQuantity: number;
  totalFulfilled: number;
  totalReturned: number;
};

type DraftLine = {
  key: string;
  resourceId: string;
  quantity: string;
  note: string;
};

function newDraftLine(): DraftLine {
  return {
    key: crypto.randomUUID(),
    resourceId: "",
    quantity: "1",
    note: "",
  };
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function statusTone(status: string) {
  if (["fulfilled", "returned"].includes(status)) return "success" as const;
  if (status === "cancelled") return "danger" as const;
  if (["partially-fulfilled", "partially-returned"].includes(status)) {
    return "warning" as const;
  }
  return "brand" as const;
}

export function FranchisePortal({ section }: { section: FranchisePortalSection }) {
  const { t, i18n } = useT("franchise");
  const locale = i18n.resolvedLanguage ?? i18n.language ?? "en";

  const [summary, setSummary] = useState<FranchiseePortalSummary | null>(null);
  const [catalog, setCatalog] = useState<FranchiseCatalog | null>(null);
  const [orders, setOrders] = useState<PortalOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [storeId, setStoreId] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([newDraftLine()]);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editReference, setEditReference] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editLines, setEditLines] = useState<DraftLine[]>([]);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const [catalogQuery, setCatalogQuery] = useState("");
  const [stockStoreId, setStockStoreId] = useState("");
  const [storeStock, setStoreStock] = useState<FranchiseStoreStock | null>(null);
  const [stockLoading, setStockLoading] = useState(false);

  const load = useCallback(
    async (quiet = false) => {
      if (quiet) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const summaryPayload = await fetchJson<FranchiseePortalSummary>(
          "/api/v1/franchise/summary",
          { cache: "no-store" },
        );
        setSummary(summaryPayload);
        setStoreId((current) =>
          current ||
          summaryPayload.stores.find((store) => store.isActive)?.id ||
          "",
        );
        setStockStoreId((current) =>
          current ||
          summaryPayload.stores.find((store) => store.isActive)?.id ||
          "",
        );
        if (section === "orders" || section === "catalog") {
          const [catalogPayload, ordersPayload] = await Promise.all([
            fetchJson<FranchiseCatalog>("/api/v1/franchise/catalog", {
              cache: "no-store",
            }),
            section === "orders"
              ? fetchJson<{ orders: PortalOrder[] }>(
                  "/api/v1/franchise/orders?limit=100",
                  { cache: "no-store" },
                )
              : Promise.resolve({ orders: [] }),
          ]);
          setCatalog(catalogPayload);
          if (section === "orders") setOrders(ordersPayload.orders ?? []);
        }
      } catch (loadError) {
        setError(errorMessage(loadError, t("errors.load")));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [section, t],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const loadStoreStock = useCallback(
    async (selectedStoreId: string) => {
      if (!selectedStoreId) {
        setStoreStock(null);
        return;
      }
      setStockLoading(true);
      setError(null);
      try {
        const payload = await fetchJson<FranchiseStoreStock>(
          `/api/v1/franchise/stores/${selectedStoreId}/stock`,
          { cache: "no-store" },
        );
        setStoreStock(payload);
      } catch (stockError) {
        setError(errorMessage(stockError, t("errors.load")));
      } finally {
        setStockLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    if (section !== "stock") return;
    if (!stockStoreId) {
      setStoreStock(null);
      return;
    }
    void loadStoreStock(stockStoreId);
  }, [loadStoreStock, section, stockStoreId]);

  const activeStores = useMemo(
    () => (summary?.stores ?? []).filter((store) => store.isActive),
    [summary],
  );
  const catalogItems = useMemo(() => catalog?.items ?? [], [catalog]);
  const filteredCatalog = useMemo(() => {
    const query = catalogQuery.trim().toLocaleLowerCase(locale);
    if (!query) return catalogItems;
    return catalogItems.filter((item) =>
      [item.name, item.subtitle, item.sku]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase(locale)
        .includes(query),
    );
  }, [catalogItems, catalogQuery, locale]);

  function updateDraftLine(key: string, patch: Partial<DraftLine>) {
    setDraftLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function updateEditLine(key: string, patch: Partial<DraftLine>) {
    setEditLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function parsedLines(lines: DraftLine[]) {
    const parsed = lines.map((line) => ({
      resourceId: line.resourceId,
      quantity: Number(line.quantity),
      note: line.note.trim() || undefined,
    }));
    if (
      !parsed.length ||
      parsed.some((line) => !line.resourceId) ||
      parsed.some(
        (line) => !Number.isInteger(line.quantity) || line.quantity < 1,
      ) ||
      new Set(parsed.map((line) => line.resourceId)).size !== parsed.length
    ) {
      return null;
    }
    return parsed;
  }

  function resetOrderForm() {
    setStoreId(activeStores[0]?.id ?? "");
    setReference("");
    setNote("");
    setDraftLines([newDraftLine()]);
  }

  async function createOrder() {
    setError(null);
    setNotice(null);
    if (!activeStores.some((store) => store.id === storeId)) {
      setError(t("errors.selectStore"));
      return;
    }
    const lines = parsedLines(draftLines);
    if (!lines) {
      setError(
        draftLines.length
          ? t("errors.invalidQuantity")
          : t("errors.linesRequired"),
      );
      return;
    }
    setSaving(true);
    try {
      await fetchJson("/api/v1/franchise/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          storeId,
          reference: reference.trim() || null,
          note,
          lines,
        }),
      });
      resetOrderForm();
      setFormOpen(false);
      await load(true);
      setNotice(t("portal.orderCreated"));
    } catch (createError) {
      setError(errorMessage(createError, t("errors.createOrder")));
    } finally {
      setSaving(false);
    }
  }

  function startEdit(order: PortalOrder) {
    setEditingId(order.id);
    setEditReference(order.reference ?? "");
    setEditNote(order.note);
    setEditLines(
      order.lines.map((line) => ({
        key: line.id,
        resourceId: line.resourceId,
        quantity: String(line.quantity),
        note: line.note,
      })),
    );
    setError(null);
    setNotice(null);
  }

  async function saveEdit(order: PortalOrder) {
    setError(null);
    setNotice(null);
    const lines = parsedLines(editLines);
    if (!lines) {
      setError(
        editLines.length
          ? t("errors.invalidQuantity")
          : t("errors.linesRequired"),
      );
      return;
    }
    setBusyOrderId(order.id);
    try {
      await fetchJson(`/api/v1/franchise/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: editReference.trim() || null,
          note: editNote,
          lines,
        }),
      });
      setEditingId(null);
      await load(true);
      setNotice(t("portal.orderUpdated"));
    } catch (updateError) {
      setError(errorMessage(updateError, t("errors.updateOrder")));
    } finally {
      setBusyOrderId(null);
    }
  }

  async function cancelOrder(order: PortalOrder) {
    setBusyOrderId(order.id);
    setError(null);
    setNotice(null);
    try {
      await fetchJson(`/api/v1/franchise/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
      if (editingId === order.id) setEditingId(null);
      await load(true);
      setNotice(t("portal.orderCancelled"));
    } catch (cancelError) {
      setError(errorMessage(cancelError, t("errors.cancelOrder")));
    } finally {
      setBusyOrderId(null);
    }
  }

  const Icon =
    section === "orders"
      ? ClipboardList
      : section === "catalog"
        ? BookOpen
        : Boxes;

  return (
    <div className="mx-auto w-full max-w-[1240px] space-y-5 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-brand">
            <Icon className="size-4" aria-hidden="true" />
            {t("portal.eyebrow")}
            {summary ? ` · ${summary.franchisee.name}` : ""}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {t(`portal.${section}Title`)}
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
            {t(`portal.${section}Description`)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => void load(true)}
            disabled={refreshing}
          >
            <RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} />
            {t("common.refresh")}
          </Button>
          {section === "orders" ? (
            <Button
              onClick={() => {
                resetOrderForm();
                setFormOpen((current) => !current);
              }}
              disabled={!activeStores.length}
            >
              {formOpen ? <X className="size-4" /> : <Plus className="size-4" />}
              {formOpen ? t("portal.closeForm") : t("portal.newOrder")}
            </Button>
          ) : null}
        </div>
      </header>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {loading && !summary ? (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-48" />
        </div>
      ) : (
        <>
          {summary && !summary.centralWarehouse ? (
            <Alert tone="warning">{t("portal.noWarehouse")}</Alert>
          ) : null}
          {summary && section !== "catalog" && !activeStores.length ? (
            <Alert tone="warning">{t("portal.noStores")}</Alert>
          ) : null}

          {section === "orders" ? (
            <>
              {formOpen ? (
                <Card className="p-4 sm:p-5">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Field label={t("portal.store")} required>
                      <Select
                        value={storeId}
                        onChange={(event) => setStoreId(event.target.value)}
                      >
                        <option value="">{t("portal.chooseStore")}</option>
                        {activeStores.map((store) => (
                          <option key={store.id} value={store.id}>
                            {store.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={t("portal.reference")}>
                      <Input
                        value={reference}
                        maxLength={160}
                        onChange={(event) => setReference(event.target.value)}
                      />
                    </Field>
                    <Field
                      label={t("portal.note")}
                      className="sm:col-span-2"
                    >
                      <Input
                        value={note}
                        maxLength={20_000}
                        onChange={(event) => setNote(event.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="mt-4 space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                      {t("portal.items")}
                    </p>
                    {draftLines.map((line) => (
                      <div
                        key={line.key}
                        className="grid gap-3 rounded-xl border border-border bg-surface-subtle p-3 sm:grid-cols-[minmax(220px,1fr)_110px_minmax(140px,1fr)_auto] sm:items-end"
                      >
                        <Field label={t("portal.chooseItem")} required>
                          <Select
                            value={line.resourceId}
                            onChange={(event) =>
                              updateDraftLine(line.key, {
                                resourceId: event.target.value,
                              })
                            }
                          >
                            <option value="">
                              {t("portal.chooseItem")}
                            </option>
                            {catalogItems.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                                {item.sku ? ` · ${item.sku}` : ""} ·{" "}
                                {t("portal.available")}: {item.availableQuantity}{" "}
                                {item.unitName}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label={t("portal.quantity")} required>
                          <NumberInput
                            min="1"
                            step="1"
                            inputMode="numeric"
                            value={line.quantity}
                            onChange={(event) =>
                              updateDraftLine(line.key, {
                                quantity: event.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label={t("portal.itemNote")}>
                          <Input
                            value={line.note}
                            maxLength={20_000}
                            onChange={(event) =>
                              updateDraftLine(line.key, {
                                note: event.target.value,
                              })
                            }
                          />
                        </Field>
                        <Button
                          variant="ghost"
                          size="md"
                          aria-label={t("common.remove")}
                          disabled={draftLines.length <= 1}
                          onClick={() =>
                            setDraftLines((current) =>
                              current.filter((entry) => entry.key !== line.key),
                            )
                          }
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!catalogItems.length}
                        onClick={() =>
                          setDraftLines((current) => [
                            ...current,
                            newDraftLine(),
                          ])
                        }
                      >
                        <Plus className="size-3.5" />
                        {t("portal.addItem")}
                      </Button>
                      <div className="flex gap-2">
                        <Button
                          variant="ghost"
                          onClick={() => {
                            resetOrderForm();
                            setFormOpen(false);
                          }}
                        >
                          {t("common.cancel")}
                        </Button>
                        <Button
                          onClick={() => void createOrder()}
                          disabled={saving || !activeStores.length}
                        >
                          {saving ? (
                            <LoaderCircle className="size-4 animate-spin" />
                          ) : (
                            <ShoppingCart className="size-4" />
                          )}
                          {t("portal.submitOrder")}
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              ) : null}

              {orders.length ? (
                <div className="space-y-3">
                  {orders.map((order) => {
                    const hasProgress = order.lines.some(
                      (line) =>
                        line.fulfilledQuantity > 0 ||
                        line.returnedQuantity > 0,
                    );
                    const canModify =
                      ["confirmed", "draft"].includes(order.status) &&
                      !hasProgress;
                    const editing = editingId === order.id;
                    return (
                      <Card key={order.id} className="overflow-hidden p-0">
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4 sm:px-5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-sm text-foreground">
                                {order.storeName ?? order.contactName}
                              </strong>
                              <Badge tone={statusTone(order.status)}>
                                {t(`statuses.${order.status}`, {
                                  defaultValue: order.status,
                                })}
                              </Badge>
                            </div>
                            <p className="mt-1 text-xs text-muted">
                              {order.reference || order.id.slice(0, 8)} ·{" "}
                              {t("portal.orderedAt")}{" "}
                              {formatDate(order.orderedAt, locale)} ·{" "}
                              {t("portal.fulfilled")}: {order.totalFulfilled}/
                              {order.totalQuantity}
                            </p>
                          </div>
                          {canModify && !editing ? (
                            <div className="flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => startEdit(order)}
                              >
                                <Pencil className="size-3.5" />
                                {t("portal.editOrder")}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busyOrderId === order.id}
                                onClick={() => void cancelOrder(order)}
                              >
                                {busyOrderId === order.id ? (
                                  <LoaderCircle className="size-3.5 animate-spin" />
                                ) : (
                                  <X className="size-3.5" />
                                )}
                                {t("portal.cancelOrder")}
                              </Button>
                            </div>
                          ) : null}
                        </div>

                        {editing ? (
                          <div className="space-y-3 p-4 sm:px-5">
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label={t("portal.reference")}>
                                <Input
                                  value={editReference}
                                  maxLength={160}
                                  onChange={(event) =>
                                    setEditReference(event.target.value)
                                  }
                                />
                              </Field>
                              <Field label={t("portal.note")}>
                                <Input
                                  value={editNote}
                                  maxLength={20_000}
                                  onChange={(event) =>
                                    setEditNote(event.target.value)
                                  }
                                />
                              </Field>
                            </div>
                            {editLines.map((line) => (
                              <div
                                key={line.key}
                                className="grid gap-3 rounded-xl border border-border bg-surface-subtle p-3 sm:grid-cols-[minmax(220px,1fr)_110px_minmax(140px,1fr)_auto] sm:items-end"
                              >
                                <Field label={t("portal.chooseItem")} required>
                                  <Select
                                    value={line.resourceId}
                                    onChange={(event) =>
                                      updateEditLine(line.key, {
                                        resourceId: event.target.value,
                                      })
                                    }
                                  >
                                    <option value="">
                                      {t("portal.chooseItem")}
                                    </option>
                                    {catalogItems.map((item) => (
                                      <option key={item.id} value={item.id}>
                                        {item.name}
                                        {item.sku ? ` · ${item.sku}` : ""}
                                      </option>
                                    ))}
                                  </Select>
                                </Field>
                                <Field label={t("portal.quantity")} required>
                                  <NumberInput
                                    min="1"
                                    step="1"
                                    inputMode="numeric"
                                    value={line.quantity}
                                    onChange={(event) =>
                                      updateEditLine(line.key, {
                                        quantity: event.target.value,
                                      })
                                    }
                                  />
                                </Field>
                                <Field label={t("portal.itemNote")}>
                                  <Input
                                    value={line.note}
                                    maxLength={20_000}
                                    onChange={(event) =>
                                      updateEditLine(line.key, {
                                        note: event.target.value,
                                      })
                                    }
                                  />
                                </Field>
                                <Button
                                  variant="ghost"
                                  aria-label={t("common.remove")}
                                  disabled={editLines.length <= 1}
                                  onClick={() =>
                                    setEditLines((current) =>
                                      current.filter(
                                        (entry) => entry.key !== line.key,
                                      ),
                                    )
                                  }
                                >
                                  <Trash2 className="size-4" />
                                </Button>
                              </div>
                            ))}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={!catalogItems.length}
                                onClick={() =>
                                  setEditLines((current) => [
                                    ...current,
                                    newDraftLine(),
                                  ])
                                }
                              >
                                <Plus className="size-3.5" />
                                {t("portal.addItem")}
                              </Button>
                              <div className="flex gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditingId(null)}
                                >
                                  {t("common.cancel")}
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={busyOrderId === order.id}
                                  onClick={() => void saveEdit(order)}
                                >
                                  {busyOrderId === order.id ? (
                                    <LoaderCircle className="size-3.5 animate-spin" />
                                  ) : null}
                                  {t("portal.saveOrder")}
                                </Button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="divide-y divide-border">
                            {order.note ? (
                              <p className="px-4 py-3 text-xs text-muted sm:px-5">
                                {order.note}
                              </p>
                            ) : null}
                            {order.lines.map((line) => (
                              <div
                                key={line.id}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-foreground">
                                    {line.resourceName}
                                  </p>
                                  <p className="text-xs text-muted">
                                    {line.resourceSku || t("portal.sku")} ·{" "}
                                    {t("portal.quantity")}: {line.quantity}{" "}
                                    {line.unitName}
                                  </p>
                                  {line.note ? (
                                    <p className="mt-1 text-xs text-muted">
                                      {line.note}
                                    </p>
                                  ) : null}
                                </div>
                                <div className="flex items-center gap-2 text-xs text-muted">
                                  <span>
                                    {t("portal.fulfilled")}:{" "}
                                    {line.fulfilledQuantity}/{line.quantity}
                                  </span>
                                  {line.returnedQuantity > 0 ? (
                                    <span>
                                      {t("portal.returned")}:{" "}
                                      {line.returnedQuantity}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              ) : (
                !formOpen ? (
                  <Card>
                    <EmptyState
                      icon={<ClipboardList className="size-5" />}
                      title={t("portal.noOrders")}
                      description={t("portal.noOrdersDescription")}
                      action={
                        <Button
                          onClick={() => {
                            resetOrderForm();
                            setFormOpen(true);
                          }}
                          disabled={!activeStores.length}
                        >
                          <Plus className="size-4" />
                          {t("portal.newOrder")}
                        </Button>
                      }
                    />
                  </Card>
                ) : null
              )}
            </>
          ) : null}

          {section === "catalog" ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <SearchInput
                  aria-label={t("common.search")}
                  value={catalogQuery}
                  onChange={(event) => setCatalogQuery(event.target.value)}
                  placeholder={t("common.search")}
                  className="max-w-md"
                />
                {catalog?.centralWarehouse ? (
                  <Badge tone="brand">
                    <Warehouse className="mr-1 size-3.5" aria-hidden="true" />
                    {t("portal.centralWarehouse")}:{" "}
                    {catalog.centralWarehouse.name}
                  </Badge>
                ) : null}
              </div>
              <Card className="overflow-hidden p-0">
                {filteredCatalog.length ? (
                  <div className="divide-y divide-border">
                    {filteredCatalog.map((item) => (
                      <CatalogRow key={item.id} item={item} />
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={<BookOpen className="size-5" />}
                    title={
                      catalogItems.length
                        ? t("portal.noItems")
                        : t("portal.noCatalogItems")
                    }
                    description={t("portal.catalogDescription")}
                  />
                )}
              </Card>
            </>
          ) : null}

          {section === "stock" ? (
            <>
              {summary?.stores.length ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Select
                    aria-label={t("portal.store")}
                    value={stockStoreId}
                    onChange={(event) => setStockStoreId(event.target.value)}
                    className="max-w-sm"
                  >
                    <option value="">{t("portal.chooseStore")}</option>
                    {summary.stores.map((store) => (
                      <option key={store.id} value={store.id}>
                        {store.name}
                        {store.isActive ? "" : ` (${t("common.inactive")})`}
                      </option>
                    ))}
                  </Select>
                  {storeStock?.store ? (
                    <span className="text-xs text-muted">
                      {storeStock.store.name}
                    </span>
                  ) : null}
                </div>
              ) : null}
              <Card className="overflow-hidden p-0">
                {stockLoading ? (
                  <div className="space-y-3 p-5">
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                  </div>
                ) : storeStock?.items.length ? (
                  <div className="divide-y divide-border">
                    {storeStock.items.map((item) => (
                      <div
                        key={item.resourceId}
                        className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 sm:px-5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {item.name}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">
                            {item.sku || t("portal.sku")} ·{" "}
                            {item.trackingMode === "serialized"
                              ? t("portal.serialized")
                              : t("portal.bulk")}
                          </p>
                          {item.units.length ? (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {item.units.map((unit) => (
                                <Badge
                                  key={unit.id}
                                  tone={
                                    unit.status === "available"
                                      ? "success"
                                      : unit.status === "reserved"
                                        ? "warning"
                                        : "neutral"
                                  }
                                >
                                  {unit.code}
                                </Badge>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        <p className="text-sm font-semibold text-foreground">
                          {item.quantity} {item.unitName}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={<Boxes className="size-5" />}
                    title={t("portal.stockTitle")}
                    description={t("portal.storeStockEmpty")}
                  />
                )}
              </Card>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}

function CatalogRow({ item }: { item: FranchiseCatalogItem }) {
  const { t } = useT("franchise");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-foreground">
          {item.name}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          {item.subtitle ? `${item.subtitle} · ` : ""}
          {item.sku || t("portal.sku")} ·{" "}
          {item.trackingMode === "serialized"
            ? t("portal.serialized")
            : t("portal.bulk")}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-right text-xs text-muted">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.08em]">
            {t("portal.available")}
          </span>
          <strong className="text-sm text-foreground">
            {item.availableQuantity} {item.unitName}
          </strong>
        </span>
        <Link
          href="/franchise/orders"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[14px] font-medium text-foreground shadow-sm transition hover:bg-surface-subtle"
        >
          <ShoppingCart className="size-3.5" aria-hidden="true" />
          {t("portal.newOrder")}
        </Link>
      </div>
    </div>
  );
}
