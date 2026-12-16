import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateRoleDto,
  ListAuditLogsQueryDto,
  UpdateBranchSettingsDto,
  UpdateRoleDto,
} from './dto/admin.dto';

const roleSelect = {
  id: true,
  name: true,
  description: true,
  isSystem: true,
  createdAt: true,
  updatedAt: true,
  permissions: {
    select: {
      permission: { select: { id: true, code: true, description: true } },
    },
    orderBy: { permission: { code: 'asc' as const } },
  },
  _count: { select: { users: true } },
} satisfies Prisma.RoleSelect;

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      select: roleSelect,
      orderBy: { name: 'asc' },
    });
    return roles.map(({ permissions, _count, ...role }) => ({
      ...role,
      permissions: permissions.map(({ permission }) => permission),
      userCount: _count.users,
    }));
  }

  listPermissions() {
    return this.prisma.permission.findMany({
      select: { id: true, code: true, description: true },
      orderBy: { code: 'asc' },
    });
  }

  async createRole(
    dto: CreateRoleDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const permissions = await this.resolvePermissions(dto.permissionCodes);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.role.create({
          data: {
            name: dto.name.trim().toUpperCase(),
            description: dto.description?.trim() || null,
          },
          select: { id: true },
        });
        if (permissions.length) {
          await tx.rolePermission.createMany({
            data: permissions.map(({ id: permissionId }) => ({
              roleId: created.id,
              permissionId,
            })),
          });
        }
        const role = await tx.role.findUniqueOrThrow({
          where: { id: created.id },
          select: roleSelect,
        });
        await this.writeAudit(
          tx,
          actor.id,
          meta,
          'ROLE_CREATED',
          'Role',
          role.id,
          {
            name: role.name,
            permissionCodes: dto.permissionCodes,
          },
        );
        return this.serializeRole(role);
      });
    } catch (error) {
      if (this.isUniqueError(error)) {
        throw new ConflictException('Un rôle porte déjà ce nom');
      }
      throw error;
    }
  }

  async updateRole(
    id: number,
    dto: UpdateRoleDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (dto.description === undefined && dto.permissionCodes === undefined) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    const permissions =
      dto.permissionCodes === undefined
        ? undefined
        : await this.resolvePermissions(dto.permissionCodes);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.role.findUnique({
          where: { id },
          select: { id: true, name: true },
        });
        if (!current) throw new NotFoundException('Rôle introuvable');

        if (permissions) {
          await tx.rolePermission.deleteMany({ where: { roleId: id } });
          if (permissions.length) {
            await tx.rolePermission.createMany({
              data: permissions.map(({ id: permissionId }) => ({
                roleId: id,
                permissionId,
              })),
            });
          }
        }
        const role = await tx.role.update({
          where: { id },
          data:
            dto.description === undefined
              ? {}
              : { description: dto.description?.trim() || null },
          select: roleSelect,
        });
        await this.writeAudit(tx, actor.id, meta, 'ROLE_UPDATED', 'Role', id, {
          changedFields: Object.keys(dto),
          permissionCodes: dto.permissionCodes,
        });
        return this.serializeRole(role);
      });
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw error;
    }
  }

  async deleteRole(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          isSystem: true,
          _count: { select: { users: true } },
        },
      });
      if (!role) throw new NotFoundException('Rôle introuvable');
      if (role.isSystem)
        throw new ConflictException(
          'Un rôle système ne peut pas être supprimé',
        );
      if (role._count.users > 0) {
        throw new ConflictException(
          'Ce rôle est encore attribué à des utilisateurs',
        );
      }
      await tx.role.delete({ where: { id } });
      await this.writeAudit(tx, actor.id, meta, 'ROLE_DELETED', 'Role', id, {
        name: role.name,
      });
      return { id, deleted: true };
    });
  }

  async listAuditLogs(query: ListAuditLogsQueryDto, actor: AuthenticatedUser) {
    this.assertBranchScope(actor, query.branchId);
    if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
      throw new BadRequestException(
        'La date de début doit précéder la date de fin',
      );
    }
    const branchId = actor.branchId ?? query.branchId;
    const where: Prisma.AuditLogWhereInput = {
      ...(query.userId === undefined ? {} : { userId: query.userId }),
      ...(query.entity === undefined ? {} : { entity: query.entity }),
      ...(query.action === undefined ? {} : { action: query.action }),
      ...(branchId === undefined ? {} : { user: { is: { branchId } } }),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        select: {
          id: true,
          userId: true,
          action: true,
          entity: true,
          entityId: true,
          metadata: true,
          ipAddress: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              branchId: true,
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async getBranchSettings(branchId: number, actor: AuthenticatedUser) {
    this.assertBranchScope(actor, branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: {
        id: true,
        code: true,
        name: true,
        address: true,
        city: true,
        country: true,
        phone: true,
        email: true,
        currency: true,
        timezone: true,
        latitude: true,
        longitude: true,
        geofenceRadiusM: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!branch) throw new NotFoundException('Branche introuvable');
    return branch;
  }

  async updateBranchSettings(
    branchId: number,
    dto: UpdateBranchSettingsDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    this.assertBranchScope(actor, branchId);
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    const current = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, latitude: true, longitude: true },
    });
    if (!current) throw new NotFoundException('Branche introuvable');
    const latitude =
      dto.latitude === undefined ? current.latitude : dto.latitude;
    const longitude =
      dto.longitude === undefined ? current.longitude : dto.longitude;
    if ((latitude === null) !== (longitude === null)) {
      throw new BadRequestException(
        'La latitude et la longitude doivent être définies ou effacées ensemble',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.update({
        where: { id: branchId },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
          ...(dto.address === undefined
            ? {}
            : { address: dto.address?.trim() || null }),
          ...(dto.city === undefined ? {} : { city: dto.city?.trim() || null }),
          ...(dto.country === undefined
            ? {}
            : { country: dto.country.toUpperCase() }),
          ...(dto.phone === undefined
            ? {}
            : { phone: dto.phone?.trim() || null }),
          ...(dto.email === undefined
            ? {}
            : { email: dto.email?.trim().toLowerCase() || null }),
          ...(dto.currency === undefined
            ? {}
            : { currency: dto.currency.toUpperCase() }),
          ...(dto.timezone === undefined
            ? {}
            : { timezone: dto.timezone.trim() }),
          ...(dto.latitude === undefined ? {} : { latitude: dto.latitude }),
          ...(dto.longitude === undefined ? {} : { longitude: dto.longitude }),
          ...(dto.geofenceRadiusM === undefined
            ? {}
            : { geofenceRadiusM: dto.geofenceRadiusM }),
        },
        select: {
          id: true,
          code: true,
          name: true,
          address: true,
          city: true,
          country: true,
          phone: true,
          email: true,
          currency: true,
          timezone: true,
          latitude: true,
          longitude: true,
          geofenceRadiusM: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      await this.writeAudit(
        tx,
        actor.id,
        meta,
        'BRANCH_SETTINGS_UPDATED',
        'Branch',
        branchId,
        {
          changedFields: Object.keys(dto),
        },
      );
      return branch;
    });
  }

  private async resolvePermissions(codes: string[]) {
    const permissions = await this.prisma.permission.findMany({
      where: { code: { in: codes } },
      select: { id: true, code: true },
    });
    if (permissions.length !== codes.length) {
      const found = new Set(permissions.map(({ code }) => code));
      throw new BadRequestException(
        `Permissions inconnues : ${codes.filter((code) => !found.has(code)).join(', ')}`,
      );
    }
    return permissions;
  }

  private serializeRole(
    role: Prisma.RoleGetPayload<{ select: typeof roleSelect }>,
  ) {
    const { permissions, _count, ...values } = role;
    return {
      ...values,
      permissions: permissions.map(({ permission }) => permission),
      userCount: _count.users,
    };
  }

  private assertBranchScope(actor: AuthenticatedUser, branchId?: number) {
    if (
      actor.branchId !== null &&
      branchId !== undefined &&
      actor.branchId !== branchId
    ) {
      throw new BadRequestException(
        'La branche demandée ne correspond pas à votre compte',
      );
    }
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    userId: number,
    meta: RequestMeta,
    action: string,
    entity: string,
    entityId: number,
    metadata: Prisma.InputJsonObject,
  ) {
    await tx.auditLog.create({
      data: {
        userId,
        action,
        entity,
        entityId,
        metadata,
        ipAddress: meta.ipAddress,
      },
    });
  }

  private isUniqueError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}
