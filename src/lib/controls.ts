/**
 * Non-reactive input shared between the HUD's hold-to-walk buttons and the
 * camera rig. Per-frame values must not live in React state.
 */
export const walkInput = {
  /** -1..1, set by on-screen buttons (mobile) */
  touchForward: 0,
  /** -1..1, set by on-screen buttons */
  touchStrafe: 0,
}

export function setTouchForward(value: number) {
  walkInput.touchForward = value
}

export function setTouchStrafe(value: number) {
  walkInput.touchStrafe = value
}
