// Fonction serverless (Vercel) OPTIONNELLE : lit UNE annonce partagée par
// l'utilisateur et extrait les métadonnées publiques (Open Graph / JSON-LD).
// Principe « durable » : aucune tentative de contournement anti-bot
// (pas de rotation d'IP/UA, pas de résolution de CAPTCHA, pas de retry).
// Si la plateforme refuse, on le dit clairement et l'app passe en saisie manuelle.

const ALLOWED = [/^(www\.)?vinted\.[a-z.]{2,6}$/, /^(www\.)?leboncoin\.fr$/];
const MAX_BYTES = 2_000_000;
const recent = new Map(); // anti-rafale très simple (par instance)

function meta(html, prop) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i');
  return (html.match(re) || html.match(re2) || [])[1];
}

const decode = (s) => s?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).trim();

function jsonLd(html) {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = [JSON.parse(m[1])].flat();
      const product = data.find((d) => d['@type'] === 'Product') || data.find((d) => d.offers);
      if (product) {
        const offer = [product.offers].flat()[0] || {};
        return { title: product.name, description: product.description, price: offer.price ?? offer.lowPrice };
      }
    } catch { /* JSON-LD invalide : on ignore */ }
  }
  return {};
}

export default async function handler(req, res) {
  const send = (code, body) => res.status(code).setHeader('Cache-Control', 'no-store').json(body);
  let target;
  try { target = new URL(String(req.query.url || '')); } catch { return send(400, { ok: false, message: 'URL invalide.' }); }
  if (target.protocol !== 'https:' || !ALLOWED.some((re) => re.test(target.hostname))) {
    return send(400, { ok: false, message: 'Seuls les liens Vinted et Leboncoin sont acceptés.' });
  }
  const key = target.origin + target.pathname;
  if (Date.now() - (recent.get(key) || 0) < 30_000) {
    return send(429, { ok: false, message: 'Annonce déjà demandée il y a moins de 30 s.' });
  }
  recent.set(key, Date.now());

  let r;
  try {
    r = await fetch(target, {
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'VeilleMontres/1.0 (usage personnel, lecture ponctuelle)', 'Accept-Language': 'fr-FR,fr;q=0.9' },
    });
  } catch {
    return send(504, { ok: false, message: 'La plateforme n’a pas répondu à temps.' });
  }

  const html = (await r.text()).slice(0, MAX_BYTES);
  const blocked = [403, 429, 503].includes(r.status) || /captcha|datadome|geo\.captcha-delivery/i.test(html.slice(0, 20000));
  if (blocked) {
    return send(200, { ok: false, blocked: true, message: `La plateforme limite les lectures automatiques (HTTP ${r.status}).` });
  }
  if (!r.ok) return send(200, { ok: false, message: `Annonce inaccessible (HTTP ${r.status}).` });

  const ld = jsonLd(html);
  const title = decode(ld.title || meta(html, 'og:title') || (html.match(/<title>([^<]*)<\/title>/i) || [])[1]);
  const description = decode(ld.description || meta(html, 'og:description') || meta(html, 'description'));
  const price = ld.price ?? meta(html, 'product:price:amount') ?? meta(html, 'og:price:amount');
  if (!title && !price) return send(200, { ok: false, message: 'Aucune info publique lisible.' });

  return send(200, { ok: true, title, description, price: price ? Number(String(price).replace(',', '.')) : null, image: meta(html, 'og:image') || null });
}
