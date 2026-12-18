// Configuration par défaut. TOUT est modifiable depuis l'écran « Paramètres »
// (persisté en localStorage, import/export JSON). Les mots-clés sont comparés
// sans accents ni majuscules, mot entier. « a|b » = synonymes (un seul compte).

export const CONFIG_VERSION = 1;

export const DEFAULT_CONFIG = {
  version: CONFIG_VERSION,

  // Budget achat (prix + port), en €
  budget: { min: 10, max: 120, strongAlert: 50 },

  // Seuils de priorité
  thresholds: { p1: 80, p2: 60 },

  // 'mecanique' : le quartz est pénalisé (sauf exceptions) ; 'tout' : neutre
  mode: 'mecanique',

  // Marques prioritaires : bonus (seul le meilleur bonus compte)
  brands: {
    'omega': 20, 'lip': 15, 'seiko': 15, 'yema': 14, 'tissot': 14,
    'pontiac': 12, 'orient': 12, 'citizen': 10, 'kelton': 10,
    'mortima': 10, 'timex': 8,
  },

  // Mots-clés techniques / calibres (cumulés, plafonnés par caps.tech)
  techKeywords: {
    'automatique|automatic|self-winding': 12,
    'mecanique|mechanical': 10,
    'remontage manuel|remontage a la main|hand wind|hand winding': 8,
    '7s26|7s36|seiko 5': 8,
    'miyota': 8,
    'cupillard': 8,
    'eta': 8,
    'france ebauches|france ebauche': 8,
    '17 rubis|17 jewels|17 joyaux|21 rubis|21 jewels|25 rubis': 8,
    'incabloc': 6,
    'antimagnetic|antimagnetique': 5,
  },

  // Opportunités à restaurer / lots (cumulés, plafonnés par caps.restore)
  restoreKeywords: {
    'lot': 6,
    'gousset': 6,
    'a reviser|a revisionner|revision a prevoir': 5,
    'ne fonctionne pas|ne marche pas|en panne|pour pieces|hs': 4,
    'verre raye': 3,
    'sans bracelet': 3,
  },

  // Mots qui ajoutent un coût de restauration estimé au calcul de marge
  restoreCostTriggers: [
    'a reviser', 'a revisionner', 'revision a prevoir', 'ne fonctionne pas',
    'ne marche pas', 'en panne', 'pour pieces', 'hs', 'verre raye',
  ],

  // Exclusions / malus (cumulés). Ignorés si précédés de « pas / non / sans ».
  negativeKeywords: {
    'replique|replica|copie|fake': -60,
    'hommage|homage': -40,
    'smartwatch|montre connectee': -40,
    'fantaisie': -30,
    'pile a changer|changer la pile|pile hs|pile morte': -25,
    'mode|fashion': -15,
  },

  // Modèles quartz tolérés (pas de malus quartz si présents)
  quartzExceptions: ['twin quartz', 'megaquartz', 'beta 21'],

  // Prix plancher crédible : en dessous → malus « contrefaçon probable »
  counterfeitFloors: {
    'rolex': 400, 'patek': 1000, 'audemars': 1000, 'cartier': 200,
    'breitling': 200, 'omega': 60, 'tag heuer': 80,
  },

  // Cotes de référence (valeur de revente estimée, €). Tous les mots doivent
  // être présents ; la cote la plus spécifique (plus de mots) l'emporte.
  quotes: {
    'omega seamaster': 500, 'omega': 350,
    'yema': 110, 'lip nautic': 180, 'lip': 70,
    'tissot seastar': 150, 'tissot': 90,
    'seiko 5': 70, '7s26': 70, 'seiko': 60,
    'orient': 60, 'citizen': 45, 'pontiac': 45,
    'mortima': 35, 'kelton': 25, 'timex': 25,
    'gousset argent': 80, 'gousset': 40, 'lot': 80,
  },

  // Calcul de marge
  margin: {
    resaleFeesPct: 8,   // frais/commission/emballage à la revente (%)
    restoreCost: 30,    // coût de restauration si mot déclencheur
    targetMargin: 60,   // marge (€) qui donne le bonus maximal
  },

  // Zones Leboncoin (remise en main propre)
  geo: {
    home: '75',          // département ou code postal de référence
    radiusKm: 60,        // rayon (approximation par département)
    zones: ['75', '92', '93', '94'], // départements ou villes prioritaires
  },

  // Pondérations (points)
  weights: {
    base: 30,
    priceStrongAlert: 20,  // total ≤ seuil d'alerte forte
    priceInBudgetMax: 15,  // juste au-dessus du seuil (décroît jusqu'au max)
    priceInBudgetMin: 5,   // au budget max
    overBudget: -20,
    marginMax: 15,         // bonus/malus max lié à la marge
    quartz: -35,
    counterfeit: -30,
    priceAboveQuote: -15,  // prix > 120 % de la cote
    blurryPhotos: -10,
    inZone: 8,
    outOfZone: -5,         // main propre uniquement + hors zone
  },

  // Plafonds de cumul
  caps: { brand: 25, tech: 20, restore: 10 },

  // Tentative unique de lecture des métadonnées publiques (titre/prix) via
  // /api/fetch-listing. Si la plateforme refuse → saisie manuelle, sans retry.
  autoFetch: true,
};

export const STATUSES = [
  { id: 'a_verifier', label: 'À vérifier' },
  { id: 'offre', label: 'Offre envoyée' },
  { id: 'passe', label: 'Passé' },
  { id: 'achete', label: 'Acheté/Revendu' },
];

export const CONDITIONS = [
  'Neuf', 'Très bon état', 'Bon état', 'Satisfaisant', 'Pour pièces',
];

export const CHECKLIST = [
  { id: 'couronne', label: 'Couronne : présente, d’origine, remonte/tire bien' },
  { id: 'cadran', label: 'Cadran : pas de repeint, logo net, index alignés' },
  { id: 'aiguilles', label: 'Aiguilles : d’origine, cohérentes avec le cadran' },
  { id: 'boitier', label: 'Boîtier : fond lisible, réf./n° de série, pas de corrosion' },
  { id: 'verre', label: 'Verre : rayures/fêles (verre minéral ou plexi)' },
  { id: 'mouvement', label: 'Mouvement : photo fond ouvert, calibre cohérent avec la marque' },
  { id: 'marche', label: 'Fonctionnement : vidéo de la trotteuse / remontage' },
  { id: 'vendeur', label: 'Vendeur : avis, historique, cohérence des photos' },
];

export const MESSAGE_TEMPLATE =
  'Bonjour, votre montre m’intéresse. Pourriez-vous m’envoyer une photo du mouvement (fond ouvert) et une courte vidéo de la trotteuse ? Merci !';
