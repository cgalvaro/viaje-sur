/* Sur · lógica de la página: navegación por días, plan, mapa (Leaflet + MapLibre) y enlaces a Google Maps.
   Sin build. Datos en data.js, trazados en routes.js, fotos (opcionales) en photos.js. */
(() => {
  const { PLACES, TRIP } = window;
  const ROUTES = window.ROUTES || {};
  const PHOTOS = window.PHOTOS || {};
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mobile = matchMedia("(max-width: 899px)");
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const ic = (d, cls = "ic") => `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const ICON = {
    route: ic('<circle cx="4" cy="12" r="1.6"/><circle cx="12" cy="4" r="1.6"/><path d="M5.6 12H10a2 2 0 0 0 0-4H6a2 2 0 0 1 0-4h4.4"/>'),
    pin: ic('<path d="M8 14.5s-4.5-4.1-4.5-7.6a4.5 4.5 0 0 1 9 0c0 3.5-4.5 7.6-4.5 7.6z"/><circle cx="8" cy="6.9" r="1.6"/>'),
    cal: ic('<rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/>'),
    chev: ic('<path d="M6 3.5L10.5 8 6 12.5"/>'),
    bed: ic('<path d="M1.5 12.5v-8M1.5 10h13v2.5M14.5 10V8.5a2 2 0 0 0-2-2H7v3.5"/><circle cx="4.3" cy="8" r="1.3"/>'),
    nav: ic('<path d="M13.5 2.5l-4.2 11-2-4.8-4.8-2z"/>'),
    alert: ic('<circle cx="8" cy="8" r="6.2"/><path d="M8 4.8v3.6M8 10.9v.1"/>'),
  };
  const STATUS = { booked: "Reservado", pending: "Por reservar", optional: "Opcional", time: "Hora fijada" };
  const MODE = { walk: ["walking", "A pie"], drive: ["driving", "En coche"], taxi: ["driving", "En taxi"] };
  const DOW = { Vie: "viernes", "Sáb": "sábado", Dom: "domingo", Lun: "lunes", Mar: "martes" };

  /* ---------- Google Maps ---------- */
  const gm = {
    place: (k) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(PLACES[k].q)}`,
    dir: (keys, mode) => {
      const q = (k) => encodeURIComponent(PLACES[k].q);
      let url = `https://www.google.com/maps/dir/?api=1&origin=${q(keys[0])}&destination=${q(keys.at(-1))}`;
      if (keys.length > 2) url += `&waypoints=${keys.slice(1, -1).map(q).join("%7C")}`;
      return `${url}&travelmode=${MODE[mode][0]}`;
    },
  };
  const fmtKm = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace(".", ",")} km`);
  const fmtMin = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };

  /* ---------- fotos (opcionales: cualquier clave puede faltar) ---------- */
  const photo = (k) => (PHOTOS[k] && PHOTOS[k].file ? PHOTOS[k] : null);
  const img = (p, eager = false) =>
    `<img src="${esc(p.file)}" alt="${esc(p.alt || "")}" width="${+p.w || 640}" height="${+p.h || 480}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" style="object-position:${esc(p.pos || "50% 50%")}">`;
  // Si una imagen falla, su contenedor pasa a la variante sin foto.
  addEventListener("error", (e) => {
    const t = e.target;
    if (!(t instanceof HTMLImageElement)) return;
    const box = t.closest("[data-ph]");
    if (!box) return;
    box.classList.add("noimg");
    box.classList.remove("has");
    const bn = box.closest(".banner");
    if (bn && box.classList.contains("bn-media")) { bn.classList.remove("has-photo"); bn.classList.add("no-photo"); box.remove(); }
    if (box.classList.contains("thumb")) box.remove();
  }, true);

  /* ---------- modelo derivado: numeración de sitios y origen de cada tramo ---------- */
  const DAYS = TRIP.days.map((day, di) => {
    const num = new Map();
    let prev = di > 0 ? [...TRIP.days[di - 1].items].reverse().find((i) => i.stops)?.stops.at(-1) ?? null : null;
    const items = day.items.map((it, i) => {
      if (it.seg) return { ...it, i };
      const stops = it.stops || [];
      stops.forEach((k) => { if (!num.has(k)) num.set(k, num.size + 1); });
      const origin = it.from || prev;
      const legKeys = it.mode && origin ? [origin, ...stops].filter((k, j, a) => j === 0 || k !== a[j - 1]) : null;
      const out = { ...it, i, stops, origin, legKeys: legKeys && legKeys.length > 1 ? legKeys : null, route: ROUTES[`${day.n}-${i}`] };
      if (stops.length) prev = stops.at(-1);
      return out;
    });
    return { ...day, items, num, timed: items.filter((x) => !x.seg) };
  });

  /* ---------- hora de Madrid (o ?now=2027-01-02T11:00 para probar) ---------- */
  const madridNow = () => {
    const fake = new URLSearchParams(location.search).get("now");
    const m = fake && fake.match(/^(\d{4}-\d\d-\d\d)(?:T(\d\d):(\d\d))?$/);
    if (m) return { date: m[1], min: m[2] ? +m[2] * 60 + +m[3] : 9 * 60 };
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
  };
  const toMin = (t) => (/^\d\d:\d\d$/.test(t || "") ? +t.slice(0, 2) * 60 + +t.slice(3) : null);
  let NOW = madridNow();
  let today = DAYS.find((d) => d.date === NOW.date) || null;

  // Ahora: la última parada empezada que no ha terminado. Siguiente: la primera que aún no ha empezado.
  const nowNext = (d) => {
    if (!today || today.n !== d.n) return { cur: null, next: null };
    const timed = d.timed.filter((x) => toMin(x.t) != null);
    let cur = null, next = null;
    for (const it of timed) {
      if (toMin(it.t) <= NOW.min) cur = it;
      else if (!next) next = it;
    }
    if (cur && cur.e && toMin(cur.e) <= NOW.min) cur = null;
    return { cur, next };
  };

  const setWhen = () => {
    const el = $("#when");
    const left = Math.round((Date.parse(TRIP.start) - Date.parse(NOW.date)) / 864e5);
    el.textContent = today ? `Hoy, día ${today.n} de ${DAYS.length}` : left > 1 ? `Faltan ${left} días` : left === 1 ? "Mañana salimos" : TRIP.dates;
  };

  /* ---------- mapa ---------- */
  const map = L.map("map", { zoomControl: false, attributionControl: true, zoomSnap: 0.25, scrollWheelZoom: true, tap: true }).setView([38.6, -5.2], 7);
  const zoomCtl = L.control.zoom({ position: "bottomright", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" });
  const syncZoomCtl = () => (mobile.matches ? zoomCtl.remove() : zoomCtl.addTo(map));
  syncZoomCtl();
  map.attributionControl.setPrefix(false);
  let tiles;
  const setTiles = () => {
    tiles?.remove();
    if (typeof L.maplibreGL !== "function") return; // sin teselas: marcadores y rutas siguen funcionando
    tiles = L.maplibreGL({
      style: `https://tiles.openfreemap.org/styles/${dark.matches ? "dark" : "positron"}`,
      attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(map);
  };
  setTiles();

  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const layer = L.layerGroup().addTo(map);
  let markers = new Map(); // key -> marker
  let legs = new Map(); // item index -> { pl, mode }
  let frame = null; // encuadre inicial de la vista
  const anim = () => !still.matches;
  // margen del encuadre: en móvil deja sitio al botón “Ampliar” de abajo a la derecha
  const padOpts = () => (mobile.matches ? { paddingTopLeft: [56, 72], paddingBottomRight: [56, 84] } : { paddingTopLeft: [64, 88], paddingBottomRight: [64, 72] });

  const lineStyle = (mode, on, any) => {
    const c = css("--blue");
    const dash = mode === "walk" ? (on ? "1 8" : "1 7") : mode === "taxi" ? "8 7" : null;
    return { color: c, weight: on ? 5 : mode === "walk" ? 3.5 : 3.5, opacity: on ? 1 : any ? 0.28 : 0.62, dashArray: dash, lineCap: "round", lineJoin: "round" };
  };
  const fitTo = (b, maxZoom = 16) => map.flyToBounds(b, { ...padOpts(), duration: 0.7, maxZoom, animate: anim() });

  /* ---------- vista ---------- */
  const nav = $("#nav"), view = $("#view"), app = $("#app"), fitBtn = $("#fit");
  let state = { v: "all", sel: null, day: null };

  const renderNav = () => {
    const tab = (v, label, href, title) =>
      `<a href="${href}" data-v="${v}" class="${state.v === v ? "on" : ""}"${state.v === v ? ' aria-current="page"' : ""}${title ? ` title="${esc(title)}"` : ""}>${label}${today && today.n === v ? '<span class="td" aria-label="hoy"></span>' : ""}</a>`;
    nav.innerHTML = tab("all", "Viaje", "#resumen") + DAYS.map((d) => tab(d.n, `${d.dow} ${d.n}`, `#dia-${d.n}`, `${DOW[d.dow]} ${d.n} · ${d.city}`)).join("");
    nav.querySelector(".on")?.scrollIntoView({ inline: "nearest", block: "nearest" });
  };

  function go(v, { fromNav = false } = {}) {
    state = { v, sel: null, day: v === "all" ? null : DAYS.find((d) => d.n === v) };
    renderNav();
    if (v === "all") renderAll(); else renderDay(state.day);
    fitBtn.hidden = true;
    if (fromNav) { scrollTo({ top: 0, behavior: "instant" }); view.focus({ preventScroll: true }); }
  }

  const banner = (key, kicker, title, lead) => {
    const p = photo(key);
    return `<header class="banner ${p ? "has-photo" : "no-photo"}">
      ${p ? `<div class="bn-media" data-ph>${img(p, true)}</div>` : ""}
      <div class="bn-inner">
        <p class="kicker">${ICON.cal}<span>${esc(kicker)}</span></p>
        <h1>${esc(title)}</h1>
        ${lead ? bullets(lead, "lead") : ""}
      </div>
    </header>`;
  };
  // Texto → viñetas cortas: parte por punto y coma y por frases.
  const parts = (t) => String(t || "").split(/;\s+|\.\s+(?=[A-ZÁÉÍÓÚÑ¿¡0-9])/).map((x) => x.trim().replace(/\.$/, "")).filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1));
  const bullets = (t, cls = "") => { const a = parts(t); return a.length > 1 ? `<ul class="bul ${cls}">${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="${cls}">${esc(a[0] || "")}</p>`; };
  const facts = (list) => `<dl class="facts n${list.length}" style="--n:${list.length}">${list.map(([k, v, cls]) => `<div class="fact"><dt>${esc(k)}</dt><dd class="${cls || ""}">${esc(v)}</dd></div>`).join("")}</dl>`;
  const st = (cls, text) => `<span class="st s-${cls}">${esc(text)}</span>`;

  /* --- resumen del viaje --- */
  // Acceso fijo al hotel del día: un toque abre la ruta en Google Maps desde donde estéis.
  const hotelBtn = $("#hotel");
  const setHotel = (d) => {
    const k = d && (d.sleep || DAYS.find((x) => x.n === d.n - 1)?.sleep);
    hotelBtn.hidden = !k; $("#hotel2").hidden = !k;
    if (!k) return;
    $("#hotel2").href = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(PLACES[k].q)}`;
    $("#hotel2").setAttribute("aria-label", `Ir al hotel: ${PLACES[k].name}`);
    hotelBtn.href = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(PLACES[k].q)}`;
    hotelBtn.querySelector("span").textContent = PLACES[k].name;
    hotelBtn.setAttribute("aria-label", `Ir al hotel: ${PLACES[k].name}`);
  };

  function renderAll() {
    setHotel(null);
    const km = Object.entries(ROUTES).reduce((s, [k, r]) => {
      const [dn, i] = k.split("-").map(Number);
      return TRIP.days.find((d) => d.n === dn)?.items[i]?.mode === "drive" ? s + r.m : s;
    }, 0);
    const kmTxt = km ? `~${String(Math.round(km / 100000) * 100).replace(/\B(?=(\d{3})+$)/g, ".")} km` : "—";
    const pending = TRIP.bookings.filter((b) => b.status === "pending");
    const t = today && nowNext(today);

    const dayCard = (d) => {
      const p = photo(`day-${d.n}`);
      const pend = d.items.some((x) => x.status === "pending");
      return `<a class="tcard${today?.n === d.n ? " today" : ""}" href="#dia-${d.n}">
        <div class="tc-photo${p ? " has" : ""}" data-ph>${p ? img(p) : ""}<span class="dn">${d.n}</span></div>
        <div class="tc-body">
          <span class="tc-k">${esc(`${d.dow} ${d.n} ene · ${d.city}`)}</span>
          <h3>${esc(d.title)}</h3>
          ${today?.n === d.n ? st("now", "Hoy") : pend ? st("pending", "Falta reservar") : `<p>${esc(parts(d.lede).join(" · "))}</p>`}
        </div>
        <span class="tc-go">${ICON.chev}</span>
      </a>`;
    };
    const bk = (b) => {
      const [w, h] = b.when.split(" · ");
      return `<li><button class="lrow" type="button" data-day="${b.day}">
        <span class="when">${esc(h)}<small>${esc(w)} ene</small></span>
        <span class="what"><b>${esc(b.what)}</b><span>${esc(b.detail)}</span></span>
        ${st(b.status, STATUS[b.status])}
      </button></li>`;
    };
    const ht = (h) => {
      const p = photo(h.place);
      return `<li><div class="lrow hotel">
        ${p ? `<span class="thumb" data-ph>${img(p)}</span>` : `<span class="thumb empty">${ICON.bed}</span>`}
        <span class="what"><b>${esc(PLACES[h.place].name)}</b><span>${esc(`Noche del ${h.nights} · ${h.addr}`)}</span></span>
        <a class="btn" href="${gm.place(h.place)}" target="_blank" rel="noopener">${ICON.pin}Maps</a>
      </div></li>`;
    };

    view.innerHTML = `
      ${banner("day-all", `${TRIP.dates} · en coche desde Villaviciosa de Odón`, "Córdoba, Sevilla y Cáceres", "Cinco días por el sur: Año Nuevo en Córdoba, dos noches en Sevilla y spa en Cáceres antes de volver.")}
      ${t ? `<div class="lift">${nowCard(today, t, true)}</div>` : ""}
      ${pending.length ? `<div class="callout">${ICON.alert}<span><b>Falta reservar:</b> ${pending.map((p) => `${esc(p.what)} (${esc(p.when.split(" · ")[1])})`).join(" y ")}, el lunes 4. Llamad al Hospes Palacio de Arenales.</span></div>` : ""}
      <section class="sec"><div class="sec-h"><h2>Plan por días</h2><span>Tocad un día</span></div>
        <div class="cards">${DAYS.map(dayCard).join("")}</div>
        <p class="note-line">${st("gf", "Celiaquía: avisad en cada restaurante")}</p>
      </section>
      <section class="sec"><div class="sec-h"><h2>Reservas</h2><span>${TRIP.bookings.length - pending.length} hechas · ${pending.length} pendientes</span></div>
        <ul class="titems">${TRIP.bookings.map(bk).join("")}</ul>
      </section>
      <section class="sec"><div class="sec-h"><h2>Hoteles</h2><span>4 noches</span></div>
        <ul class="titems">${TRIP.hotels.map(ht).join("")}</ul>
      </section>`;
    view.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => { location.hash = `#dia-${b.dataset.day}`; }));
    bindNowCard(today);
    drawAll();
  }

  function drawAll() {
    layer.clearLayers(); markers = new Map(); legs = new Map();
    const pts = [];
    for (const d of DAYS) for (const it of d.timed) {
      if (it.route && it.mode === "drive" && it.route.m > 50000) {
        L.polyline(it.route.line, { ...lineStyle("drive", false, false), opacity: 0.75, weight: 3.5 }).addTo(layer);
        pts.push(...it.route.line);
      }
    }
    const city = (k, label, sub, day) => {
      const m = L.marker(PLACES[k].ll, {
        icon: L.divIcon({ className: "mkwrap", html: `<span class="city${day ? "" : " home"}">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ""}</span>`, iconSize: [0, 0] }),
        keyboard: !!day, title: day ? `Ver ${label}` : label,
      }).addTo(layer);
      if (day) m.on("click", () => { location.hash = `#dia-${day}`; });
    };
    city("madrid", "Villaviciosa de Odón", "ida y vuelta");
    city("h_cordoba", "Córdoba", "vie 1", 1);
    city("h_sevilla", "Sevilla", "sáb 2 – dom 3", 2);
    city("h_caceres", "Cáceres", "lun 4", 4);
    frame = L.latLngBounds(pts);
    fitTo(frame, 9);
  }

  /* --- ahora / siguiente --- */
  const when = (it) => (toMin(it.t) == null ? it.t : it.e ? `${it.t}–${it.e}` : it.t);
  function nowCard(d, { cur, next }, link = false) {
    const row = (it, lab, cls) => {
      const mins = toMin(it.t) != null ? toMin(it.t) - NOW.min : null;
      const sub = cls === "is-now" ? when(it) : mins != null && mins > 0 ? `${it.t} · en ${mins >= 60 ? `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")}` : `${mins} min`}` : it.t;
      return `<button class="nc ${cls}" type="button" data-sel="${it.i}" data-dn="${d.n}">
        <span class="nc-lab">${lab}</span>
        <span><span class="nc-title">${esc(it.title)}</span><span class="nc-sub mono">${esc(sub)}</span></span>
        ${ICON.chev}
      </button>`;
    };
    const rows = [cur && row(cur, "Ahora", "is-now"), next && row(next, "Siguiente", "")].filter(Boolean);
    if (!rows.length) rows.push(`<div class="nc"><span class="nc-lab">Hoy</span><span class="nc-title">Día terminado. ¡A descansar!</span></div>`);
    return `<div class="nowcard"${link ? ' data-link="1"' : ""}>${rows.join("")}</div>`;
  }
  function bindNowCard(d) {
    view.querySelectorAll(".nc[data-sel]").forEach((b) => b.addEventListener("click", () => {
      const i = +b.dataset.sel;
      if (state.v !== d.n) { location.hash = `#dia-${d.n}`; setTimeout(() => select(state.day, i, { scroll: true }), 0); }
      else select(d, i, { scroll: true });
    }));
  }

  /* --- día --- */
  function renderDay(d) {
    setHotel(d);
    const { cur, next } = nowNext(d);
    const thumbKey = (it) => it.stops.find((k) => photo(k));
    const itemHtml = (it, j, arr) => {
      const k = it.stops[0], n = k ? d.num.get(k) : null;
      // mismo sitio que la parada anterior (p. ej. todo el lunes en el hotel): sin repetir foto ni botón de Maps
      const prevIt = j > 0 ? arr[j - 1] : null;
      const same = !!(k && it.stops.length === 1 && prevIt && prevIt.stops.at(-1) === k);
      const sts = [];
      if (cur && cur.i === it.i) sts.push(st("now", "Ahora"));
      else if (next && next.i === it.i) sts.push(st("now", "Siguiente"));
      if (it.status) sts.push(st(it.status, STATUS[it.status]));
      if (it.gf) sts.push(st("gf", "Sin gluten: avisad"));
      const acts = [];
      if (it.legKeys) {
        const [, how] = MODE[it.mode];
        // duración: la del documento para los viajes largos; si no, la del trazado
        const meta = it.drive ? it.drive.split(" · ").at(-1)
          : it.route ? fmtMin(it.route.s * (it.mode === "walk" ? 1.15 : it.mode === "taxi" ? 1.3 : 1)) : "";
        const primary = (cur && cur.i === it.i) || (next && next.i === it.i);
        acts.push(`<a class="btn${primary ? " primary" : ""}" href="${gm.dir(it.legKeys, it.mode)}" target="_blank" rel="noopener">${ICON.route}<span>Cómo llegar<small class="wrap">${esc(how)}${meta ? ` · ${esc(meta)}` : ""}</small></span></a>`);
      }
      if (it.legKeys && it.mode === "drive") {
        const dest = PLACES[it.stops.at(-1)];
        acts.push(`<a class="btn maps waze" href="https://waze.com/ul?ll=${dest.ll[0]},${dest.ll[1]}&navigate=yes" target="_blank" rel="noopener" aria-label="Abrir en Waze: ${esc(dest.name)}">${ICON.nav}<span>Waze<small>${esc(dest.name)}</small></span></a>`);
      }
      if (k && !same && !(it.legKeys && it.mode === "drive")) acts.push(`<a class="btn maps" href="${gm.place(k)}" target="_blank" rel="noopener">${ICON.pin}<span>Maps<small>${esc(PLACES[k].name)}</small></span></a>`);
      const tk = same ? null : thumbKey(it);
      const tm = toMin(it.t) == null ? `<span class="time word"><b>${esc(it.t)}</b></span>` : `<span class="time"><b>${esc(it.t)}</b>${it.e ? `<small>${esc(it.e)}</small>` : ""}</span>`;
      const via = it.stops.length > 1 ? `<p class="via">${it.stops.map((s) => `<span><i class="n${PLACES[s].hotel ? " h" : ""}">${d.num.get(s)}</i>${esc(PLACES[s].name)}</span>`).join("")}</p>` : "";
      return `<li class="it" data-i="${it.i}" tabindex="0" aria-label="${esc(`${it.t} ${it.title}`)}">
        ${tm}
        <div class="body">
          <h3>${n && it.stops.length === 1 ? `<i class="n${PLACES[k].hotel ? " h" : ""}" aria-hidden="true">${n}</i>` : ""}<span>${esc(it.title)}</span></h3>
          ${it.drive ? `<p class="road">${esc(it.drive.split(" · ")[0])}</p>` : ""}
          ${bullets(it.note, "desc")}
          ${via}
          ${it.look ? `<div class="look"><b>Qué ver</b>${bullets(it.look)}</div>` : ""}
          ${sts.length ? `<div class="sts">${sts.join("")}</div>` : ""}
        </div>
        ${tk ? `<span class="thumb" data-ph>${img(photo(tk))}</span>` : ""}
        ${acts.length ? `<div class="acts">${acts.join("")}</div>` : ""}
      </li>`;
    };
    // agrupar por segmentos (Córdoba · mañana, Sevilla · tarde…)
    const groups = [];
    for (const it of d.items) {
      if (it.seg) groups.push({ h: it.seg, items: [] });
      else { if (!groups.length) groups.push({ h: null, items: [] }); groups.at(-1).items.push(it); }
    }
    const booked = d.timed.filter((x) => x.status === "booked" || x.status === "time");
    const pend = d.timed.filter((x) => x.status === "pending");
    const first = d.timed.find((x) => toMin(x.t) != null);
    const prev = DAYS.find((x) => x.n === d.n - 1), nxt = DAYS.find((x) => x.n === d.n + 1);
    const isToday = today?.n === d.n;
    view.innerHTML = `
      ${banner(`day-${d.n}`, `${d.dow} ${d.n} ene · ${d.city}`, d.title, d.lede)}
      ${isToday ? `<div class="lift">${nowCard(d, { cur, next })}</div>` : ""}
      ${d.alert ? `<div class="callout">${ICON.alert}<span><b>Falta reservar.</b> ${esc(d.alert)}</span></div>` : ""}
      <section class="sec" aria-label="Plan del día">
        ${groups.map((g) => `${g.h ? `<h2 class="tg-h">${esc(g.h)}</h2>` : ""}<ol class="titems">${g.items.map(itemHtml).join("")}</ol>`).join("")}
        ${d.tip ? `<p class="tip"><b>Consejo.</b> ${esc(d.tip)}</p>` : ""}
      </section>
      <nav class="pager" aria-label="Otros días">
        ${prev ? `<a href="#dia-${prev.n}"><small>← ${prev.dow} ${prev.n}</small>${esc(prev.city)}</a>` : `<a href="#resumen"><small>← Viaje</small>Resumen</a>`}
        ${nxt ? `<a class="next" href="#dia-${nxt.n}"><small>${nxt.dow} ${nxt.n} →</small>${esc(nxt.city)}</a>` : `<a class="next" href="#resumen"><small>Viaje →</small>Resumen</a>`}
      </nav>`;
    view.querySelectorAll(".it").forEach((li) => {
      li.addEventListener("click", (e) => { if (e.target.closest("a")) return; if (mobile.matches) { select(d, +li.dataset.i); openMap(); } else toggle(d, +li.dataset.i); });
      li.addEventListener("keydown", (e) => { if (e.target === li && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(d, +li.dataset.i); } });
    });
    bindNowCard(d);
    drawDay(d);
    if (isToday && (cur || next)) select(d, (cur || next).i, { scroll: false, fly: false });
  }

  function drawDay(d) {
    layer.clearLayers(); markers = new Map(); legs = new Map();
    for (const it of d.timed) {
      if (!it.route) continue;
      const pl = L.polyline(it.route.line, lineStyle(it.mode, false, false)).addTo(layer);
      pl.on("click", () => select(d, it.i, { scroll: true }));
      legs.set(it.i, { pl, mode: it.mode });
    }
    const pts = [];
    for (const [k, n] of d.num) {
      const p = PLACES[k];
      const m = L.marker(p.ll, {
        icon: L.divIcon({ className: "mkwrap", html: `<div class="mk${p.hotel ? " hotel" : ""}">${n}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
        title: p.name, alt: p.name, riseOnHover: true,
      }).addTo(layer);
      m.on("click", () => {
        const cur = d.timed.find((x) => x.i === state.sel);
        // segundo toque en el mismo número: encoge (o vuelve a abrir) la foto
        if (cur?.stops.includes(k)) { m.getElement()?.querySelector(".mklabel.ph")?.classList.toggle("mini"); return; }
        const hit = d.timed.find((x) => x.stops[0] === k) || d.timed.find((x) => x.stops.includes(k));
        if (hit) select(d, hit.i, { scroll: true });
      });
      markers.set(k, m);
      pts.push(p.ll);
    }
    frame = L.latLngBounds(pts);
    fitTo(frame, 16);
  }

  function clearSel() {
    state.sel = null;
    view.querySelectorAll(".it.on").forEach((li) => li.classList.remove("on"));
    for (const m of markers.values()) { const el = m.getElement()?.firstChild; if (el) { el.classList.remove("on", "dim"); el.querySelector(".mklabel")?.remove(); } m.setZIndexOffset(0); }
    for (const { pl, mode } of legs.values()) pl.setStyle(lineStyle(mode, false, false));
    fitBtn.hidden = true;
    if (frame) fitTo(frame, state.v === "all" ? 9 : 16);
  }
  const toggle = (d, i) => (state.sel === i ? clearSel() : select(d, i));

  function select(d, i, { scroll = false, fly = true } = {}) {
    const it = d.timed.find((x) => x.i === i);
    if (!it) return;
    state.sel = i;
    fitBtn.hidden = false;
    view.querySelectorAll(".it").forEach((li) => li.classList.toggle("on", +li.dataset.i === i));
    const li = view.querySelector(`.it[data-i="${i}"]`);
    if (scroll && li) li.scrollIntoView({ block: mobile.matches ? "start" : "nearest", behavior: anim() ? "smooth" : "instant" });
    const any = it.stops.length > 0;
    for (const [k, m] of markers) {
      const el = m.getElement()?.firstChild; if (!el) continue;
      const on = it.stops.includes(k);
      el.classList.toggle("on", on);
      el.classList.toggle("dim", !on && any);
      m.setZIndexOffset(on ? 1000 : 0);
      el.querySelector(".mklabel")?.remove();
    }
    const k = it.stops.at(-1);
    const el = k && markers.get(k)?.getElement()?.firstChild;
    if (el) {
      const ph = photo(k);
      el.insertAdjacentHTML("beforeend", ph
        ? `<span class="mklabel ph"><img src="${esc(ph.file)}" alt="${esc(ph.alt || "")}" style="object-position:${esc(ph.pos || "50% 50%")}" width="208" height="124"><span><b>${esc(PLACES[k].name)}</b><small>${esc(when(it))}</small></span></span>`
        : `<span class="mklabel">${esc(PLACES[k].name)}<small>${esc(when(it))}</small></span>`);
      // etiqueta a la izquierda si el sitio queda en la mitad derecha del mapa
      // etiqueta bajo el marcador (o encima si está abajo), siempre dentro del mapa
      const place = () => {
        const lab = el.querySelector(".mklabel"); if (!lab) return;
        const pt = map.latLngToContainerPoint(PLACES[k].ll), sz = map.getSize(), lw = lab.offsetWidth;
        const left = Math.min(Math.max(8, pt.x - lw / 2), sz.x - lw - 8);
        lab.style.left = `${left - pt.x + 13}px`;
        lab.classList.toggle("up", pt.y > sz.y - (ph ? 250 : 110) && pt.y > lab.offsetHeight + 50);
      };
      place();
      map.once("moveend", place);
    }
    for (const [j, { pl, mode }] of legs) { pl.setStyle(lineStyle(mode, j === i, legs.has(i))); if (j === i) pl.bringToFront(); }
    if (!fly) return;
    const leg = legs.get(i);
    if (leg) fitTo(leg.pl.getBounds(), 17);
    else if (it.stops.length) map.flyTo(PLACES[it.stops[0]].ll, Math.max(map.getZoom(), 16), { duration: 0.7, animate: anim() });
  }

  fitBtn.addEventListener("click", clearSel);

  /* ---------- móvil: el plan ocupa la pantalla; el mapa se abre con un botón ---------- */
  const sizeBtn = $("#size");
  const openMap = () => {
    if (!mobile.matches || app.classList.contains("mapopen")) return;
    app.classList.add("mapopen");
    map.invalidateSize();
    if (state.sel != null && state.day) select(state.day, state.sel);
    else if (frame) fitTo(frame, state.v === "all" ? 9 : 16);
  };
  const closeMap = () => {
    app.classList.remove("mapopen");
    const li = state.sel != null && view.querySelector(`.it[data-i="${state.sel}"]`);
    if (li) li.scrollIntoView({ block: "center", behavior: "instant" });
  };
  sizeBtn.addEventListener("click", closeMap);
  $("#openmap").addEventListener("click", openMap);
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeMap(); });
  mobile.addEventListener?.("change", () => { app.classList.remove("mapopen"); syncZoomCtl(); setTimeout(() => map.invalidateSize(), 50); });
  dark.addEventListener?.("change", () => { setTiles(); go(state.v); });

  /* ---------- arranque y rutas (#resumen, #dia-N) ---------- */
  const fromHash = () => {
    const m = location.hash.match(/^#dia-(\d)$/);
    if (m && DAYS.some((d) => d.n === +m[1])) return +m[1];
    if (location.hash === "#resumen") return "all";
    return today ? today.n : "all";
  };
  setWhen();
  go(fromHash());
  addEventListener("hashchange", () => go(fromHash(), { fromNav: true }));

  // Si la página se queda abierta, refrescar “Ahora / Siguiente” cada minuto.
  const nnKey = () => { const d = today && nowNext(today); return d ? `${today.n}:${d.cur?.i}:${d.next?.i}` : ""; };
  let lastKey = nnKey();
  setInterval(() => {
    NOW = madridNow();
    today = DAYS.find((d) => d.date === NOW.date) || null;
    setWhen();
    const k = nnKey();
    if (k !== lastKey) { lastKey = k; if (state.sel == null && (state.v === "all" || state.v === today?.n)) go(state.v); }
  }, 60000);
})();
