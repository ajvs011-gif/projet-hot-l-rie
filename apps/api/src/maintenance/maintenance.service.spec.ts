import { BadRequestException, ConflictException } from '@nestjs/common';
import { Priority, TicketStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { MaintenanceService } from './maintenance.service';

const actor: AuthenticatedUser = {
  id: 12,
  email: 'technician@example.com',
  firstName: 'Tech',
  lastName: 'One',
  branchId: 3,
  role: 'MAINTENANCE',
  permissions: ['maintenance:read', 'maintenance:create', 'maintenance:update'],
};

describe('MaintenanceService', () => {
  it('refuses a ticket without a room, zone, or equipment', async () => {
    const transaction = jest.fn();
    const service = new MaintenanceService({
      $transaction: transaction,
    } as unknown as PrismaService);

    await expect(
      service.createTicket({ title: 'Climatisation en panne' }, actor, {}),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('scopes ticket listings to the authenticated branch', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const service = new MaintenanceService({
      $transaction: jest.fn((operations: Promise<unknown>[]) =>
        Promise.all(operations),
      ),
      maintenanceTicket: { findMany, count },
    } as unknown as PrismaService);

    await service.listTickets(
      {
        status: TicketStatus.OPEN,
        priority: Priority.HIGH,
        limit: 20,
        offset: 0,
      },
      actor,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          branchId: 3,
          status: TicketStatus.OPEN,
          priority: Priority.HIGH,
        },
        take: 20,
        skip: 0,
      }),
    );
  });

  it('prevents a technician from starting another technician’s intervention', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 5,
      ticketId: 8,
      assignedToId: 99,
      status: 'PLANNED',
      laborCost: 0,
      ticket: { branchId: 3 },
    });
    const update = jest.fn();
    const service = new MaintenanceService({
      $transaction: jest.fn((operation: (tx: unknown) => unknown) =>
        operation({ maintenanceIntervention: { findFirst, update } }),
      ),
    } as unknown as PrismaService);

    await expect(
      service.startIntervention(5, actor, {}),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });
});
