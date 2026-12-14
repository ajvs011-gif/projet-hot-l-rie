import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  MaintenanceInterventionStatus,
  Prisma,
  Priority,
  TicketStatus,
} from '@prisma/client';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateMaintenanceEquipmentDto,
  ListMaintenanceEquipmentQueryDto,
  UpdateMaintenanceEquipmentDto,
} from './dto/equipment.dto';
import {
  CompleteMaintenanceInterventionDto,
  CreateMaintenanceCostItemDto,
  CreateMaintenanceInterventionDto,
  UpdateMaintenanceCostItemDto,
  UpdateMaintenanceInterventionDto,
} from './dto/intervention.dto';
import { GeneratePreventiveTasksDto } from './dto/preventive.dto';
import {
  CancelMaintenanceTicketDto,
  CreateMaintenanceTicketDto,
  ListMaintenanceTicketsQueryDto,
  MaintenanceStatisticsQueryDto,
  UpdateMaintenanceTicketDto,
} from './dto/ticket.dto';

const equipmentSelect = {
  id: true,
  branchId: true,
  roomId: true,
  spaceId: true,
  name: true,
  category: true,
  manufacturer: true,
  model: true,
  serialNumber: true,
  installedAt: true,
  warrantyEndsAt: true,
  maintenanceIntervalDays: true,
  nextMaintenanceAt: true,
  isActive: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { id: true, code: true, name: true } },
  room: { select: { id: true, number: true, floor: true } },
  space: { select: { id: true, name: true, floor: true, type: true } },
} satisfies Prisma.MaintenanceEquipmentSelect;

const interventionSelect = {
  id: true,
  ticketId: true,
  assignedToId: true,
  createdById: true,
  status: true,
  scheduledFor: true,
  preventiveEquipmentId: true,
  preventiveDueAt: true,
  startedAt: true,
  completedAt: true,
  observations: true,
  laborCost: true,
  totalCost: true,
  createdAt: true,
  updatedAt: true,
  assignedTo: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  createdBy: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  costs: {
    select: {
      id: true,
      name: true,
      quantity: true,
      unitCost: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.MaintenanceInterventionSelect;

const ticketSelect = {
  id: true,
  branchId: true,
  roomId: true,
  spaceId: true,
  equipmentId: true,
  title: true,
  description: true,
  priority: true,
  status: true,
  reportedById: true,
  assignedToId: true,
  resolvedAt: true,
  closedAt: true,
  cancelledAt: true,
  cancellationReason: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { id: true, code: true, name: true } },
  room: {
    select: {
      id: true,
      number: true,
      floor: true,
      pavilion: { select: { id: true, code: true, name: true } },
    },
  },
  space: {
    select: {
      id: true,
      name: true,
      floor: true,
      pavilion: { select: { id: true, code: true, name: true } },
    },
  },
  equipment: {
    select: { id: true, name: true, category: true, serialNumber: true },
  },
  reportedBy: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  assignedTo: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  interventions: {
    select: interventionSelect,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  },
} satisfies Prisma.MaintenanceTicketSelect;

const ticketListSelect = {
  ...ticketSelect,
  interventions: false,
} satisfies Prisma.MaintenanceTicketSelect;

@Injectable()
export class MaintenanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MaintenanceService.name);
  private preventiveWorker: NodeJS.Timeout | undefined;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.preventiveWorker = setInterval(
      () => void this.runPreventiveWorker(),
      15 * 60_000,
    );
    this.preventiveWorker.unref();
    void this.runPreventiveWorker();
  }

  onModuleDestroy() {
    if (this.preventiveWorker) clearInterval(this.preventiveWorker);
  }

  async generatePreventiveTasks(
    dto: GeneratePreventiveTasksDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranchId(dto.branchId, actor, true);
    if (branchId === undefined) {
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    }
    const dueBefore = dto.dueBefore ? new Date(dto.dueBefore) : new Date();
    const equipment = await this.prisma.maintenanceEquipment.findMany({
      where: {
        branchId,
        isActive: true,
        maintenanceIntervalDays: { not: null },
        nextMaintenanceAt: { lte: dueBefore },
      },
      select: { id: true },
      orderBy: [{ nextMaintenanceAt: 'asc' }, { id: 'asc' }],
      take: 200,
    });
    let generated = 0;
    for (const item of equipment) {
      if (
        await this.generatePreventiveForEquipment(
          item.id,
          dueBefore,
          actor.id,
          meta,
        )
      ) {
        generated += 1;
      }
    }
    return { generated, checked: equipment.length, dueBefore };
  }

  async listTickets(
    query: ListMaintenanceTicketsQueryDto,
    actor: AuthenticatedUser,
  ) {
    const branchId = this.resolveBranchId(query.branchId, actor);
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    this.assertDateRange(from, to);
    const where: Prisma.MaintenanceTicketWhereInput = {
      ...(branchId === undefined ? {} : { branchId }),
      ...(query.roomId === undefined ? {} : { roomId: query.roomId }),
      ...(query.spaceId === undefined ? {} : { spaceId: query.spaceId }),
      ...(query.equipmentId === undefined
        ? {}
        : { equipmentId: query.equipmentId }),
      ...(query.assignedToId === undefined
        ? {}
        : { assignedToId: query.assignedToId }),
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.priority === undefined ? {} : { priority: query.priority }),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.maintenanceTicket.findMany({
        where,
        select: ticketListSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.maintenanceTicket.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async getTicket(id: number, actor: AuthenticatedUser) {
    const ticket = await this.prisma.maintenanceTicket.findFirst({
      where: { id, ...this.branchWhere(actor) },
      select: ticketSelect,
    });
    if (!ticket)
      throw new NotFoundException('Demande de maintenance introuvable');
    return ticket;
  }

  async createTicket(
    dto: CreateMaintenanceTicketDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranchId(dto.branchId, actor, true);
    if (branchId === undefined) {
      throw new BadRequestException('branchId est obligatoire');
    }
    this.assertTicketLocation(dto.roomId, dto.spaceId, dto.equipmentId);
    return this.prisma.$transaction(async (tx) => {
      await this.assertActiveBranch(tx, branchId);
      await this.validateLocation(
        tx,
        branchId,
        dto.roomId,
        dto.spaceId,
        dto.equipmentId,
      );
      const ticket = await tx.maintenanceTicket.create({
        data: {
          branchId,
          roomId: dto.roomId,
          spaceId: dto.spaceId,
          equipmentId: dto.equipmentId,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          priority: dto.priority ?? Priority.MEDIUM,
          reportedById: actor.id,
        },
        select: { id: true },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_TICKET_CREATED',
        'MaintenanceTicket',
        ticket.id,
        {
          branchId,
          changedFields: Object.keys(dto),
        },
      );
      return tx.maintenanceTicket.findUniqueOrThrow({
        where: { id: ticket.id },
        select: ticketSelect,
      });
    });
  }

  async updateTicket(
    id: number,
    dto: UpdateMaintenanceTicketDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.maintenanceTicket.findFirst({
        where: { id, ...this.branchWhere(actor) },
        select: {
          id: true,
          branchId: true,
          roomId: true,
          spaceId: true,
          equipmentId: true,
          status: true,
          reportedById: true,
          assignedToId: true,
        },
      });
      if (!current)
        throw new NotFoundException('Demande de maintenance introuvable');
      if (
        !this.canManage(actor) &&
        current.reportedById !== actor.id &&
        current.assignedToId !== actor.id
      ) {
        throw new ForbiddenException('Cette demande ne vous est pas attribuée');
      }
      if (current.status !== TicketStatus.OPEN) {
        throw new ConflictException(
          'Seule une demande ouverte peut être modifiée',
        );
      }
      const roomId = dto.roomId === undefined ? current.roomId : dto.roomId;
      const spaceId = dto.spaceId === undefined ? current.spaceId : dto.spaceId;
      const equipmentId =
        dto.equipmentId === undefined ? current.equipmentId : dto.equipmentId;
      this.assertTicketLocation(
        roomId ?? undefined,
        spaceId ?? undefined,
        equipmentId ?? undefined,
      );
      await this.validateLocation(
        tx,
        current.branchId,
        roomId ?? undefined,
        spaceId ?? undefined,
        equipmentId ?? undefined,
      );
      await tx.maintenanceTicket.update({
        where: { id },
        data: {
          ...(dto.title === undefined ? {} : { title: dto.title.trim() }),
          ...(dto.description === undefined
            ? {}
            : { description: dto.description?.trim() || null }),
          ...(dto.priority === undefined ? {} : { priority: dto.priority }),
          ...(dto.roomId === undefined ? {} : { roomId: dto.roomId }),
          ...(dto.spaceId === undefined ? {} : { spaceId: dto.spaceId }),
          ...(dto.equipmentId === undefined
            ? {}
            : { equipmentId: dto.equipmentId }),
        },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_TICKET_UPDATED',
        'MaintenanceTicket',
        id,
        {
          changedFields: Object.keys(dto),
        },
      );
      return tx.maintenanceTicket.findUniqueOrThrow({
        where: { id },
        select: ticketSelect,
      });
    });
  }

  async cancelTicket(
    id: number,
    dto: CancelMaintenanceTicketDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.maintenanceTicket.findFirst({
        where: { id, ...this.branchWhere(actor) },
        select: { id: true, status: true, reportedById: true },
      });
      if (!current)
        throw new NotFoundException('Demande de maintenance introuvable');
      if (
        current.status !== TicketStatus.OPEN ||
        (current.reportedById !== actor.id && !this.canManage(actor))
      ) {
        throw new ConflictException(
          'Cette demande ne peut pas être annulée par votre compte',
        );
      }
      await tx.maintenanceTicket.update({
        where: { id },
        data: {
          status: TicketStatus.CANCELLED,
          cancelledAt: new Date(),
          cancellationReason: dto.reason?.trim() || null,
        },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_TICKET_CANCELLED',
        'MaintenanceTicket',
        id,
        {
          reason: dto.reason?.trim() || null,
        },
      );
      return tx.maintenanceTicket.findUniqueOrThrow({
        where: { id },
        select: ticketSelect,
      });
    });
  }

  async closeTicket(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.maintenanceTicket.findFirst({
        where: { id, ...this.branchWhere(actor) },
        select: { id: true, status: true },
      });
      if (!current)
        throw new NotFoundException('Demande de maintenance introuvable');
      if (current.status !== TicketStatus.RESOLVED) {
        throw new ConflictException(
          'Seule une demande résolue peut être clôturée',
        );
      }
      await tx.maintenanceTicket.update({
        where: { id },
        data: { status: TicketStatus.CLOSED, closedAt: new Date() },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_TICKET_CLOSED',
        'MaintenanceTicket',
        id,
      );
      return tx.maintenanceTicket.findUniqueOrThrow({
        where: { id },
        select: ticketSelect,
      });
    });
  }

  async listInterventions(ticketId: number, actor: AuthenticatedUser) {
    const ticket = await this.prisma.maintenanceTicket.findFirst({
      where: { id: ticketId, ...this.branchWhere(actor) },
      select: { id: true },
    });
    if (!ticket)
      throw new NotFoundException('Demande de maintenance introuvable');
    return this.prisma.maintenanceIntervention.findMany({
      where: { ticketId },
      select: interventionSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async createIntervention(
    ticketId: number,
    dto: CreateMaintenanceInterventionDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const ticket = await tx.maintenanceTicket.findFirst({
        where: { id: ticketId, ...this.branchWhere(actor) },
        select: { id: true, branchId: true, status: true },
      });
      if (!ticket)
        throw new NotFoundException('Demande de maintenance introuvable');
      if (
        ticket.status !== TicketStatus.OPEN &&
        ticket.status !== TicketStatus.IN_PROGRESS
      ) {
        throw new ConflictException(
          'Aucune intervention ne peut être ajoutée à cette demande',
        );
      }
      if (dto.assignedToId !== undefined) {
        await this.assertTechnician(dto.assignedToId, ticket.branchId, tx);
      }
      const intervention = await tx.maintenanceIntervention.create({
        data: {
          ticketId,
          createdById: actor.id,
          assignedToId: dto.assignedToId,
          scheduledFor: dto.scheduledFor
            ? new Date(dto.scheduledFor)
            : undefined,
          observations: dto.observations?.trim() || null,
        },
        select: { id: true },
      });
      await tx.maintenanceTicket.update({
        where: { id: ticketId },
        data: {
          status: TicketStatus.IN_PROGRESS,
          ...(dto.assignedToId === undefined
            ? {}
            : { assignedToId: dto.assignedToId }),
        },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_INTERVENTION_CREATED',
        'MaintenanceIntervention',
        intervention.id,
        {
          ticketId,
          assignedToId: dto.assignedToId ?? null,
        },
      );
      return tx.maintenanceIntervention.findUniqueOrThrow({
        where: { id: intervention.id },
        select: interventionSelect,
      });
    });
  }

  async updateIntervention(
    id: number,
    dto: UpdateMaintenanceInterventionDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    return this.prisma.$transaction(async (tx) => {
      const intervention = await this.findIntervention(id, actor, tx);
      this.assertCanWork(intervention, actor);
      if (intervention.status !== MaintenanceInterventionStatus.PLANNED) {
        throw new ConflictException(
          'Seule une intervention planifiée peut être modifiée',
        );
      }
      if (dto.assignedToId !== undefined && dto.assignedToId !== null) {
        await this.assertTechnician(
          dto.assignedToId,
          intervention.ticket.branchId,
          tx,
        );
      }
      await tx.maintenanceIntervention.update({
        where: { id },
        data: {
          ...(dto.assignedToId === undefined
            ? {}
            : { assignedToId: dto.assignedToId }),
          ...(dto.scheduledFor === undefined
            ? {}
            : {
                scheduledFor: dto.scheduledFor
                  ? new Date(dto.scheduledFor)
                  : null,
              }),
          ...(dto.observations === undefined
            ? {}
            : { observations: dto.observations?.trim() || null }),
        },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_INTERVENTION_UPDATED',
        'MaintenanceIntervention',
        id,
        {
          changedFields: Object.keys(dto),
        },
      );
      return tx.maintenanceIntervention.findUniqueOrThrow({
        where: { id },
        select: interventionSelect,
      });
    });
  }

  async startIntervention(
    id: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const intervention = await this.findIntervention(id, actor, tx);
      this.assertCanWork(intervention, actor);
      if (intervention.status !== MaintenanceInterventionStatus.PLANNED) {
        throw new ConflictException(
          'Seule une intervention planifiée peut démarrer',
        );
      }
      await tx.maintenanceIntervention.update({
        where: { id },
        data: {
          status: MaintenanceInterventionStatus.IN_PROGRESS,
          startedAt: new Date(),
        },
      });
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_INTERVENTION_STARTED',
        'MaintenanceIntervention',
        id,
      );
      return tx.maintenanceIntervention.findUniqueOrThrow({
        where: { id },
        select: interventionSelect,
      });
    });
  }

  async completeIntervention(
    id: number,
    dto: CompleteMaintenanceInterventionDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const intervention = await this.findIntervention(id, actor, tx);
      this.assertCanWork(intervention, actor);
      if (intervention.status !== MaintenanceInterventionStatus.IN_PROGRESS) {
        throw new ConflictException(
          'Seule une intervention en cours peut être terminée',
        );
      }
      const laborCost =
        dto.laborCost === undefined
          ? intervention.laborCost
          : new Prisma.Decimal(dto.laborCost);
      const totalCost = await this.calculateTotal(tx, id, laborCost);
      await tx.maintenanceIntervention.update({
        where: { id },
        data: {
          status: MaintenanceInterventionStatus.COMPLETED,
          completedAt: new Date(),
          laborCost,
          totalCost,
          ...(dto.observations === undefined
            ? {}
            : { observations: dto.observations.trim() || null }),
        },
      });
      const active = await tx.maintenanceIntervention.count({
        where: {
          ticketId: intervention.ticketId,
          id: { not: id },
          status: {
            in: [
              MaintenanceInterventionStatus.PLANNED,
              MaintenanceInterventionStatus.IN_PROGRESS,
            ],
          },
        },
      });
      if (!active) {
        await tx.maintenanceTicket.update({
          where: { id: intervention.ticketId },
          data: { status: TicketStatus.RESOLVED, resolvedAt: new Date() },
        });
      }
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_INTERVENTION_COMPLETED',
        'MaintenanceIntervention',
        id,
        {
          laborCost: laborCost.toString(),
          totalCost: totalCost.toString(),
        },
      );
      return tx.maintenanceIntervention.findUniqueOrThrow({
        where: { id },
        select: interventionSelect,
      });
    });
  }

  async cancelIntervention(
    id: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const intervention = await this.findIntervention(id, actor, tx);
      if (intervention.status !== MaintenanceInterventionStatus.PLANNED) {
        throw new ConflictException(
          'Seule une intervention planifiée peut être annulée',
        );
      }
      await tx.maintenanceIntervention.update({
        where: { id },
        data: { status: MaintenanceInterventionStatus.CANCELLED },
      });
      const remaining = await tx.maintenanceIntervention.count({
        where: {
          ticketId: intervention.ticketId,
          id: { not: id },
          status: {
            in: [
              MaintenanceInterventionStatus.PLANNED,
              MaintenanceInterventionStatus.IN_PROGRESS,
            ],
          },
        },
      });
      if (!remaining) {
        await tx.maintenanceTicket.update({
          where: { id: intervention.ticketId },
          data: {
            status: TicketStatus.OPEN,
            assignedToId: null,
            resolvedAt: null,
          },
        });
      }
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_INTERVENTION_CANCELLED',
        'MaintenanceIntervention',
        id,
      );
      return tx.maintenanceIntervention.findUniqueOrThrow({
        where: { id },
        select: interventionSelect,
      });
    });
  }

  async createCostItem(
    interventionId: number,
    dto: CreateMaintenanceCostItemDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const intervention = await this.findIntervention(
        interventionId,
        actor,
        tx,
      );
      this.assertCanWork(intervention, actor);
      this.assertCostEditable(intervention.status);
      const cost = await tx.maintenanceCostItem.create({
        data: {
          interventionId,
          name: dto.name.trim(),
          quantity: new Prisma.Decimal(dto.quantity),
          unitCost: new Prisma.Decimal(dto.unitCost),
        },
      });
      await this.refreshTotal(tx, interventionId, intervention.laborCost);
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_COST_CREATED',
        'MaintenanceCostItem',
        cost.id,
        {
          interventionId,
        },
      );
      return tx.maintenanceIntervention.findUniqueOrThrow({
        where: { id: interventionId },
        select: interventionSelect,
      });
    });
  }

  async updateCostItem(
    id: number,
    dto: UpdateMaintenanceCostItemDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    return this.prisma.$transaction(async (tx) => {
      const cost = await tx.maintenanceCostItem.findFirst({
        where: { id, intervention: { ticket: this.branchWhere(actor) } },
        select: {
          id: true,
          interventionId: true,
          intervention: {
            select: { status: true, assignedToId: true, laborCost: true },
          },
        },
      });
      if (!cost) throw new NotFoundException('Ligne de coût introuvable');
      this.assertCanWork(cost.intervention, actor);
      this.assertCostEditable(cost.intervention.status);
      await tx.maintenanceCostItem.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
          ...(dto.quantity === undefined
            ? {}
            : { quantity: new Prisma.Decimal(dto.quantity) }),
          ...(dto.unitCost === undefined
            ? {}
            : { unitCost: new Prisma.Decimal(dto.unitCost) }),
        },
      });
      await this.refreshTotal(
        tx,
        cost.interventionId,
        cost.intervention.laborCost,
      );
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_COST_UPDATED',
        'MaintenanceCostItem',
        id,
        {
          changedFields: Object.keys(dto),
        },
      );
      return tx.maintenanceIntervention.findUniqueOrThrow({
        where: { id: cost.interventionId },
        select: interventionSelect,
      });
    });
  }

  async deleteCostItem(
    id: number,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const cost = await tx.maintenanceCostItem.findFirst({
        where: { id, intervention: { ticket: this.branchWhere(actor) } },
        select: {
          id: true,
          interventionId: true,
          intervention: {
            select: { status: true, assignedToId: true, laborCost: true },
          },
        },
      });
      if (!cost) throw new NotFoundException('Ligne de coût introuvable');
      this.assertCanWork(cost.intervention, actor);
      this.assertCostEditable(cost.intervention.status);
      await tx.maintenanceCostItem.delete({ where: { id } });
      await this.refreshTotal(
        tx,
        cost.interventionId,
        cost.intervention.laborCost,
      );
      await this.audit(
        tx,
        actor.id,
        meta,
        'MAINTENANCE_COST_DELETED',
        'MaintenanceCostItem',
        id,
        {
          interventionId: cost.interventionId,
        },
      );
      return tx.maintenanceIntervention.findUniqueOrThrow({
        where: { id: cost.interventionId },
        select: interventionSelect,
      });
    });
  }

  async listEquipment(
    query: ListMaintenanceEquipmentQueryDto,
    actor: AuthenticatedUser,
  ) {
    const branchId = this.resolveBranchId(query.branchId, actor);
    const search = query.search?.trim();
    const where: Prisma.MaintenanceEquipmentWhereInput = {
      ...(branchId === undefined ? {} : { branchId }),
      ...(query.roomId === undefined ? {} : { roomId: query.roomId }),
      ...(query.spaceId === undefined ? {} : { spaceId: query.spaceId }),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.dueBefore === undefined
        ? {}
        : { nextMaintenanceAt: { lte: new Date(query.dueBefore) } }),
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { category: { contains: search } },
              { serialNumber: { contains: search } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.maintenanceEquipment.findMany({
        where,
        select: equipmentSelect,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.maintenanceEquipment.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async getEquipment(id: number, actor: AuthenticatedUser) {
    const equipment = await this.prisma.maintenanceEquipment.findFirst({
      where: { id, ...this.branchWhere(actor) },
      select: equipmentSelect,
    });
    if (!equipment) throw new NotFoundException('Équipement introuvable');
    return equipment;
  }

  async createEquipment(
    dto: CreateMaintenanceEquipmentDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const branchId = this.resolveBranchId(dto.branchId, actor, true);
    if (branchId === undefined) {
      throw new BadRequestException('branchId est obligatoire');
    }
    this.assertEquipmentLocation(dto.roomId, dto.spaceId);
    return this.withEquipmentConflict(() =>
      this.prisma.$transaction(async (tx) => {
        await this.assertActiveBranch(tx, branchId);
        await this.validateEquipmentLocation(
          tx,
          branchId,
          dto.roomId,
          dto.spaceId,
        );
        const equipment = await tx.maintenanceEquipment.create({
          data: {
            branchId,
            roomId: dto.roomId,
            spaceId: dto.spaceId,
            name: dto.name.trim(),
            category: dto.category?.trim() || null,
            manufacturer: dto.manufacturer?.trim() || null,
            model: dto.model?.trim() || null,
            serialNumber: dto.serialNumber?.trim() || null,
            installedAt: dto.installedAt ? new Date(dto.installedAt) : null,
            warrantyEndsAt: dto.warrantyEndsAt
              ? new Date(dto.warrantyEndsAt)
              : null,
            maintenanceIntervalDays: dto.maintenanceIntervalDays,
            nextMaintenanceAt: dto.nextMaintenanceAt
              ? new Date(dto.nextMaintenanceAt)
              : null,
            isActive: dto.isActive ?? true,
            notes: dto.notes?.trim() || null,
          },
          select: { id: true },
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'MAINTENANCE_EQUIPMENT_CREATED',
          'MaintenanceEquipment',
          equipment.id,
          {
            branchId,
            changedFields: Object.keys(dto),
          },
        );
        return tx.maintenanceEquipment.findUniqueOrThrow({
          where: { id: equipment.id },
          select: equipmentSelect,
        });
      }),
    );
  }

  async updateEquipment(
    id: number,
    dto: UpdateMaintenanceEquipmentDto,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Au moins un champ doit être fourni');
    }
    return this.withEquipmentConflict(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.maintenanceEquipment.findFirst({
          where: { id, ...this.branchWhere(actor) },
          select: { id: true, branchId: true, roomId: true, spaceId: true },
        });
        if (!current) throw new NotFoundException('Équipement introuvable');
        const roomId = dto.roomId === undefined ? current.roomId : dto.roomId;
        const spaceId =
          dto.spaceId === undefined ? current.spaceId : dto.spaceId;
        this.assertEquipmentLocation(roomId ?? undefined, spaceId ?? undefined);
        await this.validateEquipmentLocation(
          tx,
          current.branchId,
          roomId ?? undefined,
          spaceId ?? undefined,
        );
        await tx.maintenanceEquipment.update({
          where: { id },
          data: {
            ...(dto.roomId === undefined ? {} : { roomId: dto.roomId }),
            ...(dto.spaceId === undefined ? {} : { spaceId: dto.spaceId }),
            ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
            ...(dto.category === undefined
              ? {}
              : { category: dto.category?.trim() || null }),
            ...(dto.manufacturer === undefined
              ? {}
              : { manufacturer: dto.manufacturer?.trim() || null }),
            ...(dto.model === undefined
              ? {}
              : { model: dto.model?.trim() || null }),
            ...(dto.serialNumber === undefined
              ? {}
              : { serialNumber: dto.serialNumber?.trim() || null }),
            ...(dto.installedAt === undefined
              ? {}
              : {
                  installedAt: dto.installedAt
                    ? new Date(dto.installedAt)
                    : null,
                }),
            ...(dto.warrantyEndsAt === undefined
              ? {}
              : {
                  warrantyEndsAt: dto.warrantyEndsAt
                    ? new Date(dto.warrantyEndsAt)
                    : null,
                }),
            ...(dto.maintenanceIntervalDays === undefined
              ? {}
              : { maintenanceIntervalDays: dto.maintenanceIntervalDays }),
            ...(dto.nextMaintenanceAt === undefined
              ? {}
              : {
                  nextMaintenanceAt: dto.nextMaintenanceAt
                    ? new Date(dto.nextMaintenanceAt)
                    : null,
                }),
            ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
            ...(dto.notes === undefined
              ? {}
              : { notes: dto.notes?.trim() || null }),
          },
        });
        await this.audit(
          tx,
          actor.id,
          meta,
          'MAINTENANCE_EQUIPMENT_UPDATED',
          'MaintenanceEquipment',
          id,
          {
            changedFields: Object.keys(dto),
          },
        );
        return tx.maintenanceEquipment.findUniqueOrThrow({
          where: { id },
          select: equipmentSelect,
        });
      }),
    );
  }

  async equipmentHistory(id: number, actor: AuthenticatedUser) {
    const equipment = await this.prisma.maintenanceEquipment.findFirst({
      where: { id, ...this.branchWhere(actor) },
      select: { id: true, name: true, serialNumber: true },
    });
    if (!equipment) throw new NotFoundException('Équipement introuvable');
    const tickets = await this.prisma.maintenanceTicket.findMany({
      where: { equipmentId: id },
      select: ticketSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return { equipment, tickets };
  }

  async statistics(
    query: MaintenanceStatisticsQueryDto,
    actor: AuthenticatedUser,
  ) {
    const branchId = this.resolveBranchId(query.branchId, actor);
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    this.assertDateRange(from, to);
    const ticketWhere: Prisma.MaintenanceTicketWhereInput = {
      ...(branchId === undefined ? {} : { branchId }),
    };
    const interventionWhere: Prisma.MaintenanceInterventionWhereInput = {
      status: MaintenanceInterventionStatus.COMPLETED,
      ticket: branchId === undefined ? {} : { branchId },
      ...(from || to
        ? {
            completedAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
    };
    const [
      pendingTickets,
      inProgressInterventions,
      completedInterventions,
      urgentTickets,
      costs,
    ] = await Promise.all([
      this.prisma.maintenanceTicket.count({
        where: { ...ticketWhere, status: TicketStatus.OPEN },
      }),
      this.prisma.maintenanceIntervention.count({
        where: {
          status: MaintenanceInterventionStatus.IN_PROGRESS,
          ticket: branchId === undefined ? {} : { branchId },
        },
      }),
      this.prisma.maintenanceIntervention.count({ where: interventionWhere }),
      this.prisma.maintenanceTicket.count({
        where: {
          ...ticketWhere,
          priority: Priority.URGENT,
          status: { in: [TicketStatus.OPEN, TicketStatus.IN_PROGRESS] },
        },
      }),
      this.prisma.maintenanceIntervention.aggregate({
        where: interventionWhere,
        _sum: { totalCost: true },
      }),
    ]);
    return {
      pendingTickets,
      inProgressInterventions,
      completedInterventions,
      urgentTickets,
      totalInterventionCost: costs._sum.totalCost?.toString() ?? '0.00',
      period: { from: query.from ?? null, to: query.to ?? null },
    };
  }

  private async runPreventiveWorker() {
    try {
      const now = new Date();
      const dueEquipment = await this.prisma.maintenanceEquipment.findMany({
        where: {
          isActive: true,
          maintenanceIntervalDays: { gt: 0 },
          nextMaintenanceAt: { lte: now },
        },
        select: { id: true, branchId: true },
        orderBy: [{ nextMaintenanceAt: 'asc' }, { id: 'asc' }],
        take: 200,
      });
      const creatorByBranch = new Map<number, number | null>();
      for (const equipment of dueEquipment) {
        if (!creatorByBranch.has(equipment.branchId)) {
          const manager = await this.prisma.user.findFirst({
            where: {
              isActive: true,
              OR: [{ branchId: equipment.branchId }, { branchId: null }],
              role: {
                permissions: {
                  some: {
                    permission: { code: 'maintenance:manage' },
                  },
                },
              },
            },
            select: { id: true },
            orderBy: { id: 'asc' },
          });
          creatorByBranch.set(equipment.branchId, manager?.id ?? null);
        }
        const creatorId = creatorByBranch.get(equipment.branchId);
        if (creatorId === null || creatorId === undefined) {
          this.logger.warn(
            `No active maintenance manager found for branch ${equipment.branchId}; preventive work was not generated.`,
          );
          continue;
        }
        await this.generatePreventiveForEquipment(
          equipment.id,
          now,
          creatorId,
          {},
        );
      }
    } catch (error) {
      this.logger.error(
        `Preventive maintenance worker failed: ${this.errorMessage(error)}`,
      );
    }
  }

  private async generatePreventiveForEquipment(
    equipmentId: number,
    dueBefore: Date,
    creatorId: number,
    meta: RequestMeta,
  ): Promise<boolean> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const equipment = await tx.maintenanceEquipment.findFirst({
              where: {
                id: equipmentId,
                isActive: true,
                maintenanceIntervalDays: { gt: 0 },
                nextMaintenanceAt: { lte: dueBefore },
              },
              select: {
                id: true,
                branchId: true,
                roomId: true,
                spaceId: true,
                name: true,
                category: true,
                notes: true,
                maintenanceIntervalDays: true,
                nextMaintenanceAt: true,
              },
            });
            if (
              !equipment ||
              equipment.maintenanceIntervalDays === null ||
              equipment.maintenanceIntervalDays < 1 ||
              equipment.nextMaintenanceAt === null
            ) {
              return false;
            }
            const dueAt = equipment.nextMaintenanceAt;
            const existing = await tx.maintenanceIntervention.findUnique({
              where: {
                preventiveEquipmentId_preventiveDueAt: {
                  preventiveEquipmentId: equipment.id,
                  preventiveDueAt: dueAt,
                },
              },
              select: { id: true },
            });
            const nextMaintenanceAt = this.nextMaintenanceDate(
              dueAt,
              equipment.maintenanceIntervalDays,
              dueBefore,
            );
            if (existing) {
              await tx.maintenanceEquipment.update({
                where: { id: equipment.id },
                data: { nextMaintenanceAt },
              });
              return false;
            }

            const dueLabel = dueAt.toISOString().slice(0, 10);
            const ticket = await tx.maintenanceTicket.create({
              data: {
                branchId: equipment.branchId,
                roomId: equipment.roomId,
                spaceId: equipment.spaceId,
                equipmentId: equipment.id,
                title: `Entretien préventif - ${equipment.name}`,
                description: [
                  `Entretien périodique prévu le ${dueLabel}.`,
                  equipment.category
                    ? `Catégorie : ${equipment.category}.`
                    : null,
                  equipment.notes,
                ]
                  .filter((part): part is string => Boolean(part))
                  .join('\n'),
                priority: Priority.MEDIUM,
                status: TicketStatus.IN_PROGRESS,
                reportedById: creatorId,
              },
              select: { id: true },
            });
            const intervention = await tx.maintenanceIntervention.create({
              data: {
                ticketId: ticket.id,
                createdById: creatorId,
                status: MaintenanceInterventionStatus.PLANNED,
                scheduledFor: dueAt,
                observations:
                  'Intervention préventive générée automatiquement.',
                preventiveEquipmentId: equipment.id,
                preventiveDueAt: dueAt,
              },
              select: { id: true },
            });
            await tx.maintenanceEquipment.update({
              where: { id: equipment.id },
              data: { nextMaintenanceAt },
            });
            await this.audit(
              tx,
              creatorId,
              meta,
              'PREVENTIVE_MAINTENANCE_GENERATED',
              'MaintenanceIntervention',
              intervention.id,
              {
                equipmentId: equipment.id,
                ticketId: ticket.id,
                dueAt: dueLabel,
                nextMaintenanceAt: nextMaintenanceAt.toISOString(),
              },
            );
            return true;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          return false;
        }
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034' &&
          attempt < 2
        ) {
          continue;
        }
        throw error;
      }
    }
    return false;
  }

  private nextMaintenanceDate(dueAt: Date, intervalDays: number, cutoff: Date) {
    const next = new Date(dueAt);
    do {
      next.setUTCDate(next.getUTCDate() + intervalDays);
    } while (next <= cutoff);
    return next;
  }

  private errorMessage(error: unknown) {
    return error instanceof Error
      ? error.message
      : 'Unknown maintenance worker error';
  }

  private async findIntervention(
    id: number,
    actor: AuthenticatedUser,
    tx: Prisma.TransactionClient,
  ) {
    const intervention = await tx.maintenanceIntervention.findFirst({
      where: { id, ticket: this.branchWhere(actor) },
      select: {
        id: true,
        ticketId: true,
        assignedToId: true,
        status: true,
        laborCost: true,
        ticket: { select: { branchId: true } },
      },
    });
    if (!intervention) throw new NotFoundException('Intervention introuvable');
    return intervention;
  }

  private async assertTechnician(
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
            some: { permission: { code: 'maintenance:update' } },
          },
        },
      },
      select: { id: true },
    });
    if (!user) {
      throw new BadRequestException(
        'Technicien inactif, sans permission de maintenance ou hors branche',
      );
    }
  }

  private assertCanWork(
    intervention: { assignedToId: number | null },
    actor: AuthenticatedUser,
  ) {
    if (!this.canManage(actor) && intervention.assignedToId !== actor.id) {
      throw new ConflictException(
        'Cette intervention ne vous est pas assignée',
      );
    }
  }

  private assertCostEditable(status: MaintenanceInterventionStatus) {
    if (
      status === MaintenanceInterventionStatus.COMPLETED ||
      status === MaintenanceInterventionStatus.CANCELLED
    ) {
      throw new ConflictException(
        'Les coûts d’une intervention terminée ou annulée sont figés',
      );
    }
  }

  private async calculateTotal(
    tx: Prisma.TransactionClient,
    interventionId: number,
    laborCost: Prisma.Decimal,
  ) {
    const costs = await tx.maintenanceCostItem.findMany({
      where: { interventionId },
      select: { quantity: true, unitCost: true },
    });
    const total = costs.reduce(
      (sum, item) => sum.plus(item.quantity.mul(item.unitCost)),
      laborCost,
    );
    return total.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  }

  private async refreshTotal(
    tx: Prisma.TransactionClient,
    interventionId: number,
    laborCost: Prisma.Decimal,
  ) {
    const totalCost = await this.calculateTotal(tx, interventionId, laborCost);
    await tx.maintenanceIntervention.update({
      where: { id: interventionId },
      data: { totalCost },
    });
  }

  private async validateLocation(
    tx: Prisma.TransactionClient,
    branchId: number,
    roomId?: number,
    spaceId?: number,
    equipmentId?: number,
  ) {
    if (roomId) {
      const room = await tx.room.findFirst({
        where: { id: roomId, branchId },
        select: { id: true },
      });
      if (!room)
        throw new BadRequestException('Chambre introuvable dans cette branche');
    }
    if (spaceId) {
      const space = await tx.space.findFirst({
        where: { id: spaceId, branchId },
        select: { id: true },
      });
      if (!space)
        throw new BadRequestException('Zone introuvable dans cette branche');
    }
    if (equipmentId) {
      const equipment = await tx.maintenanceEquipment.findFirst({
        where: { id: equipmentId, branchId },
        select: { id: true },
      });
      if (!equipment)
        throw new BadRequestException(
          'Équipement introuvable dans cette branche',
        );
    }
  }

  private async assertActiveBranch(
    tx: Prisma.TransactionClient,
    branchId: number,
  ) {
    const branch = await tx.branch.findFirst({
      where: { id: branchId, isActive: true },
      select: { id: true },
    });
    if (!branch) {
      throw new BadRequestException('Branche introuvable ou inactive');
    }
  }

  private async withEquipmentConflict<T>(operation: () => Promise<T>) {
    try {
      return await operation();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ce numéro de série existe déjà dans cette branche',
        );
      }
      throw error;
    }
  }

  private async validateEquipmentLocation(
    tx: Prisma.TransactionClient,
    branchId: number,
    roomId?: number,
    spaceId?: number,
  ) {
    this.assertEquipmentLocation(roomId, spaceId);
    if (roomId) {
      const room = await tx.room.findFirst({
        where: { id: roomId, branchId },
        select: { id: true },
      });
      if (!room)
        throw new BadRequestException('Chambre introuvable dans cette branche');
    }
    if (spaceId) {
      const space = await tx.space.findFirst({
        where: { id: spaceId, branchId },
        select: { id: true },
      });
      if (!space)
        throw new BadRequestException('Zone introuvable dans cette branche');
    }
  }

  private assertTicketLocation(
    roomId?: number | null,
    spaceId?: number | null,
    equipmentId?: number | null,
  ) {
    if (!roomId && !spaceId && !equipmentId) {
      throw new BadRequestException(
        'La demande doit cibler une chambre, une zone ou un équipement',
      );
    }
  }

  private assertEquipmentLocation(
    roomId?: number | null,
    spaceId?: number | null,
  ) {
    if (Boolean(roomId) === Boolean(spaceId)) {
      throw new BadRequestException(
        'Un équipement doit être rattaché à une chambre ou à une zone',
      );
    }
  }

  private resolveBranchId(
    requested: number | undefined,
    actor: AuthenticatedUser,
    required = false,
  ) {
    if (actor.branchId !== null) {
      if (requested !== undefined && requested !== actor.branchId) {
        throw new BadRequestException(
          'La branche demandée ne correspond pas à votre compte',
        );
      }
      return actor.branchId;
    }
    if (required && requested === undefined) {
      throw new BadRequestException(
        'branchId est obligatoire pour un compte multi-branches',
      );
    }
    return requested;
  }

  private branchWhere(actor: AuthenticatedUser) {
    return actor.branchId === null ? {} : { branchId: actor.branchId };
  }

  private canManage(actor: AuthenticatedUser) {
    return actor.permissions.includes('maintenance:manage');
  }

  private assertDateRange(from?: Date, to?: Date) {
    if (from && to && from > to) {
      throw new BadRequestException(
        'La date de début doit précéder la date de fin',
      );
    }
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorId: number,
    meta: RequestMeta,
    action: string,
    entity: string,
    entityId: number,
    metadata?: Prisma.InputJsonObject,
  ) {
    await tx.auditLog.create({
      data: {
        userId: actorId,
        action,
        entity,
        entityId,
        ipAddress: meta.ipAddress,
        metadata,
      },
    });
  }
}
