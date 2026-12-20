#!/usr/bin/env python3
"""Genera assets/photos/*.webp, assets/photos.js y assets/photos/SOURCES.md.

Uso: python3 scripts/build-photos.py <directorio_con_originales>
Los originales (descargados de Wikimedia Commons a 1600 px de ancho para
banners y 1000 px para lugares) se llaman <slug>.jpg dentro de ese directorio.
"""
import io, json, os, sys
from PIL import Image, ImageEnhance, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "photos")
SRC = sys.argv[1] if len(sys.argv) > 1 else "."
C = "https://commons.wikimedia.org/wiki/File:"

# key, slug, kind, commons title, pos (x%,y%), alt, author, licence
M = [
 ("day-all","banner-plaza-espana","b","Plaza de España (Sevilla) - 01.jpg",(50,55),"Plaza de España de Sevilla con su canal y la torre al fondo","Carlos Delgado","CC BY-SA 4.0"),
 ("day-1","banner-cordoba-puente","b","Córdoba y puente romano desde la Torre de Calahorra - panoramio.jpg",(50,42),"Puente romano de Córdoba con la Mezquita-Catedral al fondo bajo un cielo tormentoso","cesar.ruiz","CC BY-SA 3.0"),
 ("day-2","banner-mezquita","b","Mezquita cordoba arcos flotantes.jpg",(50,45),"Bosque de arcos de herradura de la Mezquita-Catedral de Córdoba","Alvaro.vinuela.carnicero","CC BY-SA 4.0"),
 ("day-3","banner-alcazar","b","Patio de las Doncellas (Alcázar de Sevilla).jpg",(50,50),"Patio de las Doncellas del Real Alcázar de Sevilla con su estanque central","Jl FilpoC","CC BY-SA 4.0"),
 ("day-4","banner-dehesa","b","Dehesa de encinas en invierno.jpg",(50,60),"Dehesa extremeña de encinas sobre pasto verde","Parnacor15","CC BY-SA 3.0 es"),
 ("day-5","banner-caceres","b","Parte antigua de Cáceres, Extremadura, España edited.jpg",(40,50),"Casco antiguo de Cáceres con torres y tejados de la ciudad monumental","Alonso de Mendoza","CC BY-SA 4.0"),
 ("mezquita","mezquita","p","Arcos interiores Mezquita de Córdoba 09.jpg",(50,50),"Arcos bicolores y columnas del interior de la Mezquita de Córdoba","Markanga","CC BY-SA 3.0 es"),
 ("puente","puente-romano","p","Córdoba-Puente Romano-Vista del Molino de la Calahorra-20110916.jpg",(72,55),"Puente romano de Córdoba y Torre de la Calahorra sobre el Guadalquivir","Daniel VILLAFRUELA","CC BY-SA 4.0"),
 ("calahorra","calahorra","p","Torre de la Calahorra (36301033134).jpg",(50,50),"Torre de la Calahorra de Córdoba con palmeras","Francisco Anzola","CC BY 2.0"),
 ("almodovar","almodovar","p","Puerta de Almodóvar - Córdoba.jpg",(50,50),"Puerta de Almodóvar en la muralla de Córdoba","losmininos","CC BY-SA 2.0"),
 ("flores","flores","p","Calleja de las Flores (52022222682).jpg",(50,30),"Calleja de las Flores de Córdoba con macetas azules y la torre de la Mezquita al fondo","Roberto Composto","CC BY 2.0"),
 ("sinagoga","sinagoga","p","Cordoba sinagoga de cordoba.jpg",(50,50),"Sala de oración de la Sinagoga de Córdoba con yeserías mudéjares","Tulum","CC BY-SA 3.0"),
 ("faroles","faroles","p","Córdoba - Cristo de los Faroles - 01.jpg",(40,45),"Cristo de los Faroles en la Plaza de Capuchinos de Córdoba","Benjamin Smith","GFDL / CC BY-SA 4.0"),
 ("tendillas","tendillas","p","Plaza de las Tendillas 01.jpg",(50,50),"Plaza de las Tendillas de Córdoba al anochecer con sus fuentes","Ruggero Poggianella","CC BY-SA 2.0"),
 ("betis","betis","p","Calle Betis morning light.JPG",(50,50),"Fachadas de colores de la calle Betis en Triana, junto al Guadalquivir","Grez","GFDL / CC BY-SA 3.0"),
 ("pza_espana","pza-espana","p","Sevilla - Plaza de España - 3.jpg",(50,50),"Edificio central de la Plaza de España de Sevilla","Benjamin Smith","GFDL / CC BY-SA 4.0"),
 ("setas","setas","p","Metropol Parasol 20180719-2.jpg",(50,50),"Setas de Sevilla (Metropol Parasol) desde la plaza de la Encarnación","Suicasmo","CC BY-SA 4.0"),
 ("pta_leon","alcazar-jardines","p","JardinLasDamas Alcazar Seville.jpg",(50,50),"Jardines del Real Alcázar de Sevilla con palmeras","Martinvl","CC BY-SA 4.0"),
 ("elvira","santa-cruz","p","Barrio Santa Cruz Sevilla (25574113).jpeg",(50,50),"Calle encalada con flores en el Barrio de Santa Cruz de Sevilla","Heinz Joerg Kretschmer","CC BY 3.0"),
 ("catedral","catedral-giralda","p","Catedral y Giralda de Sevilla.jpg",(45,50),"Giralda y catedral de Sevilla entre naranjos","Jnov","CC BY-SA 3.0"),
 ("pmayor_cac","plaza-mayor-caceres","p","Cáceres - Plaza Mayor 1.jpg",(50,50),"Plaza Mayor de Cáceres con la Torre de Bujaco y el Ayuntamiento","Zarateman","CC0"),
]
SPEC = {"b": ((1600, 800), 78, 170_000), "p": ((640, 480), 76, 60_000)}

def tone(im):
    im = ImageEnhance.Color(im).enhance(0.88)
    return ImageEnhance.Brightness(im).enhance(0.98)

def crop(im, size, pos):
    W, H = size; w, h = im.size
    s = max(W / w, H / h)
    nw, nh = round(w * s), round(h * s)
    im = im.resize((nw, nh), Image.LANCZOS)
    x = min(max(round(nw * pos[0] / 100 - W / 2), 0), nw - W)
    y = min(max(round(nh * pos[1] / 100 - H / 2), 0), nh - H)
    return im.crop((x, y, x + W, y + H))

os.makedirs(OUT, exist_ok=True)
photos, md = {}, ["# Fuentes de las fotografías", "",
    "Todas las imágenes proceden de Wikimedia Commons y se han recortado y entonado "
    "(saturación x0,88, brillo x0,98). Las licencias exigen atribución; las CC BY-SA "
    "exigen además compartir las adaptaciones con la misma licencia.", ""]
total = 0
for key, slug, kind, title, pos, alt, author, lic in M:
    size, q, budget = SPEC[kind]
    im = Image.open(os.path.join(SRC, slug + ".jpg")).convert("RGB")
    im = tone(crop(im, size, pos))
    # si se pasa del presupuesto: primero baja calidad hasta 55, luego suaviza un poco el detalle fino
    blur = 0.0
    while True:
        out_im = im.filter(ImageFilter.GaussianBlur(blur)) if blur else im
        buf = io.BytesIO(); out_im.save(buf, "WEBP", quality=q, method=6)
        if buf.tell() <= budget or (q <= 55 and blur >= 1.2): break
        if q > 55: q -= 3
        else: blur += 0.3
    fn = f"{slug}.webp"
    open(os.path.join(OUT, fn), "wb").write(buf.getvalue()); total += buf.tell()
    page = C + title.replace(" ", "_")
    photos[key] = {"file": f"assets/photos/{fn}", "w": size[0], "h": size[1], "alt": alt,
                   "pos": "50% 50%", "credit": {"title": title, "author": author, "licence": lic, "page": page}}
    md += [f"## {key}", "", f"- Archivo: [{title}]({page})", f"- Autor: {author}", f"- Licencia: {lic}",
           f"- Usada como: `{fn}`, {size[0]}x{size[1]}, recortada y entonada", ""]
js = "window.PHOTOS = " + json.dumps(photos, ensure_ascii=False, indent=1) + ";\n"
open(os.path.join(ROOT, "assets", "photos.js"), "w").write(js)
open(os.path.join(OUT, "SOURCES.md"), "w").write("\n".join(md))
print(len(photos), "fotos,", total, "bytes")
