const OPEN = "data-test-popover-open";

export function installPopoverStub() {
  const style = document.createElement("style");
  style.textContent = `[popover][${OPEN}] { display: block; }`;
  document.head.append(style);

  HTMLElement.prototype.showPopover = function showPopover(this: HTMLElement) {
    this.setAttribute(OPEN, "");
  };
  HTMLElement.prototype.hidePopover = function hidePopover(this: HTMLElement) {
    this.removeAttribute(OPEN);
  };
}
