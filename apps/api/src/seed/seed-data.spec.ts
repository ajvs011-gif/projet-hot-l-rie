import {
  OUTLETS,
  PAVILIONS,
  PERMISSIONS,
  ROLES,
  ROOM_TYPES,
  SPACES,
  buildRooms,
} from '../../prisma/seed-data';

describe('Données de départ (seed)', () => {
  const rooms = buildRooms();
  const pavilionCodes = new Set(PAVILIONS.map((p) => p.code));
  const roomTypeNames = new Set(ROOM_TYPES.map((t) => t.name));

  it('compte 108 chambres hors villa (chiffre du plan)', () => {
    expect(rooms.filter((r) => r.pavilionCode !== 'P8')).toHaveLength(108);
  });

  it('répartit les chambres comme sur le plan', () => {
    const count = (code: string) =>
      rooms.filter((r) => r.pavilionCode === code).length;
    expect([
      count('P2'),
      count('P3'),
      count('P4'),
      count('P5'),
      count('P6'),
    ]).toEqual([8, 9, 4, 3, 84]);
  });

  it('n’a aucun numéro de chambre en double', () => {
    const numbers = rooms.map((r) => r.number);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('ne référence que des pavillons et types de chambres existants', () => {
    for (const r of rooms) {
      expect(pavilionCodes.has(r.pavilionCode)).toBe(true);
      expect(roomTypeNames.has(r.roomType)).toBe(true);
    }
    for (const s of SPACES) {
      if (s.pavilionCode) expect(pavilionCodes.has(s.pavilionCode)).toBe(true);
    }
  });

  it('n’a aucun nom d’espace ni de point de vente en double', () => {
    expect(new Set(SPACES.map((s) => s.name)).size).toBe(SPACES.length);
    expect(new Set(OUTLETS.map((o) => o.name)).size).toBe(OUTLETS.length);
  });

  it('ne donne aux rôles que des permissions qui existent', () => {
    for (const role of ROLES) {
      for (const code of role.permissions) {
        expect(PERMISSIONS[code]).toBeDefined();
      }
    }
  });

  it('donne toutes les permissions à ADMIN et jamais la gestion des utilisateurs à MANAGER', () => {
    const admin = ROLES.find((r) => r.name === 'ADMIN');
    const manager = ROLES.find((r) => r.name === 'MANAGER');
    expect(admin?.permissions).toHaveLength(Object.keys(PERMISSIONS).length);
    expect(manager?.permissions).not.toContain('user:manage');
  });
});
