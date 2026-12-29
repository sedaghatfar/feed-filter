(async () => {
  const { blurThumbnails } = await FeedFilterSettings.getEnabledFilters("youtube");
  if (!blurThumbnails) {
    return;
  }

  const thumbnailSelector = [
    'img[src*=".ytimg.com/vi"]',
    'img[srcset*=".ytimg.com/vi"]',
    'picture:has(> source[srcset*=".ytimg.com/vi"]) > img'
  ].join(", ");
  const states = new WeakMap();
  const style = document.createElement("style");
  style.textContent = `
    :is(${thumbnailSelector}):not([data-feed-filter-thumbnail="visible"]) {
      filter: blur(24px) !important;
      clip-path: inset(0);
    }

    .feed-filter-thumbnail-frame {
      position: relative;
    }

    .feed-filter-thumbnail-reveal {
      position: absolute;
      z-index: 20;
      top: 8px;
      left: 8px;
      padding: 6px 10px;
      border: 1px solid #fff;
      border-radius: 6px;
      background: #202124;
      color: #fff;
      font: 600 12px system-ui, sans-serif;
      cursor: pointer;
    }

    .feed-filter-thumbnail-reveal:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 2px;
    }
  `;
  (document.head || document.documentElement).appendChild(style);

  function showThumbnail(image, state) {
    image.dataset.feedFilterThumbnail = "visible";
    state.button?.remove();
    state.button = null;
  }

  function addRevealButton(image, state) {
    const link = image.closest("a");
    const frame = link?.parentElement || image.parentElement;
    if (!frame) {
      return;
    }
    if (getComputedStyle(frame).position === "static") {
      frame.classList.add("feed-filter-thumbnail-frame");
    }

    const button = document.createElement("button");
    button.className = "feed-filter-thumbnail-reveal";
    button.type = "button";
    button.textContent = "Reveal thumbnail";
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      state.revealed = true;
      showThumbnail(image, state);
      if (link && !event.detail) {
        link.focus();
      }
    });
    state.button = button;
    (link || image).after(button);
  }

  const intersection = new IntersectionObserver((entries) => {
    for (const { target: image, isIntersecting } of entries) {
      if (!isIntersecting) {
        continue;
      }
      intersection.unobserve(image);
      const state = states.get(image);
      if (state) {
        classify(image, state);
      }
    }
  }, { rootMargin: "100px" });

  async function classify(image, state) {
    addRevealButton(image, state);
    try {
      const result = await chrome.runtime.sendMessage({ type: "feed-filter-classify-thumbnail", url: state.url });
      if (states.get(image) === state && !state.revealed && result?.blur === false) {
        showThumbnail(image, state);
      }
    } catch {
      // Keep the thumbnail blurred and leave its reveal button available.
    }
  }

  function observeThumbnail(image) {
    const url = normalizeYouTubeThumbnailUrl(image.src) || normalizeYouTubeThumbnailUrl(image.currentSrc);
    const previous = states.get(image);
    if (previous?.url === url) {
      return;
    }

    previous?.button?.remove();
    if (url) {
      if (previous) {
        intersection.unobserve(image);
      }
      image.dataset.feedFilterThumbnail = "blurred";
      states.set(image, { url, button: null, revealed: false });
      intersection.observe(image);
    } else if (previous) {
      forgetThumbnail(image);
    }
  }

  function forgetThumbnail(image) {
    const state = states.get(image);
    if (state) {
      state.button?.remove();
      intersection.unobserve(image);
      delete image.dataset.feedFilterThumbnail;
      states.delete(image);
    }
  }

  function visitImages(root, visit) {
    if (root instanceof HTMLImageElement) {
      visit(root);
    } else if (root instanceof Element || root instanceof Document) {
      root.querySelectorAll("img").forEach(visit);
    }
  }

  const observer = new MutationObserver((mutations) => {
    for (const { type, target, addedNodes, removedNodes } of mutations) {
      if (type === "attributes") {
        visitImages(target instanceof HTMLSourceElement ? target.parentElement : target, observeThumbnail);
      }
      for (const node of removedNodes) {
        if (!node.isConnected) {
          visitImages(node, forgetThumbnail);
        }
      }
      for (const node of addedNodes) {
        visitImages(node, observeThumbnail);
      }
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "srcset"]
  });
  document.addEventListener("load", ({ target }) => {
    if (target instanceof HTMLImageElement) {
      observeThumbnail(target);
    }
  }, true);
  visitImages(document, observeThumbnail);
})();
