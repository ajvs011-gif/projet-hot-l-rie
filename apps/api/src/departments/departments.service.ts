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
  CreateDepartmentDto,
  ListDepartmentsQueryDto,
  UpdateDepartmentDto,
} from './dto/departments.dto';

@Injectable()
export class DepartmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListDepartmentsQueryDto, actor: AuthenticatedUser) {
    if (query.branchId !== undefined) {
      this.assertBranchScope(actor, query.branchId);
    }
    const where: Prisma.DepartmentWhereInput = {
      ...(actor.branchId !== null
        ? { branchId: actor.branchId }
        : query.branchId === undefined
          ? {}
          : { branchId: query.branchId }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
    };
    const items = await this.prisma.department.findMany({
      where,
      include: { branch: { select: { id: true, code: true, name: true } } },
      orderBy: [{ branchId: 'asc' }, { name: 'asc' }],
    });
    return { items, total: items.length };
  }

  async get(id: number, actor: AuthenticatedUser) {
    const department = await this.prisma.department.findUnique({
      where: { id },
      include: { branch: { select: { id: true, code: true, name: true } } },
    });
    if (!department || !this.canAccessBranch(actor, department.branchId)) {
      throw new NotFoundException('Service introuvable');
    }
    return department;
  }

  async create(
    dto: CreateDepartmentDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    this.assertBranchScope(actor, dto.branchId);
    const branch = await this.prisma.branch.findFirst({
      where: { id: dto.branchId, isActive: true },
      select: { id: true },
    });
    if (!branch) throw new NotFoundException('Branche introuvable');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const department = await tx.department.create({
          data: {
            branchId: dto.branchId,
            code: dto.code.trim().toUpperCase(),
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
          },
          include: { branch: { select: { id: true, code: true, name: true } } },
        });
        await this.writeAudit(
          tx,
          actor.id,
          meta,
          'DEPARTMENT_CREATED',
          department.id,
          {
            branchId: department.branchId,
            code: department.code,
            name: department.name,
          },
        );
        return department;
      });
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async update(
    id: number,
    dto: UpdateDepartmentDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    const current = await this.findAccessible(id, actor);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const department = await tx.department.update({
          where: { id },
          data: {
            ...(dto.code === undefined
              ? {}
              : { code: dto.code.trim().toUpperCase() }),
            ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
            ...(dto.description === undefined
              ? {}
              : { description: dto.description?.trim() || null }),
            ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
          },
          include: { branch: { select: { id: true, code: true, name: true } } },
        });
        await this.writeAudit(tx, actor.id, meta, 'DEPARTMENT_UPDATED', id, {
          before: {
            code: current.code,
            name: current.name,
            isActive: current.isActive,
          },
          after: {
            code: department.code,
            name: department.name,
            isActive: department.isActive,
          },
        });
        return department;
      });
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async deactivate(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    const current = await this.findAccessible(id, actor);
    if (!current.isActive)
      throw new ConflictException('Ce service est déjà désactivé');
    return this.prisma.$transaction(async (tx) => {
      const department = await tx.department.update({
        where: { id },
        data: { isActive: false },
        include: { branch: { select: { id: true, code: true, name: true } } },
      });
      await this.writeAudit(tx, actor.id, meta, 'DEPARTMENT_DEACTIVATED', id, {
        code: current.code,
        name: current.name,
      });
      return department;
    });
  }

  private async findAccessible(id: number, actor: AuthenticatedUser) {
    const department = await this.prisma.department.findUnique({
      where: { id },
    });
    if (!department || !this.canAccessBranch(actor, department.branchId)) {
      throw new NotFoundException('Service introuvable');
    }
    return department;
  }

  private canAccessBranch(actor: AuthenticatedUser, branchId: number) {
    return actor.branchId === null || actor.branchId === branchId;
  }

  private assertBranchScope(actor: AuthenticatedUser, branchId: number) {
    if (actor.branchId !== null && branchId !== actor.branchId) {
      throw new BadRequestException(
        'La branche demandée ne correspond pas à votre compte',
      );
    }
  }

  private handleWriteError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(
        'Un service avec ce code ou ce nom existe déjà dans cette branche',
      );
    }
    throw error;
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    userId: number,
    meta: RequestMeta,
    action: string,
    entityId: number,
    metadata: Prisma.InputJsonObject,
  ) {
    await tx.auditLog.create({
      data: {
        userId,
        action,
        entity: 'Department',
        entityId,
        metadata,
        ipAddress: meta.ipAddress,
      },
    });
  }
}
