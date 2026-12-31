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

/**
 * True while the click that asked for pointer lock is still being dispatched.
 *
 * `requestPointerLock()` resolves and `pointerlockchange` fires asynchronously,
 * so the `pointerup` / `click` of the very same press can be handled before the
 * store knows the mouse is locked. Picking code checks this flag so the click
 * that enters 3D look mode never also inspects the building under the cursor
 * (which would open the dossier and immediately release the mouse again).
 */
export const lockRequest = {
  pending: false,
}
