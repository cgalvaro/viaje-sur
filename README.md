# Sur · Córdoba, Sevilla, Cáceres

Plan del viaje del 1 al 5 de enero de 2027: mapa, plan por días con horas y enlaces a Google Maps.

Web estática, sin build. Para verla en local:

```bash
python3 -m http.server 8000
```

- `assets/data.js`: todo el contenido (sitios, horas, notas, reservas). Se edita aquí.
- `assets/routes.js`: trazado de cada tramo a pie o en coche. Se regenera con `node scripts/build-routes.mjs` si cambian los sitios.
- `assets/photos/`: fotos de Wikimedia Commons, con autoría y licencia en `SOURCES.md`.
- `.github/workflows/pages.yml`: publica en GitHub Pages con cada push a `main`.
