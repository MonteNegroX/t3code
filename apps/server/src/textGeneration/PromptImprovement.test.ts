import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import * as TextGenerationOperations from "@t3tools/provider-core/server/textGenerationOperations";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import { expect } from "vite-plus/test";

import * as ServerSettings from "../serverSettings.ts";
import * as PromptImprovement from "./PromptImprovement.ts";
import * as TextGeneration from "./TextGeneration.ts";

const improveWithReply = (
  input: Parameters<PromptImprovement.PromptImprovement["Service"]["improve"]>[0],
  reply: string,
) => {
  let prompt = "";
  const textGeneration = TextGenerationOperations.fromRunner("Test", (request) => {
    prompt = request.prompt;
    return TextGenerationOperations.decodeJsonReply(
      request,
      "Test",
      JSON.stringify({ prompt: reply }),
    );
  });
  return Effect.gen(function* () {
    const service = yield* PromptImprovement.PromptImprovement;
    const result = yield* service.improve(input).pipe(Effect.result);
    return {
      prompt,
      outcome: Result.isSuccess(result) ? result.success.text : result.failure.reason,
    };
  }).pipe(
    Effect.provide(
      PromptImprovement.layer.pipe(
        Layer.provide(Layer.succeed(TextGeneration.TextGeneration, textGeneration)),
        Layer.provide(ServerSettings.layerTest()),
        Layer.provide(NodeServices.layer),
      ),
    ),
  );
};

const shot = "![shot.png](t3-context://v1/image/image_0b1c)";
const draft = `/plan pleas look at ${shot} and [app.ts](src/app.ts) , run \`pnpm test\` see https://example.com/a?b=1`;

// The composer deletes an attachment whose link leaves the draft, so a reply that lost one must fail.
it.effect.each([
  {
    name: "puts attachment links back",
    reply:
      "/plan Please look at [shot.png](t3-ref:0) and [app.ts](src/app.ts), run `pnpm test`, see https://example.com/a?b=1.",
    outcome: `/plan Please look at ${shot} and [app.ts](src/app.ts), run \`pnpm test\`, see https://example.com/a?b=1.`,
  },
  {
    name: "lost attachment",
    reply: "/plan Please look at [app.ts](src/app.ts), run `pnpm test`, https://example.com/a?b=1",
    outcome: "content-lost",
  },
  {
    name: "invented attachment",
    reply:
      "/plan [shot.png](t3-ref:0) [b.png](t3-ref:1) [app.ts](src/app.ts) `pnpm test` https://example.com/a?b=1",
    outcome: "content-lost",
  },
  {
    name: "lost file mention",
    reply: "/plan Look at [shot.png](t3-ref:0), run `pnpm test`, https://example.com/a?b=1",
    outcome: "content-lost",
  },
  {
    name: "changed code",
    reply:
      "/plan [shot.png](t3-ref:0) [app.ts](src/app.ts) `pnpm run test` https://example.com/a?b=1",
    outcome: "content-lost",
  },
  {
    name: "moved command",
    reply:
      "Please /plan [shot.png](t3-ref:0) [app.ts](src/app.ts) `pnpm test` https://example.com/a?b=1",
    outcome: "content-lost",
  },
  { name: "empty reply", reply: " \n", outcome: "empty-reply" },
])("fixes a draft only with a reply that kept its content: $name", ({ reply, outcome }) =>
  Effect.gen(function* () {
    const result = yield* improveWithReply({ mode: "fix", draft }, reply);
    expect(result.prompt).not.toContain("t3-context://");
    expect(result.outcome).toBe(outcome);
  }),
);

it.effect("refuses a fix that returns only the start of a long draft", () =>
  Effect.gen(function* () {
    const long = "The build fails on the second step and I do not know why. ".repeat(8);
    const { outcome } = yield* improveWithReply({ mode: "fix", draft: long }, long.slice(0, 120));
    expect(outcome).toBe("incomplete-reply");
  }),
);
