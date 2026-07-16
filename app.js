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

  connectSourcesToggle();
  connectPrintExpansion();
})();
