import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatChannelType, Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateChatChannelDto,
  ListChatQueryDto,
  SendChatMessageDto,
} from './dto/chat.dto';

const channelInclude = {
  members: {
    select: {
      joinedAt: true,
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          branchId: true,
        },
      },
    },
    orderBy: { userId: 'asc' as const },
  },
  messages: {
    take: 1,
    orderBy: { createdAt: 'desc' as const },
    select: {
      id: true,
      senderId: true,
      content: true,
      createdAt: true,
    },
  },
} satisfies Prisma.ChatChannelInclude;

@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  async listChannels(query: ListChatQueryDto, actor: AuthenticatedUser) {
    const where: Prisma.ChatChannelWhereInput = {
      members: { some: { userId: actor.id } },
    };
    const channels = await this.prisma.chatChannel.findMany({
      where,
      include: channelInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const items = channels
      .map(({ messages, ...channel }) => ({
        ...channel,
        lastMessage: messages[0] ?? null,
      }))
      .sort((a, b) => {
        const aTime =
          a.lastMessage?.createdAt.getTime() ?? a.createdAt.getTime();
        const bTime =
          b.lastMessage?.createdAt.getTime() ?? b.createdAt.getTime();
        return bTime - aTime || b.id - a.id;
      })
      .slice(query.offset, query.offset + query.limit);
    return {
      items,
      total: channels.length,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async createChannel(dto: CreateChatChannelDto, actor: AuthenticatedUser) {
    const type = dto.type ?? ChatChannelType.DIRECT;
    if (dto.participantIds.includes(actor.id)) {
      throw new BadRequestException(
        'Ne renseignez pas votre propre identifiant parmi les participants',
      );
    }
    if (type === ChatChannelType.DIRECT && dto.participantIds.length !== 1) {
      throw new BadRequestException(
        'Une conversation directe doit avoir un seul autre participant',
      );
    }
    if (type === ChatChannelType.GROUP && dto.participantIds.length < 2) {
      throw new BadRequestException(
        'Un groupe doit avoir au moins deux autres participants',
      );
    }
    if (type === ChatChannelType.GROUP && !dto.name?.trim()) {
      throw new BadRequestException('Le nom du groupe est obligatoire');
    }

    const participants = await this.prisma.user.findMany({
      where: { id: { in: dto.participantIds }, isActive: true },
      select: { id: true, branchId: true },
    });
    if (participants.length !== dto.participantIds.length) {
      throw new NotFoundException(
        'Un ou plusieurs participants sont introuvables ou désactivés',
      );
    }
    if (
      actor.branchId !== null &&
      participants.some(
        ({ branchId }) => branchId !== null && branchId !== actor.branchId,
      )
    ) {
      throw new ForbiddenException(
        'Vous ne pouvez discuter qu’avec des utilisateurs de votre branche',
      );
    }

    if (type === ChatChannelType.DIRECT) {
      const existing = await this.findDirectChannel(
        actor.id,
        dto.participantIds[0],
      );
      if (existing) return this.serializeChannel(existing);
    }

    const channel = await this.prisma.chatChannel.create({
      data: {
        type,
        name: type === ChatChannelType.GROUP ? dto.name!.trim() : null,
        members: {
          createMany: {
            data: [actor.id, ...dto.participantIds].map((userId) => ({
              userId,
            })),
          },
        },
      },
      include: channelInclude,
    });
    return this.serializeChannel(channel);
  }

  async listMessages(
    channelId: number,
    query: ListChatQueryDto,
    actor: AuthenticatedUser,
  ) {
    await this.assertMember(channelId, actor.id);
    const where = { channelId };
    const [messages, total] = await this.prisma.$transaction([
      this.prisma.chatMessage.findMany({
        where,
        include: {
          sender: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.chatMessage.count({ where }),
    ]);
    return {
      items: messages.reverse(),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async sendMessage(
    channelId: number,
    dto: SendChatMessageDto,
    actor: AuthenticatedUser,
  ) {
    await this.assertMember(channelId, actor.id);
    const content = dto.content.trim();
    if (!content)
      throw new BadRequestException('Le message ne peut pas être vide');
    return this.prisma.chatMessage.create({
      data: {
        channelId,
        senderId: actor.id,
        content,
      },
      include: {
        sender: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });
  }

  private async assertMember(channelId: number, userId: number) {
    const membership = await this.prisma.chatMember.findUnique({
      where: { channelId_userId: { channelId, userId } },
      select: { channelId: true },
    });
    if (!membership) throw new NotFoundException('Conversation introuvable');
  }

  private async findDirectChannel(actorId: number, participantId: number) {
    const candidates = await this.prisma.chatChannel.findMany({
      where: {
        type: ChatChannelType.DIRECT,
        members: { some: { userId: actorId } },
      },
      include: channelInclude,
      orderBy: { id: 'asc' },
    });
    return (
      candidates.find(
        ({ members }) =>
          members.length === 2 &&
          members.some(({ user }) => user.id === participantId),
      ) ?? null
    );
  }

  private serializeChannel<T extends { messages: unknown[] }>(channel: T) {
    const { messages, ...values } = channel;
    return { ...values, lastMessage: messages[0] ?? null };
  }
}
