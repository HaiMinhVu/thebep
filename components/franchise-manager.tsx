"use client";

import {
  Building2,
  KeyRound,
  LoaderCircle,
  Plus,
  RefreshCw,
  Store,
  UserPlus,
  Warehouse,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useT } from "next-i18next/client";

import { Field, Input, Select } from "@/components/form-controls";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Skeleton,
} from "@/components/ui";
import { fetchJson } from "@/lib/client-types";
import type {
  FranchiseAdminFranchisee,
  FranchiseAdminOverview,
  FranchiseAdminStore,
} from "@/lib/franchise-contract";

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function FranchiseManager() {
  const { t } = useT("franchise");
  const [overview, setOverview] = useState<FranchiseAdminOverview | null>(null);
  const [warehouseId, setWarehouseId] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingWarehouse, setSavingWarehouse] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    async (quiet = false) => {
      if (quiet) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const payload = await fetchJson<FranchiseAdminOverview>(
          "/api/v1/franchise/admin",
          { cache: "no-store" },
        );
        setOverview(payload);
        setWarehouseId(payload.centralWarehouse?.id ?? "");
      } catch (loadError) {
        setError(errorMessage(loadError, t("errors.load")));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [t],
  );

  useEffect(() => {
    void load();
  }, [load]);

  async function saveWarehouse() {
    if (!warehouseId) {
      setError(t("admin.warehouseRequired"));
      return;
    }
    setSavingWarehouse(true);
    setError(null);
    setNotice(null);
    try {
      const payload = await fetchJson<FranchiseAdminOverview>(
        "/api/v1/franchise/admin/settings",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ centralWarehouseResourceId: warehouseId }),
        },
      );
      setOverview(payload);
      setWarehouseId(payload.centralWarehouse?.id ?? "");
      setNotice(t("admin.warehouseSaved"));
    } catch (saveError) {
      setError(errorMessage(saveError, t("errors.save")));
    } finally {
      setSavingWarehouse(false);
    }
  }

  async function createFranchisee() {
    if (!name.trim() || !email.trim() || password.length < 6) {
      setError(t("admin.passwordHint"));
      return;
    }
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const payload = await fetchJson<FranchiseAdminOverview>(
        "/api/v1/franchise/admin/franchisees",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
          }),
        },
      );
      setOverview(payload);
      setName("");
      setEmail("");
      setPassword("");
      setShowCreate(false);
      setNotice(t("admin.created"));
    } catch (createError) {
      setError(errorMessage(createError, t("errors.save")));
    } finally {
      setCreating(false);
    }
  }

  const usedLocations = new Set(
    (overview?.franchisees ?? []).flatMap((franchisee) =>
      franchisee.stores.map((store) => store.locationResourceId),
    ),
  );
  const warehouseResourceId = overview?.centralWarehouse?.id ?? null;

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button
          variant="secondary"
          onClick={() => void load(true)}
          disabled={refreshing}
        >
          <RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} />
          {t("common.refresh")}
        </Button>
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {loading && !overview ? (
        <div className="space-y-3">
          <Skeleton className="h-36" />
          <Skeleton className="h-64" />
        </div>
      ) : overview ? (
        <>
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <Warehouse className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    {t("admin.warehouseTitle")}
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm text-muted">
                    {t("admin.warehouseDescription")}
                  </p>
                </div>
              </div>
              {overview.centralWarehouse ? (
                <Badge tone="brand">{overview.centralWarehouse.name}</Badge>
              ) : (
                <Badge tone="warning">{t("common.none")}</Badge>
              )}
            </div>
            {overview.locations.length ? (
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <Field
                  label={t("admin.warehouseLabel")}
                  className="min-w-0 flex-1"
                >
                  <Select
                    value={warehouseId}
                    onChange={(event) => setWarehouseId(event.target.value)}
                  >
                    <option value="">{t("admin.warehousePlaceholder")}</option>
                    {overview.locations
                      .filter((location) => !usedLocations.has(location.id))
                      .map((location) => (
                        <option key={location.id} value={location.id}>
                          {location.name}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Button
                  onClick={() => void saveWarehouse()}
                  disabled={savingWarehouse || !warehouseId}
                >
                  {savingWarehouse ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Warehouse className="size-4" />
                  )}
                  {t("admin.warehouseSave")}
                </Button>
              </div>
            ) : (
              <p className="mt-4 text-sm text-muted">
                {t("admin.noLocations")}
              </p>
            )}
            {warehouseResourceId ? (
              <p className="mt-2 text-xs text-muted">
                {t("admin.locationHint")}
              </p>
            ) : null}
          </Card>

          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <UserPlus className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    {t("admin.franchiseesTitle")}
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm text-muted">
                    {t("admin.franchiseesDescription")}
                  </p>
                </div>
              </div>
              <Button
                variant={showCreate ? "ghost" : "primary"}
                onClick={() => setShowCreate((current) => !current)}
              >
                <Plus className="size-4" />
                {showCreate ? t("common.close") : t("admin.addFranchisee")}
              </Button>
            </div>

            {showCreate ? (
              <div className="mt-4 grid gap-3 rounded-xl border border-border bg-surface-subtle p-4 sm:grid-cols-3">
                <Field label={t("admin.franchiseeName")} required>
                  <Input
                    value={name}
                    maxLength={160}
                    onChange={(event) => setName(event.target.value)}
                  />
                </Field>
                <Field label={t("admin.email")} required>
                  <Input
                    type="email"
                    value={email}
                    maxLength={320}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </Field>
                <Field
                  label={t("admin.password")}
                  description={t("admin.passwordHint")}
                  required
                >
                  <Input
                    type="password"
                    value={password}
                    minLength={6}
                    maxLength={72}
                    autoComplete="new-password"
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>
                <div className="sm:col-span-3 flex justify-end">
                  <Button
                    onClick={() => void createFranchisee()}
                    disabled={creating}
                  >
                    {creating ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <UserPlus className="size-4" />
                    )}
                    {t("admin.createFranchisee")}
                  </Button>
                </div>
              </div>
            ) : null}

            {overview.franchisees.length ? (
              <div className="mt-5 space-y-4">
                {overview.franchisees.map((franchisee) => (
                  <FranchiseeCard
                    key={franchisee.id}
                    franchisee={franchisee}
                    locations={overview.locations.filter(
                      (location) =>
                        !usedLocations.has(location.id) &&
                        location.id !== warehouseResourceId,
                    )}
                    contacts={overview.contacts}
                    onUpdated={(payload, message) => {
                      setOverview(payload);
                      setWarehouseId(
                        payload.centralWarehouse?.id ?? warehouseId,
                      );
                      setError(null);
                      setNotice(message);
                    }}
                    onError={setError}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                className="mt-4"
                icon={<UserPlus className="size-5" />}
                title={t("admin.franchiseesTitle")}
                description={t("admin.empty")}
                action={
                  <Button onClick={() => setShowCreate(true)}>
                    <Plus className="size-4" />
                    {t("admin.addFranchisee")}
                  </Button>
                }
              />
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}

function FranchiseeCard({
  franchisee,
  locations,
  contacts,
  onUpdated,
  onError,
}: {
  franchisee: FranchiseAdminFranchisee;
  locations: FranchiseAdminOverview["locations"];
  contacts: FranchiseAdminOverview["contacts"];
  onUpdated: (overview: FranchiseAdminOverview, message: string) => void;
  onError: (message: string | null) => void;
}) {
  const { t } = useT("franchise");
  const [busy, setBusy] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");

  async function setActive(isActive: boolean) {
    setBusy("active");
    onError(null);
    try {
      const payload = await fetchJson<FranchiseAdminOverview>(
        `/api/v1/franchise/admin/franchisees/${franchisee.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive }),
        },
      );
      onUpdated(
        payload,
        t(isActive ? "admin.activated" : "admin.deactivated"),
      );
    } catch (error) {
      onError(errorMessage(error, t("errors.save")));
    } finally {
      setBusy(null);
    }
  }

  async function resetPassword() {
    if (newPassword.length < 6) {
      onError(t("admin.passwordHint"));
      return;
    }
    setBusy("password");
    onError(null);
    try {
      const payload = await fetchJson<FranchiseAdminOverview>(
        `/api/v1/franchise/admin/franchisees/${franchisee.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: newPassword }),
        },
      );
      setNewPassword("");
      setResetOpen(false);
      onUpdated(payload, t("admin.resetSaved"));
    } catch (error) {
      onError(errorMessage(error, t("errors.save")));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-foreground">
              {franchisee.name}
            </h3>
            <Badge tone={franchisee.isActive ? "success" : "neutral"}>
              {franchisee.isActive ? t("common.active") : t("common.inactive")}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted">{franchisee.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setResetOpen((current) => !current)}
          >
            <KeyRound className="size-3.5" />
            {t("admin.resetPassword")}
          </Button>
          <Button
            size="sm"
            variant={franchisee.isActive ? "ghost" : "primary"}
            disabled={busy !== null}
            onClick={() => void setActive(!franchisee.isActive)}
          >
            {busy === "active" ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : null}
            {franchisee.isActive
              ? t("admin.deactivate")
              : t("admin.activate")}
          </Button>
        </div>
      </div>

      {resetOpen ? (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-border bg-surface-subtle p-3 sm:flex-row sm:items-end">
          <Field
            label={t("admin.newPassword")}
            description={t("admin.passwordHint")}
            className="min-w-0 flex-1"
          >
            <Input
              type="password"
              value={newPassword}
              minLength={6}
              maxLength={72}
              autoComplete="new-password"
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </Field>
          <Button
            size="sm"
            disabled={busy !== null}
            onClick={() => void resetPassword()}
          >
            {busy === "password" ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <KeyRound className="size-3.5" />
            )}
            {t("admin.resetPassword")}
          </Button>
        </div>
      ) : null}

      <div className="mt-4 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
            <Store className="size-3.5" aria-hidden="true" />
            {t("admin.stores")}
          </h4>
        </div>
        {franchisee.stores.length ? (
          <ul className="mt-3 space-y-2">
            {franchisee.stores.map((store) => (
              <StoreRow
                key={store.id}
                store={store}
                onUpdated={(payload) => onUpdated(payload, t("admin.storeSaved"))}
                onError={onError}
              />
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-muted">{t("admin.noStores")}</p>
        )}
        <StoreCreateForm
          franchiseeId={franchisee.id}
          locations={locations}
          contacts={contacts}
          onUpdated={(payload) => onUpdated(payload, t("admin.storeCreated"))}
          onError={onError}
        />
      </div>
    </section>
  );
}

function StoreRow({
  store,
  onUpdated,
  onError,
}: {
  store: FranchiseAdminStore;
  onUpdated: (overview: FranchiseAdminOverview) => void;
  onError: (message: string | null) => void;
}) {
  const { t } = useT("franchise");
  const [busy, setBusy] = useState(false);

  async function setActive(isActive: boolean) {
    setBusy(true);
    onError(null);
    try {
      const payload = await fetchJson<FranchiseAdminOverview>(
        `/api/v1/franchise/admin/stores/${store.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive }),
        },
      );
      onUpdated(payload);
    } catch (error) {
      onError(errorMessage(error, t("errors.save")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-subtle px-3 py-2.5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="truncate text-sm text-foreground">
            {store.name}
          </strong>
          <Badge tone={store.isActive ? "success" : "neutral"}>
            {store.isActive ? t("common.active") : t("common.inactive")}
          </Badge>
        </div>
        <p className="mt-0.5 text-xs text-muted">
          {t("admin.locationName")}: {store.locationName} ·{" "}
          {t("admin.contactName")}: {store.contactName}
        </p>
      </div>
      <Button
        size="sm"
        variant={store.isActive ? "ghost" : "secondary"}
        disabled={busy}
        onClick={() => void setActive(!store.isActive)}
      >
        {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
        {store.isActive ? t("admin.deactivate") : t("admin.activate")}
      </Button>
    </li>
  );
}

function StoreCreateForm({
  franchiseeId,
  locations,
  contacts,
  onUpdated,
  onError,
}: {
  franchiseeId: string;
  locations: FranchiseAdminOverview["locations"];
  contacts: FranchiseAdminOverview["contacts"];
  onUpdated: (overview: FranchiseAdminOverview) => void;
  onError: (message: string | null) => void;
}) {
  const { t } = useT("franchise");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [locationId, setLocationId] = useState("");
  const [contactId, setContactId] = useState("");
  const [saving, setSaving] = useState(false);

  async function create() {
    if (!name.trim()) return;
    setSaving(true);
    onError(null);
    try {
      const payload = await fetchJson<FranchiseAdminOverview>(
        `/api/v1/franchise/admin/franchisees/${franchiseeId}/stores`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            locationResourceId: locationId || null,
            contactId: contactId || null,
          }),
        },
      );
      setName("");
      setLocationId("");
      setContactId("");
      setOpen(false);
      onUpdated(payload);
    } catch (error) {
      onError(errorMessage(error, t("errors.save")));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <div className="mt-3">
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          <Plus className="size-3.5" />
          {t("admin.addStore")}
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-3 grid gap-3 rounded-xl border border-border bg-surface-subtle p-3 sm:grid-cols-3">
      <Field label={t("admin.storeName")} required>
        <Input
          value={name}
          maxLength={240}
          placeholder={t("admin.storeNamePlaceholder")}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field label={t("admin.location")} description={t("admin.locationHint")}>
        <Select
          value={locationId}
          onChange={(event) => setLocationId(event.target.value)}
        >
          <option value="">{t("admin.locationAuto")}</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("admin.contact")} description={t("admin.contactHint")}>
        <Select
          value={contactId}
          onChange={(event) => setContactId(event.target.value)}
        >
          <option value="">{t("admin.contactAuto")}</option>
          {contacts.map((contact) => (
            <option key={contact.id} value={contact.id}>
              {contact.company
                ? `${contact.company} – ${contact.name}`
                : contact.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-3">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setOpen(false)}
          disabled={saving}
        >
          {t("common.cancel")}
        </Button>
        <Button
          size="sm"
          onClick={() => void create()}
          disabled={saving || !name.trim()}
        >
          {saving ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <Building2 className="size-3.5" />
          )}
          {t("admin.createStore")}
        </Button>
      </div>
    </div>
  );
}
