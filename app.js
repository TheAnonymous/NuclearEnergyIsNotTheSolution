(function () {
  "use strict";

  const model = globalThis.SITE_CONTENT;

  function requireElement(selector, root = document) {
    const element = root.querySelector(selector);
    if (!element) {
      throw new Error(`Required element not found: ${selector}`);
    }
    return element;
  }

  function validateContent(content) {
    if (!content || content.schemaVersion !== 1) {
      throw new Error("Unsupported or missing content model.");
    }

    const locale = content.defaultLocale;
    const translation = content.locales?.[locale];
    if (!translation || !Array.isArray(content.cards) || content.cards.length === 0) {
      throw new Error("The default language or argument cards are missing.");
    }

    const ids = new Set();
    content.cards.forEach((card) => {
      if (!card.id || ids.has(card.id) || !card.copy?.[locale]) {
        throw new Error(`Invalid or duplicate card: ${card.id || "unknown"}`);
      }
      ids.add(card.id);
      card.sources.forEach((sourceId) => {
        if (!content.sources[sourceId]) {
          throw new Error(`Unknown source '${sourceId}' in card '${card.id}'.`);
        }
      });
    });

    return { locale, translation };
  }

  function setText(selector, value) {
    requireElement(selector).textContent = value;
  }

  function issueUrl(cardTitle) {
    const title = `Evidence correction: ${cardTitle}`;
    const body = [
      `Argument: ${cardTitle}`,
      "",
      "What appears incorrect or incomplete?",
      "",
      "",
      "Suggested source or correction:",
      ""
    ].join("\n");
    const parameters = new URLSearchParams({ title, body });
    return `${model.repository.issuesUrl}?${parameters.toString()}`;
  }

  function appendEvidence(container, paragraphs) {
    paragraphs.forEach((paragraph) => {
      const element = document.createElement("p");
      element.textContent = paragraph;
      container.append(element);
    });
  }

  function appendSources(list, sourceIds) {
    sourceIds.forEach((sourceId) => {
      const source = model.sources[sourceId];
      const item = document.createElement("li");
      const link = document.createElement("a");
      const locator = document.createElement("span");

      link.className = "source-link";
      link.href = source.url;
      link.textContent = source.title;
      locator.className = "source-locator";
      locator.textContent = source.locator;

      item.append(link, locator);
      list.append(item);
    });
  }

  function appendReviewedDate(container, label, date, formattedDate) {
    const time = document.createElement("time");
    time.dateTime = date;
    time.textContent = formattedDate;
    container.append(document.createTextNode(`${label} `), time);
  }

  function renderCard(card, index, context) {
    const { locale, labels, formattedDate } = context;
    const copy = card.copy[locale];
    const fragment = requireElement("#argument-template").content.cloneNode(true);
    const item = requireElement(".argument-item", fragment);
    const article = requireElement(".argument-card", fragment);
    const image = requireElement(".argument-image", fragment);
    const title = requireElement(".argument-title", fragment);
    const titleId = `${card.id}-title`;

    item.id = card.id;
    article.setAttribute("aria-labelledby", titleId);
    image.src = card.image.src;
    image.width = card.image.width;
    image.height = card.image.height;
    title.id = titleId;
    title.textContent = copy.title;

    requireElement(".argument-number", fragment).textContent = `${String(index + 1).padStart(2, "0")} / ${String(model.cards.length).padStart(2, "0")}`;
    requireElement(".claim-label", fragment).textContent = labels.claim;
    requireElement(".claim-copy", fragment).textContent = copy.claim;
    appendEvidence(requireElement(".evidence-copy", fragment), copy.evidence);

    const whyBlock = requireElement(".why-block", fragment);
    requireElement("h4", whyBlock).textContent = labels.why;
    requireElement("p", whyBlock).textContent = copy.why;

    const contextBlock = requireElement(".context-block", fragment);
    requireElement("h4", contextBlock).textContent = labels.context;
    requireElement("p", contextBlock).textContent = copy.context;

    const details = requireElement(".sources", fragment);
    requireElement("summary", details).textContent = `${labels.sources} (${card.sources.length})`;
    appendSources(requireElement("ol", details), card.sources);

    appendReviewedDate(requireElement(".card-reviewed", fragment), labels.cardReviewed, model.reviewedAt, formattedDate);
    const reportLink = requireElement(".card-report-link", fragment);
    reportLink.href = issueUrl(copy.title);
    reportLink.textContent = labels.reportCardError;
    reportLink.setAttribute("aria-label", `${labels.reportCardError}: ${copy.title}`);

    return fragment;
  }

  function renderNavigation(cards, locale) {
    const list = requireElement("#argument-navigation-list");
    cards.forEach((card, index) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `#${card.id}`;
      link.dataset.number = `${String(index + 1).padStart(2, "0")}.`;
      link.textContent = card.copy[locale].navTitle;
      item.append(link);
      list.append(item);
    });
  }

  function connectSourcesToggle(labels) {
    const button = requireElement("#sources-toggle");
    const details = Array.from(document.querySelectorAll(".sources"));

    const updateButton = () => {
      const allOpen = details.every((element) => element.open);
      button.textContent = allOpen ? labels.collapseSources : labels.expandSources;
    };

    button.hidden = false;
    button.addEventListener("click", () => {
      const shouldOpen = !details.every((element) => element.open);
      details.forEach((element) => {
        element.open = shouldOpen;
      });
      updateButton();
    });
    details.forEach((element) => element.addEventListener("toggle", updateButton));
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

  function render() {
    const { locale, translation } = validateContent(model);
    const { labels, page, meta, languageTag } = translation;
    const formattedDate = new Intl.DateTimeFormat(languageTag || locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC"
    }).format(new Date(`${model.reviewedAt}T00:00:00Z`));

    document.documentElement.lang = locale;
    document.title = meta.title;
    requireElement('meta[name="description"]').content = meta.description;
    setText("#page-title", page.title);
    setText("#page-introduction", page.introduction);
    setText("#reviewed-label", labels.reviewed);
    setText("#reviewed-at", formattedDate);
    requireElement("#reviewed-at").dateTime = model.reviewedAt;
    setText("#footer-reviewed-at", formattedDate);
    requireElement("#footer-reviewed-at").dateTime = model.reviewedAt;
    setText("#scope-heading", labels.scopeHeading);
    setText("#scope-copy", page.scope);
    setText("#arguments-heading", labels.argumentsHeading);
    setText("#arguments-introduction", labels.argumentsIntroduction);
    setText("#method-heading", labels.methodHeading);
    setText("#method-copy", page.method);

    renderNavigation(model.cards, locale);
    const cardList = requireElement("#argument-list");
    model.cards.forEach((card, index) => {
      cardList.append(renderCard(card, index, { locale, labels, formattedDate }));
    });

    requireElement("#report-error-link").href = model.repository.issuesUrl;
    connectSourcesToggle(labels);
    connectPrintExpansion();
  }

  try {
    render();
  } catch (error) {
    const main = document.querySelector("main");
    if (main) {
      main.replaceChildren();
      const message = document.createElement("p");
      message.className = "content-error container";
      message.textContent = "The reviewed content could not be displayed. Please use the fact-check document linked below.";
      const link = document.createElement("a");
      link.href = "FACT_CHECKED_CONTENT.md";
      link.textContent = " Read the fact-check document.";
      message.append(link);
      main.append(message);
    }
    console.error(error);
  }
})();
