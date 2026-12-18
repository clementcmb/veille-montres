// Moteur de scoring horloger — fonction PURE (aucun accès DOM/stockage),
// entièrement pilotée par la config. Testée dans tests/scoring.test.js.
//
// score(listing, config) → {
//   score: 0-100, priority: 'P1'|'P2'|'P3', strongAlert: bool,
//   brand, quote, total, margin, breakdown: [{label, pts}], flags: [string]
// }
import { deptOf, distanceKm } from './geo.js';

/** Minuscules, sans accents, ponctuation → espaces. */
export function normalize(text) {
  return ' ' + String(text || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() + ' ';
}

const esc = (s) => s.replace(/[.*+?^${}()[\]\\]/g, '\\$&');

/** Cherche l'un des synonymes « a|b|c » en mot entier. Renvoie le synonyme trouvé ou null. */
export function findKeyword(normText, keyword, { skipNegated = false } = {}) {
  for (const raw of keyword.split('|')) {
    const kw = normalize(raw).trim();
    if (!kw) continue;
    const re = new RegExp(`(^|[^a-z0-9])${esc(kw)}(?=[^a-z0-9]|$)`, 'g');
    let m;
    while ((m = re.exec(normText))) {
      if (skipNegated) {
        // « pas quartz », « non quartz », « sans pile » … → ignoré
        const before = normText.slice(Math.max(0, m.index - 14), m.index + m[1].length);
        if (/\b(pas|non|not|sans|aucun|aucune)( de| du| d| une?)? $/.test(before)) continue;
      }
      return raw.trim();
    }
  }
  return null;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = (v) => Math.round(v * 10) / 10;

/** Cote la plus spécifique : tous les mots présents, puis plus de mots, puis valeur la plus haute. */
export function findQuote(normText, quotes) {
  let best = null;
  for (const [key, value] of Object.entries(quotes || {})) {
    const words = normalize(key).trim().split(' ').filter(Boolean);
    if (!words.length || !words.every((w) => findKeyword(normText, w))) continue;
    if (!best || words.length > best.words || (words.length === best.words && value > best.value)) {
      best = { key, value: Number(value), words: words.length };
    }
  }
  return best && { key: best.key, value: best.value };
}

export function priorityOf(score, thresholds) {
  if (score >= thresholds.p1) return 'P1';
  if (score >= thresholds.p2) return 'P2';
  return 'P3';
}

export function score(listing, config) {
  const w = config.weights;
  const text = normalize(`${listing.title || ''} ${listing.description || ''}`);
  const breakdown = [];
  const flags = [];
  const add = (label, pts) => { if (pts) breakdown.push({ label, pts: round(pts) }); };

  add('Base', w.base);

  // 1) Prix total (prix + port connu) vs budget
  const price = Number(listing.price);
  const hasPrice = Number.isFinite(price) && listing.price !== null && listing.price !== '';
  const shipping = Number(listing.shipping) || 0;
  const total = hasPrice ? price + shipping : null;
  const { min, max, strongAlert } = config.budget;
  let isStrongAlert = false;
  if (total === null) {
    flags.push('Prix inconnu — à compléter');
  } else if (total > max) {
    add(`Hors budget (${total} € > ${max} €)`, w.overBudget);
  } else if (total <= strongAlert) {
    isStrongAlert = true;
    add(`Sous l’alerte forte (≤ ${strongAlert} €)`, w.priceStrongAlert);
    if (total < min) flags.push(`Prix très bas (< ${min} €) : vérifier l’authenticité / l’état`);
  } else {
    const t = (total - strongAlert) / Math.max(1, max - strongAlert);
    add('Dans le budget', w.priceInBudgetMax - t * (w.priceInBudgetMax - w.priceInBudgetMin));
  }

  // 2) Marque prioritaire (meilleur bonus seulement)
  let brand = null, brandPts = 0;
  for (const [name, pts] of Object.entries(config.brands || {})) {
    if (findKeyword(text, name) && Number(pts) > brandPts) { brand = name.split('|')[0]; brandPts = Number(pts); }
  }
  if (brand) add(`Marque : ${brand}`, Math.min(brandPts, config.caps.brand));

  // 3) Mots-clés techniques (cumulés, plafonnés)
  const sumGroup = (group, cap, label) => {
    const hits = [];
    let sum = 0;
    for (const [kw, pts] of Object.entries(group || {})) {
      const hit = findKeyword(text, kw);
      if (hit) { hits.push(hit); sum += Number(pts); }
    }
    if (hits.length) add(`${label} : ${hits.join(', ')}`, Math.min(sum, cap));
    return hits;
  };
  sumGroup(config.techKeywords, config.caps.tech, 'Technique');
  sumGroup(config.restoreKeywords, config.caps.restore, 'À restaurer / lot');

  // 4) Exclusions / malus (négation ignorée : « pas quartz »)
  for (const [kw, pts] of Object.entries(config.negativeKeywords || {})) {
    const hit = findKeyword(text, kw, { skipNegated: true });
    if (hit) add(`Exclusion : « ${hit} »`, Number(pts));
  }

  // 5) Quartz (mode mécanique), sauf modèles tolérés
  if (config.mode === 'mecanique' && findKeyword(text, 'quartz', { skipNegated: true })) {
    const exception = (config.quartzExceptions || []).find((m) => findKeyword(text, m));
    if (exception) flags.push(`Quartz toléré (${exception})`);
    else add('Quartz (recherche mécanique)', w.quartz);
  }

  // 6) Contrefaçon probable : marque sensible sous son prix plancher
  if (hasPrice) {
    for (const [name, floor] of Object.entries(config.counterfeitFloors || {})) {
      if (findKeyword(text, name) && price < Number(floor)) {
        add(`Contrefaçon probable (${name} < ${floor} €)`, w.counterfeit);
        flags.push('⚠️ Vérifier authenticité : fond, mouvement, poinçons');
        break;
      }
    }
  }

  // 7) Photos floues / insuffisantes (signalé à la main dans la fiche)
  if (listing.blurryPhotos) add('Photos floues / insuffisantes', w.blurryPhotos);

  // 8) Cote & marge estimée
  const quote = findQuote(text, config.quotes);
  let margin = null;
  if (quote && total !== null) {
    const needsRestore = (config.restoreCostTriggers || []).some((k) => findKeyword(text, k));
    const resale = quote.value * (1 - config.margin.resaleFeesPct / 100);
    const restore = needsRestore ? config.margin.restoreCost : 0;
    margin = Math.round(resale - total - restore);
    add(`Marge estimée ${margin >= 0 ? '+' : ''}${margin} € (cote ${quote.value} €${restore ? `, resto ${restore} €` : ''})`,
      clamp((margin / config.margin.targetMargin) * w.marginMax, -w.marginMax, w.marginMax));
    if (price > quote.value * 1.2) add('Prix incohérent (> 120 % de la cote)', w.priceAboveQuote);
  } else if (!quote) {
    flags.push('Pas de cote de référence : marge non estimée');
  }

  // 9) Géographie (Leboncoin / remise en main propre)
  if (listing.source === 'leboncoin' || listing.handDelivery) {
    const dept = deptOf(listing.location);
    const zoneHit = (config.geo.zones || []).some((z) => {
      const zz = String(z).trim();
      return /^(\d{2}|2a|2b)$/i.test(zz) ? dept === zz.toUpperCase() : zz && findKeyword(normalize(listing.location), zz);
    });
    const homeDept = deptOf(config.geo.home);
    const dist = dept && homeDept ? distanceKm(dept, homeDept) : null;
    const inRadius = dist !== null && dist <= config.geo.radiusKm;
    if (zoneHit || inRadius) {
      add(`Zone prioritaire${dist !== null ? ` (~${dist} km)` : ''}`, w.inZone);
    } else if (listing.handDelivery && (listing.shipping === null || listing.shipping === undefined || listing.shipping === '') && dept) {
      add(`Hors zone, main propre seulement${dist !== null ? ` (~${dist} km)` : ''}`, w.outOfZone);
    }
  }

  const raw = breakdown.reduce((s, b) => s + b.pts, 0);
  const finalScore = Math.round(clamp(raw, 0, 100));
  return {
    score: finalScore,
    priority: priorityOf(finalScore, config.thresholds),
    // L'alerte prix ne sert que si l'annonce mérite l'attention (pas sur du P3)
    strongAlert: isStrongAlert && finalScore >= config.thresholds.p2,
    brand,
    quote,
    total,
    margin,
    breakdown,
    flags,
  };
}
