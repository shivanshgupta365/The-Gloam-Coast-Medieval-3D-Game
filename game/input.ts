import type { InputAction } from "./types";

const KEY_MAP: Record<string, InputAction> = {
  KeyW: "forward",
  ArrowUp: "forward",
  KeyS: "backward",
  ArrowDown: "backward",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  ShiftLeft: "sprint",
  ShiftRight: "sprint",
  Space: "jump",
  ControlLeft: "dodge",
  ControlRight: "dodge",
  KeyJ: "attack",
  KeyK: "heavyAttack",
  KeyQ: "block",
  KeyE: "interact",
  KeyF: "vehicle",
  KeyP: "photo",
  Escape: "pause",
};

const EDGE_ACTIONS = new Set<InputAction>([
  "jump",
  "dodge",
  "attack",
  "heavyAttack",
  "interact",
  "vehicle",
  "pause",
  "reset",
  "photo",
]);

function isEditableControl(target: EventTarget | null) {
  if (!target || typeof target !== "object") return false;
  const element = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
  };
  if (element.isContentEditable === true) return true;
  if (typeof element.tagName !== "string") return false;
  return ["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(
    element.tagName.toUpperCase(),
  );
}

export class InputController {
  private held = new Set<InputAction>();
  private pressed = new Set<InputAction>();
  private target: Window | null = null;

  attach(target: Window) {
    if (this.target) return;
    this.target = target;
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("blur", this.clear);
  }

  detach() {
    if (!this.target) return;
    this.target.removeEventListener("keydown", this.onKeyDown);
    this.target.removeEventListener("keyup", this.onKeyUp);
    this.target.removeEventListener("blur", this.clear);
    this.target = null;
    this.clear();
  }

  isHeld(action: InputAction) {
    return this.held.has(action);
  }

  consume(action: InputAction) {
    const active = this.pressed.has(action);
    this.pressed.delete(action);
    return active;
  }

  press(action: InputAction) {
    if (!this.held.has(action) || EDGE_ACTIONS.has(action)) {
      this.pressed.add(action);
    }
    this.held.add(action);
  }

  release(action: InputAction) {
    this.held.delete(action);
  }

  reset() {
    this.clear();
  }

  private onKeyDown = (event: KeyboardEvent) => {
    if (isEditableControl(event.target)) return;
    const action = KEY_MAP[event.code];
    if (!action) return;
    if (
      event.code.startsWith("Arrow") ||
      event.code === "Space" ||
      event.code === "Tab"
    ) {
      event.preventDefault();
    }
    if (!event.repeat || !EDGE_ACTIONS.has(action)) this.press(action);
  };

  private onKeyUp = (event: KeyboardEvent) => {
    const action = KEY_MAP[event.code];
    if (action) this.release(action);
  };

  private clear = () => {
    this.held.clear();
    this.pressed.clear();
  };
}
