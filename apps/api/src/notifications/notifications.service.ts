import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  NotificationChannel,
  NotificationStatus,
  Prisma,
} from '@prisma/client';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { AuthenticatedUser, RequestMeta } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { ListNotificationsQueryDto } from './dto/notification.dto';

const notificationSelect = {
  id: true,
  channel: true,
  recipient: true,
  subject: true,
  body: true,
  status: true,
  templateKey: true,
  error: true,
  attempts: true,
  nextAttemptAt: true,
  sentAt: true,
  reservationId: true,
  createdAt: true,
  reservation: {
    select: {
      code: true,
      branch: { select: { id: true, code: true, name: true } },
    },
  },
} satisfies Prisma.NotificationSelect;

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly mailer: Transporter | null;
  private worker: NodeJS.Timeout | undefined;
  private lastReminderScanAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const host = this.config.get<string>('SMTP_HOST');
    const port = this.config.get<number>('SMTP_PORT', 587);
    const secure = this.config.get<string>('SMTP_SECURE', 'false') === 'true';
    const user = this.config.get<string>('SMTP_USER');
    const password = this.config.get<string>('SMTP_PASSWORD');
    this.mailer = host
      ? nodemailer.createTransport({
          host,
          port,
          secure,
          ...(user && password ? { auth: { user, pass: password } } : {}),
        })
      : null;
  }

  onModuleInit() {
    if (!this.configuredChannels().length) {
      this.logger.warn(
        'Aucun transport e-mail/WhatsApp configuré ; la file reste en attente.',
      );
      return;
    }
    this.worker = setInterval(() => void this.processQueue(), 15_000);
    this.worker.unref();
    void this.processQueue();
  }

  onModuleDestroy() {
    if (this.worker) clearInterval(this.worker);
  }

  async queueReservationEvent(
    tx: Prisma.TransactionClient,
    reservationId: number,
    templateKey:
      | 'RESERVATION_RECEIVED'
      | 'RESERVATION_CONFIRMED'
      | 'RESERVATION_CANCELLED'
      | 'REMINDER_24H',
  ) {
    const reservation = await tx.reservation.findUnique({
      where: { id: reservationId },
      select: {
        id: true,
        code: true,
        checkInDate: true,
        checkOutDate: true,
        status: true,
        guest: {
          select: { firstName: true, lastName: true, email: true, phone: true },
        },
        branch: { select: { name: true } },
      },
    });
    if (!reservation) return;
    const dates = `du ${this.calendarDate(reservation.checkInDate)} au ${this.calendarDate(reservation.checkOutDate)}`;
    const intro: Record<typeof templateKey, string> = {
      RESERVATION_RECEIVED: `Nous avons reçu votre demande de réservation ${reservation.code} (${dates}). Notre équipe vous contactera après vérification.`,
      RESERVATION_CONFIRMED: `Votre réservation ${reservation.code} est confirmée (${dates}) à ${reservation.branch.name}.`,
      RESERVATION_CANCELLED: `Votre réservation ${reservation.code} (${dates}) a été annulée. Contactez l'hôtel si cette annulation ne correspond pas à votre demande.`,
      REMINDER_24H: `Rappel : nous vous attendons demain pour la réservation ${reservation.code}, du ${this.calendarDate(reservation.checkInDate)} au ${this.calendarDate(reservation.checkOutDate)}, à ${reservation.branch.name}.`,
    };
    const message = `Bonjour ${reservation.guest.firstName},\n\n${intro[templateKey]}\n\n${reservation.branch.name}`;
    const notifications: Array<{
      channel: NotificationChannel;
      recipient: string;
      subject: string | null;
    }> = [];
    if (reservation.guest.email) {
      notifications.push({
        channel: NotificationChannel.EMAIL,
        recipient: reservation.guest.email,
        subject: this.subject(templateKey, reservation.code),
      });
    }
    if (reservation.guest.phone) {
      notifications.push({
        channel: NotificationChannel.WHATSAPP,
        recipient: reservation.guest.phone,
        subject: null,
      });
    }
    for (const notification of notifications) {
      const dedupeKey = `reservation:${reservation.id}:${templateKey}:${notification.channel}`;
      const exists = await tx.notification.findUnique({
        where: { dedupeKey },
        select: { id: true },
      });
      if (exists) continue;
      await tx.notification.create({
        data: {
          ...notification,
          body: message,
          templateKey,
          reservationId,
          dedupeKey,
        },
      });
    }
  }

  async list(query: ListNotificationsQueryDto, actor: AuthenticatedUser) {
    const where: Prisma.NotificationWhereInput = {
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(actor.branchId === null
        ? {}
        : { reservation: { branchId: actor.branchId } }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        select: notificationSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async get(id: number, actor: AuthenticatedUser) {
    const notification = await this.prisma.notification.findFirst({
      where: {
        id,
        ...(actor.branchId === null
          ? {}
          : { reservation: { branchId: actor.branchId } }),
      },
      select: notificationSelect,
    });
    if (!notification) throw new NotFoundException('Notification introuvable');
    return notification;
  }

  async retry(id: number, actor: AuthenticatedUser, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const notification = await tx.notification.findFirst({
        where: {
          id,
          ...(actor.branchId === null
            ? {}
            : { reservation: { branchId: actor.branchId } }),
        },
        select: {
          id: true,
          status: true,
          reservationId: true,
          templateKey: true,
        },
      });
      if (!notification)
        throw new NotFoundException('Notification introuvable');
      if (notification.status !== NotificationStatus.FAILED) {
        throw new ConflictException(
          'Seule une notification en échec peut être relancée',
        );
      }
      await tx.notification.update({
        where: { id },
        data: {
          status: NotificationStatus.PENDING,
          attempts: 0,
          error: null,
          lockedAt: null,
          nextAttemptAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          userId: actor.id,
          action: 'NOTIFICATION_RETRY_QUEUED',
          entity: 'Notification',
          entityId: id,
          ipAddress: meta.ipAddress,
          metadata: {
            reservationId: notification.reservationId,
            templateKey: notification.templateKey,
          },
        },
      });
      return tx.notification.findUniqueOrThrow({
        where: { id },
        select: notificationSelect,
      });
    });
  }

  private async processQueue() {
    try {
      const now = Date.now();
      if (now - this.lastReminderScanAt > 30 * 60_000) {
        this.lastReminderScanAt = now;
        await this.queueUpcomingReminders();
      }
      const channels = this.configuredChannels();
      if (!channels.length) return;
      for (let count = 0; count < 20; count += 1) {
        const delivered = await this.deliverNext(channels);
        if (!delivered) break;
      }
    } catch (error) {
      this.logger.error(
        `Notification worker failed: ${this.errorMessage(error)}`,
      );
    }
  }

  private async queueUpcomingReminders() {
    const now = new Date();
    const from = new Date(now.getTime() + 23 * 60 * 60_000);
    const to = new Date(now.getTime() + 25 * 60 * 60_000);
    const reservations = await this.prisma.reservation.findMany({
      where: {
        status: 'CONFIRMED',
        checkInDate: { gte: from, lte: to },
      },
      select: { id: true },
      take: 100,
      orderBy: { checkInDate: 'asc' },
    });
    for (const reservation of reservations) {
      await this.prisma.$transaction((tx) =>
        this.queueReservationEvent(tx, reservation.id, 'REMINDER_24H'),
      );
    }
  }

  private async deliverNext(channels: NotificationChannel[]) {
    const staleLock = new Date(Date.now() - 5 * 60_000);
    const notification = await this.prisma.notification.findFirst({
      where: {
        status: NotificationStatus.PENDING,
        channel: { in: channels },
        nextAttemptAt: { lte: new Date() },
        OR: [{ lockedAt: null }, { lockedAt: { lt: staleLock } }],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        channel: true,
        recipient: true,
        subject: true,
        body: true,
        attempts: true,
      },
    });
    if (!notification) return false;
    const claimed = await this.prisma.notification.updateMany({
      where: {
        id: notification.id,
        status: NotificationStatus.PENDING,
        OR: [{ lockedAt: null }, { lockedAt: { lt: staleLock } }],
      },
      data: { lockedAt: new Date(), attempts: { increment: 1 } },
    });
    if (!claimed.count) return true;

    try {
      if (notification.channel === NotificationChannel.EMAIL) {
        await this.sendEmail(
          notification.recipient,
          notification.subject,
          notification.body,
        );
      } else if (notification.channel === NotificationChannel.WHATSAPP) {
        await this.sendWhatsApp(notification.recipient, notification.body);
      }
      await this.prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: NotificationStatus.SENT,
          sentAt: new Date(),
          error: null,
          lockedAt: null,
        },
      });
    } catch (error) {
      const attempts = notification.attempts + 1;
      const exhausted = attempts >= 5;
      const delayMinutes = [1, 5, 15, 60][Math.min(attempts - 1, 3)];
      await this.prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: exhausted
            ? NotificationStatus.FAILED
            : NotificationStatus.PENDING,
          error: this.errorMessage(error).slice(0, 255),
          nextAttemptAt: exhausted
            ? new Date()
            : new Date(Date.now() + delayMinutes * 60_000),
          lockedAt: null,
        },
      });
      this.logger.warn(
        `Notification ${notification.id} delivery failed (${attempts}/5).`,
      );
    }
    return true;
  }

  private async sendEmail(
    recipient: string,
    subject: string | null,
    body: string,
  ) {
    if (!this.mailer) throw new Error('SMTP n’est pas configuré');
    const from =
      this.config.get<string>('SMTP_FROM') ||
      this.config.get<string>('SMTP_USER');
    if (!from) throw new Error('SMTP_FROM doit être configuré');
    await this.mailer.sendMail({
      from,
      to: recipient,
      subject: subject || 'Message du Boutique Hotel Pavillon',
      text: body,
    });
  }

  private async sendWhatsApp(recipient: string, body: string) {
    const token = this.config.get<string>('WHATSAPP_ACCESS_TOKEN');
    const phoneNumberId = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID');
    const version = this.config.get<string>('WHATSAPP_API_VERSION');
    if (!token || !phoneNumberId || !version)
      throw new Error('WhatsApp Cloud API n’est pas entièrement configurée');
    const template = this.config.get<string>('WHATSAPP_TEMPLATE_NAME');
    const language = this.config.get<string>(
      'WHATSAPP_TEMPLATE_LANGUAGE',
      'fr',
    );
    const payload = template
      ? {
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'template',
          template: {
            name: template,
            language: { code: language },
            components: [
              {
                type: 'body',
                parameters: [{ type: 'text', text: body.slice(0, 1024) }],
              },
            ],
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'text',
          text: { body: body.slice(0, 4096) },
        };
    const response = await fetch(
      `https://graph.facebook.com/${version}/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
    );
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(
        `WhatsApp Cloud API (${response.status}): ${detail.slice(0, 180)}`,
      );
    }
  }

  private configuredChannels() {
    const channels: NotificationChannel[] = [];
    if (
      this.mailer &&
      (this.config.get<string>('SMTP_FROM') ||
        this.config.get<string>('SMTP_USER'))
    ) {
      channels.push(NotificationChannel.EMAIL);
    }
    if (
      this.config.get<string>('WHATSAPP_ACCESS_TOKEN') &&
      this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID') &&
      this.config.get<string>('WHATSAPP_API_VERSION')
    ) {
      channels.push(NotificationChannel.WHATSAPP);
    }
    return channels;
  }

  private subject(templateKey: string, code: string) {
    if (templateKey === 'RESERVATION_CONFIRMED')
      return `Réservation confirmée — ${code}`;
    if (templateKey === 'RESERVATION_CANCELLED')
      return `Annulation de la réservation — ${code}`;
    if (templateKey === 'REMINDER_24H')
      return `Rappel de votre séjour — ${code}`;
    return `Demande de réservation reçue — ${code}`;
  }

  private calendarDate(date: Date) {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(date);
  }

  private errorMessage(error: unknown) {
    return error instanceof Error
      ? error.message
      : 'Erreur inconnue lors de l’envoi';
  }
}
