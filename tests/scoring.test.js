import { test } from 'node:test';
import assert from 'node:assert/strict';
import { score, normalize, findKeyword, findQuote } from '../src/scoring.js';
import { parseShared, canonical, parseCSV, importFile, mergeListing, newListing } from '../src/ingest.js';
import { deptOf, distanceKm } from '../src/geo.js';
import { DEFAULT_CONFIG } from '../src/defaults.js';
import { readFileSync } from 'node:fs';

const cfg = structuredClone(DEFAULT_CONFIG);
const L = (o) => ({ source: 'vinted', title: '', description: '', price: null, shipping: null, ...o });

test('normalisation & mots entiers', () => {
  assert.equal(normalize('Mécanique À RÉVISER!').trim(), 'mecanique a reviser');
  assert.ok(findKeyword(normalize('Montre ETA 2824'), 'eta'));
  assert.equal(findKeyword(normalize('Très bon état'), 'eta'), null); // « etat » ≠ « eta »
  assert.equal(findKeyword(normalize('pas quartz, automatique'), 'quartz', { skipNegated: true }), null);
  assert.ok(findKeyword(normalize('Seiko-5 auto'), 'seiko 5'));
});

test('Seiko 5 automatique à 38 € + port → P1 avec alerte et marge positive', () => {
  const r = score(L({ title: 'Seiko 5 automatique 7S26', price: 38, shipping: 4.5 }), cfg);
  assert.equal(r.priority, 'P1', JSON.stringify(r.breakdown));
  assert.ok(r.strongAlert);
  assert.equal(r.brand, 'seiko');
  assert.equal(r.quote.key, 'seiko 5');
  assert.ok(r.margin > 0);
});

test('quartz fantaisie → score très bas (P3)', () => {
  const r = score(L({ title: 'Montre quartz fantaisie', description: 'pile à changer', price: 12 }), cfg);
  assert.equal(r.priority, 'P3');
  assert.ok(r.score < 20);
  assert.equal(r.strongAlert, false); // pas d'alerte sur du P3
});

test('quartz toléré via exception, et mode « tout » neutralise le malus', () => {
  const twin = score(L({ title: 'Seiko Twin Quartz', price: 40 }), cfg);
  assert.ok(!twin.breakdown.some((b) => b.label.startsWith('Quartz')));
  const tout = score(L({ title: 'Citizen quartz', price: 40 }), { ...cfg, mode: 'tout' });
  assert.ok(!tout.breakdown.some((b) => b.label.startsWith('Quartz')));
});

test('contrefaçon probable : Rolex à 90 €', () => {
  const r = score(L({ title: 'Rolex Submariner automatique', price: 90 }), cfg);
  assert.ok(r.breakdown.some((b) => b.label.startsWith('Contrefaçon')));
  assert.notEqual(r.priority, 'P1');
});

test('hors budget pénalisé ; prix > cote pénalisé', () => {
  const r = score(L({ title: 'Timex mécanique', price: 140 }), cfg);
  assert.ok(r.breakdown.some((b) => b.label.startsWith('Hors budget')));
  assert.ok(r.breakdown.some((b) => b.label.startsWith('Prix incohérent')));
});

test('coût de restauration appliqué si « à réviser »', () => {
  const a = score(L({ title: 'Tissot mécanique', price: 40 }), cfg);
  const b = score(L({ title: 'Tissot mécanique à réviser', price: 40 }), cfg);
  assert.equal(a.margin - b.margin, cfg.margin.restoreCost);
});

test('géographie Leboncoin : zone prioritaire vs hors zone', () => {
  const paris = score(L({ source: 'leboncoin', title: 'Lip mécanique', price: 60, location: '75011 Paris', handDelivery: true }), cfg);
  assert.ok(paris.breakdown.some((b) => b.label.startsWith('Zone prioritaire')));
  const lyon = score(L({ source: 'leboncoin', title: 'Lip mécanique', price: 60, location: '69003 Lyon', handDelivery: true }), cfg);
  assert.ok(lyon.breakdown.some((b) => b.label.startsWith('Hors zone')));
  assert.equal(deptOf('20090 Ajaccio'), '2A');
  assert.ok(distanceKm('75', '69') > 350);
});

test('score borné 0-100 et cote la plus spécifique', () => {
  const r = score(L({ title: 'replique hommage fantaisie quartz mode', price: 500 }), cfg);
  assert.equal(r.score, 0);
  assert.equal(findQuote(normalize('Omega Seamaster automatique'), cfg.quotes).key, 'omega seamaster');
});

test('ingestion : texte partagé Vinted et URL Leboncoin', () => {
  const v = parseShared({ text: 'Regarde cet article sur Vinted : Seiko 5 automatique 25,00 € https://www.vinted.fr/items/123456-seiko-5?referrer=share' });
  assert.equal(v.id, 'vinted:123456');
  assert.equal(v.price, 25);
  assert.equal(v.title, 'Seiko 5 automatique');
  assert.equal(v.url, 'https://www.vinted.fr/items/123456-seiko-5');
  assert.equal(parseShared({ text: 'https://www.vinted.fr/items/42-lip-mecanique-vintage' }).title, 'lip mecanique vintage');
  assert.equal(canonical('https://www.leboncoin.fr/ad/montres_bijoux/2712345678').id, 'leboncoin:2712345678');
});

test('import CSV exemple + fusion avec historique de prix', () => {
  const rows = importFile('a.csv', readFileSync(new URL('../samples/annonces-exemple.csv', import.meta.url), 'utf8'));
  assert.equal(rows.length, 5);
  assert.equal(rows[0].shipping, 4.5);
  assert.equal(rows[1].handDelivery, true);
  const merged = mergeListing(rows[0], newListing({ url: rows[0].url, price: 30 }));
  assert.equal(merged.price, 30);
  assert.equal(merged.priceHistory.length, 2);
  assert.deepEqual(parseCSV('a,b\n"x, y",2\n'), [{ a: 'x, y', b: '2' }]);
});
