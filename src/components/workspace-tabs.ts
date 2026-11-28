/** Switch visibility only: every panel retains its controls and event listeners. */
export function initializeWorkspaceTabs(root = document, onActivate: (panel: HTMLElement) => void = () => {}): void {
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>("#workspace-tabs [role=tab]"));
  const panels = tabs.map(tab => {
    const panel = root.getElementById(tab.getAttribute("aria-controls") ?? "");
    if (!panel || panel.getAttribute("role") !== "tabpanel") {
      throw new Error("Missing workspace tab panel");
    }
    return panel;
  });
  if (!tabs.length) throw new Error("Missing workspace tabs");

  function activate(index: number, focus = false): void {
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[i].hidden = !active;
    });
    if (focus) tabs[index].focus();
    onActivate(panels[index]);
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activate(index));
    tab.addEventListener("keydown", event => {
      let next: number;
      switch (event.key) {
        case "ArrowRight": next = (index + 1) % tabs.length; break;
        case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
        case "Home": next = 0; break;
        case "End": next = tabs.length - 1; break;
        default: return;
      }
      event.preventDefault();
      activate(next, true);
    });
  });
  activate(0);
}
