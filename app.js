"use strict";

const $ = (id) => document.getElementById(id);
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const normalize = (value) => String(value).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const format = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const distanceLabel = (km) => km < 1 ? format.format(Math.round(km * 1000 / 10) * 10) + " m" : format.format(km) + " km";
const decodeStorage = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; }
  catch { return fallback; }
};
const cuisineNames = {
  burger: "Burgers", kebab: "Kebabs", pizza: "Pizzas", tacos: "Tacos",
  sandwich: "Sandwichs", chicken: "Poulet", fried_chicken: "Poulet frit",
  vietnamese: "Vietnamienne", japanese: "Japonaise", chinese: "Chinoise",
  turkish: "Turque", italian: "Italienne", mexican: "Mexicaine", thai: "Thaïlandaise",
  french: "Française", lebanese: "Libanaise", indian: "Indienne", asian: "Asiatique",
  crepe: "Crêpes", vegan: "Végane", poke: "Poke", salad: "Salades",
  sushi: "Sushis", regional: "Régionale", american: "Américaine", moroccan: "Marocaine"
};
const landmarks = [
  { label: "Place Bellecour, Lyon", lat: 45.75782, lon: 4.83202, names: ["bellecour", "place bellecour", "lyon"] },
  { label: "Hôtel de Ville, Lyon", lat: 45.76757, lon: 4.83420, names: ["hotel de ville", "terreaux", "place des terreaux"] },
  { label: "Gare de la Part-Dieu, Lyon", lat: 45.76057, lon: 4.85960, names: ["part dieu", "part-dieu", "gare de la part-dieu", "gare part dieu"] },
  { label: "Croix-Rousse, Lyon", lat: 45.77438, lon: 4.83184, names: ["croix rousse", "croix-rousse"] },
  { label: "Place Jean Macé, Lyon", lat: 45.74595, lon: 4.84248, names: ["jean mace", "place jean mace"] },
  { label: "Gare de Perrache, Lyon", lat: 45.74850, lon: 4.82632, names: ["perrache", "gare de perrache"] },
  { label: "Vieux Lyon", lat: 45.75936, lon: 4.82606, names: ["vieux lyon", "saint jean", "saint-jean"] },
  { label: "Guillotière, Lyon", lat: 45.75518, lon: 4.84219, names: ["guillotiere"] },
  { label: "Gorge de Loup, Lyon", lat: 45.76606, lon: 4.80505, names: ["gorge de loup"] },
  { label: "Monplaisir, Lyon", lat: 45.74566, lon: 4.87113, names: ["monplaisir", "place ambroise courtois"] }
];
const municipalities = window.LYON_COMMUNES || [];
const reviewKey = "on-graille-reviews-v1";
let reviews = decodeStorage(reviewKey, {});
let snacks = window.LYON_SNACKS || [];
let center = landmarks[0];
let radius = Number($("radius").value);
let listLimit = 24;
let previousPick;
let reviewSnack;
let rating = 0;
let loading = !snacks.length;
let dataError = false;
let map;
let zone;
let origin;
let markers;
let geocodeVersion = 0;
let suggestionTimer;

function distance(a, b) {
  const rad = Math.PI / 180;
  const latitude = (b.lat - a.lat) * rad;
  const longitude = (b.lon - a.lon) * rad;
  const portion = Math.sin(latitude / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(longitude / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(portion)));
}

function inZone() {
  return snacks.map((snack) => ({ snack, km: distance(center, snack) })).filter(({ km }) => km <= radius);
}

function cuisineLabel(code) {
  if (!code) return "Restauration rapide";
  return cuisineNames[code] || code.charAt(0).toUpperCase() + code.slice(1).replaceAll("_", " ");
}

function makeSnack(element) {
  const tags = element.tags || {};
  const lat = element.lat ?? element.center?.lat;
  const lon = element.lon ?? element.center?.lon;
  const name = tags.name || tags.brand || tags.operator;
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const address = [[tags["addr:housenumber"], tags["addr:street"] || tags["addr:place"]].filter(Boolean).join(" "),
    [tags["addr:postcode"], tags["addr:city"]].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return { id: element.type + "/" + element.id, name, lat, lon, address, town: tags["addr:city"] || "", cuisines: (tags.cuisine || "").split(";").map((code) => code.trim().toLowerCase()).filter(Boolean) };
}

async function loadSnacks() {
  if (snacks.length) return;
  const query = '[out:json][timeout:25];rel(4850450);map_to_area->.metro;(nwr["amenity"="fast_food"](area.metro);nwr["amenity"="fast_food"](around:20000,45.75782,4.83202););out center;';
  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://overpass.private.coffee/api/interpreter"
  ];
  try {
    const places = await Promise.any(endpoints.map(async (url) => {
      const response = await fetch(url + "?data=" + encodeURIComponent(query), { signal: AbortSignal.timeout(22000) });
      if (!response.ok) throw new Error("Overpass indisponible");
      const data = await response.json();
      const items = data.elements.map(makeSnack).filter(Boolean);
      if (!items.length) throw new Error("Annuaire vide");
      return items;
    }));
    snacks = places;
  } catch {
    dataError = true;
  } finally {
    loading = false;
    updateMap(false);
    renderDirectory();
  }
}

function startMap() {
  if (!window.L) return;
  $("map").replaceChildren();
  map = L.map("map", { scrollWheelZoom: false }).setView([center.lat, center.lon], 13);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19
  }).addTo(map);
  zone = L.circle([center.lat, center.lon], { radius: radius * 1000, color: "#b53c14", weight: 2, fillColor: "#ff7342", fillOpacity: 0.19 }).addTo(map);
  markers = L.layerGroup().addTo(map);
  origin = L.marker([center.lat, center.lon], {
    icon: L.divIcon({ className: "snack-pin origin-pin", iconSize: [16, 16] }), title: "Point de départ"
  }).addTo(map);
}

function updateMap(fit = true) {
  const nearby = inZone();
  $("near-count").textContent = loading ? "Chargement…" : dataError ? "Indisponible" : nearby.length + (nearby.length === 1 ? " snack" : " snacks");
  if (!map) return;
  const point = [center.lat, center.lon];
  zone.setLatLng(point).setRadius(radius * 1000);
  origin.setLatLng(point);
  markers.clearLayers();
  for (const { snack } of nearby) {
    const marker = L.marker([snack.lat, snack.lon], {
      icon: L.divIcon({ className: "snack-pin", iconSize: [12, 12] }), title: snack.name
    });
    const details = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = snack.name;
    const button = document.createElement("button");
    button.className = "secondary";
    button.textContent = "Noter ce snack";
    button.type = "button";
    button.addEventListener("click", () => openReview(snack));
    details.append(name, document.createElement("br"), button);
    marker.bindPopup(details).addTo(markers);
  }
  if (fit) map.fitBounds(zone.getBounds(), { padding: [14, 14], animate: false, maxZoom: 16 });
}

const locationInput = $("starting-point");
const options = $("address-options");
const drawStatus = $("draw-status");

function setCenter(place) {
  geocodeVersion++;
  center = place;
  locationInput.value = place.label;
  options.hidden = true;
  drawStatus.textContent = "";
  previousPick = null;
  $("result").hidden = true;
  updateMap();
}

const placeKey = (value) => normalize(value).replace(/[^a-z0-9]+/g, " ").trim();

function localPlaces(value) {
  const query = placeKey(value).replace(/(?<=.) lyon$/, "");
  const known = landmarks.find(({ label, names }) => placeKey(label) === query || names.some((name) => placeKey(name) === query));
  if (known) return [known];
  const exact = municipalities.filter(({ label, postcodes }) => {
    const name = placeKey(label);
    return query === name || postcodes?.some((code) => query === code || query === name + " " + code || query === code + " " + name);
  });
  if (exact.length || query.length < 3 || /\d/.test(query)) return exact;
  return municipalities.filter(({ label }) => placeKey(label).startsWith(query)).slice(0, 5);
}

async function searchAddresses(value) {
  const local = localPlaces(value);
  if (local.length) return local;
  const coordinate = value.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (coordinate && Math.abs(+coordinate[1]) <= 90 && Math.abs(+coordinate[2]) <= 180) {
    return [{ label: value, lat: +coordinate[1], lon: +coordinate[2] }];
  }
  const url = new URL("https://data.geopf.fr/geocodage/search");
  url.search = new URLSearchParams({ q: value, limit: "7", lat: "45.76", lon: "4.84" });
  const reply = await fetch(url, { signal: AbortSignal.timeout(7500) });
  if (!reply.ok) throw new Error("Recherche indisponible");
  const data = await reply.json();
  return data.features.filter((feature) => feature.geometry?.type === "Point").map((feature) => ({
    label: feature.properties.label, lat: feature.geometry.coordinates[1], lon: feature.geometry.coordinates[0]
  })).filter((place) => distance(landmarks[0], place) <= 30).slice(0, 5);
}

function showAddressOptions(results) {
  options.replaceChildren(...results.map((place) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = place.label;
    button.addEventListener("click", () => setCenter(place));
    return button;
  }));
  options.hidden = !results.length;
}

locationInput.addEventListener("input", () => {
  const value = locationInput.value.trim();
  const version = ++geocodeVersion;
  clearTimeout(suggestionTimer);
  options.hidden = true;
  drawStatus.textContent = "";
  $("result").hidden = true;
  if (value.length < 3) return;
  const local = localPlaces(value);
  if (local.length) {
    showAddressOptions(local);
    return;
  }
  suggestionTimer = setTimeout(async () => {
    try {
      const results = await searchAddresses(value);
      if (version !== geocodeVersion || document.activeElement !== locationInput) return;
      showAddressOptions(results);
    } catch {
      if (version === geocodeVersion) options.hidden = true;
    }
  }, 300);
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".location")) options.hidden = true;
});
locationInput.addEventListener("keydown", (event) => {
  if (event.key === "Escape") options.hidden = true;
  if (event.key === "ArrowDown" && !options.hidden) {
    event.preventDefault();
    options.querySelector("button")?.focus();
  }
});

$("gps").addEventListener("click", () => {
  if (!navigator.geolocation) {
    drawStatus.textContent = "La géolocalisation est indisponible. Saisis une adresse ou un quartier.";
    return;
  }
  const button = $("gps");
  button.disabled = true;
  drawStatus.textContent = "Recherche de ta position…";
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    button.disabled = false;
    setCenter({ label: "Ma position", lat: coords.latitude, lon: coords.longitude });
  }, () => {
    button.disabled = false;
    drawStatus.textContent = "Position indisponible. Saisis une adresse ou un quartier.";
  }, { timeout: 9000, maximumAge: 60000 });
});

$("radius").addEventListener("input", (event) => {
  radius = Number(event.target.value);
  const label = distanceLabel(radius);
  $("radius-value").textContent = label;
  event.target.setAttribute("aria-valuetext", label);
  drawStatus.textContent = "";
  $("result").hidden = true;
  updateMap();
});

function mapsLink(snack) {
  return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(snack.lat + "," + snack.lon);
}

function showResult({ snack, km }) {
  const result = $("result");
  result.innerHTML = '<div class="panel result-card"><div><span class="tag">Le snack tiré au sort</span><h2>' + escapeHTML(snack.name) +
    '</h2><p>' + escapeHTML([cuisineLabel(snack.cuisines[0]), snack.address, distanceLabel(km) + " à vol d’oiseau"].filter(Boolean).join(" · ")) +
    '</p></div><div class="result-actions"><a class="secondary" target="_blank" rel="noopener" href="' + mapsLink(snack) +
    '">Itinéraire</a><button type="button" class="secondary" id="draw-again">Retirer au sort</button><button type="button" class="primary" data-review="' +
    escapeHTML(snack.id) + '">Noter</button></div></div>';
  result.hidden = false;
  $("draw-again").addEventListener("click", () => $("draw-form").requestSubmit());
  result.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

$("draw-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("draw-form").querySelector('[type="submit"]');
  const input = locationInput.value.trim();
  const version = ++geocodeVersion;
  clearTimeout(suggestionTimer);
  options.hidden = true;
  if (!input) {
    drawStatus.textContent = "Indique ton point de départ.";
    locationInput.focus();
    return;
  }
  if (input !== center.label) {
    button.disabled = true;
    drawStatus.textContent = "Recherche de l’adresse…";
    try {
      const places = await searchAddresses(input);
      if (geocodeVersion !== version) return;
      if (!places.length) {
        drawStatus.textContent = "Adresse introuvable. Essaie un autre quartier ou une adresse complète.";
        return;
      }
      if (localPlaces(input).length > 1) {
        drawStatus.textContent = "Choisis une commune dans les suggestions.";
        showAddressOptions(places);
        return;
      }
      setCenter(places[0]);
    } catch {
      drawStatus.textContent = "La recherche d’adresse est indisponible. Essaie un quartier comme Bellecour ou Part-Dieu.";
      return;
    } finally { button.disabled = false; }
  }
  if (loading || dataError) {
    drawStatus.textContent = loading ? "L’annuaire se charge encore." : "Impossible de charger l’annuaire pour le moment.";
    return;
  }
  const nearby = inZone();
  if (!nearby.length) {
    const nearest = Math.min(...snacks.map((snack) => distance(center, snack)));
    drawStatus.textContent = nearest <= Number($("radius").max)
      ? "Aucun snack dans ce rayon. Le plus proche est à " + distanceLabel(nearest) + "."
      : "Aucun snack recensé dans ce rayon. Agrandis-le ou change de point de départ.";
    $("result").hidden = true;
    return;
  }
  drawStatus.textContent = "";
  const available = nearby.length > 1 ? nearby.filter(({ snack }) => snack.id !== previousPick) : nearby;
  const pick = available[Math.floor(Math.random() * available.length)];
  previousPick = pick.snack.id;
  showResult(pick);
});

function card(snack, showReview = false) {
  const saved = reviews[snack.id];
  const buttonLabel = saved ? "Modifier mon avis" : "Noter ce snack";
  return '<article class="panel card"><span class="tag">' + escapeHTML(cuisineLabel(snack.cuisines[0])) +
    '</span><h3>' + escapeHTML(snack.name) + '</h3>' +
    (snack.address ? '<p>' + escapeHTML(snack.address) + '</p>' : '') +
    (saved ? '<p class="rating">★ ' + saved.rating + ' / 5</p>' : '') +
    (showReview && saved?.note ? '<p class="comment">' + escapeHTML(saved.note) + '</p>' : '') +
    '<button type="button" class="secondary" data-review="' + escapeHTML(snack.id) + '">' + buttonLabel + '</button></article>';
}

function renderDirectory() {
  const type = $("type");
  const selected = type.value;
  const town = $("town");
  const selectedTown = town.value;
  const cuisines = [...new Set(snacks.flatMap((snack) => snack.cuisines))]
    .sort((a, b) => cuisineLabel(a).localeCompare(cuisineLabel(b), "fr"));
  type.replaceChildren(new Option("Toutes les cuisines", ""), ...cuisines.map((code) => new Option(cuisineLabel(code), code)));
  if (cuisines.includes(selected)) type.value = selected;
  const towns = [...new Set(snacks.map((snack) => snack.town).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  town.replaceChildren(new Option("Toutes les communes", ""), ...towns.map((name) => new Option(name, name)));
  if (towns.includes(selectedTown)) town.value = selectedTown;
  const query = normalize($("search").value);
  const hits = snacks.filter((snack) => (!type.value || snack.cuisines.includes(type.value)) &&
    (!town.value || snack.town === town.value) &&
    normalize([snack.name, snack.address, snack.town, ...snack.cuisines.map(cuisineLabel)].join(" ")).includes(query))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  $("directory-count").textContent = loading ? "Chargement de l’annuaire…" :
    dataError ? "L’annuaire est temporairement indisponible." : hits.length + (hits.length === 1 ? " snack recensé" : " snacks recensés");
  $("directory-items").innerHTML = hits.slice(0, listLimit).map((snack) => card(snack)).join("");
  $("more").hidden = hits.length <= listLimit;
}

function renderReviews() {
  const entries = Object.values(reviews).sort((a, b) => b.updated - a.updated);
  $("review-items").innerHTML = entries.length ? entries.map(({ snack }) => card(snack, true)).join("") :
    '<div class="panel empty"><p>Tu n’as encore donné aucun avis.</p><a class="secondary" href="#annuaire">Parcourir l’annuaire</a></div>';
}

function renderStars() {
  $("stars").innerHTML = Array.from({ length: 5 }, (_, index) => {
    const score = index + 1;
    return '<button type="button" data-score="' + score + '" aria-label="' + score +
      ' sur 5" aria-pressed="' + (score === rating) + '">' + (score <= rating ? "★" : "☆") + '</button>';
  }).join("");
}

function openReview(snack) {
  reviewSnack = snack;
  const saved = reviews[snack.id];
  rating = saved?.rating || 0;
  $("review-title").textContent = snack.name;
  $("note-text").value = saved?.note || "";
  $("review-status").textContent = "";
  $("delete-review").hidden = !saved;
  renderStars();
  $("review").showModal();
}

function saveReviews(next) {
  try { localStorage.setItem(reviewKey, JSON.stringify(next)); }
  catch {
    $("review-status").textContent = "Ce navigateur ne permet pas d’enregistrer ton avis.";
    return;
  }
  reviews = next;
  $("review").close();
  renderDirectory();
  renderReviews();
}

$("stars").addEventListener("click", (event) => {
  const score = event.target.dataset.score;
  if (!score) return;
  rating = Number(score);
  $("review-status").textContent = "";
  renderStars();
  $("stars").querySelector('[data-score="' + rating + '"]').focus();
});
$("review-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!rating) {
    $("review-status").textContent = "Choisis une note sur cinq.";
    return;
  }
  saveReviews({ ...reviews, [reviewSnack.id]: { snack: reviewSnack, rating, note: $("note-text").value.trim(), updated: Date.now() } });
});
$("delete-review").addEventListener("click", () => {
  const next = { ...reviews };
  delete next[reviewSnack.id];
  saveReviews(next);
});
$("close-review").addEventListener("click", () => $("review").close());

document.addEventListener("click", (event) => {
  const review = event.target.closest("[data-review]");
  if (!review) return;
  const snack = snacks.find(({ id }) => id === review.dataset.review) || reviews[review.dataset.review]?.snack;
  if (snack) openReview(snack);
});

for (const id of ["search", "town", "type"]) {
  $(id).addEventListener("input", () => { listLimit = 24; renderDirectory(); });
}
$("more").addEventListener("click", () => { listLimit += 24; renderDirectory(); });

function route() {
  const pages = ["tirage", "annuaire", "avis"];
  const view = pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : "tirage";
  for (const page of pages) $(page).hidden = page !== view;
  document.querySelectorAll("nav a").forEach((a) => {
    if (a.hash === "#" + view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (view === "tirage" && map) {
    requestAnimationFrame(() => { map.invalidateSize(); updateMap(); });
  }
  window.scrollTo(0, 0);
}

startMap();
updateMap();
renderDirectory();
renderReviews();
route();
window.addEventListener("hashchange", route);
loadSnacks();




