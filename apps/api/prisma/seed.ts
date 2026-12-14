/**
 * Remplit la base avec les données de départ de l'hôtel.
 * Lancer avec : npm run db:seed
 *
 * IDEMPOTENT : on peut le relancer sans créer de doublons (chaque élément est
 * identifié par une clé unique : code, nom, numéro...). Les éléments qui
 * existent déjà ne sont PAS modifiés, donc vos corrections manuelles restent.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import {
  BRANCH,
  OUTLETS,
  PAVILIONS,
  PERMISSIONS,
  PRODUCT_CATEGORIES,
  ROLES,
  ROOM_TYPES,
  SPACES,
  buildRooms,
} from './seed-data';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('Seed : démarrage...');

  // 1. Branche
  const branch = await prisma.branch.upsert({
    where: { code: BRANCH.code },
    update: {},
    create: BRANCH,
  });
  const branchId = branch.id;

  // 2. Permissions
  for (const [code, description] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { code }, update: {}, create: { code, description } });
  }
  const permissionIds = new Map<string, number>(
    (await prisma.permission.findMany()).map((p) => [p.code, p.id] as [string, number]),
  );

  // 3. Rôles et leurs permissions
  const roleIds = new Map<string, number>();
  for (const role of ROLES) {
    const saved = await prisma.role.upsert({
      where: { name: role.name },
      update: {},
      create: { name: role.name, description: role.description, isSystem: true },
    });
    roleIds.set(role.name, saved.id);

    await prisma.rolePermission.createMany({
      data: role.permissions.map((code) => ({
        roleId: saved.id,
        permissionId: permissionIds.get(code) as number,
      })),
      skipDuplicates: true,
    });
  }

  // 4. Pavillons
  const pavilionIds = new Map<string, number>();
  for (const p of PAVILIONS) {
    const saved = await prisma.pavilion.upsert({
      where: { branchId_code: { branchId, code: p.code } },
      update: {},
      create: { branchId, ...p },
    });
    pavilionIds.set(p.code, saved.id);
  }

  // 5. Types de chambres
  const roomTypeIds = new Map<string, number>();
  for (const t of ROOM_TYPES) {
    const saved = await prisma.roomType.upsert({
      where: { branchId_name: { branchId, name: t.name } },
      update: {},
      create: { branchId, ...t },
    });
    roomTypeIds.set(t.name, saved.id);
  }

  // 6. Chambres
  const rooms = buildRooms();
  for (const r of rooms) {
    await prisma.room.upsert({
      where: { branchId_number: { branchId, number: r.number } },
      update: {},
      create: {
        branchId,
        number: r.number,
        floor: r.floor,
        pavilionId: pavilionIds.get(r.pavilionCode) as number,
        roomTypeId: roomTypeIds.get(r.roomType) as number,
      },
    });
  }

  // 7. Espaces
  for (const s of SPACES) {
    await prisma.space.upsert({
      where: { branchId_name: { branchId, name: s.name } },
      update: {},
      create: {
        branchId,
        name: s.name,
        type: s.type,
        floor: s.floor,
        isBookable: s.isBookable,
        pavilionId: s.pavilionCode ? (pavilionIds.get(s.pavilionCode) as number) : null,
      },
    });
  }

  // 8. Points de vente
  for (const o of OUTLETS) {
    await prisma.posOutlet.upsert({
      where: { branchId_name: { branchId, name: o.name } },
      update: {},
      create: { branchId, name: o.name, type: o.type },
    });
  }

  // 9. Catégories de la boutique
  for (const name of PRODUCT_CATEGORIES) {
    await prisma.productCategory.upsert({ where: { name }, update: {}, create: { name } });
  }

  // 10. Compte administrateur (créé seulement s'il n'existe pas)
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@hotelpavillon.com';
  const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existing) {
    const generated = !process.env.SEED_ADMIN_PASSWORD;
    const password = process.env.SEED_ADMIN_PASSWORD ?? randomBytes(12).toString('base64url');
    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: await bcrypt.hash(password, 12),
        firstName: 'Administrateur',
        lastName: 'Système',
        roleId: roleIds.get('ADMIN') as number,
        branchId: null, // null = accès à toutes les branches
      },
    });
    console.log(`Compte admin créé : ${adminEmail}`);
    if (generated) {
      console.log(`Mot de passe généré (à noter MAINTENANT, il ne sera plus affiché) : ${password}`);
    }
  } else {
    console.log(`Compte admin déjà existant : ${adminEmail} (inchangé)`);
  }

  console.log(
    `Seed terminé : ${PAVILIONS.length} pavillons, ${rooms.length} chambres, ` +
      `${SPACES.length} espaces, ${ROLES.length} rôles, ${Object.keys(PERMISSIONS).length} permissions.`,
  );
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
