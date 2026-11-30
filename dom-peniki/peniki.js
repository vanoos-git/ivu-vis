const main = document.querySelector("#peniki-content");
const base = new URL(main.dataset.project, location.href);
const desktop = matchMedia("(min-width: 768px)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const number = (value) => String(value).padStart(2, "0");
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

function mountDesktop() {
  const script = document.createElement("script");
  script.src = new URL("../projects/project.js?v=21", base).href;
  document.head.append(script);
}

function spot(x, y, w, h) {
  return 'style="--x:' + x + ';--y:' + y + ';--w:' + w + ';--h:' + h + '"';
}

function imageURL(frame) {
  return new URL("images/" + encodeURIComponent(frame.file), base).href;
}

function picture(frame, { priority = false, decorative = false } = {}) {
  return '<img src="' + escape(imageURL(frame)) + '" width="' + Number(frame.width) +
    '" height="' + Number(frame.height) + '" alt="' + escape(decorative ? "" : frame.alt) +
    '" decoding="async" ' + (priority ? 'fetchpriority="high"' : 'loading="lazy"') + '>';
}

function header(right, leftMeta, rightMeta, back) {
  return '<header class="v2-header"><div class="v2-top">' +
    (back ? '<a href="' + escape(back) + '"><span aria-hidden="true">←</span> К проекту</a><b class="v2-brand">IVU.</b>' :
      '<b class="v2-brand">IVU.</b><span>' + right + '</span>') +
    '</div><div class="v2-meta"><span>' + leftMeta + '</span><span class="v2-meta-right">' +
    rightMeta + '</span></div></header>';
}

function chapterFooter(index, total, target, frameCount) {
  const label = index === 0 ? "Листайте вниз" : "Прокрутка";
  const detail = index === 0 ? '<span>' + frameCount + ' кадров</span>' :
    '<span class="v2-chapter-segments" aria-label="Глава ' + index + ' из ' + total + '">' +
      Array.from({ length: total }, (_, i) => '<i' + (i < index ? ' class="active"' : '') + '></i>').join("") +
      '</span>';
  const content = '<span>' + label + '</span>' + detail + '<i class="v2-down" aria-hidden="true"></i>';
  return '<footer class="v2-chapter-footer">' + (target
    ? '<a href="#' + target + '">' + content + '</a>'
    : '<div>' + content + '</div>') + '</footer>';
}

function cover(project, rooms) {
  const count = new Set(rooms.flatMap(room => room.frames.map(frame => frame.file))).size;
  return '<section class="v2-screen v2-intro" id="intro" aria-labelledby="v2-title">' +
    header("3D-визуализация", "Частный дом", "01 / 01") +
    '<h1 id="v2-title" class="v2-placed v2-cover-title" ' + spot(17, 93, 355, 125) +
    '><span>Дом в</span><strong>ПЕНИКАХ</strong></h1>' +
    '<div class="v2-placed v2-cover-image" ' + spot(19, 237, 352, 427) + '>' +
      '<div class="v2-cover-main">' + picture(project.cover, { priority: true }) + '</div>' +
      '<div class="v2-cover-strip" aria-hidden="true">' + picture(project.cover, { priority: true, decorative: true }) + '</div>' +
    '</div><div class="v2-placed v2-cover-note" ' + spot(19, 704, 352, 79) + '>' +
      '<span>Три пространства<br>одного дома.</span><span><b>' + number(rooms.length) +
      '</b><small>Помещения</small></span></div>' +
    chapterFooter(0, rooms.length, rooms[0].slug, count) + '</section>';
}

const placed = (tag, cls, geometry, content) =>
  '<' + tag + ' class="v2-placed ' + cls + '" ' + spot(...geometry) + '>' + content + '</' + tag + '>';

function chapter(room, rooms, index) {
  const n = number(index + 1);
  const count = number(room.frames.length);
  const title = escape(room.title);
  const hero = picture(room.frames[0]);
  const headline = '<h2 id="title-' + room.slug + '">' + title + '</h2>';
  let blocks;
  let cta;
  if (room.layout === "living") {
    blocks = placed("div", "v2-chapter-title", [19, 174, 352, 60], headline) +
      placed("div", "v2-big-number", [15, 89, 160, 116], '<span aria-hidden="true">' + n + '</span>') +
      placed("div", "v2-photo v2-living-hero", [0, 245, 390, 293], hero) +
      placed("div", "v2-vertical", [257, 538, 1, 238], "") +
      placed("p", "v2-living-phrase", [19, 563, 225, 110], 'Свет<br><span>и тишина.</span>') +
      placed("p", "v2-detail", [274, 553, 105, 40], '01 / ' + count + '<br><small>Ракурс</small>') +
      placed("div", "v2-photo", [276, 598, 114, 172], picture(room.frames[1])) +
      placed("p", "v2-living-caption", [19, 723, 230, 23], "Встроенное хранение");
    cta = [19, 752, 232, 27];
  } else if (room.layout === "laundry") {
    blocks = placed("div", "v2-big-number", [18, 98, 150, 86], '<span aria-hidden="true">' + n + '</span>') +
      placed("div", "v2-chapter-title", [19, 178, 352, 60], headline) +
      placed("div", "v2-photo", [102, 243, 288, 463], hero) +
      placed("div", "v2-vertical", [83, 243, 1, 463], "") +
      placed("p", "v2-detail", [19, 259, 63, 45], "Свет<br>в нише") +
      placed("p", "v2-laundry-count", [19, 646, 60, 59], '01<small>/ ' + count + '</small>') +
      placed("p", "v2-laundry-caption", [19, 718, 352, 24], "Из одного материала рождается пространство.");
    cta = [19, 752, 352, 27];
  } else {
    blocks = placed("div", "v2-chapter-title", [17, 92, 354, 50], headline) +
      placed("p", "v2-detail", [19, 146, 352, 17], n + " / Хранение") +
      placed("div", "v2-photo v2-wardrobe-main", [0, 187, 284, 531], hero) +
      placed("div", "v2-photo v2-wardrobe-detail", [284, 187, 106, 262], picture(room.frames[0], { decorative: true })) +
      placed("aside", "v2-wardrobe-note", [288, 467, 86, 145],
        '<b>' + n + '.</b><span>Слои<br><small>хранения</small></span><small>Три<br>ракурса</small>') +
      placed("p", "v2-wardrobe-caption", [19, 723, 352, 28], "Один дом. Три пространства.");
    cta = [19, 757, 352, 27];
  }
  return '<section class="v2-screen v2-' + room.layout + '" id="' + room.slug +
    '" aria-labelledby="title-' + room.slug + '">' +
    header("Проект / 01", "Пеники", n + " — " + number(rooms.length)) + blocks +
    '<div class="v2-placed v2-cta" ' + spot(...cta) + '><a href="./' + room.slug +
    '/">Смотреть ' + room.frames.length + ' ракурса <span aria-hidden="true">↗</span></a></div>' +
    chapterFooter(index + 1, rooms.length, rooms[index + 1]?.slug) + '</section>';
}

function mountOverview(project, rooms) {
  main.innerHTML = cover(project, rooms) + rooms.map((room, index) => chapter(room, rooms, index)).join("");
  document.documentElement.classList.add("v2-mobile-page");
  const intro = main.querySelector("#intro");
  function alignCover() {
    if (scrollY < 2) return;
    intro.classList.add("v2-aligned");
    removeEventListener("scroll", alignCover);
  }
  addEventListener("scroll", alignCover, { passive: true });
  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    target?.scrollIntoView({ behavior: "instant" });
    target?.querySelector("a")?.focus({ preventScroll: true });
  }
}

function mountRoom(room, index) {
  const frames = room.frames;
  const back = new URL("#" + room.slug, base).href;
  const total = number(frames.length);
  let current = -1;
  let desired = 0;
  let swipe = null;
  let revision = 0;
  main.innerHTML = '<article class="v2-screen v2-room-view v2-' + room.layout + '">' +
    header("", "Пеники / " + number(index + 1), "", back) +
    placed("div", "v2-view-title", [17, 92, 356, 57], '<h1>' + escape(room.title) + '</h1>') +
    placed("div", "v2-stage", [0, 167, 390, 531], "") +
    placed("div", "v2-frame-info", [19, 708, 352, 45],
      '<span aria-live="polite"></span><button type="button">Полный кадр</button>') +
    placed("div", "v2-frame-steps", [19, 747, 352, 42],
      frames.map((frame, i) => '<button type="button" aria-label="Ракурс ' + number(i + 1) +
        ': ' + escape(frame.label) + '"></button>').join("")) +
    placed("nav", "v2-view-actions", [19, 789, 352, 55],
      '<button type="button">← Назад</button><button type="button">Далее →</button>' +
      '<a href="' + escape(back) + '" hidden>К проекту ↗</a>') +
    '</article><dialog class="v2-original" aria-label="Полный кадр"><button type="button" aria-label="Закрыть">×</button><img alt=""></dialog>';
  const stage = main.querySelector(".v2-stage");
  const counter = main.querySelector(".v2-meta-right");
  const caption = main.querySelector(".v2-frame-info span");
  const full = main.querySelector(".v2-frame-info button");
  const steps = [...main.querySelectorAll(".v2-frame-steps button")];
  const [prev, next] = main.querySelectorAll(".v2-view-actions button");
  const returnAtEnd = main.querySelector(".v2-view-actions a");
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
    preload(i);
    const img = new Image();
    img.alt = frame.alt;
    img.width = frame.width;
    img.height = frame.height;
    img.draggable = false;
    img.src = imageURL(frame);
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
    counter.textContent = number(i + 1) + " / " + total;
    caption.textContent = frame.label;
    steps.forEach((button, position) => button.setAttribute("aria-current", position === i ? "true" : "false"));
    prev.disabled = i === 0;
    const focusedNext = document.activeElement === next;
    next.hidden = i === frames.length - 1;
    returnAtEnd.hidden = !next.hidden;
    if (focusedNext && next.hidden) returnAtEnd.focus();
    if (updateURL) {
      const url = new URL(location.href);
      if (i) url.searchParams.set("frame", number(i + 1));
      else url.searchParams.delete("frame");
      history.replaceState(null, "", url);
    }
    preload(i - 1);
    preload(i + 1);
  }
  prev.addEventListener("click", () => select(desired - 1));
  next.addEventListener("click", () => select(desired + 1));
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
}

if (!main.dataset.room && desktop.matches) mountDesktop();
else {
  try {
    const response = await fetch(new URL("project.json", base), { cache: "no-cache" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const project = await response.json();
    const rooms = project.groups.filter(group => group.presentation).map(group => ({
      title: group.title,
      ...group.presentation,
      frames: group.presentation.startsWithCover ? [project.cover, ...group.images] : group.images
    }));
    if (main.dataset.room) {
      const index = rooms.findIndex(room => room.slug === main.dataset.room);
      if (index < 0) throw new Error("Неизвестное помещение");
      mountRoom(rooms[index], index);
    } else mountOverview(project, rooms);
  } catch (error) {
    main.querySelector(".v2-status").textContent = "Не удалось открыть проект. Обновите страницу.";
    console.error(error);
  }
}
if (!main.dataset.room) desktop.addEventListener("change", () => location.reload());
