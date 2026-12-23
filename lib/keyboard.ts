import type { KeyboardEvent } from "react";

/**
 * True only for a deliberate Enter. While a Chinese or Japanese keyboard is composing, Enter
 * picks a candidate. Safari ends composition before the key event, and reports it as 229.
 */
export function isSubmitKey(event: KeyboardEvent) {
  return event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229;
}

/** True when a key press belongs to something the learner is typing into. */
export function isTyping(event: globalThis.KeyboardEvent) {
  const target = event.target;
  return event.isComposing
    || (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)));
}
