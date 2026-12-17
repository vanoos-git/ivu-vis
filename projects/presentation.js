const main = document.querySelector("#project-content");
const base = new URL(main.dataset.project, location.href);
const roomSlug = main.dataset.room || new URLSearchParams(location.search).get("room");
const buildVersion = new URL(import.meta.url).searchParams.get("v");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const touchScreen = matchMedia("(any-pointer: coarse)");
const mobilePaging = matchMedia("(max-width: 1023px)");
const number = (value) => String(value).padStart(2, "0");
const usesGreenTheme = (roomIndex) => roomIndex % 2 === 0;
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

function picture(frame, { priority = false, decorative = false } = {}) {
  const dimensions = frame.width > 0 && frame.height > 0
    ? ' width="' + Number(frame.width) + '" height="' + Number(frame.height) + '"'
    : '';
  return '<img src="' + escape(imageURL(frame)) + '"' + dimensions + ' alt="' + escape(decorative ? "" : frame.alt) +
    '" decoding="async" ' + (priority ? 'fetchpriority="high"' : 'loading="lazy"') + '>';
}

function roomGalleryURL(room) {
  return room.staticPage ? "./" + encodeURIComponent(room.slug) + "/" : "?" + new URLSearchParams({ room: room.slug });
}

function galleryPhoto(frame, room, options) {
  return '<a class="v2-photo-link" href="' + escape(roomGalleryURL(room)) +
    '" aria-label="Смотреть ракурсы — ' + escape(room.title) + '">' + picture(frame, options) + '</a>';
}

function galleryLink(room) {
  const frames = room.frames.length;
  const plural = new Intl.PluralRules("ru").select(frames);
  const word = { one: "ракурс", few: "ракурса" }[plural] || "ракурсов";
  return '<div class="v2-cta"><a href="' + escape(roomGalleryURL(room)) +
    '">Смотреть ' + frames + ' ' + word + ' <span aria-hidden="true">↗</span></a></div>';
}

function header(right, leftMeta, rightMeta, back) {
  return '<header class="v2-header"><div class="v2-top">' +
    (back ? '<a href="' + escape(back) + '"><span aria-hidden="true">←</span> К проекту</a><b class="v2-brand">IVU</b>' :
      '<b class="v2-brand">IVU</b><span>' + right + '</span>') +
    '</div><div class="v2-meta"><span>' + escape(leftMeta) + '</span><span class="v2-meta-right">' +
    rightMeta + '</span></div></header>';
}

function chapterFooter(index, total, target) {
  const label = index === 0 ? "Листайте вниз" : "Прокрутка";
  const detail = index === 0 ? '' :
    '<span class="v2-chapter-segments" aria-label="Глава ' + index + ' из ' + total + '">' +
      Array.from({ length: total }, (_, i) => '<i' + (i < index ? ' class="active"' : '') + '></i>').join("") +
      '</span>';
  const arrow = target ? '<i class="v2-down" aria-hidden="true"></i>' : '';
  const content = '<span>' + label + '</span>' + detail + arrow;
  return '<footer class="v2-chapter-footer">' + (target
    ? '<a href="#' + encodeURIComponent(target) + '">' + content + '</a>'
    : '<div>' + content + '</div>') + '</footer>';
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
    '<div class="v2-cover-image">' +
      picture(project.cover, { priority: true }) +
    '</div>' + (singleRoom ? galleryLink(singleRoom) : "") + '<div class="v2-cover-note">' +
      '<span>' + caption.map(escape).join("<br>") + '</span><span><b>' + number(rooms.length) +
      '</b><small>Помещения</small></span><span><b>' + count +
      '</b><small>Кадров</small></span></div>' +
    (singleRoom ? "" : chapterFooter(0, rooms.length, rooms[0]?.slug)) + '</section>';
}

function chapter(room, rooms, index, projectLabel) {
  const n = number(index + 1);
  const count = number(room.frames.length);
  const slug = escape(room.slug);
  const headline = '<h2 id="title-' + slug + '">' + escape(room.title) + '</h2>';
  const pageNumber = '<span aria-hidden="true">' + n + '</span>';
  const themeClass = usesGreenTheme(index) ? " v2-green-page" : "";
  return '<section class="v2-screen v2-chapter v2-' + room.layout + themeClass + '" id="' + slug +
    '" aria-labelledby="title-' + slug + '">' +
    header("Проект / 01", projectLabel, n + " — " + number(rooms.length)) +
    '<div class="v2-chapter-main"><div class="v2-chapter-heading">' +
    '<div class="v2-big-number">' + pageNumber + '</div><div class="v2-chapter-title">' + headline + '</div></div></div>' +
    '<div class="v2-chapter-angles"><div class="v2-desktop-copy"><p>' + room.teaser.map((line) => '<span>' + escape(line) + '</span>').join("") +
    '</p><span class="v2-desktop-frame-count">' + number(room.frames.indexOf(room.hero) + 1) + ' / ' + count +
    '<small>Ракурс</small></span></div>' +
    '<div class="v2-photo v2-desktop-preview">' + galleryPhoto(room.preview, room, { decorative: room.preview === room.hero }) + '</div>' +
    galleryLink(room) + '</div>' +
    chapterFooter(index + 1, rooms.length, rooms[index + 1]?.slug) + '</section>';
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
  let active = initialSection;
  let animations = [];
  let exiting = null;
  let start = null;
  let lastWheelTime = -Infinity;
  active.classList.add("v2-page-current");

  function preloadNeighbors() {
    if (!mobilePaging.matches) return;
    const index = sections.indexOf(active);
    for (const neighbor of [sections[index - 1], sections[index + 1]]) {
      const image = neighbor?.querySelector("img");
      if (image) image.loading = "eager";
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
    const timing = { duration: 420, easing: "ease-in-out" };
    const leaving = previous.animate({ transform: ["translateY(0)", "translateY(" + (-direction * 100) + "%)"] }, timing);
    const arriving = active.animate({ transform: ["translateY(" + (direction * 100) + "%)", "translateY(0)"] }, timing);
    animations = [leaving, arriving];
    arriving.finished.then(() => {
      if (animations.includes(arriving)) stopAnimation();
    }, () => {});
  }

  function navigate(section, anchor) {
    if (!section || section === active) return;
    const state = { ...history.state, overviewSection: section.id };
    if (anchor) history.pushState(state, "", anchor.href);
    else history.replaceState(state, "");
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
    if (!mobilePaging.matches || event.ctrlKey || !event.deltaY || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
    const newGesture = event.timeStamp - lastWheelTime > 180;
    lastWheelTime = event.timeStamp;
    if (newGesture) step(Math.sign(event.deltaY));
  }, { passive: true });

  main.addEventListener("click", event => {
    if (!mobilePaging.matches || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest(".v2-chapter-footer a");
    if (!anchor) return;
    const section = findOverviewSection(sections, anchor.hash);
    if (!section) return;
    event.preventDefault();
    navigate(section, anchor);
    if (event.detail === 0) section.querySelector(".v2-cta a, .v2-chapter-footer a")?.focus({ preventScroll: true });
  });

  const restore = () => {
    if (mobilePaging.matches) {
      show(sections.find(section => section.id === history.state?.overviewSection) ||
        findOverviewSection(sections, location.hash) || sections[0]);
    }
  };
  addEventListener("popstate", restore);
  addEventListener("hashchange", restore);
  mobilePaging.addEventListener("change", () => {
    stopAnimation();
    preloadNeighbors();
    if (!mobilePaging.matches) active.scrollIntoView({ block: "start", behavior: "instant" });
  });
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
  fitCoverHeadline();
  if (target) {
    if (!mobilePaging.matches) target.scrollIntoView({ block: "start", behavior: "instant" });
    if (!returnSection || !touchScreen.matches) target.querySelector(".v2-cta a, .v2-chapter-footer a")?.focus({ preventScroll: true });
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
  new ResizeObserver(() => render()).observe(surface);
  function reset() {
    previous = null;
    scale = 1;
    x = y = 0;
    surface.classList.remove("v2-zoomed");
    getImage()?.style.removeProperty("transform");
  }
  return { reset, isZoomed: () => scale > 1 };
}

function mountRoom(room, index, projectLabel) {
  const frames = room.frames;
  const back = new URL("#" + new URLSearchParams({ room: room.slug }), base);
  if (buildVersion) back.searchParams.set("v", buildVersion);
  const total = number(frames.length);
  let current = -1;
  let desired = 0;
  let swipe = null;
  let revision = 0;
  main.innerHTML = '<article class="v2-screen v2-room-view v2-' + room.layout + '">' +
    header("", projectLabel + " / " + number(index + 1), "", back.href) +
    '<div class="v2-view-title"><h1>' + escape(room.title) + '</h1></div><div class="v2-stage"></div>' +
    '<div class="v2-frame-info"><span aria-live="polite"></span><button type="button">Полный кадр</button></div>' +
    '<div class="v2-frame-steps">' +
      '<button class="v2-frame-arrow" type="button" aria-label="Предыдущий ракурс" disabled>←</button>' +
      '<div class="v2-frame-progress">' + frames.map((frame, i) => '<button type="button" aria-label="Ракурс ' + number(i + 1) +
        ': ' + escape(frame.label) + '"></button>').join("") + '</div>' +
      '<button class="v2-frame-arrow" type="button" aria-label="Следующий ракурс" disabled>→</button></div>' +
    '</article><dialog class="v2-original" aria-label="Полный кадр"><button type="button" aria-label="Закрыть">×</button><img alt="" draggable="false"></dialog>';
  const stage = main.querySelector(".v2-stage");
  const counter = main.querySelector(".v2-meta-right");
  const caption = main.querySelector(".v2-frame-info span");
  const full = main.querySelector(".v2-frame-info button");
  const steps = [...main.querySelectorAll(".v2-frame-progress button")];
  const [previousArrow, nextArrow] = main.querySelectorAll(".v2-frame-arrow");
  const dialog = main.querySelector("dialog");
  const original = dialog.querySelector("img");
  const stageZoom = enableImageZoom(stage, () => stage.lastElementChild, { expandBeyondStage: true });
  const originalZoom = enableImageZoom(dialog, () => original, { onFit: () => dialog.close() });
  const previews = new Map();
  const readIndex = () => Math.min(frames.length - 1, Math.max(0, (Number(new URLSearchParams(location.search).get("frame")) || 1) - 1 | 0));
  function preload(i) {
    if (!frames[i] || previews.has(i)) return;
    const img = new Image();
    img.src = imageURL(frames[i]);
    previews.set(i, img);
  }
  async function select(i, updateURL = true) {
    if (!frames[i] || i === desired && current === i) return;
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
    previews.set(i, img);
    if (current !== -1) {
      await img.decode().catch(() => {});
      if (request !== revision) return;
    }
    const previous = stage.lastElementChild;
    const direction = i < current ? -1 : 1;
    stageZoom.reset();
    stage.replaceChildren();
    if (previous && !reducedMotion.matches && typeof img.animate === "function") {
      previous.setAttribute("aria-hidden", "true");
      stage.append(previous, img);
      previous.animate([{ transform: "translateX(0)" }, { transform: "translateX(" + (-direction * 100) + "%)" }],
        { duration: 425, easing: "ease-in-out", fill: "forwards" }).finished.then(() => previous.remove(), () => previous.remove());
      img.animate([{ transform: "translateX(" + (direction * 100) + "%)" }, { transform: "translateX(0)" }],
        { duration: 425, easing: "ease-in-out" });
    } else stage.append(img);
    current = i;
    previousArrow.disabled = i === 0;
    nextArrow.disabled = i === frames.length - 1;
    counter.textContent = number(i + 1) + " / " + total;
    caption.textContent = frame.label;
    steps.forEach((button, position) => button.setAttribute("aria-current", position === i ? "true" : "false"));
    if (updateURL) {
      const url = new URL(location.href);
      if (i) url.searchParams.set("frame", number(i + 1));
      else url.searchParams.delete("frame");
      history.replaceState(null, "", url);
    }
    preload(i - 1);
    preload(i + 1);
  }
  previousArrow.addEventListener("click", () => select(desired - 1));
  nextArrow.addEventListener("click", () => select(desired + 1));
  steps.forEach((button, i) => button.addEventListener("click", () => select(i)));
  addEventListener("popstate", () => select(readIndex(), false));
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
  document.addEventListener("keydown", (event) => {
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
  select(readIndex(), false);
  return stage;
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
    const preview = frames.find((frame) => frame.file === config.preview) ||
      frames.find((frame) => frame !== hero) || hero;
    const teaser = Array.isArray(config.teaser) && config.teaser.length ? config.teaser : [group.title];
    const layout = ["living", "laundry", "wardrobe"].includes(config.layout) ? config.layout : "living";
    return [{ slug, layout, title: group.title, staticPage: Boolean(group.folder) || config.staticPage === true, teaser, hero, preview, frames }];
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
root.classList.toggle("v2-viewer-page", Boolean(roomSlug));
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
  const singleRoom = (project.groups?.length ?? rooms.length) === 1 && rooms.length === 1 ? rooms[0] : null;
  const returnHash = location.hash;
  const returnRoom = new URLSearchParams(returnHash.slice(1)).get("room");
  const returnSection = singleRoom && returnRoom === singleRoom.slug ? "intro" : returnRoom;
  let destination;
  if (roomSlug) {
    const index = rooms.findIndex(room => room.slug === roomSlug);
    if (index < 0) throw new Error("Неизвестное помещение");
    if (!main.dataset.room) {
      document.body.classList.remove("project-overview");
      document.title = rooms[index].title + " — " + project.title;
    }
    destination = mountRoom(rooms[index], index, title.label);
  } else {
    if (!project.cover && !rooms.length) throw new Error("Нет визуализаций");
    const coverFrame = project.cover ? normalizeFrame(project.cover, project.title, 0) : rooms[0].hero;
    destination = mountOverview({ ...project, cover: coverFrame }, rooms, title, returnSection, singleRoom);
  }
  await prepareSlideImages(destination);
  if (!roomSlug && returnSection && returnSection === destination.id && location.hash === returnHash &&
    (!mobilePaging.matches || destination.classList.contains("v2-page-current"))) {
    if (!mobilePaging.matches && root.classList.contains("v2-page-loading")) {
      destination.scrollIntoView({ block: "start", behavior: "instant" });
    }
    const url = new URL(location.href);
    url.hash = returnSection === "intro" ? "" : encodeURIComponent(returnSection);
    if (url.searchParams.get("v") === buildVersion) url.searchParams.delete("v");
    history.replaceState({ ...history.state, overviewSection: returnSection }, "", url);
  }
} catch (error) {
  main.querySelector(".v2-status").textContent = "Не удалось открыть проект. Обновите страницу";
  console.error(error);
} finally {
  clearTimeout(transitionTimeout);
  releaseTransition();
}
