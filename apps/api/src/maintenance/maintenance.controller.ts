import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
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
import {
  CancelMaintenanceTicketDto,
  CreateMaintenanceTicketDto,
  ListMaintenanceTicketsQueryDto,
  MaintenanceStatisticsQueryDto,
  UpdateMaintenanceTicketDto,
} from './dto/ticket.dto';
import { GeneratePreventiveTasksDto } from './dto/preventive.dto';
import { MaintenanceService } from './maintenance.service';

function requestMeta(req: Request): RequestMeta {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}

@ApiTags('maintenance')
@ApiBearerAuth()
@Controller('maintenance')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Post('preventive/generate')
  @RequirePermissions('maintenance:manage')
  generatePreventiveTasks(
    @Body() dto: GeneratePreventiveTasksDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.generatePreventiveTasks(
      dto,
      actor,
      requestMeta(req),
    );
  }
  @Get('tickets')
  @RequirePermissions('maintenance:read')
  listTickets(
    @Query() query: ListMaintenanceTicketsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.maintenance.listTickets(query, actor);
  }

  @Post('tickets')
  @RequirePermissions('maintenance:create')
  createTicket(
    @Body() dto: CreateMaintenanceTicketDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.createTicket(dto, actor, requestMeta(req));
  }

  @Get('tickets/:id')
  @RequirePermissions('maintenance:read')
  getTicket(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.maintenance.getTicket(id, actor);
  }

  @Patch('tickets/:id')
  @RequirePermissions('maintenance:update')
  updateTicket(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMaintenanceTicketDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.updateTicket(id, dto, actor, requestMeta(req));
  }

  @Post('tickets/:id/cancel')
  @RequirePermissions('maintenance:create')
  cancelTicket(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelMaintenanceTicketDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.cancelTicket(id, dto, actor, requestMeta(req));
  }

  @Post('tickets/:id/close')
  @RequirePermissions('maintenance:manage')
  closeTicket(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.closeTicket(id, actor, requestMeta(req));
  }

  @Get('tickets/:id/interventions')
  @RequirePermissions('maintenance:read')
  listInterventions(
    @Param('id', ParseIntPipe) ticketId: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.maintenance.listInterventions(ticketId, actor);
  }

  @Post('tickets/:id/interventions')
  @RequirePermissions('maintenance:manage')
  createIntervention(
    @Param('id', ParseIntPipe) ticketId: number,
    @Body() dto: CreateMaintenanceInterventionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.createIntervention(
      ticketId,
      dto,
      actor,
      requestMeta(req),
    );
  }

  @Patch('interventions/:id')
  @RequirePermissions('maintenance:update')
  updateIntervention(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMaintenanceInterventionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.updateIntervention(
      id,
      dto,
      actor,
      requestMeta(req),
    );
  }

  @Post('interventions/:id/start')
  @RequirePermissions('maintenance:update')
  startIntervention(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.startIntervention(id, actor, requestMeta(req));
  }

  @Post('interventions/:id/complete')
  @RequirePermissions('maintenance:update')
  completeIntervention(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CompleteMaintenanceInterventionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.completeIntervention(
      id,
      dto,
      actor,
      requestMeta(req),
    );
  }

  @Post('interventions/:id/cancel')
  @RequirePermissions('maintenance:manage')
  cancelIntervention(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.cancelIntervention(id, actor, requestMeta(req));
  }

  @Post('interventions/:id/costs')
  @RequirePermissions('maintenance:update')
  createCostItem(
    @Param('id', ParseIntPipe) interventionId: number,
    @Body() dto: CreateMaintenanceCostItemDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.createCostItem(
      interventionId,
      dto,
      actor,
      requestMeta(req),
    );
  }

  @Patch('costs/:id')
  @RequirePermissions('maintenance:update')
  updateCostItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMaintenanceCostItemDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.updateCostItem(id, dto, actor, requestMeta(req));
  }

  @Delete('costs/:id')
  @RequirePermissions('maintenance:update')
  deleteCostItem(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.deleteCostItem(id, actor, requestMeta(req));
  }
  @Get('equipment')
  @RequirePermissions('maintenance:read')
  listEquipment(
    @Query() query: ListMaintenanceEquipmentQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.maintenance.listEquipment(query, actor);
  }

  @Post('equipment')
  @RequirePermissions('maintenance:manage')
  createEquipment(
    @Body() dto: CreateMaintenanceEquipmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.createEquipment(dto, actor, requestMeta(req));
  }

  @Get('equipment/:id/history')
  @RequirePermissions('maintenance:read')
  equipmentHistory(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.maintenance.equipmentHistory(id, actor);
  }

  @Get('equipment/:id')
  @RequirePermissions('maintenance:read')
  getEquipment(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.maintenance.getEquipment(id, actor);
  }

  @Patch('equipment/:id')
  @RequirePermissions('maintenance:manage')
  updateEquipment(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMaintenanceEquipmentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.maintenance.updateEquipment(id, dto, actor, requestMeta(req));
  }
  @Get('statistics')
  @RequirePermissions('maintenance:read')
  statistics(
    @Query() query: MaintenanceStatisticsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.maintenance.statistics(query, actor);
  }
}
