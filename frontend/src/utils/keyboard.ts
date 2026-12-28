import type { KeyboardEvent as ReactKeyboardEvent } from "react";

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isEditableElement(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const el = node as {
    tagName?: unknown;
    isContentEditable?: unknown;
    getAttribute?: (name: string) => string | null;
  };
  if (typeof el.tagName === "string" && EDITABLE_TAGS.has(el.tagName.toUpperCase())) {
    return true;
  }
  if (el.isContentEditable === true) {
    return true;
  }
  if (typeof el.getAttribute === "function") {
    const ce = el.getAttribute("contenteditable");
    if (ce === "" || ce === "true" || ce === "plaintext-only") {
      return true;
    }
  }
  return false;
}

/**
 * Shadow-DOM-safe check for whether a global KeyboardEvent originated inside an
 * editable form control (`<input>`, `<textarea>`, `<select>`, or `contenteditable`).
 *
 * Inside Home Assistant's `<flower-management-panel>` Shadow Root, `event.target`
 * is retargeted to the custom element host by the time the event reaches `window`.
 * Walking `event.composedPath()` inspects the real inner target across Shadow DOM
 * boundaries so global shortcuts (e.g. Backspace/Delete) never fire while typing.
 */
export function isEditableKeyboardEvent(event: KeyboardEvent): boolean {
  if (typeof event.composedPath === "function") {
    const path = event.composedPath();
    for (const node of path) {
      if (isEditableElement(node)) {
        return true;
      }
    }
  }
  return isEditableElement(event.target);
}

/**
 * For inputs that commit their draft value in `onBlur`: pressing Enter commits
 * once via `blur()` and dismisses the on-screen mobile keyboard.
 */
export function blurOnEnter(
  event: ReactKeyboardEvent<HTMLInputElement>,
): void {
  if (event.key === "Enter" || event.key === "Done") {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.blur();
  }
}

export function blurActiveInputInForm(form: HTMLFormElement): void {
  const active = form.querySelector("input:focus, textarea:focus");
  if (active instanceof HTMLElement) {
    active.blur();
  }
}
