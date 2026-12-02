const main = document.querySelector("#project-content");
const base = new URL(main.dataset.project, location.href);
const roomSlug = main.dataset.room || new URLSearchParams(location.search).get("room");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const number = (value) => String(value).padStart(2, "0");
const usesGreenTheme = (roomIndex) => roomIndex % 2 === 0;
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

function spot(x, y, w, h) {
  return 'style="--x:' + x + ';--y:' + y + ';--w:' + w + ';--h:' + h + '"';
}

function imageURL(frame) {
  return new URL(encodeURIComponent(frame.folder) + "/" + encodeURIComponent(frame.file), base).href;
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

function header(right, leftMeta, rightMeta, back) {
  return '<header class="v2-header"><div class="v2-top">' +
    (back ? '<a href="' + escape(back) + '"><span aria-hidden="true">←</span> К проекту</a><b class="v2-brand">IVU</b>' :
      '<b class="v2-brand">IVU</b><span>' + right + '</span>') +
    '</div><div class="v2-meta"><span>' + escape(leftMeta) + '</span><span class="v2-meta-right">' +
    rightMeta + '</span></div></header>';
}

function chapterFooter(index, total, target, frameCount) {
  const label = index === 0 ? "Листайте вниз" : "Прокрутка";
  const detail = index === 0 ? '<span class="v2-cover-footer-count">' + frameCount + ' кадров</span>' :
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

function cover(project, rooms, { lead, headline }) {
  const count = new Set(rooms.flatMap(room => room.frames.map(imageURL))).size;
  const { category = "Проект", caption = [] } = project.presentation?.cover || {};
  return '<section class="v2-screen v2-intro" id="intro" aria-labelledby="v2-title">' +
    header(escape(project.presentation?.type || project.subtitle || "Визуализация"), category, "01 / 01") +
    '<h1 id="v2-title" class="v2-placed v2-cover-title" ' + spot(17, 93, 355, 125) +
    '>' + (lead ? '<span>' + escape(lead) + '</span>' : '') +
    '<strong>' + escape(headline.toLocaleUpperCase("ru")) + '</strong></h1>' +
    '<div class="v2-placed v2-cover-image" ' + spot(19, 237, 352, 427) + '>' +
      picture(project.cover, { priority: true }) +
    '</div><div class="v2-placed v2-cover-note" ' + spot(19, 704, 352, 79) + '>' +
      '<span>' + caption.map(escape).join("<br>") + '</span><span><b>' + number(rooms.length) +
      '</b><small>Помещения</small></span><span class="v2-cover-desktop-count"><b>' + count +
      '</b><small>Кадров</small></span></div>' +
    chapterFooter(0, rooms.length, rooms[0]?.slug, count) + '</section>';
}

const placed = (tag, cls, geometry, content) =>
  '<' + tag + ' class="v2-placed ' + cls + '" ' + spot(...geometry) + '>' + content + '</' + tag + '>';

const mobileChapterGeometry = {
  living: { title: [19, 174, 352, 60], number: [15, 89, 160, 116], hero: [0, 245, 390, 293], cta: [19, 752, 232, 27] },
  laundry: { title: [19, 178, 352, 60], number: [18, 98, 150, 86], hero: [102, 243, 288, 463], cta: [19, 752, 352, 27] },
  wardrobe: { title: [17, 92, 354, 50], number: [19, 19, 160, 116], hero: [0, 187, 284, 531], cta: [19, 757, 352, 27] }
};

function mobileChapterDetails(room, pageNumber, frameCount) {
  const phrase = room.teaser.map(escape);
  if (room.layout === "laundry") {
    return placed("div", "v2-vertical", [83, 243, 1, 463], "") +
      placed("p", "v2-detail", [19, 259, 63, 45], phrase.join("<br>")) +
      placed("p", "v2-laundry-count", [19, 646, 60, 59], '01<small>/ ' + frameCount + '</small>') +
      placed("p", "v2-laundry-caption", [19, 718, 352, 24], escape(room.mobileCaption));
  }
  if (room.layout === "wardrobe") {
    return placed("p", "v2-detail", [19, 146, 352, 17], room.sectionLabel ? pageNumber + " / " + escape(room.sectionLabel) : pageNumber) +
      placed("div", "v2-photo v2-wardrobe-detail", [284, 187, 106, 262], galleryPhoto(room.hero, room, { decorative: true })) +
      placed("aside", "v2-wardrobe-note", [288, 467, 86, 145],
        '<b>' + pageNumber + '</b><span>' + phrase[0] + (phrase.length > 1 ? '<br><small>' + phrase.slice(1).join("<br>") + '</small>' : '') +
        '</span><small>' + room.mobileNote.map(escape).join("<br>") + '</small>') +
      placed("p", "v2-wardrobe-caption", [19, 723, 352, 28], escape(room.mobileCaption));
  }
  return placed("div", "v2-vertical", [257, 538, 1, 238], "") +
    placed("p", "v2-living-phrase", [19, 563, 225, 110], phrase[0] +
      (phrase[1] ? '<br><span>' + phrase[1] + '</span>' : '')) +
    placed("p", "v2-detail", [274, 553, 105, 40], '01 / ' + frameCount + '<br><small>Ракурс</small>') +
    placed("div", "v2-photo", [276, 598, 114, 172], galleryPhoto(room.preview, room)) +
    placed("p", "v2-living-caption", [19, 723, 230, 23], escape(room.preview.label));
}

function chapter(room, rooms, index, projectLabel) {
  const n = number(index + 1);
  const count = number(room.frames.length);
  const slug = escape(room.slug);
  const headline = '<h2 id="title-' + slug + '">' + escape(room.title) + '</h2>';
  const pageNumber = '<span aria-hidden="true">' + n + '</span>';
  const geometry = mobileChapterGeometry[room.layout];
  const heroClass = room.layout === "wardrobe" ? " v2-wardrobe-main" : "";
  const numberClass = "v2-big-number" + (room.layout === "wardrobe" ? " v2-desktop-number" : "");
  const frames = room.frames.length;
  const plural = new Intl.PluralRules("ru").select(frames);
  const frameWord = { one: "ракурс", few: "ракурса" }[plural] || "ракурсов";
  const themeClass = usesGreenTheme(index) ? " v2-green-page" : "";
  return '<section class="v2-screen v2-chapter v2-' + room.layout + themeClass + '" id="' + slug +
    '" aria-labelledby="title-' + slug + '">' +
    header("Проект / 01", projectLabel, n + " — " + number(rooms.length)) +
    '<div class="v2-chapter-main"><div class="v2-chapter-heading">' + placed("div", "v2-chapter-title", geometry.title, headline) +
    placed("div", numberClass, geometry.number, pageNumber) + '</div>' +
    placed("div", "v2-photo v2-chapter-hero" + heroClass, geometry.hero, galleryPhoto(room.hero, room)) + '</div>' +
    '<div class="v2-mobile-details">' + mobileChapterDetails(room, n, count) + '</div>' +
    '<div class="v2-chapter-angles"><div class="v2-desktop-copy"><p>' + room.teaser.map((line) => '<span>' + escape(line) + '</span>').join("") +
    '</p><span class="v2-desktop-frame-count">' + number(room.frames.indexOf(room.hero) + 1) + ' / ' + count +
    '<small>Ракурс</small></span></div>' +
    '<div class="v2-photo v2-desktop-preview">' + galleryPhoto(room.preview, room, { decorative: room.preview === room.hero }) + '</div>' +
    '<div class="v2-placed v2-cta" ' + spot(...geometry.cta) + '><a href="' + escape(roomGalleryURL(room)) +
    '">Смотреть ' + frames + ' ' + frameWord + ' <span aria-hidden="true">↗</span></a></div></div>' +
    chapterFooter(index + 1, rooms.length, rooms[index + 1]?.slug) + '</section>';
}

function mountOverview(project, rooms, title) {
  main.innerHTML = cover(project, rooms, title) +
    rooms.map((room, index) => chapter(room, rooms, index, title.label)).join("");
  document.documentElement.classList.add("v2-overview-page");
  let section = main.querySelector(".v2-intro");
  if (location.hash) {
    const target = rooms.find((room) => new URL("#" + encodeURIComponent(room.slug), base).hash === location.hash);
    const destination = document.getElementById(target?.slug || location.hash.slice(1));
    if (destination) {
      section = destination;
      section.scrollIntoView({ behavior: "instant" });
      section.querySelector(".v2-cta a, .v2-chapter-footer a")?.focus({ preventScroll: true });
    }
  }
  return section;
}

function mountRoom(room, index, projectLabel) {
  const frames = room.frames;
  const back = new URL("#" + encodeURIComponent(room.slug), base).href;
  const total = number(frames.length);
  let current = -1;
  let desired = 0;
  let swipe = null;
  let revision = 0;
  main.innerHTML = '<article class="v2-screen v2-room-view v2-' + room.layout + '">' +
    header("", projectLabel + " / " + number(index + 1), "", back) +
    placed("div", "v2-view-title", [17, 92, 356, 57], '<h1>' + escape(room.title) + '</h1>') +
    placed("div", "v2-stage", [0, 167, 390, 531], "") +
    placed("div", "v2-frame-info", [19, 708, 352, 45],
      '<span aria-live="polite"></span><button type="button">Полный кадр</button>') +
    placed("div", "v2-frame-steps", [19, 747, 352, 42],
      '<button class="v2-frame-arrow" type="button" aria-label="Предыдущий ракурс" disabled>←</button>' +
      '<div class="v2-frame-progress">' + frames.map((frame, i) => '<button type="button" aria-label="Ракурс ' + number(i + 1) +
        ': ' + escape(frame.label) + '"></button>').join("") + '</div>' +
      '<button class="v2-frame-arrow" type="button" aria-label="Следующий ракурс" disabled>→</button>') +
    '</article><dialog class="v2-original" aria-label="Полный кадр"><button type="button" aria-label="Закрыть">×</button><img alt=""></dialog>';
  const stage = main.querySelector(".v2-stage");
  const counter = main.querySelector(".v2-meta-right");
  const caption = main.querySelector(".v2-frame-info span");
  const full = main.querySelector(".v2-frame-info button");
  const steps = [...main.querySelectorAll(".v2-frame-progress button")];
  const [previousArrow, nextArrow] = main.querySelectorAll(".v2-frame-arrow");
  const dialog = main.querySelector("dialog");
  const original = dialog.querySelector("img");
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
    original.src = imageURL(frames[current]);
    original.alt = frames[current].alt;
    dialog.showModal();
  }
  full.addEventListener("click", openOriginal);
  dialog.querySelector("button").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  document.addEventListener("keydown", (event) => {
    if (dialog.open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      select(desired + (event.key === "ArrowRight" ? 1 : -1));
    }
  });
  stage.addEventListener("touchstart", (event) => {
    swipe = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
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
    const layout = Object.hasOwn(mobileChapterGeometry, config.layout) ? config.layout : "living";
    return [{ slug, layout, title: group.title, staticPage: Boolean(group.folder) || config.staticPage === true, teaser,
      mobileCaption: config.mobileCaption || group.caption || "", sectionLabel: config.sectionLabel || "",
      mobileNote: config.mobileNote || [], hero, preview, frames }];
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
    destination = mountOverview({ ...project, cover: coverFrame }, rooms, title);
  }
  await prepareSlideImages(destination);
} catch (error) {
  main.querySelector(".v2-status").textContent = "Не удалось открыть проект. Обновите страницу";
  console.error(error);
} finally {
  clearTimeout(transitionTimeout);
  releaseTransition();
}
