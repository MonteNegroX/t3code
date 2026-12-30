import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { ServerSettings } from "@t3tools/contracts/settings";
import { routeSubscriptions } from "@t3tools/shared/usageLimits";
import { useEffect } from "react";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useNowMinute } from "../../hooks/useNowMinute";

/** Where the next task should run, kept current as limits arrive and windows elapse. */
export function useSubscriptionRoute(input: {
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly settings: ServerSettings;
  readonly projectId: ProjectId | null;
  readonly current: ModelSelection;
}) {
  const now = Date.parse(`${useNowMinute()}:00.000Z`);
  return { now, ...routeSubscriptions({ ...input, now }) };
}

/** In Auto, an unsent draft follows the route until the user picks a model for it. */
export function useAutoRoutedDraft(input: {
  readonly draftId: DraftId | null;
  readonly enabled: boolean;
  readonly target: ModelSelection | null;
}): void {
  const setModelSelection = useComposerDraftStore((store) => store.setModelSelection);
  const { draftId, target } = input;
  const apply = input.enabled && draftId !== null && target !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- limits pushed by the server and the passing of time change the route, and no handler sees either
  useEffect(() => {
    if (apply) setModelSelection(draftId, target, { replaceOptions: true });
  }, [apply, draftId, setModelSelection, target]);
}
