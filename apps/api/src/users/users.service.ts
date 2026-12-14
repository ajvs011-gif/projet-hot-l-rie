import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';

const BCRYPT_ROUNDS = 12;

const userSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  isActive: true,
  branchId: true,
  role: { select: { id: true, name: true, description: true } },
  createdAt: true,
  lastLoginAt: true,
} satisfies Prisma.UserSelect;

type UserSummary = Prisma.UserGetPayload<{ select: typeof userSelect }>;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  listUsers(actor: AuthenticatedUser): Promise<UserSummary[]> {
    return this.prisma.user.findMany({
      where: actor.branchId === null ? {} : { branchId: actor.branchId },
      select: userSelect,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
  }

  listRoles() {
    return this.prisma.role.findMany({
      select: { id: true, name: true, description: true },
      orderBy: { name: 'asc' },
    });
  }

  async createUser(
    dto: CreateUserDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    this.assertBranchScope(actor, dto.branchId);
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const [role, branch] = await Promise.all([
          tx.role.findUnique({
            where: { id: dto.roleId },
            select: { id: true },
          }),
          tx.branch.findUnique({
            where: { id: dto.branchId },
            select: { id: true, isActive: true },
          }),
        ]);
        if (!role) {
          throw new BadRequestException('Rôle introuvable');
        }
        if (!branch || !branch.isActive) {
          throw new BadRequestException('Branche introuvable ou inactive');
        }

        const user = await tx.user.create({
          data: {
            email: dto.email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            phone: dto.phone,
            roleId: role.id,
            branchId: branch.id,
          },
          select: userSelect,
        });
        await this.writeAudit(tx, actor.id, meta, 'USER_CREATED', user.id, {
          roleId: role.id,
          branchId: branch.id,
        });
        return user;
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Cette adresse e-mail est déjà utilisée');
      }
      throw error;
    }
  }

  async updateRole(
    id: number,
    roleId: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    this.assertNotSelf(id, actor);

    return this.prisma.$transaction(async (tx) => {
      const target = await this.findTarget(tx, id, actor);
      const role = await tx.role.findUnique({
        where: { id: roleId },
        select: { id: true },
      });
      if (!role) {
        throw new BadRequestException('Rôle introuvable');
      }

      const user = await tx.user.update({
        where: { id },
        data: { roleId: role.id },
        select: userSelect,
      });
      await this.writeAudit(tx, actor.id, meta, 'USER_ROLE_UPDATED', id, {
        previousRoleId: target.roleId,
        roleId: role.id,
      });
      return user;
    });
  }

  async deactivateUser(
    id: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    this.assertNotSelf(id, actor);

    return this.prisma.$transaction(async (tx) => {
      const target = await this.findTarget(tx, id, actor);
      if (!target.isActive) {
        return tx.user.findUniqueOrThrow({ where: { id }, select: userSelect });
      }

      const user = await tx.user.update({
        where: { id },
        data: { isActive: false },
        select: userSelect,
      });
      await tx.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.writeAudit(tx, actor.id, meta, 'USER_DEACTIVATED', id);
      return user;
    });
  }

  private async findTarget(
    tx: Prisma.TransactionClient,
    id: number,
    actor: AuthenticatedUser,
  ): Promise<Pick<User, 'id' | 'roleId' | 'isActive'>> {
    const target = await tx.user.findFirst({
      where: {
        id,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: { id: true, roleId: true, isActive: true },
    });
    if (!target) {
      throw new NotFoundException('Utilisateur introuvable');
    }
    return target;
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    entityId: number,
    metadata?: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity: 'User',
        entityId,
        ipAddress: meta.ipAddress,
        metadata,
      },
    });
  }

  private assertBranchScope(actor: AuthenticatedUser, branchId: number): void {
    if (actor.branchId !== null && actor.branchId !== branchId) {
      throw new ForbiddenException('Accès limité à votre branche');
    }
  }

  private assertNotSelf(id: number, actor: AuthenticatedUser): void {
    if (id === actor.id) {
      throw new BadRequestException(
        'Vous ne pouvez pas modifier votre propre compte',
      );
    }
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}
