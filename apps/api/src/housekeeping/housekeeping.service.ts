import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  HousekeepingStatus,
  Prisma,
  TaskStatus,
  TaskType,
} from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { AssignHousekeepingTaskDto } from './dto/assign-housekeeping-task.dto';
import { CreateHousekeepingTaskDto } from './dto/create-housekeeping-task.dto';
import { ListHousekeepingTasksQueryDto } from './dto/list-housekeeping-tasks-query.dto';
import { UpdateHousekeepingTaskDto } from './dto/update-housekeeping-task.dto';

const taskSelect = {
  id: true,
  roomId: true,
  assignedToId: true,
  type: true,
  status: true,
  priority: true,
  notes: true,
  scheduledFor: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  room: {
    select: {
      id: true,
      number: true,
      floor: true,
      housekeepingStatus: true,
      isOutOfService: true,
      roomType: { select: { id: true, name: true } },
      pavilion: { select: { id: true, code: true, name: true } },
      branch: { select: { id: true, code: true, name: true } },
    },
  },
  assignedTo: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
} satisfies Prisma.HousekeepingTaskSelect;

@Injectable()
export class HousekeepingService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListHousekeepingTasksQueryDto, actor: AuthenticatedUser) {
    const branchId = this.resolveBranchId(query.branchId, actor);
    const where: Prisma.HousekeepingTaskWhereInput = {
      room: {
        ...(branchId === undefined ? {} : { branchId }),
        ...(query.pavilionId === undefined
          ? {}
          : { pavilionId: query.pavilionId }),
        ...(query.floor === undefined ? {} : { floor: query.floor }),
      },
      ...(query.roomId === undefined ? {} : { roomId: query.roomId }),
      ...(query.assignedToId === undefined
        ? {}
        : { assignedToId: query.assignedToId }),
      ...(query.type === undefined ? {} : { type: query.type }),
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.priority === undefined ? {} : { priority: query.priority }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.housekeepingTask.findMany({
        where,
        select: taskSelect,
        orderBy: [{ scheduledFor: 'asc' }, { createdAt: 'desc' }],
        take: Math.min(query.limit, 100),
        skip: query.offset,
      }),
      this.prisma.housekeepingTask.count({ where }),
    ]);
    return {
      items,
      total,
      limit: Math.min(query.limit, 100),
      offset: query.offset,
    };
  }

  async get(id: number, actor: AuthenticatedUser) {
    const task = await this.prisma.housekeepingTask.findFirst({
      where: {
        id,
        ...(actor.branchId === null
          ? {}
          : { room: { branchId: actor.branchId } }),
      },
      select: taskSelect,
    });
    if (!task) throw new NotFoundException('Tâche de ménage introuvable');
    return task;
  }

  async create(
    dto: CreateHousekeepingTaskDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const room = await tx.room.findFirst({
        where: {
          id: dto.roomId,
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
        select: { id: true, branchId: true, isOutOfService: true },
      });
      if (!room) throw new NotFoundException('Chambre introuvable');
      if (room.isOutOfService)
        throw new ConflictException('La chambre est hors service');
      if (dto.assignedToId !== undefined) {
        await this.assertAssignable(dto.assignedToId, room.branchId, tx);
      }
      const type = dto.type ?? TaskType.CHECKOUT_CLEAN;
      const task = await tx.housekeepingTask.create({
        data: {
          roomId: room.id,
          assignedToId: dto.assignedToId,
          type,
          priority: dto.priority,
          notes: dto.notes,
          scheduledFor: dto.scheduledFor
            ? new Date(dto.scheduledFor)
            : undefined,
        },
        select: taskSelect,
      });
      if (this.isCleaning(type)) {
        await tx.room.update({
          where: { id: room.id },
          data: { housekeepingStatus: HousekeepingStatus.DIRTY },
        });
      }
      await this.audit(
        tx,
        actor.id,
        meta,
        'HOUSEKEEPING_TASK_CREATED',
        task.id,
        {
          roomId: room.id,
          type,
        },
      );
      return tx.housekeepingTask.findUniqueOrThrow({
        where: { id: task.id },
        select: taskSelect,
      });
    });
  }

  async assign(
    id: number,
    dto: AssignHousekeepingTaskDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const task = await this.findTask(id, actor, tx);
      if (task.status !== TaskStatus.PENDING) {
        throw new ConflictException(
          'Seule une tâche en attente peut être assignée',
        );
      }
      await this.assertAssignable(dto.assignedToId, task.room.branchId, tx);
      const updated = await tx.housekeepingTask.update({
        where: { id },
        data: { assignedToId: dto.assignedToId },
        select: taskSelect,
      });
      await this.audit(tx, actor.id, meta, 'HOUSEKEEPING_TASK_ASSIGNED', id, {
        assignedToId: dto.assignedToId,
      });
      return updated;
    });
  }

  async update(
    id: number,
    dto: UpdateHousekeepingTaskDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const hasChanges =
      dto.type !== undefined ||
      dto.priority !== undefined ||
      dto.notes !== undefined ||
      dto.scheduledFor !== undefined ||
      dto.assignedToId !== undefined;
    if (!hasChanges) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }

    return this.prisma.$transaction(async (tx) => {
      const task = await this.findTask(id, actor, tx);
      if (task.status !== TaskStatus.PENDING) {
        throw new ConflictException(
          'Seule une tâche en attente peut être modifiée',
        );
      }
      if (dto.assignedToId !== undefined && dto.assignedToId !== null) {
        await this.assertAssignable(dto.assignedToId, task.room.branchId, tx);
      }

      const updated = await tx.housekeepingTask.update({
        where: { id },
        data: {
          ...(dto.type === undefined ? {} : { type: dto.type }),
          ...(dto.priority === undefined ? {} : { priority: dto.priority }),
          ...(dto.notes === undefined ? {} : { notes: dto.notes }),
          ...(dto.scheduledFor === undefined
            ? {}
            : {
                scheduledFor: dto.scheduledFor
                  ? new Date(dto.scheduledFor)
                  : null,
              }),
          ...(dto.assignedToId === undefined
            ? {}
            : { assignedToId: dto.assignedToId }),
        },
        select: taskSelect,
      });

      if (dto.type !== undefined && this.isCleaning(dto.type)) {
        await tx.room.update({
          where: { id: task.roomId },
          data: { housekeepingStatus: HousekeepingStatus.DIRTY },
        });
      }
      await this.audit(tx, actor.id, meta, 'HOUSEKEEPING_TASK_UPDATED', id, {
        ...(dto.type === undefined ? {} : { type: dto.type }),
        ...(dto.priority === undefined ? {} : { priority: dto.priority }),
        ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        ...(dto.scheduledFor === undefined
          ? {}
          : { scheduledFor: dto.scheduledFor }),
        ...(dto.assignedToId === undefined
          ? {}
          : { assignedToId: dto.assignedToId }),
      });
      return tx.housekeepingTask.findUniqueOrThrow({
        where: { id: updated.id },
        select: taskSelect,
      });
    });
  }

  async start(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const task = await this.findTask(id, actor, tx);
      this.assertCanWork(task, actor);
      if (task.status !== TaskStatus.PENDING) {
        throw new ConflictException(
          'Seule une tâche en attente peut être démarrée',
        );
      }
      const now = new Date();
      const updated = await tx.housekeepingTask.update({
        where: { id },
        data: { status: TaskStatus.IN_PROGRESS, startedAt: now },
        select: taskSelect,
      });
      if (this.isCleaning(task.type)) {
        await tx.room.update({
          where: { id: task.roomId },
          data: { housekeepingStatus: HousekeepingStatus.IN_PROGRESS },
        });
      }
      await this.audit(tx, actor.id, meta, 'HOUSEKEEPING_TASK_STARTED', id);
      return tx.housekeepingTask.findUniqueOrThrow({
        where: { id: updated.id },
        select: taskSelect,
      });
    });
  }

  async complete(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const task = await this.findTask(id, actor, tx);
      this.assertCanWork(task, actor);
      if (task.status !== TaskStatus.IN_PROGRESS) {
        throw new ConflictException(
          'La tâche doit être en cours pour être terminée',
        );
      }
      const now = new Date();
      const updated = await tx.housekeepingTask.update({
        where: { id },
        data: { status: TaskStatus.DONE, completedAt: now },
        select: taskSelect,
      });
      if (this.isCleaning(task.type) || task.type === TaskType.INSPECTION) {
        await tx.room.update({
          where: { id: task.roomId },
          data: {
            housekeepingStatus:
              task.type === TaskType.INSPECTION
                ? HousekeepingStatus.INSPECTED
                : HousekeepingStatus.CLEAN,
          },
        });
      }
      await this.audit(tx, actor.id, meta, 'HOUSEKEEPING_TASK_COMPLETED', id);
      return tx.housekeepingTask.findUniqueOrThrow({
        where: { id: updated.id },
        select: taskSelect,
      });
    });
  }

  async cancel(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const task = await this.findTask(id, actor, tx);
      if (task.status !== TaskStatus.PENDING) {
        throw new ConflictException(
          'Seule une tâche en attente peut être annulée',
        );
      }
      const updated = await tx.housekeepingTask.update({
        where: { id },
        data: { status: TaskStatus.CANCELLED },
        select: taskSelect,
      });
      await this.audit(tx, actor.id, meta, 'HOUSEKEEPING_TASK_CANCELLED', id);
      return updated;
    });
  }

  private async findTask(
    id: number,
    actor: AuthenticatedUser,
    tx: Prisma.TransactionClient,
  ) {
    const task = await tx.housekeepingTask.findFirst({
      where: {
        id,
        ...(actor.branchId === null
          ? {}
          : { room: { branchId: actor.branchId } }),
      },
      select: {
        id: true,
        roomId: true,
        assignedToId: true,
        type: true,
        status: true,
        room: { select: { branchId: true } },
      },
    });
    if (!task) throw new NotFoundException('Tâche de ménage introuvable');
    return task;
  }

  private assertCanWork(
    task: { assignedToId: number | null },
    actor: AuthenticatedUser,
  ) {
    if (
      !actor.permissions.includes('housekeeping:manage') &&
      task.assignedToId !== actor.id
    ) {
      throw new BadRequestException('Cette tâche ne vous est pas assignée');
    }
  }

  private async assertAssignable(
    userId: number,
    branchId: number,
    tx: Prisma.TransactionClient,
  ) {
    const user = await tx.user.findFirst({
      where: {
        id: userId,
        isActive: true,
        OR: [{ branchId }, { branchId: null }],
        role: {
          permissions: {
            some: { permission: { code: 'housekeeping:update' } },
          },
        },
      },
      select: { id: true },
    });
    if (!user)
      throw new BadRequestException(
        'Employé inactif, sans permission de ménage ou appartenant à une autre branche',
      );
  }

  private resolveBranchId(
    requested: number | undefined,
    actor: AuthenticatedUser,
  ) {
    if (actor.branchId !== null) {
      if (requested !== undefined && requested !== actor.branchId) {
        throw new BadRequestException(
          'La branche demandée ne correspond pas à votre compte',
        );
      }
      return actor.branchId;
    }
    return requested;
  }

  private isCleaning(type: TaskType) {
    return type === TaskType.CHECKOUT_CLEAN || type === TaskType.DAILY_CLEAN;
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    taskId: number,
    metadata?: Prisma.InputJsonObject,
  ) {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity: 'HousekeepingTask',
        entityId: taskId,
        ipAddress: meta.ipAddress,
        metadata,
      },
    });
  }
}
