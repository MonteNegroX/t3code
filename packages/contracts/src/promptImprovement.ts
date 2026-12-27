import * as Schema from "effect/Schema";

import { NonBlankString, ProjectId } from "./baseSchemas.ts";
import { PROVIDER_SEND_TURN_MAX_INPUT_CHARS } from "./chatAttachment.ts";

/** `fix` corrects the wording with minimal edits; `rephrase` writes a fuller prompt from it. */
export const PromptImprovementMode = Schema.Literals(["fix", "rephrase"]);
export type PromptImprovementMode = typeof PromptImprovementMode.Type;

export const PROMPT_IMPROVEMENT_MAX_CONTEXT_CHARS = 1200;

export const PromptImprovementInput = Schema.Struct({
  mode: PromptImprovementMode,
  draft: NonBlankString.check(Schema.isMaxLength(PROVIDER_SEND_TURN_MAX_INPUT_CHARS)),
  /** What the draft may refer to, such as attachment names and recent messages. */
  context: Schema.optional(
    Schema.String.check(Schema.isMaxLength(PROMPT_IMPROVEMENT_MAX_CONTEXT_CHARS)),
  ),
  /** Picks the project's text generation model over the environment's. */
  projectId: Schema.optional(ProjectId),
});
export type PromptImprovementInput = typeof PromptImprovementInput.Type;

export const PromptImprovementResult = Schema.Struct({ text: NonBlankString });
export type PromptImprovementResult = typeof PromptImprovementResult.Type;

export const PromptImprovementErrorReason = Schema.Literals([
  "generation-failed",
  "empty-reply",
  "incomplete-reply",
  /** The reply lost or changed an attachment, mention, link or code from the draft. */
  "content-lost",
]);
export type PromptImprovementErrorReason = typeof PromptImprovementErrorReason.Type;

export class PromptImprovementError extends Schema.TaggedError<PromptImprovementError>()(
  "PromptImprovementError",
  {
    reason: PromptImprovementErrorReason,
    detail: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return this.detail;
  }
}
