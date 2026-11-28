/**
 * The easing curves every animation uses, so motion is tuned in one place. EASE_OUT is index.css's --ease-out.
 * The other two are near neighbours kept from earlier screens; collapsing them into EASE_OUT is an owner decision
 * (it changes how those screens feel), and then it is this file alone.
 */
export const EASE_OUT = [0.25, 1, 0.5, 1] as const;
export const EASE_OUT_QUINT = [0.22, 1, 0.36, 1] as const;
export const EASE_OUT_STRONG = [0.23, 1, 0.32, 1] as const;   // index.css uses it for the sheet and tab transitions
