import { PERMISSION_KEYS, PERMISSIONS, SYSTEM_ROLES } from '../access/catalog.js';
import type { PrismaClient } from '../generated/prisma/client.js';

/** Makes the database match the catalogue. Safe to run repeatedly; custom roles are untouched. */
export async function syncCatalog(prisma: PrismaClient) {
  await prisma.$transaction(async (tx) => {
    for (const key of PERMISSION_KEYS) {
      const [category, description, privileged] = PERMISSIONS[key];
      const data = { category, description, privileged };
      await tx.permission.upsert({ where: { key }, create: { key, ...data }, update: data });
    }
    await tx.permission.deleteMany({ where: { key: { notIn: PERMISSION_KEYS } } });

    for (const { key, name, description, permissions } of SYSTEM_ROLES) {
      const existing = await tx.role.findFirst({ where: { key, organisationId: null } });
      const role = existing
        ? await tx.role.update({ where: { id: existing.id }, data: { name, description, isSystem: true } })
        : await tx.role.create({ data: { key, name, description, isSystem: true } });
      await tx.rolePermission.deleteMany({ where: { roleId: role.id, permissionKey: { notIn: permissions } } });
      await tx.rolePermission.createMany({
        data: permissions.map((permissionKey) => ({ roleId: role.id, permissionKey })),
        skipDuplicates: true,
      });
    }
  });
  return { permissions: PERMISSION_KEYS.length, roles: SYSTEM_ROLES.length };
}
