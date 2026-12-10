"use strict";
/* Estilos del mapa base (Protomaps v4) con dos sabores:
   - "dia": paleta de mapa clásico de navegación (tierra gris clara, calles blancas,
     autopistas amarillas, agua celeste, parques verdes).
   - "noche": Dark Aero (azul petróleo, calles de vidrio, etiquetas celestes). */
(function (raiz) {

const SABORES = {
  dia: {
    background: "#f3f2ef", earth: "#f3f2ef",
    park_a: "#cdeccb", park_b: "#b9e3b2", wood_a: "#cfe9c8", wood_b: "#bfe3b6",
    scrub_a: "#dcefd2", scrub_b: "#cfe8c4", glacier: "#ffffff", sand: "#f4ecd6", beach: "#f4ecd6",
    hospital: "#fbe4e4", industrial: "#ebe8ef", school: "#f3ece1", pedestrian: "#f1efe9",
    aerodrome: "#e7e9f1", runway: "#dadde6", water: "#a9d3f5", zoo: "#d6ecd0", military: "#e7e5e0",
    tunnel_other_casing: "#e2e2e2", tunnel_minor_casing: "#e2e2e2", tunnel_link_casing: "#e7d29a",
    tunnel_major_casing: "#dedede", tunnel_highway_casing: "#e7c879",
    tunnel_other: "#f6f6f6", tunnel_minor: "#f6f6f6", tunnel_link: "#fbeec6", tunnel_major: "#fafafa", tunnel_highway: "#fbe7b0",
    pier: "#e9e7e2", buildings: "#e6e3de",
    minor_service_casing: "#e3e1dd", minor_casing: "#dcdad6", link_casing: "#e8bf59",
    major_casing_late: "#d3d1cd", highway_casing_late: "#e2ad3e",
    other: "#ffffff", minor_service: "#ffffff", minor_a: "#ffffff", minor_b: "#ffffff",
    link: "#fde293", major_casing_early: "#d3d1cd", major: "#ffffff",
    highway_casing_early: "#e2ad3e", highway: "#fcd474", railway: "#b9bcc2", boundaries: "#9aa0a6",
    bridges_other_casing: "#dcdad6", bridges_minor_casing: "#dcdad6", bridges_link_casing: "#e8bf59",
    bridges_major_casing: "#d3d1cd", bridges_highway_casing: "#e2ad3e",
    bridges_other: "#ffffff", bridges_minor: "#ffffff", bridges_link: "#fde293", bridges_major: "#ffffff", bridges_highway: "#fcd474",
    roads_label_minor: "#6f7378", roads_label_minor_halo: "#ffffff",
    roads_label_major: "#5f6368", roads_label_major_halo: "#ffffff",
    ocean_label: "#4a7fb5", subplace_label: "#6b6f75", subplace_label_halo: "#f3f2ef",
    city_label: "#2f3337", city_label_halo: "#ffffff", state_label: "#8b9096", state_label_halo: "#ffffff",
    country_label: "#80868b", address_label: "#9aa0a6", address_label_halo: "#ffffff",
    pois: { blue: "#1a73e8", green: "#188038", lapis: "#3c64c9", pink: "#c2459b", red: "#d93025",
            slategray: "#5f6368", tangerine: "#e8710a", turquoise: "#129eaf" },
    landcover: { grassland: "#dff0d6", barren: "#f2eddf", urban_area: "#ecebe7", farmland: "#e6f0da",
                 glacier: "#ffffff", scrub: "#e3efd6", forest: "#cfe7c7" },
  },
  noche: {
    background: "#0b1520", earth: "#0f1c29",
    park_a: "#123329", park_b: "#164034", wood_a: "#12302a", wood_b: "#153a30",
    scrub_a: "#13302a", scrub_b: "#163a31", glacier: "#1c2a38", sand: "#1d2a33", beach: "#1d2a33",
    hospital: "#2a1d29", industrial: "#16202e", school: "#1b2330", pedestrian: "#142231",
    aerodrome: "#152333", runway: "#22344a", water: "#0a2e4d", zoo: "#12302a", military: "#151f2b",
    tunnel_other_casing: "#0b131c", tunnel_minor_casing: "#0b131c", tunnel_link_casing: "#0b131c",
    tunnel_major_casing: "#0b131c", tunnel_highway_casing: "#0b131c",
    tunnel_other: "#1b2a3b", tunnel_minor: "#1b2a3b", tunnel_link: "#284466", tunnel_major: "#22364f", tunnel_highway: "#2d4f78",
    pier: "#18283a", buildings: "#1a2837",
    minor_service_casing: "#0b131c", minor_casing: "#0b131c", link_casing: "#0b131c",
    major_casing_late: "#0b131c", highway_casing_late: "#0b131c",
    other: "#1c2c3e", minor_service: "#1c2c3e", minor_a: "#1f3043", minor_b: "#22344a",
    link: "#33608f", major_casing_early: "#0b131c", major: "#2b4362",
    highway_casing_early: "#0b131c", highway: "#3a6da3", railway: "#3c5068", boundaries: "#4b6580",
    bridges_other_casing: "#0b131c", bridges_minor_casing: "#0b131c", bridges_link_casing: "#0b131c",
    bridges_major_casing: "#0b131c", bridges_highway_casing: "#0b131c",
    bridges_other: "#1c2c3e", bridges_minor: "#22344a", bridges_link: "#33608f", bridges_major: "#2b4362", bridges_highway: "#3a6da3",
    roads_label_minor: "#8aa3bb", roads_label_minor_halo: "#0b1520",
    roads_label_major: "#a9c3dc", roads_label_major_halo: "#0b1520",
    ocean_label: "#6fa8dc", subplace_label: "#8fb0cf", subplace_label_halo: "#0b1520",
    city_label: "#e2eef9", city_label_halo: "#0b1520", state_label: "#7c94ab", state_label_halo: "#0b1520",
    country_label: "#7c94ab", address_label: "#6d86a0", address_label_halo: "#0b1520",
    pois: { blue: "#6fb4ff", green: "#5fd39a", lapis: "#8ea8ff", pink: "#f08fd0", red: "#ff8a80",
            slategray: "#a9b8c8", tangerine: "#ffb26b", turquoise: "#5fe0ee" },
    landcover: { grassland: "#11281f", barren: "#1c2630", urban_area: "#132231", farmland: "#122a22",
                 glacier: "#1c2a38", scrub: "#13291f", forest: "#11301f" },
  },
};

const FUENTES = { "Noto Sans Regular": "nsr", "Noto Sans Medium": "nsm", "Noto Sans Italic": "nsi" };

function estiloMapa(sabor, base) {
  const f = SABORES[sabor] || SABORES.dia;
  const capas = basemaps.layers("protomaps", f, { lang: "es" });
  return {
    version: 8,
    glyphs: "glifo://{fontstack}/{range}",
    sprite: base + "sprites/" + (sabor === "noche" ? "dark" : "light"),
    sources: {
      protomaps: {
        type: "vector", url: "pmtiles://santiago",
        attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://protomaps.com">Protomaps</a> · Red Metropolitana de Movilidad (GTFS)',
      },
    },
    layers: capas,
  };
}

/* Glifos desde memoria (el servidor no sirve .pbf: vienen en base64 dentro de data/glifos.json). */
function protocoloGlifos(glifos) {
  const cache = new Map();
  return async (params) => {
    const m = /^glifo:\/\/([^/]+)\/(\d+-\d+)/.exec(params.url);
    if (!m) throw new Error("glifo inválido " + params.url);
    const pila = decodeURIComponent(m[1]).split(",").map(x => x.trim());
    const c = pila.map(x => FUENTES[x]).find(Boolean) || "nsr";   // otras escrituras caen a la normal
    const k = c + "/" + m[2];
    if (!cache.has(k)) cache.set(k, glifos[k] ? b64(glifos[k]) : new ArrayBuffer(0));
    return { data: cache.get(k).slice(0) };
  };
}

function b64(t) {
  const bin = atob(t), n = bin.length, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

raiz.EstiloMapa = { estiloMapa, protocoloGlifos, b64, SABORES };
})(window);
