// Precalcula la geometría de cada tramo (a pie / en coche) y la guarda en assets/routes.js.
// Uso: node scripts/build-routes.mjs   (vuelve a ejecutarlo si cambias sitios en assets/data.js)
import fs from "node:fs";
import vm from "node:vm";

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL("../assets/data.js", import.meta.url), "utf8"), ctx);
const { PLACES, TRIP } = ctx.window;

const ROUTERS = {
  walk: (c) => `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${c}?overview=full&geometries=geojson`,
  drive: (c) => `https://router.project-osrm.org/route/v1/driving/${c}?overview=full&geometries=geojson`,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Douglas-Peucker en grados: suficiente para dibujar.
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let idx = 0, max = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / (Math.hypot(dx, dy) || 1e-12);
    if (d > max) { max = d; idx = i; }
  }
  if (max <= eps) return [a, b];
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)];
}

const out = {};
for (const day of TRIP.days) {
  let prev = day.n === 1 ? null : null;
  // El último sitio del día anterior es el origen del primer tramo con modo.
  const prevDay = TRIP.days.find((d) => d.n === day.n - 1);
  if (prevDay) prev = [...prevDay.items].reverse().find((i) => i.stops)?.stops.at(-1) ?? null;
  for (const [i, it] of day.items.entries()) {
    if (!it.stops) continue;
    const origin = it.from || prev;
    if (it.mode && origin) {
      const keys = [origin, ...it.stops].filter((k, j, a) => j === 0 || k !== a[j - 1]);
      if (keys.length > 1) {
        const kind = it.mode === "walk" ? "walk" : "drive";
        const coords = keys.map((k) => PLACES[k].ll.slice().reverse().join(",")).join(";");
        const res = await fetch(ROUTERS[kind](coords), { headers: { "User-Agent": "trip-planner-static-site" } });
        const json = await res.json();
        if (json.code !== "Ok") throw new Error(`${day.n}-${i}: ${json.code}`);
        const line = json.routes[0].geometry.coordinates.map(([x, y]) => [+y.toFixed(5), +x.toFixed(5)]);
        const eps = kind === "walk" ? 0.00002 : 0.0004;
        out[`${day.n}-${i}`] = { m: json.routes[0].distance | 0, s: json.routes[0].duration | 0, line: simplify(line, eps) };
        console.log(`${day.n}-${i}`, it.title, kind, (json.routes[0].distance / 1000).toFixed(1) + " km", out[`${day.n}-${i}`].line.length + " pts");
        await sleep(1100);
      }
    }
    prev = it.stops.at(-1);
  }
}
fs.writeFileSync(new URL("../assets/routes.js", import.meta.url),
  "/* Generado por scripts/build-routes.mjs. No editar a mano. */\nwindow.ROUTES = " + JSON.stringify(out) + ";\n");
