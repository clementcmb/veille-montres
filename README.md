# Veille Montres — PWA de scoring de bonnes affaires horlogères

Une app mobile (PWA installable sur iOS et Android) pour **centraliser, noter et trier**
les annonces de montres Vinted et Leboncoin : mécaniques, automatiques, vintage, gousset, lots à restaurer.

**Principe durable (Option A)** : l'app ne scrape pas en masse et ne contourne aucune protection.
Tu lui **envoies** les annonces repérées (partage, copier-coller, import CSV/JSON) et elle les
note, les dédoublonne et garde l'historique. Une **lecture ponctuelle** des infos publiques est
tentée une seule fois par annonce. Si la plateforme refuse, l'app le dit et tu complètes le prix en 10 s.

---

## 1. Architecture

```
veille-montres/
├── index.html              # coquille de l'app + barre d'onglets
├── manifest.webmanifest    # PWA : icônes, mode plein écran, Share Target Android
├── sw.js                   # service worker : hors-ligne (incrémenter VERSION à chaque déploiement)
├── src/
│   ├── app.js              # UI : liste, ajout, fiche, paramètres (vanilla JS, routeur par #hash)
│   ├── scoring.js          # ⭐ moteur de scoring (fonction pure, commentée)
│   ├── defaults.js         # ⭐ configuration par défaut (budget, marques, mots-clés, cotes…)
│   ├── ingest.js           # parsing URL/texte partagé, modèle commun, import CSV/JSON, dédoublonnage
│   ├── store.js            # IndexedDB (annonces) + localStorage (config)
│   ├── geo.js              # départements → distances (rayon main propre)
│   └── styles.css
├── api/fetch-listing.js    # (optionnel) fonction Vercel : 1 lecture des métadonnées publiques
├── icons/                  # icônes PWA + apple-touch-icon
├── samples/annonces-exemple.csv
└── tests/scoring.test.js   # 11 tests (node --test)
```

| Choix | Pourquoi |
|---|---|
| **HTML + JS modules, sans build** | Rien à compiler ni à mettre à jour. L'app tourne encore dans 5 ans. |
| **IndexedDB sur le téléphone** | Hors-ligne, gratuit, privé. Sauvegarde/restauration JSON en 1 tap. |
| **Vercel (gratuit)** | HTTPS automatique (indispensable pour installer une PWA) et fonction `/api` incluse. |
| **Fonction `/api` optionnelle** | Sans elle (GitHub Pages, Netlify…), l'app marche à 100 % en saisie manuelle. |

### Modèle de données commun (`Listing`)

```js
{
  id: 'vinted:123456' | 'leboncoin:2712345678' | 'url:<hash>' | 'manual:<hash>', // clé anti-doublon
  source: 'vinted' | 'leboncoin' | 'autre',
  url, title, description,
  price: 38,            // €
  shipping: 4.5,        // € si connu, sinon null
  location: '75011 Paris',
  handDelivery: true,   // remise en main propre possible
  condition: 'Bon état',
  status: 'a_verifier' | 'offre' | 'passe' | 'achete',
  checklist: { couronne: true, cadran: false, ... },
  blurryPhotos: false,  // signalé à la main → malus
  notes: '',
  priceHistory: [{ date, price }],  // historisé à chaque ré-import/modification
  createdAt, updatedAt
}
```

Le score n'est **pas stocké** : il est recalculé à l'affichage. Une modification des
paramètres s'applique donc immédiatement à toutes les annonces.

---

## 2. Lancer en local (moins de 10 min)

Prérequis : [Node.js ≥ 18](https://nodejs.org) (ou Python 3).

```bash
cd veille-montres
```

```bash
npm test
```

```bash
npm run dev
```

Ouvre http://localhost:5173. Sans Node : `python3 -m http.server 5173`.
Pour tester aussi la fonction `/api` en local : `npm run dev:api` (demande un compte Vercel gratuit).

Pour tester le rendu mobile sur ordinateur : outils de développement → mode appareil (iPhone/Pixel).
Pour remplir l'app d'exemples : **＋ Ajouter → Importer un fichier → `samples/annonces-exemple.csv`**.

---

## 3. Mettre l'app en ligne (pour l'utiliser sur ton téléphone)

Une PWA ne s'installe que depuis une adresse **HTTPS**. Le plus simple est donc un hébergeur
gratuit, pas le réseau local.

### Option recommandée : Vercel (gratuit, 5 min)

1. Crée un compte sur **github.com** et un dépôt (privé, c'est possible), puis envoie le dossier :
   ```bash
   git init && git add . && git commit -m "Veille Montres v1"
   ```
   ```bash
   git remote add origin https://github.com/<toi>/veille-montres.git && git push -u origin main
   ```
   (Ou glisse-dépose les fichiers dans « Add file → Upload files » sur GitHub.)
2. Va sur **vercel.com** → *Sign up with GitHub* → **Add New… → Project** → choisis le dépôt.
3. *Framework Preset* : **Other**. Laisse *Build Command* vide → **Deploy**.
4. Tu obtiens une URL du type `https://veille-montres-xxx.vercel.app`. C'est ton app.

Chaque `git push` redéploie automatiquement. **Pense à incrémenter `VERSION` dans `sw.js`**
pour que les téléphones prennent la nouvelle version (au 2ᵉ lancement).

### Alternatives

- **Netlify Drop** (app.netlify.com/drop) : glisse le dossier, c'est en ligne en 30 s.
  Il n'y a pas de fonction `/api` : l'app passe automatiquement en saisie manuelle.
- **GitHub Pages** : Settings → Pages → branche `main`. Même limite, pas de `/api`.
- **Réseau local** (`npm run dev` puis `http://<IP-du-PC>:5173` sur le téléphone, même Wi-Fi) :
  utile pour tester l'affichage, mais **pas d'installation ni de hors-ligne** (pas de HTTPS).

---

## 4. Installer sur l'écran d'accueil

### iPhone (Safari obligatoire)
1. Ouvre l'URL Vercel dans **Safari**.
2. Touche **Partager** (carré avec flèche) → **Sur l'écran d'accueil** → **Ajouter**.
3. Lance l'app **depuis l'icône « Montres »**. Elle s'ouvre en plein écran.

> ⚠️ Sur iOS, l'app installée et Safari ont des **stockages séparés** : utilise toujours l'icône.

### Android (Chrome)
1. Ouvre l'URL dans **Chrome**.
2. Menu **⋮ → Installer l'application** (ou la bannière « Installer »).
3. L'app apparaît dans le tiroir d'applications **et dans le menu Partager**.

---

## 5. Envoyer une annonce vers l'app en quelques secondes

### Android : partage direct (environ 3 s)
Dans Vinted ou Leboncoin, sur une annonce : **Partager → Montres**.
L'app s'ouvre sur l'écran d'ajout, déjà analysé. Vérifie le prix et le port, puis **Enregistrer**.

### iPhone : copier → coller (environ 5 s)
iOS ne laisse pas les PWA apparaître dans le menu Partager. Le flux le plus fiable :
1. Dans Vinted ou Leboncoin : **Partager → Copier le lien**.
2. Ouvre **Montres** → **＋** → **📋 Coller** (accepte la bulle « Coller »).
3. Complète le prix si besoin → **Enregistrer**.

### Ce qui est récupéré automatiquement
- **Toujours** : source, ID (anti-doublon), URL propre, titre (depuis le texte partagé ou l'URL Vinted), prix s'il figure dans le texte partagé.
- **Si la fonction `/api` est disponible et que la plateforme l'accepte** : titre, prix et description publics.
  Souvent, Vinted ou Leboncoin refusent (protection anti-robot). L'app affiche « La plateforme limite… »
  et tu saisis le prix toi-même. **Aucun nouvel essai, aucun contournement** : c'est voulu.
- Astuce : **copie aussi la description** dans le champ dédié. Le score détecte mieux le calibre, le quartz, etc.

### Brancher les alertes existantes (veille passive)
- **Vinted** : fais une recherche (ex. « montre automatique », prix max 120 €) → **Sauvegarder la recherche**
  → active les notifications. Chaque notification ouvre l'annonce, que tu partages vers l'app.
- **Leboncoin** : recherche (catégorie Montres & Bijoux, rayon, prix) → **Sauvegarder la recherche**
  → active les alertes push ou e-mail.
- Pour un lot d'annonces repérées sur ordinateur : un tableur → export CSV → **Importer un fichier**.

---

## 6. Utilisation au quotidien (2 min, 2 fois par jour)

1. Ouvre les notifications Vinted et Leboncoin, puis **partage** les annonces qui t'intéressent vers l'app.
2. Dans **Annonces**, les **P1** (≥ 80, badge rouge et or) sont en haut, les P2 juste après. Les P3 sont masqués (touche *P3* pour les voir).
3. Touche une carte, lis **« Pourquoi ce score »**, puis **Ouvrir l'annonce**.
4. Coche la **checklist** et **copie la demande de photos du mouvement** au vendeur.
5. Change le **statut** : *Offre envoyée* → *Passé* ou *Acheté/Revendu*. Les annonces passées sortent de la vue « Actifs ».
6. Une fois par semaine : **Paramètres → Sauvegarde complète** (le fichier JSON reste dans Fichiers/Drive).

L'icône affiche un **badge** avec le nombre de P1 « À vérifier » (Android ; iOS ≥ 16.4 si l'app a le droit de notifier).

---

## 7. Paramètres (sans toucher au code)

Onglet **⚙︎ Paramètres** : tout est éditable, enregistré sur le téléphone, et exportable ou importable en JSON.

| Section | Format |
|---|---|
| Budget, alerte forte, seuils P1/P2, mode mécanique/tout | champs numériques |
| Marques, mots-clés techniques, lots/resto, exclusions | une ligne par règle : `automatique\|automatic : 12` (`\|` = synonymes) |
| Mots déclenchant un coût de resto, quartz tolérés, zones | une valeur par ligne |
| Prix plancher anti-contrefaçon | `rolex : 400` |
| Cotes de référence | `omega seamaster : 500` (tous les mots requis, la plus précise gagne) |
| Zones Leboncoin | domicile (`75` ou `75011`) + rayon km + zones prioritaires (`92`, `lyon`) |
| Pondérations et plafonds | tous les bonus et malus en points |

Comparaison **sans accents ni majuscules, en mot entier** (« eta » ne déclenche pas sur « état »).
Les exclusions sont ignorées si elles sont niées : « pas quartz », « sans pile ».

---

## 8. Comment le score est calculé (0–100)

```
score = base 30
      + prix total (prix + port) : ≤ 50 € → +20 ; 50–120 € → +15 à +5 ; > 120 € → −20
      + meilleure marque prioritaire (Omega +20, Lip/Seiko +15, …, plafond 25)
      + mots-clés techniques cumulés (automatique +12, ETA +8, 17 rubis +8, …, plafond 20)
      + lots/restauration cumulés (lot +6, gousset +6, à réviser +5, …, plafond 10)
      + exclusions (réplique −60, hommage −40, fantaisie −30, pile à changer −25, mode −15)
      + quartz en mode mécanique −35 (sauf modèles tolérés : Twin Quartz, Megaquartz, Beta 21)
      + contrefaçon probable −30 (ex. « Rolex » < 400 €, « Omega » < 60 €)
      + photos floues −10 (case à cocher dans la fiche)
      + marge estimée : ±15 proportionnel à marge / 60 €
          marge = cote × (1 − 8 % frais) − prix − port − (30 € si « à réviser », « HS »…)
      + prix > 120 % de la cote −15
      + Leboncoin : zone/rayon prioritaire +8 ; main propre seule hors zone −5
→ borné à [0, 100] → P1 ≥ 80 · P2 60–79 · P3 < 60
```

Chaque ligne apparaît dans la fiche (**« Pourquoi ce score »**). Tu sais toujours pourquoi une annonce est en P1.
Les cotes par défaut sont des **estimations prudentes à ajuster** selon tes ventes réelles.

---

## 9. Limites assumées et évolutions possibles

- Pas de collecte automatique en continu : c'est la condition d'une app qui ne casse pas.
- L'analyse des photos est manuelle (case « photos floues »).
- Rayon géographique approximé au département.
- Données propres à chaque appareil. Pour synchroniser téléphone et ordinateur : export/import JSON,
  ou plus tard une table Supabase (le modèle `Listing` s'y prête tel quel).
- Évolution iOS possible : un Raccourci qui envoie l'URL à une « boîte de réception » serveur
  (Supabase ou Vercel KV) lue par l'app au lancement.
