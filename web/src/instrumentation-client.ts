export const routerTransitions = new EventTarget();

// Keep this synchronous so the progress bar joins Next's React transition.
export function onRouterTransitionStart() {
  routerTransitions.dispatchEvent(new Event("start"));
}
