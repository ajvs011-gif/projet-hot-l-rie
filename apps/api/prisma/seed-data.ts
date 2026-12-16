/**
 * DONNÉES DE DÉPART du Boutique Hotel Pavillon (d'après le plan de l'hôtel).
 *
 * Ce fichier ne contient QUE des données (aucun accès à la base) : on peut donc
 * le tester facilement et le relire sans connaître Prisma.
 *
 * ⚠ Les valeurs marquées « À AJUSTER » sont des hypothèses de départ
 *    (tarifs, répartition des types de chambres de l'Hostellerie) à corriger.
 */

export const BRANCH = {
  code: 'BHP',
  name: 'Boutique Hotel Pavillon',
  address: '232 rue Hervé Alliali (ex Rue Dr Calmette), Marcory 4C',
  city: 'Abidjan',
  country: 'CI',
  phone: '+225 27 21 24 82 30',
  email: 'info@hotelpavillon.com',
  currency: 'XOF',
  timezone: 'Africa/Abidjan',
};

// ---------------------------------------------------------------------------
// PERMISSIONS ET RÔLES
// ---------------------------------------------------------------------------

export const PERMISSIONS: Record<string, string> = {
  'reservation:read': 'Consulter les réservations',
  'reservation:create': 'Créer une réservation',
  'reservation:update': 'Modifier une réservation',
  'reservation:cancel': 'Annuler une réservation',
  'stay:checkin': 'Effectuer un check-in',
  'stay:checkout': 'Effectuer un check-out',
  'guest:read': 'Consulter les clients',
  'guest:write': 'Créer ou modifier un client',
  'room:read': 'Consulter les chambres et le tape chart',
  'room:manage': 'Gérer les chambres et les types de chambres',
  'event:read': 'Consulter les réservations de salles',
  'event:manage': 'Gérer les réservations de salles et séminaires',
  'invoice:read': 'Consulter les factures',
  'invoice:create': 'Créer et émettre une facture',
  'invoice:void': 'Annuler une facture',
  'payment:create': 'Enregistrer un paiement',
  'pos:use': 'Prendre des commandes (restaurant, bar)',
  'pos:manage': 'Gérer les menus et points de vente',
  'boutique:sell': 'Vendre en boutique',
  'boutique:manage': 'Gérer les articles et artisans de la boutique',
  'stock:read': 'Consulter le stock',
  'stock:manage': 'Enregistrer des mouvements de stock',
  'housekeeping:read': 'Consulter les tâches de ménage',
  'housekeeping:update': 'Mettre à jour ses tâches de ménage',
  'housekeeping:manage': 'Assigner et superviser le ménage',
  'maintenance:read': 'Consulter les tickets de maintenance',
  'maintenance:create': 'Signaler une panne',
  'maintenance:update': 'Traiter un ticket de maintenance',
  'maintenance:manage': 'Assigner et clôturer les tickets',
  'attendance:clock': 'Pointer sa présence',
  'attendance:manage': 'Gérer les présences du personnel',
  'notification:manage': 'Consulter et relancer les notifications',
  'commercial:read':
    'Consulter les partenaires, devis, commissions et réservations commerciales',
  'commercial:manage':
    'Gérer les partenaires, devis et règlements de commissions',
  'commercial:portal': 'Consulter ses propres réservations commerciales',
  'report:read': 'Consulter les rapports',
  'chat:use': 'Utiliser la messagerie interne',
  'user:manage': 'Gérer les utilisateurs',
  'role:manage': 'Gérer les rôles et permissions',
  'settings:manage': 'Gérer les paramètres',
  'department:manage': 'Consulter et gérer les services de chaque branche',
};

const ALL_PERMISSIONS = Object.keys(PERMISSIONS);
const ADMIN_ONLY = ['user:manage', 'role:manage', 'settings:manage'];

export interface RoleSeed {
  name: string;
  description: string;
  permissions: string[];
}

export const ROLES: RoleSeed[] = [
  {
    name: 'ADMIN',
    description: 'Administrateur : accès complet',
    permissions: ALL_PERMISSIONS,
  },
  {
    name: 'MANAGER',
    description:
      'Direction : tout sauf la gestion des utilisateurs, rôles et paramètres',
    permissions: ALL_PERMISSIONS.filter((code) => !ADMIN_ONLY.includes(code)),
  },
  {
    name: 'RECEPTIONIST',
    description: 'Réceptionniste',
    permissions: [
      'reservation:read',
      'reservation:create',
      'reservation:update',
      'reservation:cancel',
      'stay:checkin',
      'stay:checkout',
      'guest:read',
      'guest:write',
      'room:read',
      'event:read',
      'invoice:read',
      'invoice:create',
      'payment:create',
      'notification:manage',
      'housekeeping:read',
      'maintenance:read',
      'maintenance:create',
      'attendance:clock',
      'chat:use',
    ],
  },
  {
    name: 'HOUSEKEEPING',
    description: 'Personnel de ménage',
    permissions: [
      'room:read',
      'housekeeping:read',
      'housekeeping:update',
      'maintenance:create',
      'attendance:clock',
      'chat:use',
    ],
  },
  {
    name: 'MAINTENANCE',
    description: 'Technicien de maintenance',
    permissions: [
      'room:read',
      'maintenance:read',
      'maintenance:create',
      'maintenance:update',
      'attendance:clock',
      'chat:use',
    ],
  },
  {
    name: 'ACCOUNTANT',
    description: 'Comptable',
    permissions: [
      'reservation:read',
      'guest:read',
      'invoice:read',
      'invoice:create',
      'invoice:void',
      'payment:create',
      'report:read',
      'stock:read',
      'attendance:manage',
      'attendance:clock',
      'chat:use',
    ],
  },
  {
    name: 'WAITER',
    description: 'Serveur (restaurants et bars)',
    permissions: [
      'pos:use',
      'reservation:read',
      'attendance:clock',
      'chat:use',
    ],
  },
  {
    name: 'BOUTIQUE_SELLER',
    description: 'Vendeur de la boutique',
    permissions: [
      'boutique:sell',
      'stock:read',
      'reservation:read',
      'attendance:clock',
      'chat:use',
    ],
  },
  {
    name: 'COMMERCIAL_AGENT',
    description: 'Commercial externe : accès à ses réservations rattachées',
    permissions: ['commercial:portal', 'attendance:clock', 'chat:use'],
  },
];

// ---------------------------------------------------------------------------
// PAVILLONS (codes identiques à ceux du plan)
// ---------------------------------------------------------------------------

export const PAVILIONS = [
  {
    code: 'P1',
    name: 'Pavillon de la Commanderie',
    floors: 1,
    description: 'Réception, salons, business center, conciergerie et boutique',
  },
  {
    code: 'P2',
    name: 'Pavillon des Lodges',
    floors: 1,
    description: '8 chambres en bois et une salle de réunion',
  },
  {
    code: 'P3',
    name: 'Pavillon des Pool House et de l’Esplanade',
    floors: 1,
    description: '9 chambres, piscine, salle de sport et salle de jeux',
  },
  {
    code: 'P4',
    name: 'Pavillon des Gardes – Maison Bois',
    floors: 1,
    description: '4 chambres et un espace repas et détente',
  },
  {
    code: 'P5',
    name: 'Pavillon des Arts – Family Rooms',
    floors: 1,
    description: '2 family rooms et une chambre individuelle',
  },
  {
    code: 'P6',
    name: 'Pavillon de l’Hostellerie',
    floors: 7,
    description:
      '84 chambres sur 6 niveaux, restaurant, conférence, rooftop et salle VIP au 7e',
  },
  {
    code: 'P8',
    name: 'La Villa',
    floors: 1,
    description: 'Villa (À CONFIRMER : absente du plan et des 108 réceptifs)',
  },
];

// ---------------------------------------------------------------------------
// TYPES DE CHAMBRES — tarifs par nuit en XOF : À AJUSTER
// ---------------------------------------------------------------------------

export const ROOM_TYPES = [
  {
    name: 'Standard',
    capacity: 2,
    basePrice: 45000,
    description: 'Chambre standard',
  },
  {
    name: 'Exécutive',
    capacity: 2,
    basePrice: 65000,
    description: 'Chambre exécutive',
  },
  { name: 'Suite', capacity: 3, basePrice: 95000, description: 'Suite' },
  {
    name: 'Penthouse',
    capacity: 4,
    basePrice: 150000,
    description: 'Penthouse',
  },
  {
    name: 'Lodge',
    capacity: 2,
    basePrice: 70000,
    description: 'Lodge en bois',
  },
  {
    name: 'Pool House',
    capacity: 2,
    basePrice: 80000,
    description: 'Chambre Pool House',
  },
  {
    name: 'Maison Bois',
    capacity: 2,
    basePrice: 75000,
    description: 'Chambre de la Maison Bois',
  },
  {
    name: 'Family Room',
    capacity: 5,
    basePrice: 110000,
    description: 'Chambre familiale',
  },
  {
    name: 'Chambre Individuelle',
    capacity: 1,
    basePrice: 35000,
    description: 'Chambre pour une personne',
  },
  {
    name: 'Villa',
    capacity: 6,
    basePrice: 200000,
    description: 'Villa (À CONFIRMER)',
  },
];

export interface RoomSeed {
  number: string;
  pavilionCode: string;
  roomType: string;
  floor: number;
}

/** Hostellerie : répartition par étage (84 chambres) — À AJUSTER. */
const HOSTELLERIE_LAYOUT: Record<number, Array<[string, number]>> = {
  1: [['Standard', 14]],
  2: [['Standard', 14]],
  3: [['Standard', 14]],
  4: [
    ['Standard', 8],
    ['Exécutive', 6],
  ],
  5: [['Exécutive', 14]],
  6: [
    ['Suite', 10],
    ['Penthouse', 4],
  ],
};

export function buildRooms(): RoomSeed[] {
  const rooms: RoomSeed[] = [];

  const addSeries = (
    prefix: string,
    count: number,
    pavilionCode: string,
    roomType: string,
  ) => {
    for (let i = 1; i <= count; i++) {
      rooms.push({ number: `${prefix}${i}`, pavilionCode, roomType, floor: 0 });
    }
  };

  addSeries('L', 8, 'P2', 'Lodge');
  addSeries('PH', 9, 'P3', 'Pool House');
  addSeries('MB', 4, 'P4', 'Maison Bois');
  addSeries('FR', 2, 'P5', 'Family Room');
  addSeries('CI', 1, 'P5', 'Chambre Individuelle');

  for (const [floorText, groups] of Object.entries(HOSTELLERIE_LAYOUT)) {
    const floor = Number(floorText);
    let index = 1;
    for (const [roomType, count] of groups) {
      for (let k = 0; k < count; k++) {
        rooms.push({
          number: `${floor}${String(index).padStart(2, '0')}`, // 101, 102, ... 614
          pavilionCode: 'P6',
          roomType,
          floor,
        });
        index++;
      }
    }
  }

  rooms.push({ number: 'V1', pavilionCode: 'P8', roomType: 'Villa', floor: 0 }); // À CONFIRMER
  return rooms;
}

// ---------------------------------------------------------------------------
// ESPACES (lieux qui ne sont pas des chambres)
// ---------------------------------------------------------------------------

export type SpaceTypeName =
  | 'RECEPTION'
  | 'LOUNGE'
  | 'MEETING_ROOM'
  | 'CONFERENCE_ROOM'
  | 'BUSINESS_CENTER'
  | 'POLYVALENT_HALL'
  | 'VIP_ROOM'
  | 'ROOFTOP'
  | 'SPA_TREATMENT'
  | 'FITNESS'
  | 'POOL'
  | 'GAMES_ROOM'
  | 'RESTAURANT'
  | 'LOUNGE_BAR'
  | 'GARDEN'
  | 'PARKING'
  | 'OTHER';

export interface SpaceSeed {
  name: string;
  type: SpaceTypeName;
  pavilionCode: string | null; // null = hors pavillon (extérieur, La Closerie)
  floor: number;
  isBookable: boolean;
}

export const SPACES: SpaceSeed[] = [
  // P1 Commanderie
  {
    name: 'Réception',
    type: 'RECEPTION',
    pavilionCode: 'P1',
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Salon de la Commanderie',
    type: 'MEETING_ROOM',
    pavilionCode: 'P1',
    floor: 0,
    isBookable: true,
  },
  {
    name: 'Business Center',
    type: 'BUSINESS_CENTER',
    pavilionCode: 'P1',
    floor: 0,
    isBookable: true,
  },
  {
    name: 'Conciergerie',
    type: 'OTHER',
    pavilionCode: 'P1',
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Boutique',
    type: 'OTHER',
    pavilionCode: 'P1',
    floor: 0,
    isBookable: false,
  },
  // P2 Lodges
  {
    name: 'Salle de réunion des Lodges',
    type: 'MEETING_ROOM',
    pavilionCode: 'P2',
    floor: 0,
    isBookable: true,
  },
  // P3 Pool House
  {
    name: 'Piscine',
    type: 'POOL',
    pavilionCode: 'P3',
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Salle de sport',
    type: 'FITNESS',
    pavilionCode: 'P3',
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Salle de jeux (billard, baby-foot)',
    type: 'GAMES_ROOM',
    pavilionCode: 'P3',
    floor: 0,
    isBookable: false,
  },
  // P4 Gardes – Maison Bois
  {
    name: 'Espace repas et détente des Gardes',
    type: 'LOUNGE',
    pavilionCode: 'P4',
    floor: 0,
    isBookable: false,
  },
  // P6 Hostellerie
  {
    name: 'Réception de l’Hostellerie',
    type: 'RECEPTION',
    pavilionCode: 'P6',
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Restaurant de l’Hostellerie',
    type: 'RESTAURANT',
    pavilionCode: 'P6',
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Grande salle de conférence',
    type: 'CONFERENCE_ROOM',
    pavilionCode: 'P6',
    floor: 0,
    isBookable: true,
  },
  {
    name: 'Salle polyvalente',
    type: 'POLYVALENT_HALL',
    pavilionCode: 'P6',
    floor: 0,
    isBookable: true,
  },
  {
    name: 'Salle VIP',
    type: 'VIP_ROOM',
    pavilionCode: 'P6',
    floor: 7,
    isBookable: true,
  },
  {
    name: 'Rooftop 7e ciel',
    type: 'ROOFTOP',
    pavilionCode: 'P6',
    floor: 7,
    isBookable: true,
  },
  {
    name: 'Espace massage et soins',
    type: 'SPA_TREATMENT',
    pavilionCode: 'P6',
    floor: 7,
    isBookable: false,
  },
  {
    name: 'Parking sous-sol',
    type: 'PARKING',
    pavilionCode: 'P6',
    floor: -1,
    isBookable: false,
  },
  // La Closerie (hors pavillon)
  {
    name: 'Restaurant La Closerie',
    type: 'RESTAURANT',
    pavilionCode: null,
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Lounge Bar La Closerie',
    type: 'LOUNGE_BAR',
    pavilionCode: null,
    floor: 1,
    isBookable: false,
  },
  // Extérieur
  {
    name: 'Jardins (flamboyants, palmiers, ylangs)',
    type: 'GARDEN',
    pavilionCode: null,
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Cabane des Amoureux',
    type: 'OTHER',
    pavilionCode: null,
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Cour des Lodges',
    type: 'GARDEN',
    pavilionCode: null,
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Cour des Auvents',
    type: 'GARDEN',
    pavilionCode: null,
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Terrasse des Soupirs',
    type: 'LOUNGE',
    pavilionCode: null,
    floor: 0,
    isBookable: false,
  },
  {
    name: 'Préau',
    type: 'OTHER',
    pavilionCode: null,
    floor: 0,
    isBookable: false,
  },
];

// ---------------------------------------------------------------------------
// POINTS DE VENTE ET BOUTIQUE
// ---------------------------------------------------------------------------

export type OutletTypeName =
  'RESTAURANT' | 'BAR' | 'BOUTIQUE' | 'SPA' | 'OTHER';

export const OUTLETS: Array<{ name: string; type: OutletTypeName }> = [
  { name: 'Restaurant de l’Hostellerie', type: 'RESTAURANT' },
  { name: 'Restaurant La Closerie', type: 'RESTAURANT' },
  { name: 'Lounge Bar La Closerie', type: 'BAR' },
  { name: 'Boutique', type: 'BOUTIQUE' },
];

export const PRODUCT_CATEGORIES = [
  'Sacs',
  'Bijoux',
  'Tableaux et peintures',
  'Sculptures',
  'Autres créations artisanales',
];
