import type { PromptImprovementMode } from "@t3tools/contracts/promptImprovement";
import { T, useGT } from "gt-react";
import { ChevronDownIcon, PenLineIcon, SpellCheckIcon, Undo2Icon } from "lucide-react";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { useComposerMenuProps } from "./composerEventScope";

export function ComposerImproveButton({
  running,
  canUndo,
  onStart,
  onCancel,
  onUndo,
}: {
  readonly running: boolean;
  readonly canUndo: boolean;
  readonly onStart: (mode: PromptImprovementMode) => void;
  readonly onCancel: () => void;
  readonly onUndo: () => void;
}) {
  const gt = useGT();
  const composerMenuProps = useComposerMenuProps();
  const label = running ? gt`Cancel improving` : gt`Improve prompt`;
  const menuLabel = gt`Ways to improve the prompt`;
  return (
    <div className="flex shrink-0 items-center">
      <SharedTooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => (running ? onCancel() : onStart("fix"))}
            aria-label={label}
          />
        }
        label={label}
      >
        {running ? <Spinner /> : <SpellCheckIcon />}
      </SharedTooltipTrigger>
      {running ? null : (
        <Menu>
          <SharedTooltipTrigger
            render={
              <MenuTrigger
                render={
                  <Button type="button" variant="ghost" size="icon-tiny" aria-label={menuLabel} />
                }
              />
            }
            label={menuLabel}
          >
            <ChevronDownIcon />
          </SharedTooltipTrigger>
          <MenuPopup align="start" {...composerMenuProps}>
            <MenuItem onClick={() => onStart("fix")}>
              <SpellCheckIcon />
              <T context="improve prompt menu item, corrects typos and broken phrases">
                Fix mistakes
              </T>
            </MenuItem>
            <MenuItem onClick={() => onStart("rephrase")}>
              <PenLineIcon />
              <T context="improve prompt menu item, rewrites a rough draft as a clear, structured prompt">
                Rephrase as a full prompt
              </T>
            </MenuItem>
          </MenuPopup>
        </Menu>
      )}
      {canUndo ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onPointerDown={(event) => event.preventDefault()}
          onClick={onUndo}
        >
          <Undo2Icon />
          <T context="button that puts back the prompt as it was before it was improved">Undo</T>
        </Button>
      ) : null}
    </div>
  );
}
