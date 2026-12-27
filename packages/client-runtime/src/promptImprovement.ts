import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts/orchestrationV2";
import {
  PROMPT_IMPROVEMENT_MAX_CONTEXT_CHARS,
  PromptImprovementError,
  type PromptImprovementErrorReason,
  type PromptImprovementInput,
  type PromptImprovementMode,
  type PromptImprovementResult,
} from "@t3tools/contracts/promptImprovement";
import { assistantCitationsToPlainText } from "@t3tools/shared/assistantCitations";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import {
  collectComposerInlineTokens,
  composerFileLinksToPlainText,
  restoreTrailingTokenSpace,
} from "@t3tools/shared/composerInlineTokens";
import * as Schema from "effect/Schema";

import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "./state/runtime.ts";

export type PromptImprovementOutcome =
  | { readonly type: "improved"; readonly text: string }
  | { readonly type: "unchanged" }
  | { readonly type: "cancelled" }
  | {
      readonly type: "failed";
      /** Null when the server did not answer. */
      readonly reason: PromptImprovementErrorReason | null;
      readonly error: unknown;
    };

const CONTEXT_MESSAGES = 3;
const CONTEXT_ATTACHMENTS_CHARS = 240;
const isPromptImprovementError = Schema.is(PromptImprovementError);

const cutLine = (line: string, chars: number) =>
  line.length > chars ? `${line.slice(0, chars - 1)}…` : line;

/** What a rephrased draft may refer to: its attachments and the end of the conversation. */
function improvementContext(
  attachmentNames: ReadonlyArray<string>,
  turnItems: ReadonlyArray<OrchestrationV2ProjectedTurnItem>,
) {
  const attachments =
    attachmentNames.length === 0
      ? []
      : [cutLine(`Attached: ${attachmentNames.join(", ")}`, CONTEXT_ATTACHMENTS_CHARS)];
  const recent = turnItems
    .flatMap(({ item }) =>
      (item.type === "user_message" || item.type === "assistant_message") && item.text.trim() !== ""
        ? [item]
        : [],
    )
    .slice(-CONTEXT_MESSAGES);
  const lineChars =
    Math.floor(
      (PROMPT_IMPROVEMENT_MAX_CONTEXT_CHARS - CONTEXT_ATTACHMENTS_CHARS) / CONTEXT_MESSAGES,
    ) - 1;
  const conversation = recent.map(({ type, text }) => {
    const plain = assistantCitationsToPlainText(
      composerFileLinksToPlainText(replaceComposerContextReferences(text, ({ label }) => label)),
    );
    const speaker = type === "user_message" ? "Person" : "Agent";
    return cutLine(`${speaker}: ${plain.trim().replace(/\s+/gu, " ")}`, lineChars);
  });
  const lines = [...attachments, ...conversation];
  return lines.length === 0 ? undefined : lines.join("\n");
}

/** Asks for a better draft. Only `improved` carries text to put in the composer. */
export async function improvePromptDraft<E>(input: {
  readonly mode: PromptImprovementMode;
  readonly draft: string;
  readonly projectId: ProjectId | null;
  readonly attachmentNames: ReadonlyArray<string>;
  readonly turnItems: ReadonlyArray<OrchestrationV2ProjectedTurnItem>;
  readonly signal: AbortSignal;
  readonly request: (
    input: PromptImprovementInput,
    signal: AbortSignal,
  ) => Promise<AtomCommandResult<PromptImprovementResult, E>>;
}): Promise<PromptImprovementOutcome> {
  if (replaceComposerContextReferences(input.draft, () => "").trim() === "") {
    return { type: "unchanged" };
  }
  const context =
    input.mode === "rephrase"
      ? improvementContext(input.attachmentNames, input.turnItems)
      : undefined;
  const result = await input.request(
    {
      mode: input.mode,
      draft: input.draft,
      ...(context === undefined ? {} : { context }),
      ...(input.projectId === null ? {} : { projectId: input.projectId }),
    },
    input.signal,
  );
  if (input.signal.aborted || isAtomCommandInterrupted(result)) return { type: "cancelled" };
  if (result._tag === "Failure") {
    const error = squashAtomCommandFailure(result);
    return {
      type: "failed",
      reason: isPromptImprovementError(error) ? error.reason : null,
      error,
    };
  }
  const text = result.value.text.trim();
  if (text === input.draft.trim()) return { type: "unchanged" };
  return {
    type: "improved",
    text: restoreTrailingTokenSpace(text, collectComposerInlineTokens),
  };
}
