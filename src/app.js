// UI : routeur par hash, 4 écrans (liste, ajout, fiche, paramètres). Vanilla JS.
import { score } from './scoring.js';
import { parseShared, newListing, mergeListing, importFile, parsePrice } from './ingest.js';
import { listings, loadConfig, saveConfig, resetConfig, importConfig, requestPersistence } from './store.js';
import { STATUSES, CONDITIONS, CHECKLIST, MESSAGE_TEMPLATE } from './defaults.js';

const $app = document.getElementById('app');
let config = loadConfig();
let items = [];
const FILTER_KEY = 'veille-montres.filters';
let filters = { source: 'all', prio: ['P1', 'P2'], status: 'actifs', brand: '', maxPrice: '', condition: '', q: '',
  ...JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') };
let draft = null; // annonce en cours d'ajout

/* ---------- Utilitaires ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = (v) => (v === null || v === undefined || v === '' ? '—' : `${Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`);
const SRC = { vinted: 'Vinted', leboncoin: 'Leboncoin', autre: 'Autre' };
const PRIO = { P1: 'P1 · Urgent', P2: 'P2 · Intéressant', P3: 'P3 · Secondaire' };
const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label || id;

function toast(msg, ms = 2500) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

const scored = (l) => ({ ...l, s: score(l, config) });

async function refresh() {
  items = (await listings.all()).map(scored);
  // Badge d'icône (Android/desktop ; iOS ≥ 16.4 si notifications autorisées)
  const urgent = items.filter((i) => i.s.priority === 'P1' && i.status === 'a_verifier').length;
  try { urgent ? navigator.setAppBadge?.(urgent) : navigator.clearAppBadge?.(); } catch { /* non supporté */ }
}

function setTab(name) {
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name));
}

/* ---------- Liste ---------- */
function applyFilters(list) {
  const q = filters.q.trim().toLowerCase();
  const max = parsePrice(filters.maxPrice);
  return list
    .filter((i) => filters.source === 'all' || i.source === filters.source)
    .filter((i) => filters.prio.includes(i.s.priority))
    .filter((i) => {
      if (filters.status === 'tous') return true;
      if (filters.status === 'actifs') return i.status === 'a_verifier' || i.status === 'offre';
      return i.status === filters.status;
    })
    .filter((i) => !filters.brand || i.s.brand === filters.brand)
    .filter((i) => !filters.condition || i.condition === filters.condition)
    .filter((i) => max === null || (i.s.total ?? 0) <= max)
    .filter((i) => !q || `${i.title} ${i.description} ${i.notes}`.toLowerCase().includes(q))
    .sort((a, b) => b.s.score - a.s.score || (a.s.total ?? 1e9) - (b.s.total ?? 1e9));
}

function cardHTML(i) {
  const p = i.s.priority.toLowerCase();
  const ship = i.shipping ? ` <small>+${eur(i.shipping)}</small>` : '';
  const margin = i.s.margin !== null ? `<span class="${i.s.margin >= 0 ? 'pos' : 'neg'}">marge ${i.s.margin >= 0 ? '+' : ''}${i.s.margin} €</span>` : '';
  return `<a class="card ${p}" href="#/item/${encodeURIComponent(i.id)}">
    <div class="score ${p}">${i.s.score}</div>
    <div class="card-body">
      <div class="card-title">${esc(i.title || '(sans titre)')}</div>
      <div class="card-meta"><span class="src ${i.source}">${SRC[i.source]}</span><b>${eur(i.price)}</b>${ship} ${margin}</div>
      <div class="badges">
        <span class="badge ${p}">${PRIO[i.s.priority]}</span>
        ${i.s.strongAlert ? '<span class="badge alert">🔥 Alerte prix</span>' : ''}
        ${i.status !== 'a_verifier' ? `<span class="badge st">${statusLabel(i.status)}</span>` : ''}
        ${i.handDelivery && i.location ? `<span class="badge st">📍 ${esc(i.location)}</span>` : ''}
      </div>
    </div></a>`;
}

function viewList() {
  setTab('list');
  const shown = applyFilters(items);
  const brands = [...new Set(items.map((i) => i.s.brand).filter(Boolean))].sort();
  const counts = { P1: 0, P2: 0, P3: 0 };
  items.filter((i) => i.status === 'a_verifier').forEach((i) => counts[i.s.priority]++);
  const seg = (key, val, label) => `<button class="seg ${filters[key] === val ? 'on' : ''}" data-f="${key}" data-v="${val}">${label}</button>`;
  const advancedOn = filters.brand || filters.maxPrice || filters.condition || filters.status !== 'actifs';

  $app.innerHTML = `
    <header class="top"><h1>Veille Montres</h1>
      <span class="pill p1">${counts.P1} urgent${counts.P1 > 1 ? 's' : ''}</span></header>
    <input class="search" type="search" placeholder="Rechercher (titre, notes…)" value="${esc(filters.q)}" id="q">
    <div class="segs">${seg('source', 'all', 'Tous')}${seg('source', 'vinted', 'Vinted')}${seg('source', 'leboncoin', 'Leboncoin')}</div>
    <div class="segs">${['P1', 'P2', 'P3'].map((p) => `<button class="chip ${p.toLowerCase()} ${filters.prio.includes(p) ? 'on' : ''}" data-prio="${p}">${p} <small>${counts[p]}</small></button>`).join('')}</div>
    <details class="filters" ${advancedOn ? 'open' : ''}><summary>Plus de filtres</summary>
      <div class="grid2">
        <label>Statut<select data-sel="status">
          ${[['actifs', 'Actifs'], ['tous', 'Tous'], ...STATUSES.map((s) => [s.id, s.label])].map(([v, l]) => `<option value="${v}" ${filters.status === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select></label>
        <label>Marque<select data-sel="brand"><option value="">Toutes</option>
          ${brands.map((b) => `<option ${filters.brand === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
        <label>Budget max (€)<input inputmode="decimal" data-sel="maxPrice" value="${esc(filters.maxPrice)}" placeholder="${config.budget.max}"></label>
        <label>État<select data-sel="condition"><option value="">Tous</option>
          ${CONDITIONS.map((c) => `<option ${filters.condition === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      </div></details>
    <div class="list">${shown.length ? shown.map(cardHTML).join('') : `<p class="empty">${items.length ? 'Aucune annonce pour ces filtres.' : 'Aucune annonce. Touche <b>＋</b> pour coller un lien Vinted ou Leboncoin.'}</p>`}</div>`;

  const save = () => { localStorage.setItem(FILTER_KEY, JSON.stringify(filters)); viewList(); };
  $app.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { filters[b.dataset.f] = b.dataset.v; save(); });
  $app.querySelectorAll('[data-prio]').forEach((b) => b.onclick = () => {
    const p = b.dataset.prio;
    filters.prio = filters.prio.includes(p) ? filters.prio.filter((x) => x !== p) : [...filters.prio, p];
    save();
  });
  $app.querySelectorAll('[data-sel]').forEach((el) => el.onchange = () => { filters[el.dataset.sel] = el.value; save(); });
  const q = $app.querySelector('#q');
  q.oninput = () => {
    filters.q = q.value;
    localStorage.setItem(FILTER_KEY, JSON.stringify(filters));
    $app.querySelector('.list').innerHTML = applyFilters(items).map(cardHTML).join('') || '<p class="empty">Aucun résultat.</p>';
  };
}

/* ---------- Ajout rapide ---------- */
function draftFormHTML(d) {
  return `
    <div class="preview" id="preview"></div>
    <label>Titre<input name="title" value="${esc(d.title)}" placeholder="Seiko 5 automatique 7S26…"></label>
    <div class="grid2">
      <label>Prix (€)<input name="price" inputmode="decimal" value="${esc(d.price ?? '')}"></label>
      <label>Port (€)<input name="shipping" inputmode="decimal" value="${esc(d.shipping ?? '')}" placeholder="si connu"></label>
      <label>Source<select name="source">${Object.entries(SRC).map(([v, l]) => `<option value="${v}" ${d.source === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>État<select name="condition"><option value=""></option>${CONDITIONS.map((c) => `<option ${d.condition === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    </div>
    <label>Localisation<input name="location" value="${esc(d.location)}" placeholder="75011 Paris"></label>
    <label class="check"><input type="checkbox" name="handDelivery" ${d.handDelivery ? 'checked' : ''}> Remise en main propre possible</label>
    <label>Description (coller si dispo — améliore le score)<textarea name="description" rows="3">${esc(d.description)}</textarea></label>`;
}

function readForm(form, base) {
  const fd = new FormData(form);
  const out = { ...base };
  for (const k of ['title', 'source', 'condition', 'location', 'description', 'notes']) if (fd.has(k)) out[k] = fd.get(k);
  for (const k of ['price', 'shipping']) if (fd.has(k)) out[k] = parsePrice(fd.get(k));
  if (form.elements.handDelivery) out.handDelivery = form.elements.handDelivery.checked;
  return out;
}

function previewHTML(l) {
  const s = score(l, config);
  return `<div class="score big ${s.priority.toLowerCase()}">${s.score}</div>
    <div><b>${PRIO[s.priority]}</b>${s.strongAlert ? ' · 🔥 Alerte prix' : ''}<br>
    <small>${s.margin !== null ? `Marge estimée ${s.margin >= 0 ? '+' : ''}${s.margin} €` : 'Marge non estimée'}</small></div>`;
}

async function tryAutoFetch(url) {
  if (!config.autoFetch) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(`./api/fetch-listing?url=${encodeURIComponent(url)}`, { signal: ctrl.signal });
    if (r.status === 404) return { ok: false, message: 'Récupération auto indisponible sur cet hébergement (saisie manuelle).' };
    const j = await r.json().catch(() => ({ ok: false, message: 'Réponse illisible.' }));
    return j;
  } catch {
    return { ok: false, message: 'Pas de réponse (hors-ligne ou délai dépassé). Saisie manuelle.' };
  } finally { clearTimeout(timer); }
}

function viewAdd(prefill) {
  setTab('add');
  $app.innerHTML = `
    <header class="top"><h1>Ajouter</h1></header>
    <form id="paste" class="stack">
      <textarea id="raw" rows="3" placeholder="Colle ici le lien (ou le texte partagé) Vinted / Leboncoin">${esc(prefill || '')}</textarea>
      <div class="row">
        <button type="button" id="clip" class="btn">📋 Coller</button>
        <button class="btn primary" type="submit">Analyser</button>
      </div>
    </form>
    <p class="status" id="fetchStatus"></p>
    <form id="draft" class="stack" hidden></form>
    <details class="filters"><summary>Importer un fichier CSV / JSON</summary>
      <p class="hint">Colonnes : <code>source,url,title,price,shipping,location,hand_delivery,condition,description</code> (séparateur , ou ;). Exemple dans <code>samples/</code>.</p>
      <input type="file" id="file" accept=".csv,.json,text/csv,application/json">
    </details>`;

  const raw = $app.querySelector('#raw');
  const status = $app.querySelector('#fetchStatus');
  const form = $app.querySelector('#draft');

  $app.querySelector('#clip').onclick = async () => {
    try {
      raw.value = await navigator.clipboard.readText();
      $app.querySelector('#paste').requestSubmit();
    } catch { toast('Accès presse-papiers refusé : appui long dans le champ → Coller'); raw.focus(); }
  };

  $app.querySelector('#paste').onsubmit = async (e) => {
    e.preventDefault();
    const parsed = parseShared({ text: raw.value });
    if (!parsed.url && !parsed.title) { toast('Rien à analyser'); return; }
    const existing = parsed.id && items.find((i) => i.id === parsed.id);
    draft = newListing({ ...(existing || {}), ...parsed, price: parsed.price ?? existing?.price });
    if (existing) status.innerHTML = `ℹ️ Déjà enregistrée — <a href="#/item/${encodeURIComponent(existing.id)}">ouvrir la fiche</a>. Enregistrer mettra à jour le prix.`;
    renderDraft();
    if (parsed.url && parsed.source !== 'autre') {
      status.textContent = 'Lecture des infos publiques de l’annonce…';
      const res = await tryAutoFetch(parsed.url);
      if (res?.ok) {
        for (const k of ['title', 'description', 'price', 'location']) if (res[k] && !draft[k]) draft[k] = k === 'price' ? parsePrice(res[k]) : res[k];
        status.textContent = '✓ Infos récupérées — vérifie le prix et le port.';
        renderDraft();
      } else if (res) {
        status.textContent = `✎ ${res.message || 'Récupération impossible'} Complète titre et prix (10 s).`;
      } else status.textContent = '';
    }
  };

  function renderDraft() {
    form.hidden = false;
    form.innerHTML = `${draftFormHTML(draft)}
      <a class="link" href="${esc(draft.url)}" target="_blank" rel="noopener">${esc(draft.url)}</a>
      <button class="btn primary big" type="submit">Enregistrer</button>`;
    const upd = () => { draft = readForm(form, draft); form.querySelector('#preview').innerHTML = previewHTML(draft); };
    form.oninput = upd;
    upd();
    form.querySelector('[name=price]').value || form.querySelector('[name=price]').focus();
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    draft = readForm(form, draft);
    const existing = await listings.get(draft.id);
    await listings.put(existing ? mergeListing(existing, draft) : draft);
    await refresh();
    toast(existing ? 'Annonce mise à jour' : 'Annonce ajoutée');
    location.hash = `#/item/${encodeURIComponent(draft.id)}`;
  };

  $app.querySelector('#file').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const incoming = importFile(f.name, await f.text());
      let added = 0, updated = 0;
      const byId = new Map(items.map((i) => [i.id, i]));
      const toSave = incoming.map((l) => {
        const ex = byId.get(l.id);
        if (ex) { updated++; const { s, ...plain } = ex; return mergeListing(plain, l); }
        added++; return l;
      });
      await listings.putMany(toSave);
      await refresh();
      toast(`${added} ajoutée(s), ${updated} mise(s) à jour`);
      location.hash = '#/';
    } catch (err) { toast(`Import impossible : ${err.message}`, 4000); }
  };

  if (prefill) $app.querySelector('#paste').requestSubmit();
  else raw.focus();
}

/* ---------- Fiche annonce ---------- */
async function viewItem(id) {
  setTab('list');
  const l = await listings.get(id);
  if (!l) { $app.innerHTML = '<p class="empty">Annonce introuvable. <a href="#/">Retour</a></p>'; return; }
  const s = score(l, config);
  const p = s.priority.toLowerCase();
  const done = CHECKLIST.filter((c) => l.checklist?.[c.id]).length;

  $app.innerHTML = `
    <header class="top"><a href="#/" class="back">‹ Liste</a><span class="src ${l.source}">${SRC[l.source]}</span></header>
    <h2 class="item-title">${esc(l.title || '(sans titre)')}</h2>
    <div class="hero">
      <div class="score big ${p}">${s.score}</div>
      <div><span class="badge ${p}">${PRIO[s.priority]}</span>${s.strongAlert ? ' <span class="badge alert">🔥 Alerte prix</span>' : ''}<br>
        <b class="price">${eur(l.price)}</b>${l.shipping ? ` + ${eur(l.shipping)} port` : ''}
        ${s.quote ? `<br><small>Cote « ${esc(s.quote.key)} » ≈ ${eur(s.quote.value)} · marge <b class="${s.margin >= 0 ? 'pos' : 'neg'}">${s.margin >= 0 ? '+' : ''}${s.margin} €</b></small>` : ''}
      </div>
    </div>
    ${l.url ? `<a class="btn primary big" href="${esc(l.url)}" target="_blank" rel="noopener">Ouvrir l’annonce ↗</a>` : ''}

    <div class="segs status">${STATUSES.map((st) => `<button class="seg ${l.status === st.id ? 'on' : ''}" data-status="${st.id}">${st.label}</button>`).join('')}</div>

    <section class="card-sec"><h3>Pourquoi ce score</h3>
      <ul class="breakdown">${s.breakdown.map((b) => `<li><span>${esc(b.label)}</span><b class="${b.pts >= 0 ? 'pos' : 'neg'}">${b.pts > 0 ? '+' : ''}${b.pts}</b></li>`).join('')}</ul>
      ${s.flags.length ? `<ul class="flags">${s.flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
    </section>

    <section class="card-sec"><h3>Checklist avant achat <small>${done}/${CHECKLIST.length}</small></h3>
      ${CHECKLIST.map((c) => `<label class="check"><input type="checkbox" data-check="${c.id}" ${l.checklist?.[c.id] ? 'checked' : ''}> ${esc(c.label)}</label>`).join('')}
      <label class="check warn"><input type="checkbox" id="blurry" ${l.blurryPhotos ? 'checked' : ''}> Photos floues / insuffisantes (malus)</label>
      <button class="btn" id="copyMsg">✉️ Copier la demande de photos au vendeur</button>
    </section>

    <section class="card-sec"><h3>Notes</h3>
      <textarea id="notes" rows="3" placeholder="Offre faite à 35 €, vendeur réactif…">${esc(l.notes)}</textarea></section>

    <details class="card-sec"><summary><h3>Modifier les infos</h3></summary>
      <form id="edit" class="stack">${draftFormHTML(l).replace('<div class="preview" id="preview"></div>', '')}
        <button class="btn primary" type="submit">Enregistrer les modifications</button></form>
    </details>

    ${(l.priceHistory || []).length > 1 ? `<section class="card-sec"><h3>Historique des prix</h3><ul class="breakdown">${l.priceHistory.map((h) => `<li><span>${new Date(h.date).toLocaleDateString('fr-FR')}</span><b>${eur(h.price)}</b></li>`).join('')}</ul></section>` : ''}
    <p class="meta-foot">Ajoutée le ${new Date(l.createdAt).toLocaleDateString('fr-FR')}</p>
    <button class="btn danger" id="del">Supprimer l’annonce</button>`;

  const save = async (patch, rerender = true) => {
    await listings.put({ ...l, ...patch });
    Object.assign(l, patch);
    await refresh();
    if (rerender) viewItem(id);
  };
  $app.querySelectorAll('[data-status]').forEach((b) => b.onclick = () => save({ status: b.dataset.status }));
  $app.querySelectorAll('[data-check]').forEach((c) => c.onchange = () => save({ checklist: { ...l.checklist, [c.dataset.check]: c.checked } }));
  $app.querySelector('#blurry').onchange = (e) => save({ blurryPhotos: e.target.checked });
  let t;
  $app.querySelector('#notes').oninput = (e) => { clearTimeout(t); t = setTimeout(() => save({ notes: e.target.value }, false), 500); };
  $app.querySelector('#copyMsg').onclick = async () => {
    try { await navigator.clipboard.writeText(MESSAGE_TEMPLATE); toast('Message copié'); } catch { toast(MESSAGE_TEMPLATE, 6000); }
  };
  $app.querySelector('#edit').onsubmit = (e) => {
    e.preventDefault();
    const next = readForm(e.target, l);
    const patch = { ...next };
    if (next.price !== l.price && next.price !== null) patch.priceHistory = [...(l.priceHistory || []), { date: new Date().toISOString(), price: next.price }];
    save(patch).then(() => toast('Enregistré'));
  };
  $app.querySelector('#del').onclick = async () => {
    if (!confirm('Supprimer cette annonce ?')) return;
    await listings.remove(id);
    await refresh();
    location.hash = '#/';
  };
}

/* ---------- Paramètres ---------- */
const dictToText = (d) => Object.entries(d || {}).map(([k, v]) => `${k} : ${v}`).join('\n');
const listToText = (a) => (a || []).join('\n');
function textToDict(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^(.+?)\s*[:=]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
    if (m) out[m[1].trim().toLowerCase()] = Number(m[2].replace(',', '.'));
  }
  return out;
}
const textToList = (text) => text.split('\n').map((s) => s.trim()).filter(Boolean);
const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const set = (obj, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], obj)[last] = v; };

const WEIGHT_LABELS = {
  base: 'Score de base', priceStrongAlert: 'Bonus prix ≤ alerte forte', priceInBudgetMax: 'Bonus prix (début de budget)',
  priceInBudgetMin: 'Bonus prix (au budget max)', overBudget: 'Malus hors budget', marginMax: 'Bonus/malus marge max',
  quartz: 'Malus quartz', counterfeit: 'Malus contrefaçon probable', priceAboveQuote: 'Malus prix > cote',
  blurryPhotos: 'Malus photos floues', inZone: 'Bonus zone prioritaire', outOfZone: 'Malus hors zone (main propre)',
};

function viewSettings() {
  setTab('settings');
  const num = (path, label, hint = '') => `<label>${label}<input inputmode="decimal" data-num="${path}" value="${esc(get(config, path))}">${hint ? `<small>${hint}</small>` : ''}</label>`;
  const dict = (key, label, hint) => `<label>${label}<small>${hint}</small><textarea rows="6" data-dict="${key}">${esc(dictToText(get(config, key)))}</textarea></label>`;
  const list = (key, label, hint) => `<label>${label}<small>${hint}</small><textarea rows="3" data-list="${key}">${esc(listToText(get(config, key)))}</textarea></label>`;

  $app.innerHTML = `
    <header class="top"><h1>Paramètres</h1></header>
    <form id="cfg" class="stack">
      <details class="card-sec" open><summary><h3>Budget & priorités</h3></summary>
        <div class="grid2">${num('budget.min', 'Budget min (€)')}${num('budget.max', 'Budget max (€)')}
        ${num('budget.strongAlert', 'Alerte forte sous (€)')}${num('thresholds.p1', 'Seuil P1 (score ≥)')}${num('thresholds.p2', 'Seuil P2 (score ≥)')}
        <label>Recherche<select data-str="mode"><option value="mecanique" ${config.mode === 'mecanique' ? 'selected' : ''}>Mécanique (quartz pénalisé)</option><option value="tout" ${config.mode === 'tout' ? 'selected' : ''}>Tout type</option></select></label></div>
      </details>
      <details class="card-sec"><summary><h3>Marques & calibres (bonus)</h3></summary>
        ${dict('brands', 'Marques prioritaires', 'une par ligne : « marque : points » (meilleur bonus retenu)')}
        ${dict('techKeywords', 'Mots-clés techniques / calibres', '« mot|synonyme : points » — cumulés')}
      </details>
      <details class="card-sec"><summary><h3>Lots & restauration</h3></summary>
        ${dict('restoreKeywords', 'Mots-clés opportunité', '« mot : points »')}
        ${list('restoreCostTriggers', 'Mots qui ajoutent un coût de restauration', 'un par ligne')}
      </details>
      <details class="card-sec"><summary><h3>Exclusions & vigilance (malus)</h3></summary>
        ${dict('negativeKeywords', 'Mots-clés négatifs', '« mot : -points » — ignorés après « pas/non/sans »')}
        ${list('quartzExceptions', 'Modèles quartz tolérés', 'un par ligne')}
        ${dict('counterfeitFloors', 'Prix plancher anti-contrefaçon', '« marque : prix € » — en dessous = malus')}
      </details>
      <details class="card-sec"><summary><h3>Cotes de référence & marge</h3></summary>
        ${dict('quotes', 'Cotes (valeur de revente €)', '« mots : valeur » — tous les mots requis, la plus précise gagne')}
        <div class="grid2">${num('margin.resaleFeesPct', 'Frais revente (%)')}${num('margin.restoreCost', 'Coût resto (€)')}${num('margin.targetMargin', 'Marge cible (€)', 'donne le bonus max')}</div>
      </details>
      <details class="card-sec"><summary><h3>Zones Leboncoin (main propre)</h3></summary>
        <div class="grid2"><label>Domicile (dépt ou CP)<input data-str="geo.home" value="${esc(config.geo.home)}"></label>${num('geo.radiusKm', 'Rayon (km)', 'approx. par département')}</div>
        ${list('geo.zones', 'Zones prioritaires', 'départements (75) ou villes, un par ligne')}
      </details>
      <details class="card-sec"><summary><h3>Pondérations</h3></summary>
        <div class="grid2">${Object.keys(config.weights).map((k) => num(`weights.${k}`, WEIGHT_LABELS[k] || k)).join('')}
        ${num('caps.brand', 'Plafond marque')}${num('caps.tech', 'Plafond technique')}${num('caps.restore', 'Plafond lots/resto')}</div>
      </details>
      <details class="card-sec"><summary><h3>Récupération auto</h3></summary>
        <label class="check"><input type="checkbox" data-bool="autoFetch" ${config.autoFetch ? 'checked' : ''}> Tenter 1 lecture des infos publiques à l’ajout (sinon saisie manuelle)</label>
      </details>
      <button class="btn primary big sticky" type="submit">Enregistrer les paramètres</button>
    </form>

    <section class="card-sec"><h3>Configuration</h3>
      <div class="row"><button class="btn" id="expCfg">⬇︎ Exporter</button><label class="btn">⬆︎ Importer<input type="file" id="impCfg" accept=".json" hidden></label><button class="btn" id="resetCfg">↺ Défauts</button></div>
    </section>
    <section class="card-sec"><h3>Données (${items.length} annonces)</h3>
      <p class="hint">Les données restent sur ce téléphone. Exporte une sauvegarde de temps en temps.</p>
      <div class="row"><button class="btn" id="expAll">⬇︎ Sauvegarde complète</button><button class="btn" id="expCsv">⬇︎ CSV</button><button class="btn danger" id="wipe">Tout effacer</button></div>
    </section>
    <p class="meta-foot">Veille Montres · v1.0</p>`;

  $app.querySelector('#cfg').onsubmit = (e) => {
    e.preventDefault();
    const next = structuredClone(config);
    $app.querySelectorAll('[data-num]').forEach((el) => {
      const v = Number(el.value.trim().replace(',', '.'));
      if (el.value.trim() !== '' && Number.isFinite(v)) set(next, el.dataset.num, v);
    });
    $app.querySelectorAll('[data-str]').forEach((el) => set(next, el.dataset.str, el.value.trim()));
    $app.querySelectorAll('[data-dict]').forEach((el) => set(next, el.dataset.dict, textToDict(el.value)));
    $app.querySelectorAll('[data-list]').forEach((el) => set(next, el.dataset.list, textToList(el.value)));
    $app.querySelectorAll('[data-bool]').forEach((el) => set(next, el.dataset.bool, el.checked));
    config = next;
    saveConfig(config);
    refresh().then(() => toast('Paramètres enregistrés — scores recalculés'));
  };
  $app.querySelector('#expCfg').onclick = () => download('veille-montres-config.json', JSON.stringify(config, null, 2));
  $app.querySelector('#impCfg').onchange = async (e) => {
    try { config = importConfig(await e.target.files[0].text()); await refresh(); viewSettings(); toast('Configuration importée'); } catch (err) { toast(`Fichier invalide : ${err.message}`); }
  };
  $app.querySelector('#resetCfg').onclick = async () => { if (confirm('Revenir aux paramètres par défaut ?')) { config = resetConfig(); await refresh(); viewSettings(); } };
  $app.querySelector('#expAll').onclick = async () => download(`veille-montres-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify({ exportedAt: new Date().toISOString(), config, listings: await listings.all() }, null, 2));
  $app.querySelector('#expCsv').onclick = () => {
    const cols = ['source', 'url', 'title', 'price', 'shipping', 'location', 'hand_delivery', 'condition', 'status', 'score', 'priority', 'margin'];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = items.map((i) => [i.source, i.url, i.title, i.price, i.shipping, i.location, i.handDelivery ? 1 : 0, i.condition, i.status, i.s.score, i.s.priority, i.s.margin].map(q).join(','));
    download('veille-montres.csv', [cols.join(','), ...rows].join('\n'), 'text/csv');
  };
  $app.querySelector('#wipe').onclick = async () => { if (confirm('Effacer TOUTES les annonces ? (exporte avant !)')) { await listings.clear(); await refresh(); viewSettings(); } };
}

function download(name, content, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- Routeur & démarrage ---------- */
function route() {
  const h = location.hash.slice(1) || '/';
  window.scrollTo(0, 0);
  if (h.startsWith('/item/')) return viewItem(decodeURIComponent(h.slice(6)));
  if (h.startsWith('/add')) return viewAdd(sessionStorage.getItem('shared') || '');
  if (h.startsWith('/settings')) return viewSettings();
  return viewList();
}

async function boot() {
  // Partage Android (Web Share Target) ou lien « ?url=… » (raccourci, favori)
  const p = new URLSearchParams(location.search);
  const shared = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join(' ');
  if (shared) {
    sessionStorage.setItem('shared', shared);
    history.replaceState(null, '', location.pathname + '#/add');
  }
  await refresh();
  window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/add')) sessionStorage.removeItem('shared'); route(); });
  route();
  sessionStorage.removeItem('shared');
  requestPersistence();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

boot();
