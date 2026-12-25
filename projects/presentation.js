const main = document.querySelector("#project-content");
const base = new URL(main.dataset.project, location.href);
const roomSlug = main.dataset.room || new URLSearchParams(location.search).get("room");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const touchScreen = matchMedia("(any-pointer: coarse)");
const mobilePaging = matchMedia("(max-width: 1023px)");
const desktopFilmPaging = matchMedia("(min-width: 1024px) and (min-height: 640px)");
const number = (value) => String(value).padStart(2, "0");
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

function imageURL(frame) {
  return new URL(encodeURIComponent(frame.folder) + "/" + encodeURIComponent(frame.file), base).href;
}

function originalImageURL(frame) {
  const name = frame.original;
  if (typeof name !== "string" || !name.trim() || name === "." || name === ".." ||
      /[\\/:]/u.test(name)) return imageURL(frame);
  return new URL(encodeURIComponent(frame.folder) + "/originals/" + encodeURIComponent(name), base).href;
}

function picture(frame, { priority = false } = {}) {
  const dimensions = frame.width > 0 && frame.height > 0
    ? ' width="' + Number(frame.width) + '" height="' + Number(frame.height) + '"'
    : '';
  return '<img src="' + escape(imageURL(frame)) + '"' + dimensions + ' alt="' + escape(frame.alt) +
    '" decoding="async" ' + (priority ? 'fetchpriority="high"' : 'loading="lazy"') + '>';
}

// Downsample once at display resolution so fine render details don't alias
// when the browser composites a moving image.
function renderFrame(container) {
  const img = container?.querySelector("img");
  if (!img?.naturalWidth || !container.clientWidth || !container.clientHeight) return;
  const coverTile = !mobilePaging.matches && container.classList.contains("v2-tile") &&
    container.closest(".v2-chapter-row");
  const scale = (coverTile ? Math.max : Math.min)(
    container.clientWidth / img.naturalWidth, container.clientHeight / img.naturalHeight) * devicePixelRatio;
  let canvas = container.querySelector("canvas");
  if (scale >= 1) {
    canvas?.remove();
    return;
  }
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  if (canvas?.width === width && canvas.height === height) return;
  canvas ??= document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  context.imageSmoothingQuality = "high";
  context.drawImage(img, 0, 0, width, height);
  canvas.setAttribute("aria-hidden", "true");
  if (!canvas.isConnected) container.prepend(canvas);
}

const sizeOptions = "devicePixelContentBoxSize" in ResizeObserverEntry.prototype
  ? { box: "device-pixel-content-box" } : {};
const tileSizes = new ResizeObserver(entries => {
  for (const entry of entries) renderFrame(entry.target);
});

// Try contiguous groups in both directions, preserving the frame order.
function layoutMosaic(grid) {
  const { width, height } = grid.getBoundingClientRect();
  if (!width || !height) return;
  const tiles = [...grid.children];
  const ratios = tiles.map(tile => {
    const img = tile.querySelector("img");
    return img.naturalWidth / img.naturalHeight ||
      Number(img.getAttribute("width")) / Number(img.getAttribute("height")) || 1;
  });
  const gap = Math.min(parseFloat(getComputedStyle(grid).columnGap), Math.min(width, height) / (2 * tiles.length));
  const chapter = grid.parentElement;
  if (!mobilePaging.matches && chapter?.parentElement?.classList.contains("v2-chapter-row")) {
    // Equal-size previews in one centered row. The median source ratio
    // reduces preview cropping; the full-size viewer keeps each original ratio.
    const ordered = [...ratios].sort((a, b) => a - b);
    const mid = Math.floor(ordered.length / 2);
    const ratio = ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
    const w = Math.min((width - gap * (tiles.length - 1)) / tiles.length, height * ratio);
    const h = w / ratio;
    const left = (width - (w * tiles.length + gap * (tiles.length - 1))) / 2;
    tiles.forEach((tile, i) => Object.assign(tile.style, {
      left: left + i * (w + gap) + "px", top: (height - h) / 2 + "px", width: w + "px", height: h + "px"
    }));
    return;
  }
  let bestScore = -1;
  let best;
  let bestColumnCounts;

  function consider(groups, vertical) {
    const length = vertical ? height : width;
    const breadth = vertical ? width : height;
    const available = breadth - gap * (groups.length - 1);
    const lines = groups.map(group => {
      const weights = group.map(r => vertical ? 1 / r : r);
      const sum = weights.reduce((a, b) => a + b);
      const spaces = gap * (group.length - 1);
      return { weights, sum, spaces, limit: (length - spaces) / sum };
    });
    // Match outer edges when possible. For a looser arrangement also
    // try equal thickness, letting short lines end inside the bounds.
    const factor = lines.reduce((n, l) => n + 1 / l.sum, 0);
    const inset = lines.reduce((n, l) => n + l.spaces / l.sum, 0);
    const extent = Math.min(length, (available + inset) / factor);
    for (const uniform of [false, true]) {
      const sizes = lines.map(l => uniform ? Math.min(l.limit, available / lines.length)
        : (extent - l.spaces) / l.sum);
      if (sizes.some(size => size <= 0)) continue;
      let cross = (available - sizes.reduce((a, b) => a + b)) / 2;
      const boxes = [];
      let score = 0;
      lines.forEach(({ weights, sum, spaces }, i) => {
        const size = sizes[i];
        let along = (length - size * sum - spaces) / 2;
        for (const weight of weights) {
          const span = weight * size;
          boxes.push(vertical ? [cross, along, size, span] : [along, cross, span, size]);
          // Reward coverage without letting a large frame dwarf the others.
          score += Math.sqrt(span * size);
          along += span + gap;
        }
        cross += size + gap;
      });
      if (score > bestScore + 0.001) {
        bestScore = score;
        best = boxes;
        bestColumnCounts = vertical ? groups.map(group => group.length) : null;
      }
    }
  }

  function tryGroups(groups) {
    consider(groups, false);
    consider(groups, true);
  }
  if (tiles.length <= 9) {
    for (let mask = 0; mask < 2 ** (tiles.length - 1); mask++) {
      const groups = [[ratios[0]]];
      for (let i = 1; i < ratios.length; i++) {
        if (mask & (1 << (i - 1))) groups.push([]);
        groups[groups.length - 1].push(ratios[i]);
      }
      tryGroups(groups);
    }
  } else {
    // Bound the search for larger galleries.
    for (let n = 1; n <= tiles.length; n++) {
      tryGroups(Array.from({ length: n }, (_, i) =>
        ratios.slice(Math.round(i * ratios.length / n), Math.round((i + 1) * ratios.length / n))));
    }
  }
  if (!mobilePaging.matches && chapter?.classList.contains("v2-chapter-angles")) {
    // When one portrait occupies a dominant column, move the entire column to
    // the left without changing frame indices, sizes, or the inter-tile gap.
    if (bestColumnCounts?.length > 1) {
      let start = 0;
      const columns = bestColumnCounts.map(count => {
        const column = { start, count };
        start += count;
        return column;
      });
      const hero = columns.find(({ start, count }) => {
        const [, , w, h] = best[start];
        return count === 1 && h > w &&
          best.every(([, , otherW, otherH], i) => i === start || w * h > 1.15 * otherW * otherH);
      });
      if (hero?.start > 0) {
        const left = best[0][0];
        const shift = best[hero.start][2] + gap;
        for (let i = 0; i < hero.start; i++) best[i][0] += shift;
        best[hero.start][0] = left;
      }
    }
  }
  best.forEach(([x, y, w, h], i) => Object.assign(tiles[i].style, {
    left: x + "px", top: y + "px", width: w + "px", height: h + "px"
  }));
}

const mosaicSizes = new ResizeObserver(entries => {
  for (const entry of entries) layoutMosaic(entry.target);
});

function mosaic(room) {
  return '<div class="v2-mosaic">' +
    room.frames.map((frame, i) =>
      '<button class="v2-tile" type="button" aria-haspopup="dialog" aria-label="Открыть ракурс ' +
      number(i + 1) + ' — ' + escape(frame.alt) + '" style="--delay:' + Math.min(i * 65, 450) +
      'ms">' + picture(frame) + '</button>'
    ).join("") + '</div>';
}

function header(right, leftMeta, rightMeta) {
  return '<header class="v2-header"><div class="v2-top"><b class="v2-brand">IVU</b><span>' +
    right + '</span></div><div class="v2-meta"><span>' + escape(leftMeta) + '</span><span>' +
    rightMeta + '</span></div></header>';
}

function chapterFooter(index, rooms) {
  const target = rooms[index];
  const label = index === 0 ? "Листайте вниз" : "Прокрутка";
  const next = target
    ? '<a class="v2-next" href="#' + encodeURIComponent(target.slug) + '">' + label + '</a>'
    : '<span>' + label + '</span>';
  const segments = index === 0 ? "" : '<nav class="v2-chapter-segments" aria-label="Помещения">' +
    rooms.map((room, i) => '<a href="#' + encodeURIComponent(room.slug) + '" aria-label="' +
      escape(room.title) + '"' + (i + 1 === index ? ' aria-current="location"' : '') +
      '><i' + (i < index ? ' class="active"' : '') + '></i></a>').join("") + '</nav>';
  const arrow = target ? '<i class="v2-down" aria-hidden="true"></i>' : '';
  return '<footer class="v2-chapter-footer"><div>' + next + segments + arrow + '</div></footer>';
}

function projectTitleParts(project) {
  const { lead = "", headline = project.title.trim() } = project.presentation?.cover || {};
  return { lead, headline, label: [lead, headline].filter(Boolean).join(" ") };
}

function cover(project, rooms, { lead, headline }, singleRoom) {
  const count = new Set(rooms.flatMap(room => room.frames.map(imageURL))).size;
  const { category = "Проект", caption = [] } = project.presentation?.cover || {};
  const roomAttribute = singleRoom ? ' data-room="' + escape(singleRoom.slug) + '"' : "";
  return '<section class="v2-screen v2-intro' + (singleRoom ? ' v2-intro-single' : '') +
    '" id="intro" aria-labelledby="v2-title"' + roomAttribute + '>' +
    header(escape(project.presentation?.type || project.subtitle || "Визуализация"), category, "01 / 01") +
    '<h1 id="v2-title" class="v2-cover-title">' + (lead ? '<span>' + escape(lead) + '</span>' : '') +
    '<strong>' + escape(headline.toLocaleUpperCase("ru")) + '</strong></h1>' +
    (singleRoom ? mosaic(singleRoom) :
      '<div class="v2-cover-image">' + picture(project.cover, { priority: true }) + '</div>') +
    '<div class="v2-cover-note">' +
      '<span>' + caption.map(escape).join("<br>") + '</span><span><b>' + number(rooms.length) +
      '</b><small>Помещения</small></span><span><b>' + count +
      '</b><small>Кадров</small></span></div>' +
    (singleRoom ? '<div class="v2-cover-end" aria-hidden="true"></div>' : chapterFooter(0, rooms)) + '</section>';
}

function chapter(room, rooms, index, projectLabel) {
  const n = number(index + 1);
  const slug = escape(room.slug);
  const headline = '<h2 id="title-' + slug + '">' + escape(room.title) + '</h2>';
  const pageNumber = '<span aria-hidden="true">' + n + '</span>';
  const layoutClass = room.chapterLayout === "row" ? " v2-chapter-row" : "";
  return '<section class="v2-screen v2-chapter' + layoutClass + '" id="' + slug +
    '" aria-labelledby="title-' + slug + '">' +
    header("Проект / 01", projectLabel, n + " — " + number(rooms.length)) +
    '<div class="v2-chapter-main"><div class="v2-chapter-heading">' +
    '<div class="v2-big-number">' + pageNumber + '</div><div class="v2-chapter-title">' + headline + '</div></div></div>' +
    '<div class="v2-chapter-angles">' + mosaic(room) + '</div>' +
    chapterFooter(index + 1, rooms) + '</section>';
}

function fitCoverHeadline() {
  const headline = main.querySelector(".v2-cover-title strong");
  const textWidth = document.createElement("canvas").getContext("2d");
  if (!headline || !textWidth) return;
  textWidth.font = "bold 100px " + getComputedStyle(headline).fontFamily;
  const longestWord = Math.max(...headline.textContent.split(/\s+/u).map(word => textWidth.measureText(word).width));
  if (!longestWord) return;
  const fit = () => headline.style.setProperty("--cover-headline-limit", (headline.clientWidth - 1) * 100 / longestWord + "px");
  fit();
  new ResizeObserver(fit).observe(headline);
}

function setupOverviewPaging(sections, initialSection) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("v2-visible");
      observer.unobserve(entry.target);
    }
  });
  main.querySelectorAll(".v2-mosaic").forEach(grid => observer.observe(grid));
  let active = initialSection;
  const filmEnabled = () => sections.length > 1 && desktopFilmPaging.matches;
  const pagingEnabled = () => mobilePaging.matches || filmEnabled();
  const viewerOpen = () => !!document.querySelector(".v2-viewer[open], .v2-original[open]");
  let animations = [];
  let exiting = null;
  let start = null;
  let lastWheelTime = -Infinity;
  active.classList.add("v2-page-current");

  function preloadNeighbors() {
    if (!pagingEnabled()) return;
    const index = sections.indexOf(active);
    for (const neighbor of [sections[index - 1], sections[index + 1]]) {
      if (filmEnabled()) {
        neighbor?.querySelectorAll("img").forEach(image => { image.loading = "eager"; });
      } else {
        const image = neighbor?.querySelector("img");
        if (image) image.loading = "eager";
      }
    }
  }
  preloadNeighbors();

  function stopAnimation() {
    for (const animation of animations) animation.cancel();
    animations = [];
    if (exiting) {
      exiting.classList.remove("v2-page-exiting");
      exiting.inert = false;
      exiting = null;
    }
  }

  function show(section) {
    if (!section || section === active) return;
    stopAnimation();
    const previous = active;
    active = section;
    previous.classList.remove("v2-page-current");
    active.classList.add("v2-page-current");
    preloadNeighbors();
    if (reducedMotion.matches || typeof active.animate !== "function") return;

    exiting = previous;
    previous.classList.add("v2-page-exiting");
    previous.inert = true;
    const direction = Math.sign(sections.indexOf(active) - sections.indexOf(previous));
    if (filmEnabled()) {
      // Only move the central composition. Header/footer stay in place and
      // cover the traveling children at the upper and lower edges.
      const content = section => [...section.children].filter(element =>
        !element.matches(".v2-header, .v2-chapter-footer, .v2-cover-end"));
      const upper = active.querySelector(".v2-header").getBoundingClientRect().bottom;
      const lower = active.querySelector(".v2-chapter-footer, .v2-cover-end").getBoundingClientRect().top;
      const distance = Math.max(1, lower - upper);
      // A film advance: move a quarter frame, briefly settle, then finish the advance.
      // Both frames share the exact same displacement and timing.
      const timing = { duration: 826, easing: "linear" };
      const offset = direction * distance;
      const filmAdvance = (from, to) => {
        const pause = from + (to - from) * .25;
        return [
          { transform: `translateY(${from}px)`, offset: 0, easing: "cubic-bezier(.3,0,.2,1)" },
          { transform: `translateY(${pause}px)`, offset: 299 / timing.duration },
          { transform: `translateY(${pause}px)`, offset: 506 / timing.duration, easing: "cubic-bezier(.35,0,.25,1)" },
          { transform: `translateY(${to}px)`, offset: 1 }
        ];
      };
      animations = [
        ...content(previous).map(element => element.animate(filmAdvance(0, -offset), timing)),
        ...content(active).map(element => element.animate(filmAdvance(offset, 0), timing))
      ];
    } else {
      const timing = { duration: 420, easing: "ease-in-out" };
      animations = [
        previous.animate({ transform: ["translateY(0)", "translateY(" + (-direction * 100) + "%)"] }, timing),
        active.animate({ transform: ["translateY(" + (direction * 100) + "%)", "translateY(0)"] }, timing)
      ];
    }
    const arriving = animations[animations.length - 1];
    if (!arriving) { stopAnimation(); return; }
    arriving.finished.then(() => {
      if (animations.includes(arriving)) stopAnimation();
    }, () => {});
  }

  function navigate(section, anchor) {
    if (!section || section === active) return;
    const state = { ...history.state, overviewSection: section.id };
    if (anchor) history.pushState(state, "", anchor.href);
    else if (filmEnabled()) {
      const url = new URL(location.href);
      url.hash = section === sections[0] ? "" : section.id;
      history.replaceState(state, "", url);
    } else history.replaceState(state, "");
    show(section);
  }

  function step(direction) {
    if (!animations.length) navigate(sections[sections.indexOf(active) + direction]);
  }

  main.addEventListener("touchstart", (event) => {
    start = mobilePaging.matches && event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });

  main.addEventListener("touchmove", (event) => {
    if (!start || !event.cancelable) return;
    const touch = event.touches[0];
    if (Math.hypot(touch.clientX - start.clientX, touch.clientY - start.clientY) > 10) event.preventDefault();
  }, { passive: false });

  main.addEventListener("touchend", (event) => {
    if (!start) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.clientX;
    const dy = touch.clientY - start.clientY;
    start = null;
    if (!mobilePaging.matches || event.touches.length) return;
    if (event.cancelable && Math.hypot(dx, dy) > 10) event.preventDefault();

    const height = main.clientHeight;
    const threshold = Math.min(80, Math.max(45, height * .1));
    if (Math.abs(dy) < threshold || Math.abs(dy) < Math.abs(dx) * 1.25) return;

    step(dy < 0 ? 1 : -1);
  }, { passive: false });

  main.addEventListener("touchcancel", () => { start = null; }, { passive: true });

  main.addEventListener("wheel", event => {
    if (!pagingEnabled() || viewerOpen() || event.ctrlKey || !event.deltaY || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
    if (filmEnabled() && event.cancelable) event.preventDefault();
    const newGesture = event.timeStamp - lastWheelTime > 180;
    lastWheelTime = event.timeStamp;
    if (newGesture) step(Math.sign(event.deltaY));
  }, { passive: false });

  addEventListener("keydown", event => {
    if (!filmEnabled() || viewerOpen() || event.defaultPrevented ||
        event.ctrlKey || event.metaKey || event.altKey ||
        event.target?.matches?.("input,textarea,select,[contenteditable=true]")) return;
    const key = event.key;
    if (!["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"].includes(key)) return;
    event.preventDefault();
    if (animations.length) return;
    if (key === "Home" || key === "End") navigate(key === "Home" ? sections[0] : sections[sections.length - 1]);
    else step(key === "ArrowDown" || key === "PageDown" ? 1 : -1);
  });

  main.addEventListener("click", event => {
    if (!pagingEnabled() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest(".v2-chapter-footer a");
    if (!anchor) return;
    const section = findOverviewSection(sections, anchor.hash);
    if (!section) return;
    event.preventDefault();
    navigate(section, anchor);
    if (event.detail === 0) section.querySelector(".v2-tile, .v2-chapter-footer a")?.focus({ preventScroll: true });
  });

  const restore = () => {
    if (filmEnabled()) show(findOverviewSection(sections, location.hash) || sections[0]);
    else if (mobilePaging.matches) {
      show(sections.find(section => section.id === history.state?.overviewSection) ||
        findOverviewSection(sections, location.hash) || sections[0]);
    }
  };
  addEventListener("popstate", restore);
  addEventListener("hashchange", restore);
  const changePaging = () => {
    stopAnimation();
    preloadNeighbors();
    if (!pagingEnabled()) active.scrollIntoView({ block: "start", behavior: "instant" });
  };
  mobilePaging.addEventListener("change", changePaging);
  desktopFilmPaging.addEventListener("change", changePaging);
}

function findOverviewSection(sections, hash) {
  return sections.find(section => "#" + encodeURIComponent(section.id) === hash);
}

function mountOverview(project, rooms, title, returnSection, singleRoom) {
  main.innerHTML = cover(project, rooms, title, singleRoom) +
    (singleRoom ? "" : rooms.map((room, index) => chapter(room, rooms, index, title.label)).join(""));
  const sections = [...main.querySelectorAll(".v2-screen")];
  const target = sections.find(section => section.id === returnSection) ||
    (mobilePaging.matches && sections.find(section => section.id === history.state?.overviewSection)) ||
    findOverviewSection(sections, location.hash);
  setupOverviewPaging(sections, target || sections[0]);
  document.documentElement.classList.add("v2-overview-page");
  document.documentElement.classList.toggle("v2-film-paging", sections.length > 1);
  fitCoverHeadline();
  if (target && !mobilePaging.matches && !(desktopFilmPaging.matches && sections.length > 1)) {
    target.scrollIntoView({ block: "start", behavior: "instant" });
  }
  return target || sections[0];
}

function enableImageZoom(surface, getImage, { expandBeyondStage = false, onFit } = {}) {
  let previous = null;
  let scale = 1;
  let x = 0;
  let y = 0;

  function gesture(touches) {
    const first = touches[0];
    const second = touches[1];
    if (!first) return null;
    return second ? {
      x: (first.clientX + second.clientX) / 2,
      y: (first.clientY + second.clientY) / 2,
      distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
    } : { x: first.clientX, y: first.clientY, distance: 0 };
  }

  function render({ width, height } = surface.getBoundingClientRect()) {
    const image = getImage();
    if (!image?.naturalWidth || !width || !height) return;
    const fit = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    const fittedWidth = image.naturalWidth * fit;
    const fittedHeight = image.naturalHeight * fit;
    const frameWidth = expandBeyondStage ? fittedWidth : width;
    const frameHeight = expandBeyondStage ? fittedHeight : height;
    const limitX = Math.max(0, (fittedWidth * scale - frameWidth) / 2);
    const limitY = Math.max(0, (fittedHeight * scale - frameHeight) / 2);
    x = Math.max(-limitX, Math.min(limitX, x));
    y = Math.max(-limitY, Math.min(limitY, y));
    surface.classList.toggle("v2-zoomed", scale > 1);
    if (scale === 1) {
      image.style.removeProperty("transform");
      return;
    }
    if (expandBeyondStage) {
      surface.style.setProperty("--zoom-image-width", fittedWidth + "px");
      surface.style.setProperty("--zoom-image-height", fittedHeight + "px");
    }
    image.style.transform = "translate(" + x + "px, " + y + "px) scale(" + scale + ")";
  }

  surface.addEventListener("touchstart", (event) => {
    if (event.target.closest("button")) return;
    previous = scale > 1 || event.touches.length > 1 ? gesture(event.touches) : null;
    if (event.touches.length > 1 && event.cancelable) event.preventDefault();
  }, { passive: false });
  surface.addEventListener("touchmove", (event) => {
    if (!previous) return;
    const before = previous;
    const after = gesture(event.touches);
    if (!after) return;
    if (event.cancelable) event.preventDefault();
    previous = after;
    const previousScale = scale;
    if (before.distance && after.distance) {
      scale = Math.max(1, Math.min(6, scale * after.distance / before.distance));
      if (after.distance < before.distance && previousScale > 1 && scale <= 1.02) {
        scale = 1;
        if (onFit) {
          onFit();
          return;
        }
      }
      if (previousScale === 1 && scale > 1) {
        surface.getAnimations?.({ subtree: true }).forEach((animation) => animation.cancel());
      }
    }
    const box = surface.getBoundingClientRect();
    const centerX = box.left + box.width / 2;
    const centerY = box.top + box.height / 2;
    const ratio = scale / previousScale;
    x = after.x - centerX - (before.x - centerX - x) * ratio;
    y = after.y - centerY - (before.y - centerY - y) * ratio;
    render(box);
  }, { passive: false });
  surface.addEventListener("touchend", (event) => {
    previous = previous && (scale > 1 || event.touches.length > 1) ? gesture(event.touches) : null;
  }, { passive: true });
  surface.addEventListener("touchcancel", () => { previous = null; }, { passive: true });
  const observer = new ResizeObserver(() => render());
  observer.observe(surface);
  function reset() {
    previous = null;
    scale = 1;
    x = y = 0;
    surface.classList.remove("v2-zoomed");
    getImage()?.style.removeProperty("transform");
  }
  return { reset, disconnect: () => observer.disconnect(), isZoomed: () => scale > 1 };
}

function openViewer(room, tiles, initial) {
  const frames = room.frames;
  const total = number(frames.length);
  let current = -1;
  let desired = initial;
  let swipe = null;
  let revision = 0;
  let closing = false;
  const viewer = document.createElement("dialog");
  viewer.className = "v2-viewer v2-green-page";
  viewer.setAttribute("aria-label", room.title);
  viewer.innerHTML = '<button class="v2-close" aria-label="Закрыть" autofocus>×</button>' +
    '<button class="v2-frame-arrow" aria-label="Предыдущий ракурс">←</button>' +
    '<div class="v2-stage"></div>' +
    '<button class="v2-frame-arrow" aria-label="Следующий ракурс">→</button>' +
    '<div class="v2-frame-info"><b></b><span aria-live="polite"></span><button>Полный кадр</button></div>' +
      '<div class="v2-frame-progress">' + frames.map((frame, i) => '<button type="button" aria-label="Ракурс ' + number(i + 1) +
        ': ' + escape(frame.label) + '"></button>').join("") + '</div>' +
    '<dialog class="v2-original" aria-label="Полный кадр"><button aria-label="Закрыть">×</button><img alt="" draggable="false"></dialog>';
  document.body.append(viewer);
  viewer.showModal();
  const stage = viewer.querySelector(".v2-stage");
  const counter = viewer.querySelector(".v2-frame-info b");
  const caption = viewer.querySelector(".v2-frame-info span");
  const full = viewer.querySelector(".v2-frame-info button");
  const steps = [...viewer.querySelectorAll(".v2-frame-progress button")];
  const [previousArrow, nextArrow] = viewer.querySelectorAll(".v2-frame-arrow");
  const dialog = viewer.querySelector("dialog");
  const original = dialog.querySelector("img");
  const stageZoom = enableImageZoom(stage, () => stage.lastElementChild?.querySelector("img"), { expandBeyondStage: true });
  const stageSize = new ResizeObserver(() => renderFrame(stage.lastElementChild));
  stageSize.observe(stage, sizeOptions);
  const originalZoom = enableImageZoom(dialog, () => original, { onFit: () => dialog.close() });
  // Match the thumbnail to the fitted image without stretching it.
  function transition(reverse) {
    if (reducedMotion.matches) return;
    const tile = tiles[current];
    const thumb = tile.querySelector("img");
    const from = tile.getBoundingClientRect();
    const to = stage.getBoundingClientRect();
    const ratio = thumb.naturalWidth / thumb.naturalHeight || frames[current].width / frames[current].height || 1;
    const width = Math.min(to.width, to.height * ratio);
    const scale = Math.min(from.width, from.height * ratio) / width;
    const dx = from.left + from.width / 2 - to.left - to.width / 2;
    const dy = from.top + from.height / 2 - to.top - to.height / 2;
    const top = (to.height - from.height / scale) / 2;
    const left = (to.width - from.width / scale) / 2;
    const timing = { duration: reverse ? 260 : 400, direction: reverse ? "reverse" : "normal", easing: "ease-in-out" };
    viewer.animate({ backgroundColor: ["transparent", getComputedStyle(viewer).backgroundColor] }, timing);
    for (const control of viewer.children) {
      if (control !== stage) control.animate({ opacity: [0, 1] }, timing);
    }
    return stage.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, clipPath: `inset(${top}px ${left}px)` },
      { transform: "none", clipPath: "inset(0px)" }
    ], timing);
  }

  async function closeViewer() {
    if (closing) return;
    closing = true;
    revision++;
    stageZoom.reset();
    stage.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
    const animation = transition(true);
    if (animation) await animation.finished.catch(() => {});
    stageSize.disconnect();
    stageZoom.disconnect();
    originalZoom.disconnect();
    viewer.close();
    viewer.remove();
    if (tiles[current].getClientRects().length) tiles[current].focus({ preventScroll: true });
  }
  viewer.querySelector(".v2-close").onclick = closeViewer;
  viewer.addEventListener("cancel", event => {
    event.preventDefault();
    closeViewer();
  });
  stage.onclick = () => { if (!stageZoom.isZoomed()) closeViewer(); };

  async function select(i) {
    if (closing || !frames[i] || i === desired && current === i) return;
    desired = i;
    const request = ++revision;
    const frame = frames[i];
    const img = new Image();
    if (current === -1) img.fetchPriority = "high";
    img.alt = frame.alt;
    if (frame.width > 0 && frame.height > 0) {
      img.width = frame.width;
      img.height = frame.height;
    }
    img.draggable = false;
    img.src = imageURL(frame);

    if (current !== -1) {
      await img.decode().catch(() => {});
      if (request !== revision) return;
    }
    const slide = document.createElement("div");
    slide.className = "v2-slide";
    slide.append(img);
    img.onload = () => renderFrame(slide);
    const previous = stage.lastElementChild;
    previous?.getAnimations().forEach(animation => animation.cancel());
    const direction = i < current ? -1 : 1;
    stageZoom.reset();
    stage.replaceChildren();
    if (previous && !reducedMotion.matches && typeof img.animate === "function") {
      previous.setAttribute("aria-hidden", "true");
      stage.append(previous, slide);
      previous.animate([{ transform: "translateX(0)" }, { transform: "translateX(" + (-direction * 100) + "%)" }],
        { duration: 425, easing: "ease-in-out", fill: "forwards" }).finished.then(() => previous.remove(), () => previous.remove());
      slide.animate([{ transform: "translateX(" + (direction * 100) + "%)" }, { transform: "translateX(0)" }],
        { duration: 425, easing: "ease-in-out" });
    } else stage.append(slide);
    renderFrame(slide);
    current = i;
    previousArrow.disabled = i === 0;
    nextArrow.disabled = i === frames.length - 1;
    counter.textContent = number(i + 1) + " / " + total;
    caption.textContent = frame.label;
    steps.forEach((button, position) => button.setAttribute("aria-current", position === i ? "true" : "false"));
  }
  previousArrow.addEventListener("click", () => select(desired - 1));
  nextArrow.addEventListener("click", () => select(desired + 1));
  steps.forEach((button, i) => button.addEventListener("click", () => select(i)));
  let lastWheel = -Infinity;
  viewer.addEventListener("wheel", event => {
    if (event.ctrlKey || dialog.open || stageZoom.isZoomed()) return;
    event.preventDefault();
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta || event.timeStamp - lastWheel < 350) return;
    lastWheel = event.timeStamp;
    select(desired + Math.sign(delta));
  }, { passive: false });
  function openOriginal() {
    if (!frames[current] || dialog.open) return;
    originalZoom.reset();
    const frame = frames[current];
    const previewURL = imageURL(frame);
    const originalURL = originalImageURL(frame);
    original.alt = frame.alt;
    original.onerror = originalURL === previewURL ? null : () => {
      original.onerror = null;
      original.src = previewURL;
    };
    original.src = originalURL;
    dialog.showModal();
  }
  full.addEventListener("click", openOriginal);
  dialog.querySelector("button").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && event.pointerType !== "touch" && !touchScreen.matches) dialog.close();
  });
  dialog.addEventListener("close", originalZoom.reset);
  viewer.addEventListener("keydown", (event) => {
    if (dialog.open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      select(desired + (event.key === "ArrowRight" ? 1 : -1));
    }
  });
  stage.addEventListener("touchstart", (event) => {
    swipe = !stageZoom.isZoomed() && event.touches.length === 1
      ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
  }, { passive: true });
  stage.addEventListener("touchcancel", () => { swipe = null; });
  stage.addEventListener("touchend", (event) => {
    if (!swipe) return;
    const dx = event.changedTouches[0].clientX - swipe.x;
    const dy = event.changedTouches[0].clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) >= 40 && Math.abs(dx) >= Math.abs(dy) * 1.4) select(desired + (dx < 0 ? 1 : -1));
  }, { passive: true });
  select(initial);
  transition(false);
}

function normalizeFrame(entry, title, index, folder = "images") {
  const frame = typeof entry === "string" ? { file: entry } : entry;
  const label = frame.label || "Ракурс " + number(index + 1);
  return { ...frame, folder: frame.folder || folder, label, alt: frame.alt || title + " — " + label };
}

function readRooms(project) {
  return (project.groups || [{ id: "frames", title: project.title, images: project.images || [] }]).flatMap((group, index) => {
    const config = group.presentation || {};
    const entries = config.startsWithCover && project.cover
      ? [normalizeFrame(project.cover, group.title, 0), ...group.images] : group.images;
    if (!entries.length) return [];
    const slug = group.folder || String(config.slug || group.id || group.title).trim().toLowerCase()
      .replace(/[^\p{L}\p{N}_-]+/gu, "-") || "room-" + (index + 1);
    const frames = entries.map((frame, i) => normalizeFrame(frame, group.title, i, group.folder));
    const hero = frames.find((frame) => frame.file === config.hero) || frames[0];
    const chapterLayout = config.chapterLayout ?? project.presentation?.chapterLayout ?? "mosaic";
    return [{ slug, title: group.title, chapterLayout, hero, frames }];
  });
}

async function prepareSlideImages(screen) {
  if (reducedMotion.matches || !screen) return;
  const images = [...screen.querySelectorAll("img")].filter(img => img.getClientRects().length);
  await Promise.allSettled(images.map(img => {
    img.loading = "eager";
    return img.decode?.();
  }));
}

const root = document.documentElement;
for (const type of ["gesturestart", "gesturechange"]) {
  document.addEventListener(type, (event) => {
    if (touchScreen.matches) event.preventDefault();
  }, { passive: false });
}
root.classList.add("v2-page-loading");
const releaseTransition = () => root.classList.remove("v2-page-loading");
// Keep the outgoing page visible while the destination layout and first images load.
const transitionTimeout = setTimeout(releaseTransition, 2000);
try {
  const response = await fetch(new URL("project.json", base), { cache: "no-cache" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const project = await response.json();
  const title = projectTitleParts(project);
  const rooms = readRooms(project);
  const singleRoom = rooms.length === 1 ? rooms[0] : null;
  if (!project.cover && !rooms.length) throw new Error("Нет визуализаций");
  const requested = roomSlug || new URLSearchParams(location.hash.slice(1)).get("room");
  const room = rooms.find(item => item.slug === requested);
  const returnSection = room && (singleRoom ? "intro" : room.slug);
  const frame = Number(new URLSearchParams(location.search).get("frame")) - 1;
  if (roomSlug && !room) throw new Error("Неизвестное помещение");
  if (room) {
    const url = new URL(base);
    if (!singleRoom) url.hash = encodeURIComponent(room.slug);
    history.replaceState({ overviewSection: returnSection }, "", url);
    document.title = project.title;
  }
  document.body.classList.add("project-overview");
  const coverFrame = project.cover ? normalizeFrame(project.cover, project.title, 0) : rooms[0].hero;
  const destination = mountOverview({ ...project, cover: coverFrame }, rooms, title, returnSection, singleRoom);
  main.querySelectorAll(".v2-mosaic").forEach((grid, index) => {
    const tiles = [...grid.querySelectorAll(".v2-tile")];
    mosaicSizes.observe(grid);
    layoutMosaic(grid);
    tiles.forEach((tile, i) => {
      tile.onclick = () => openViewer(rooms[index], tiles, i);
      const image = tile.querySelector("img");
      image.onload = () => {
        if (image.naturalWidth * image.getAttribute("height") !== image.naturalHeight * image.getAttribute("width") ||
            !image.hasAttribute("width")) layoutMosaic(grid);
        renderFrame(tile);
      };
      tileSizes.observe(tile, sizeOptions);
    });
    if (room === rooms[index] && tiles[frame]) openViewer(room, tiles, frame);
  });
  await prepareSlideImages(destination);
} catch (error) {
  main.querySelector(".v2-status").textContent = "Не удалось открыть проект. Обновите страницу";
  console.error(error);
} finally {
  clearTimeout(transitionTimeout);
  releaseTransition();
}
