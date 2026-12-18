// Ingestion : parsing d'URL/texte partagé, normalisation du modèle commun,
// import CSV/JSON. Aucune collecte en masse : on part de ce que TU partages.

/**
 * Modèle commun d'une annonce
 * @typedef {Object} Listing
 * @property {string} id            'vinted:123' | 'leboncoin:456' | 'manual:<hash>'
 * @property {'vinted'|'leboncoin'|'autre'} source
 * @property {string} url
 * @property {string} title
 * @property {string} description
 * @property {number|null} price      prix affiché (€)
 * @property {number|null} shipping   frais de port si connus (€)
 * @property {string} location        « 75011 Paris »
 * @property {boolean} handDelivery   remise en main propre possible
 * @property {string} condition       état déclaré
 * @property {string} status          a_verifier | offre | passe | achete
 * @property {Object} checklist       { couronne: true, ... }
 * @property {boolean} blurryPhotos
 * @property {string} notes
 * @property {{date:string, price:number}[]} priceHistory
 * @property {string} createdAt
 * @property {string} updatedAt
 */

const URL_RE = /https?:\/\/[^\s<>"']+/i;

export function detectSource(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (/^vinted\.[a-z.]+$/.test(h)) return 'vinted';
    if (/^leboncoin\.fr$/.test(h)) return 'leboncoin';
  } catch { /* URL invalide */ }
  return 'autre';
}

/** URL canonique + identifiant stable pour le dédoublonnage. */
export function canonical(url) {
  let u;
  try { u = new URL(url); } catch { return { url: '', id: null }; }
  const source = detectSource(url);
  const clean = `${u.origin}${u.pathname}`.replace(/\/$/, '');
  if (source === 'vinted') {
    const m = u.pathname.match(/\/items\/(\d+)/);
    if (m) return { url: clean, id: `vinted:${m[1]}` };
  }
  if (source === 'leboncoin') {
    const m = u.pathname.match(/\/(?:ad\/[^/]+|vi|[a-z_]+)\/(\d{6,})/) || u.pathname.match(/(\d{8,})/);
    if (m) return { url: clean, id: `leboncoin:${m[1]}` };
  }
  return { url: clean, id: `url:${hash(clean)}` };
}

/** Titre deviné depuis le slug Vinted : /items/123-seiko-5-automatique → « seiko 5 automatique ». */
function titleFromSlug(url) {
  const m = url.match(/\/items\/\d+-([^/?#]+)/);
  return m ? decodeURIComponent(m[1]).replace(/-/g, ' ').trim() : '';
}

export function parsePrice(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = String(v).replace(/\s/g, '').match(/(\d+(?:[.,]\d{1,2})?)/);
  return m ? Number(m[1].replace(',', '.')) : null;
}

/**
 * Analyse un texte collé/partagé (« Regarde cet article … 45,00 € https://… »).
 * Renvoie un brouillon d'annonce à compléter.
 */
export function parseShared({ text = '', url = '', title = '' } = {}) {
  const all = `${title} ${text} ${url}`.trim();
  const found = url && URL_RE.test(url) ? url.match(URL_RE)[0] : (all.match(URL_RE) || [''])[0];
  const link = found.replace(/[).,;]+$/, '');
  const { url: cleanUrl, id } = canonical(link);
  const source = link ? detectSource(link) : 'autre';

  let rest = `${title} ${text}`.replace(URL_RE, ' ')
    .replace(/(regarde|découvre|jette un (œil|oeil)|check out)[^:]*:?/gi, ' ')
    .replace(/sur (vinted|leboncoin)\s*:?/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  const priceMatch = rest.match(/(\d+(?:[.,]\d{1,2})?)\s?(€|eur)/i);
  const price = priceMatch ? parsePrice(priceMatch[1]) : null;
  if (priceMatch) rest = rest.replace(priceMatch[0], ' ').replace(/\s+/g, ' ').trim();
  rest = rest.replace(/^[\s\-–:|]+|[\s\-–:|]+$/g, '');

  return {
    id,
    source,
    url: cleanUrl || link,
    title: rest || titleFromSlug(link),
    price,
  };
}

export function newListing(partial = {}) {
  const now = new Date().toISOString();
  const url = partial.url || '';
  const { url: cleanUrl, id } = url ? canonical(url) : { url: '', id: null };
  const price = parsePrice(partial.price);
  const source = partial.source || (url ? detectSource(url) : 'autre');
  const l = {
    id: partial.id || id || `manual:${hash(`${partial.title}|${partial.price}|${now}`)}`,
    source,
    url: cleanUrl || url,
    title: (partial.title || '').trim(),
    description: (partial.description || '').trim(),
    price,
    shipping: parsePrice(partial.shipping),
    location: (partial.location || '').trim(),
    handDelivery: toBool(partial.handDelivery ?? partial.hand_delivery ?? (source === 'leboncoin')),
    condition: partial.condition || '',
    status: partial.status || 'a_verifier',
    checklist: partial.checklist || {},
    blurryPhotos: toBool(partial.blurryPhotos),
    notes: partial.notes || '',
    priceHistory: partial.priceHistory || (price !== null ? [{ date: now, price }] : []),
    createdAt: partial.createdAt || now,
    updatedAt: now,
  };
  return l;
}

/** Fusion lors d'un ré-import : garde statut/checklist/notes, historise le prix. */
export function mergeListing(existing, incoming) {
  const merged = { ...existing };
  for (const k of ['title', 'description', 'location', 'condition', 'url']) {
    if (incoming[k]) merged[k] = incoming[k];
  }
  if (incoming.shipping !== null && incoming.shipping !== undefined) merged.shipping = incoming.shipping;
  if (incoming.price !== null && incoming.price !== undefined && incoming.price !== existing.price) {
    merged.priceHistory = [...(existing.priceHistory || []), { date: new Date().toISOString(), price: incoming.price }];
    merged.price = incoming.price;
  }
  merged.updatedAt = new Date().toISOString();
  return merged;
}

const toBool = (v) => v === true || /^(1|true|oui|yes|x)$/i.test(String(v ?? '').trim());

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

/* ---------- Import fichiers ---------- */

/** CSV simple (séparateur , ou ; auto-détecté, guillemets gérés). */
export function parseCSV(text) {
  const firstLine = text.split(/\r?\n/)[0] || '';
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...data] = rows.filter((r) => r.some((x) => x.trim()));
  if (!header) return [];
  const keys = header.map((h) => h.trim().toLowerCase());
  return data.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

/** Import CSV ou JSON (tableau d'annonces, ou sauvegarde complète { listings }). */
export function importFile(name, text) {
  let rows;
  if (/\.json$/i.test(name) || /^\s*[[{]/.test(text)) {
    const data = JSON.parse(text);
    rows = Array.isArray(data) ? data : data.listings || [];
  } else {
    rows = parseCSV(text);
  }
  return rows
    .map((r) => newListing({
      ...r,
      handDelivery: r.handDelivery ?? r.hand_delivery ?? r.main_propre,
      shipping: r.shipping ?? r.frais_port ?? r.port,
      price: r.price ?? r.prix,
      title: r.title ?? r.titre,
      location: r.location ?? r.localisation ?? r.ville,
      condition: r.condition ?? r.etat,
    }))
    .filter((l) => l.title || l.url);
}
