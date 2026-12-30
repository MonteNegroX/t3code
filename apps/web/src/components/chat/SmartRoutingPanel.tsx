import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import {
  SmartRoutingMode,
  type ServerSettingsPatch,
  type SmartRoutingSettings,
} from "@t3tools/contracts/settings";
import {
  type RoutingCandidate,
  remainingPercent,
  ROUTING_RESERVE_PERCENT,
  type SubscriptionRoute,
} from "@t3tools/shared/usageLimits";
import { formatResetsIn } from "@t3tools/shared/usageLimitsCopy";
import * as Schema from "effect/Schema";
import { msg, T, useGT, useMessages } from "gt-react";
import {
  CheckIcon,
  GaugeIcon,
  RouteIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  type LucideIcon,
} from "lucide-react";
import { useLayoutEffect, useState } from "react";

import { useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { cn } from "../../lib/utils";
import { registerModelPickerContent } from "../../modelPickerVisibility";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { useEnvironmentScope } from "../../state/session";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

export const SMART_ROUTING_MODE_LABELS = {
  off: msg({ context: "Smart Routing mode" })`Off`,
  notify: msg({ context: "Smart Routing mode" })`Notify`,
  suggest: msg({ context: "Smart Routing mode" })`Suggest`,
  auto: msg({ context: "Smart Routing mode" })`Auto`,
};

const isSmartRoutingMode = Schema.is(SmartRoutingMode);

const ROW_GRID =
  "grid w-full grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-3 px-3.5 max-sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] max-sm:gap-2 max-sm:px-2";

function WindowCell({
  window,
  now,
  unit,
}: {
  readonly window: ServerProviderUsageWindow | null;
  readonly now: number;
  /** The window kind the column header already names. */
  readonly unit: ServerProviderUsageWindow["kind"];
}) {
  const m = useMessages();
  if (!window) return <span />;
  const left = remainingPercent(window);
  const resetsIn = formatResetsIn(window, now, m, "in");
  return (
    <span className="flex min-w-0 flex-col gap-1 tabular-nums">
      <span className="text-sm">{left}%</span>
      <span aria-hidden className="h-1.25 w-full max-w-24 overflow-hidden rounded-full bg-muted">
        <span
          className={cn(
            "block h-full rounded-full",
            left < ROUTING_RESERVE_PERCENT ? "bg-warning" : "bg-success",
          )}
          style={{ width: `${left}%` }}
        />
      </span>
      <span className="truncate text-xs text-muted-foreground">
        {[window.kind === unit ? null : window.label, resetsIn].filter(Boolean).join(" · ")}
      </span>
    </span>
  );
}

function paceOfHeadroom(headroom: number) {
  return headroom > 5 ? "under" : headroom < -5 ? "ahead" : "on";
}

const PACE_ICONS: Record<"under" | "on" | "ahead", LucideIcon> = {
  under: TrendingDownIcon,
  on: GaugeIcon,
  ahead: TrendingUpIcon,
};

function PaceCell({ candidate }: { readonly candidate: RoutingCandidate }) {
  const gt = useGT();
  const { headroom, state } = candidate;
  const pace = headroom === null ? null : paceOfHeadroom(headroom);
  const Icon = pace ? PACE_ICONS[pace] : null;
  const stateLabel =
    state === "reserve"
      ? gt`In reserve`
      : state === "exhausted"
        ? gt`Out of usage`
        : state === "stale"
          ? gt`Limits out of date`
          : state === "excluded"
            ? gt`Not used for routing`
            : null;
  const points = headroom === null ? null : headroom > 0 ? `+${headroom}` : String(headroom);
  return (
    <span className="flex min-w-0 flex-col gap-0.5 max-sm:col-span-full max-sm:flex-row max-sm:gap-2 max-sm:text-xs">
      {pace && Icon ? (
        <span
          className={cn(
            "flex items-center gap-1.5 text-sm max-sm:text-xs",
            pace === "under"
              ? "text-success-foreground"
              : pace === "ahead"
                ? "text-warning-foreground"
                : "text-muted-foreground",
          )}
        >
          <Icon aria-hidden className="size-3.5 shrink-0" />
          <span>
            {pace === "under" ? gt`Under pace` : pace === "ahead" ? gt`Ahead of pace` : gt`On pace`}
          </span>
        </span>
      ) : null}
      <span className="truncate text-xs text-muted-foreground tabular-nums">
        {stateLabel ??
          (points === null
            ? gt`Pace unknown`
            : gt({ context: "percentage points of unused limit" })`${{ points }} pp`)}
      </span>
    </span>
  );
}

function CandidateRow({
  candidate,
  entry,
  selected,
  now,
  canWrite,
  onIncludedChange,
}: {
  readonly candidate: RoutingCandidate;
  readonly entry: ProviderInstanceEntry | undefined;
  readonly selected: boolean;
  readonly now: number;
  readonly canWrite: boolean;
  readonly onIncludedChange: (included: boolean) => void;
}) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);
  const { provider, selection, headroom } = candidate;
  const name = entry?.displayName ?? provider.displayName ?? provider.instanceId;
  const model =
    provider.models.find(({ slug }) => slug === selection.model)?.name ?? selection.model;
  const window = candidate.longest ?? candidate.session;
  const used = window ? 100 - remainingPercent(window) : 0;
  return (
    <li className="border-b border-border/60 last:border-b-0">
      <button
        type="button"
        aria-expanded={expanded}
        aria-current={selected || undefined}
        onClick={() => setExpanded(!expanded)}
        className={cn(
          ROW_GRID,
          "cursor-pointer rounded-md py-2.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          selected && "bg-accent",
          candidate.state === "excluded" && "opacity-64",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <ProviderInstanceIcon
            driverKind={provider.driver}
            displayName={name}
            accentColor={entry?.accentColor}
            acpRegistryAgentId={entry?.acpRegistryAgentId}
            acpRegistryIconUrl={entry?.acpRegistryIconUrl}
            className="size-6 max-sm:hidden"
            iconClassName="size-5"
          />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
              <span className="truncate">{name}</span>
              {selected ? (
                <CheckIcon
                  role="img"
                  aria-label={gt`Selected subscription`}
                  className="size-3.5 shrink-0"
                />
              ) : null}
            </span>
            <span className="truncate text-xs text-muted-foreground">{model}</span>
          </span>
        </span>
        <WindowCell window={candidate.session} now={now} unit="session" />
        <WindowCell window={candidate.longest} now={now} unit="weekly" />
        <PaceCell candidate={candidate} />
      </button>
      {expanded ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3.5 pt-1 pb-3 text-xs text-muted-foreground max-sm:px-2">
          <span>
            {window && headroom !== null
              ? gt`${{ window: window.label }}: ${{ elapsed: used + headroom }}% of the time has passed, ${{ used }}% of the limit is used.`
              : gt`The provider does not say when this limit resets, so its pace is unknown.`}
          </span>
          <label className="flex cursor-pointer items-center gap-2 text-foreground">
            <Checkbox
              checked={candidate.state !== "excluded"}
              disabled={!canWrite}
              onCheckedChange={onIncludedChange}
            />
            <T>Use for routing</T>
          </label>
        </div>
      ) : null}
    </li>
  );
}

/** How the composer's thread relates to Auto. */
export type AutoRoutingScope = "follows" | "picked" | "started";

export function SmartRoutingPanel({
  environmentId,
  settings,
  route,
  now,
  instanceEntries,
  currentInstanceId,
  scope,
  switchBlockedReason,
  onSwitch,
  onFollowAuto,
  onShowModels,
}: {
  readonly environmentId: EnvironmentId;
  readonly settings: SmartRoutingSettings;
  readonly route: SubscriptionRoute;
  readonly now: number;
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly currentInstanceId: ProviderInstanceEntry["instanceId"];
  readonly scope: AutoRoutingScope;
  /** Why this thread cannot move to the recommended subscription, if it cannot. */
  readonly switchBlockedReason: string | null;
  readonly onSwitch: (target: RoutingCandidate) => void;
  readonly onFollowAuto: () => void;
  readonly onShowModels: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const view = useOwnerWindow();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes this picker's mount to global keydown handlers
  useLayoutEffect(() => registerModelPickerContent(view.document), [view]);
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  const update = (smartRouting: NonNullable<ServerSettingsPatch["smartRouting"]>) =>
    updateSettings({ smartRouting });

  const entryOf = (instanceId: ProviderInstanceEntry["instanceId"]) =>
    instanceEntries.find((entry) => entry.instanceId === instanceId);
  const nameOf = (instanceId: ProviderInstanceEntry["instanceId"]) =>
    entryOf(instanceId)?.displayName ?? instanceId;
  const { mode } = settings;
  const { target } = route;
  const following = mode === "auto" && scope === "follows";
  const current = nameOf(currentInstanceId);
  const targetName = target ? nameOf(target.provider.instanceId) : "";
  const shown = target ?? route.current;
  const shownWindow = shown?.longest ?? shown?.session ?? null;
  const resetsIn = shownWindow ? formatResetsIn(shownWindow, now, m) : null;
  const remaining = shownWindow ? remainingPercent(shownWindow) : 0;
  const limitLine = shownWindow
    ? resetsIn
      ? gt`${{ label: shownWindow.label }}: ${{ remaining }}% left, ${{ resetsIn }}`
      : gt`${{ label: shownWindow.label }}: ${{ remaining }}% left`
    : gt`Smart Routing compares only subscriptions that report their limits.`;

  const title =
    mode === "off"
      ? gt`Smart Routing is off`
      : following
        ? gt`Next task → ${{ subscription: target ? targetName : current }}`
        : target
          ? mode === "suggest"
            ? gt`Switch from ${{ current }} to ${{ target: targetName }}?`
            : gt`${{ target: targetName }} has more unused limit`
          : route.current?.state === "ready"
            ? gt`${{ current }} is a good choice now`
            : route.current?.state === "reserve" || route.current?.state === "exhausted"
              ? gt`${{ current }} is running low, and no other subscription has room`
              : gt`No recommendation for ${{ current }}`;
  const description =
    mode === "off"
      ? gt`Choose a mode to use the subscription with the most unused limit first.`
      : mode === "auto" && scope === "picked"
        ? gt`You picked the model for this thread, so Auto leaves it alone.`
        : target && switchBlockedReason && !following
          ? switchBlockedReason
          : limitLine;
  const canSwitch =
    target !== null &&
    switchBlockedReason === null &&
    (mode === "suggest" || (mode === "auto" && scope === "started"));

  return (
    <div
      data-model-picker-routing
      // The available width reads as max-content while the popup is measured, so cap by the window.
      className="flex max-h-(--available-height) w-172 max-w-[calc(100vw-1rem)] flex-col"
    >
      <div className="flex flex-wrap items-center gap-2.5 border-b border-border/70 px-4 py-3">
        <RouteIcon aria-hidden className="size-5 text-primary" />
        <span className="font-medium">
          <T>Smart Routing</T>
        </span>
        <ToggleGroup
          aria-label={gt`Smart Routing mode`}
          className="ms-auto max-sm:ms-0"
          disabled={!canWrite}
          value={[mode]}
          onValueChange={([next]) => {
            if (isSmartRoutingMode(next)) update({ mode: next });
          }}
        >
          {SmartRoutingMode.literals.map((value) => (
            <Toggle key={value} value={value}>
              {m(SMART_ROUTING_MODE_LABELS[value])}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <div
        role="status"
        className={cn(
          "flex min-h-17 items-center gap-3 px-4 py-3",
          mode === "off" ? "bg-muted/40" : "bg-success/12",
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn("text-sm font-medium", mode !== "off" && "text-success-foreground")}>
            {title}
          </span>
          <span className="text-xs text-muted-foreground">{description}</span>
        </div>
        {mode === "auto" && scope === "picked" ? (
          <Button size="sm" onClick={onFollowAuto}>
            <T>Use Auto</T>
          </Button>
        ) : canSwitch ? (
          <Button size="sm" onClick={() => onSwitch(target)}>
            {gt({ context: "button that moves the thread to another subscription" })`Switch`}
          </Button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pt-2">
        {route.candidates.length === 0 ? (
          <p className="px-3.5 py-6 text-center text-sm text-muted-foreground">
            <T>No subscription has reported its limits yet.</T>
          </p>
        ) : (
          <>
            <div aria-hidden className={cn(ROW_GRID, "pb-1.5 text-xs text-muted-foreground")}>
              <span>
                <T>Subscription</T>
              </span>
              <span>
                <T>Session left</T>
              </span>
              <span>
                <T>Weekly left</T>
              </span>
              <span className="max-sm:hidden">
                <T>Pace</T>
              </span>
            </div>
            <ul>
              {route.candidates.map((candidate) => {
                const { instanceId } = candidate.provider;
                return (
                  <CandidateRow
                    key={instanceId}
                    candidate={candidate}
                    entry={entryOf(instanceId)}
                    selected={instanceId === currentInstanceId}
                    now={now}
                    canWrite={canWrite}
                    onIncludedChange={(included) =>
                      update({
                        excludedInstanceIds: included
                          ? settings.excludedInstanceIds.filter((id) => id !== instanceId)
                          : [...settings.excludedInstanceIds, instanceId],
                      })
                    }
                  />
                );
              })}
            </ul>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-2.5">
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox
            checked={settings.keepReserve}
            disabled={!canWrite}
            onCheckedChange={(keepReserve) => update({ keepReserve })}
          />
          {gt`Keep ${{ reserve: ROUTING_RESERVE_PERCENT }}% in reserve`}
        </label>
        <Button size="sm" variant="ghost" onClick={onShowModels}>
          <T>All models</T>
        </Button>
      </div>
    </div>
  );
}
