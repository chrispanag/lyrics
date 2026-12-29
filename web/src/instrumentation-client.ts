export const routerTransitions = new EventTarget();

export function onRouterTransitionStart() {
  routerTransitions.dispatchEvent(new Event("start"));
}
