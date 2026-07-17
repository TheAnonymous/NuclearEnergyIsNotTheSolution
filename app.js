(function () {
  "use strict";

  document.documentElement.classList.add("js");

  function connectSourcesToggle() {
    const button = document.querySelector("#sources-toggle");
    const details = Array.from(document.querySelectorAll(".sources"));

    if (!button || details.length === 0) {
      return;
    }

    const expandLabel = button.dataset.expandLabel || "Open all sources";
    const collapseLabel = button.dataset.collapseLabel || "Close all sources";

    const updateButton = () => {
      const allOpen = details.every((element) => element.open);
      button.textContent = allOpen ? collapseLabel : expandLabel;
      button.setAttribute("aria-expanded", String(allOpen));
    };

    button.hidden = false;
    button.addEventListener("click", () => {
      const shouldOpen = !details.every((element) => element.open);
      details.forEach((element) => {
        element.open = shouldOpen;
      });
      updateButton();
    });

    details.forEach((element) => {
      element.addEventListener("toggle", updateButton);
    });

    updateButton();
  }

  function connectPrintExpansion() {
    let previousStates = [];

    window.addEventListener("beforeprint", () => {
      const details = Array.from(document.querySelectorAll(".sources"));
      previousStates = details.map((element) => element.open);
      details.forEach((element) => {
        element.open = true;
      });
    });

    window.addEventListener("afterprint", () => {
      document.querySelectorAll(".sources").forEach((element, index) => {
        element.open = previousStates[index] ?? false;
      });
    });
  }

  function setShareStatus(message) {
    const status = document.querySelector(".share-status");
    if (!status || !message) {
      return;
    }
    status.textContent = message;
    status.hidden = false;
    window.clearTimeout(setShareStatus.timeoutId);
    setShareStatus.timeoutId = window.setTimeout(() => {
      status.hidden = true;
    }, 2400);
  }

  async function copyText(value) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        return;
      } catch {
        // Continue with the selection-based fallback below.
      }
    }
    const input = document.createElement("textarea");
    input.value = value;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.append(input);
    input.select();
    document.execCommand("copy");
    input.remove();
  }

  function connectShareActions() {
    document.querySelectorAll("[data-share-url]").forEach((button) => {
      button.addEventListener("click", async () => {
        const url = button.dataset.shareUrl === "current" ? window.location.href : (button.dataset.shareUrl || window.location.href);
        const title = button.dataset.shareTitle || document.title;
        try {
          if (navigator.share) {
            await navigator.share({ title, url });
          } else {
            await copyText(url);
            setShareStatus(button.dataset.shareSuccess);
          }
        } catch (error) {
          if (error?.name !== "AbortError") {
            await copyText(url);
            setShareStatus(button.dataset.shareSuccess);
          }
        }
      });
    });
  }

  function connectProjectExplorer() {
    const explorer = document.querySelector("[data-project-explorer]");
    if (!explorer) {
      return;
    }

    const tabs = Array.from(explorer.querySelectorAll("[data-explorer-tab]"));
    const panels = Array.from(explorer.querySelectorAll("[data-explorer-panel]"));
    const order = explorer.querySelector("[data-project-order]");
    const share = explorer.querySelector("[data-share-view]");
    const viewToggle = explorer.querySelector("[data-view-toggle]");
    const chart = explorer.querySelector(".timeline-chart");
    const table = explorer.querySelector(".schedule-table");
    const stateUrl = new URL(window.location.href);
    const requestedView = stateUrl.searchParams.get("view");
    const requestedOrder = stateUrl.searchParams.get("order");
    let activeView = requestedView === "cost" ? "cost" : "schedule";

    const updateUrl = () => {
      const url = new URL(window.location.href);
      if (activeView === "cost") {
        url.searchParams.set("view", "cost");
      } else {
        url.searchParams.delete("view");
      }
      if (order?.value === "construction") {
        url.searchParams.set("order", "construction");
      } else {
        url.searchParams.delete("order");
      }
      window.history.replaceState({}, "", url);
    };

    const selectView = (view, focus = false) => {
      activeView = view === "cost" ? "cost" : "schedule";
      explorer.dataset.view = activeView;
      tabs.forEach((tab) => {
        const selected = tab.dataset.explorerTab === activeView;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        if (selected && focus) {
          tab.focus();
        }
      });
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.explorerPanel !== activeView;
      });
      updateUrl();
    };

    const sortProjects = () => {
      const sortValue = order?.value === "construction" ? "construction" : "delay";
      explorer.querySelectorAll("[data-project-list], [data-project-table]").forEach((container) => {
        const items = Array.from(container.children);
        items.sort((a, b) => {
          if (sortValue === "construction") {
            return Number(a.dataset.start) - Number(b.dataset.start);
          }
          return Number(b.dataset.delay) - Number(a.dataset.delay);
        });
        items.forEach((item, index) => {
          container.append(item);
          const rank = item.querySelector(".timeline-project > span, .cost-record > header > span");
          if (rank) {
            rank.textContent = String(index + 1).padStart(2, "0");
          }
        });
      });
      updateUrl();
    };

    const updateSelection = () => {
      const selected = window.location.hash.slice(1);
      explorer.querySelectorAll("[data-project]").forEach((row) => {
        row.classList.toggle("is-selected", row.dataset.project === selected || (!selected && row.dataset.project === "olkiluoto-3"));
      });
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => selectView(tab.dataset.explorerTab));
      tab.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight"].includes(event.key)) {
          return;
        }
        event.preventDefault();
        const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : (index - 1 + tabs.length) % tabs.length;
        selectView(tabs[next].dataset.explorerTab, true);
      });
    });

    if (order) {
      if (["delay", "construction"].includes(requestedOrder)) {
        order.value = requestedOrder;
      }
      order.addEventListener("change", sortProjects);
    }

    if (viewToggle && chart && table) {
      viewToggle.addEventListener("click", () => {
        const tableVisible = table.hidden;
        table.hidden = !tableVisible;
        chart.hidden = tableVisible;
        viewToggle.setAttribute("aria-expanded", String(tableVisible));
        viewToggle.querySelector("span").textContent = tableVisible ? viewToggle.dataset.chartLabel : viewToggle.dataset.tableLabel;
      });
    }

    if (share) {
      share.addEventListener("click", async () => {
        const url = new URL(window.location.href);
        url.hash = "project-explorer";
        try {
          if (navigator.share) {
            await navigator.share({ title: share.dataset.shareTitle || document.title, url: url.href });
          } else {
            await copyText(url.href);
            setShareStatus(share.dataset.shareSuccess);
          }
        } catch (error) {
          if (error?.name !== "AbortError") {
            await copyText(url.href);
            setShareStatus(share.dataset.shareSuccess);
          }
        }
      });
    }

    window.addEventListener("hashchange", updateSelection);
    selectView(activeView);
    sortProjects();
    updateSelection();
  }

  function connectMobileMenus() {
    document.querySelectorAll(".mobile-menu a").forEach((link) => {
      link.addEventListener("click", () => link.closest("details")?.removeAttribute("open"));
    });
  }

  connectSourcesToggle();
  connectPrintExpansion();
  connectShareActions();
  connectProjectExplorer();
  connectMobileMenus();
})();
