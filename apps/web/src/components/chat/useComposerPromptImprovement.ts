import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type {
  PromptImprovementErrorReason,
  PromptImprovementMode,
} from "@t3tools/contracts/promptImprovement";
import { improvePromptDraft } from "@t3tools/client-runtime/prompt-improvement";
import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts/orchestrationV2";
import { useAtomValue } from "@effect/atom-react";
import { msg, useMessages } from "gt-react";
import { useEffect, useState } from "react";

import type { MessageResolver } from "~/i18n/messages";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

import { toastManager } from "../ui/toast";
import { pendingDraftWork } from "./pendingDraftWork";

function failureDescription(
  reason: PromptImprovementErrorReason | null,
  error: unknown,
  m: MessageResolver,
): string {
  switch (reason) {
    case "empty-reply":
      return m(msg("The model returned an empty reply. Your draft is unchanged."));
    case "incomplete-reply":
      return m(msg("The model returned only part of the text. Your draft is unchanged."));
    case "content-lost":
      return m(
        msg("The model changed an attachment, mention, link or code. Your draft is unchanged."),
      );
    default:
      return error instanceof Error && error.message
        ? error.message
        : m(msg("Your draft is unchanged."));
  }
}

export function useComposerPromptImprovement({
  environmentId,
  projectId,
  draftKey,
  prompt,
  attachments,
  readDraft,
  readTurnItems,
  replaceDraft,
}: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly draftKey: string;
  readonly prompt: string;
  readonly attachments: ReadonlyArray<{ readonly name: string }>;
  readonly readDraft: () => string;
  readonly readTurnItems: () => ReadonlyArray<OrchestrationV2ProjectedTurnItem>;
  /** Refuses when the draft is no longer `expected`. */
  readonly replaceDraft: (expected: string, text: string) => boolean;
}) {
  const m = useMessages();
  const improve = useAtomCommand(serverEnvironment.improvePrompt, { reportFailure: false });
  const permitted = useAtomValue(serverEnvironment.improvePrompt.permissionAtom(environmentId));
  const supported = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    (config) => config?.environment.capabilities.promptImprovement === true,
  );
  const [run, setRun] = useState<{
    readonly draftKey: string;
    readonly draft: string;
    readonly abort: AbortController;
  } | null>(null);
  const [replaced, setReplaced] = useState<{
    readonly draftKey: string;
    readonly before: string;
    readonly after: string;
  } | null>(null);
  const active = run?.draftKey === draftKey && run.draft === prompt ? run : null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops the server request once the draft it works on is edited, switched or closed
  useEffect(() => (active ? () => active.abort.abort() : undefined), [active]);

  const start = async (mode: PromptImprovementMode) => {
    if (active) return;
    const draft = readDraft();
    const current = { draftKey, draft, abort: new AbortController() };
    setRun(current);
    const outcome = await pendingDraftWork.improvePrompt(draftKey, () =>
      improvePromptDraft({
        mode,
        draft,
        projectId,
        attachmentNames: attachments.map(({ name }) => name),
        turnItems: readTurnItems(),
        signal: current.abort.signal,
        request: (input, signal) => improve({ environmentId, input }, { signal }),
      }),
    );
    setRun((latest) => (latest === current ? null : latest));
    if (outcome.type === "improved") {
      if (replaceDraft(draft, outcome.text)) {
        setReplaced({ draftKey, before: draft, after: outcome.text });
      }
    } else if (outcome.type === "unchanged") {
      toastManager.add({ type: "info", title: m(msg("Nothing to improve in this prompt")) });
    } else if (outcome.type === "failed") {
      toastManager.add({
        type: "error",
        title: m(msg("Could not improve the prompt")),
        description: failureDescription(outcome.reason, outcome.error, m),
      });
    }
  };

  const undoable =
    replaced !== null && replaced.draftKey === draftKey && replaced.after === prompt
      ? replaced
      : null;

  return {
    available: supported && permitted,
    running: active !== null,
    canUndo: undoable !== null,
    start,
    cancel: () => active?.abort.abort(),
    undo: () => {
      if (undoable && replaceDraft(undoable.after, undoable.before)) setReplaced(null);
    },
  };
}
