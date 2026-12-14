import { Injectable, NotFoundException } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

type GeneratedPdf = { buffer: Buffer; filename: string };
type PdfDoc = InstanceType<typeof PDFDocument>;

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  async invoicePdf(
    id: number,
    actor: AuthenticatedUser,
  ): Promise<GeneratedPdf> {
    const invoice = await this.prisma.invoice.findFirst({
      where: {
        id,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: {
        number: true,
        status: true,
        subtotal: true,
        taxAmount: true,
        discountAmount: true,
        total: true,
        currency: true,
        issuedAt: true,
        createdAt: true,
        branch: {
          select: {
            name: true,
            code: true,
            address: true,
            city: true,
            phone: true,
            email: true,
            timezone: true,
          },
        },
        reservation: {
          select: {
            code: true,
            guest: {
              select: {
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
              },
            },
          },
        },
        posOrder: {
          select: {
            code: true,
            outlet: { select: { name: true } },
            servedBy: { select: { firstName: true, lastName: true } },
          },
        },
        items: {
          select: {
            itemType: true,
            description: true,
            quantity: true,
            unitPrice: true,
            total: true,
          },
          orderBy: { id: 'asc' },
        },
        payments: {
          select: {
            method: true,
            provider: true,
            reference: true,
            amount: true,
            paidAt: true,
          },
          orderBy: { paidAt: 'asc' },
        },
      },
    });
    if (!invoice) throw new NotFoundException('Facture introuvable');

    const document = new PDFDocument({
      size: 'A4',
      margins: { top: 44, bottom: 46, left: 48, right: 48 },
    });
    const done = this.collect(document);
    const left = 48;
    const contentWidth = 499;
    document.font('Helvetica').fillColor('#18212b');
    document
      .fontSize(19)
      .font('Helvetica-Bold')
      .text(invoice.branch.name, left, 44, { width: 300 });
    document.fontSize(10).font('Helvetica').fillColor('#56616f');
    const branchDetails = [
      invoice.branch.address,
      invoice.branch.city,
      invoice.branch.phone,
      invoice.branch.email,
    ]
      .filter((value): value is string => Boolean(value))
      .join(' · ');
    if (branchDetails)
      document.text(branchDetails, left, document.y + 5, { width: 315 });
    document
      .fillColor('#18212b')
      .font('Helvetica-Bold')
      .fontSize(21)
      .text('FACTURE', 390, 44, { width: 155, align: 'right' });
    document
      .font('Helvetica')
      .fontSize(11)
      .text(invoice.number, 365, 72, { width: 180, align: 'right' });
    document
      .fontSize(9)
      .fillColor('#56616f')
      .text(`Statut : ${invoice.status}`, 365, 90, {
        width: 180,
        align: 'right',
      });
    document.text(
      `Émise le : ${this.date(invoice.issuedAt ?? invoice.createdAt, invoice.branch.timezone)}`,
      365,
      105,
      {
        width: 180,
        align: 'right',
      },
    );
    document
      .moveTo(left, 145)
      .lineTo(left + contentWidth, 145)
      .strokeColor('#cbd2da')
      .stroke();

    let y = 160;
    document
      .fillColor('#56616f')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('FACTURÉ À', left, y);
    y += 17;
    document.fillColor('#18212b').font('Helvetica-Bold').fontSize(12);
    const guest = invoice.reservation?.guest;
    const billedName = guest
      ? `${guest.firstName} ${guest.lastName}`
      : (invoice.posOrder?.outlet.name ?? 'Client comptoir');
    document.text(billedName, left, y);
    y = document.y + 4;
    document.font('Helvetica').fontSize(9).fillColor('#56616f');
    const customerLine = [
      guest?.email,
      guest?.phone,
      invoice.reservation?.code
        ? `Réservation ${invoice.reservation.code}`
        : null,
      invoice.posOrder?.code,
    ]
      .filter((value): value is string => Boolean(value))
      .join(' · ');
    if (customerLine)
      document.text(customerLine, left, y, { width: contentWidth });
    y = document.y + 24;

    const tableHeader = () => {
      document.rect(left, y, contentWidth, 25).fill('#eef2f6');
      document.fillColor('#334155').font('Helvetica-Bold').fontSize(9);
      document.text('DÉSIGNATION', left + 8, y + 8, { width: 270 });
      document.text('QTÉ', left + 286, y + 8, { width: 40, align: 'right' });
      document.text('PRIX UNIT.', left + 333, y + 8, {
        width: 75,
        align: 'right',
      });
      document.text('TOTAL', left + 415, y + 8, { width: 75, align: 'right' });
      y += 25;
    };
    tableHeader();
    document.font('Helvetica').fontSize(9).fillColor('#18212b');
    for (const item of invoice.items) {
      const descriptionHeight = document.heightOfString(item.description, {
        width: 265,
      });
      const rowHeight = Math.max(27, descriptionHeight + 12);
      if (y + rowHeight > document.page.height - 150) {
        document.addPage();
        y = 48;
        tableHeader();
        document.font('Helvetica').fontSize(9).fillColor('#18212b');
      }
      document.text(item.description, left + 8, y + 8, { width: 265 });
      document.text(String(item.quantity), left + 286, y + 8, {
        width: 40,
        align: 'right',
      });
      document.text(
        this.money(item.unitPrice, invoice.currency),
        left + 333,
        y + 8,
        { width: 75, align: 'right' },
      );
      document.text(
        this.money(item.total, invoice.currency),
        left + 415,
        y + 8,
        { width: 75, align: 'right' },
      );
      document
        .moveTo(left, y + rowHeight)
        .lineTo(left + contentWidth, y + rowHeight)
        .strokeColor('#e3e7ec')
        .stroke();
      y += rowHeight;
    }

    y += 17;
    const totalsX = 340;
    const totalRow = (label: string, amount: Prisma.Decimal, bold = false) => {
      document
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(bold ? 12 : 9)
        .fillColor('#18212b');
      document.text(label, totalsX, y, { width: 90 });
      document.text(this.money(amount, invoice.currency), totalsX + 90, y, {
        width: 155,
        align: 'right',
      });
      y += bold ? 23 : 17;
    };
    totalRow('Sous-total', invoice.subtotal);
    if (invoice.taxAmount.gt(0)) totalRow('Taxes', invoice.taxAmount);
    if (invoice.discountAmount.gt(0))
      totalRow('Remise', invoice.discountAmount.neg());
    totalRow('TOTAL', invoice.total, true);

    if (invoice.payments.length) {
      y += 12;
      document
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#18212b')
        .text('PAIEMENTS ENREGISTRÉS', left, y);
      y = document.y + 7;
      for (const payment of invoice.payments) {
        const method = payment.provider
          ? `${payment.method} · ${payment.provider}`
          : payment.method;
        const line = `${this.date(payment.paidAt, invoice.branch.timezone)}  ${method}${payment.reference ? ` (${payment.reference})` : ''}`;
        document
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#56616f')
          .text(line, left, y, { width: 350 });
        document
          .fillColor('#18212b')
          .text(this.money(payment.amount, invoice.currency), 398, y, {
            width: 149,
            align: 'right',
          });
        y = Math.max(document.y, y + 13) + 4;
      }
    }
    document
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#738091')
      .text(
        'Merci de votre confiance.',
        left,
        Math.min(y + 20, document.page.height - 38),
        {
          width: contentWidth,
          align: 'center',
        },
      );
    document.end();
    return { buffer: await done, filename: `${invoice.number}.pdf` };
  }

  async receiptPdf(
    id: number,
    actor: AuthenticatedUser,
  ): Promise<GeneratedPdf> {
    const order = await this.prisma.posOrder.findFirst({
      where: {
        id,
        outlet: {
          ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
        },
      },
      select: {
        code: true,
        status: true,
        tableLabel: true,
        total: true,
        createdAt: true,
        reservation: {
          select: {
            code: true,
            guest: { select: { firstName: true, lastName: true } },
          },
        },
        servedBy: { select: { firstName: true, lastName: true } },
        outlet: {
          select: {
            name: true,
            branch: {
              select: {
                name: true,
                phone: true,
                currency: true,
                timezone: true,
              },
            },
          },
        },
        items: {
          select: {
            quantity: true,
            unitPrice: true,
            notes: true,
            menuItem: { select: { name: true } },
            product: { select: { name: true } },
          },
          orderBy: { id: 'asc' },
        },
        invoice: {
          select: {
            number: true,
            status: true,
            payments: {
              select: { method: true, provider: true, amount: true },
              orderBy: { paidAt: 'asc' },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Commande introuvable');
    const width = 226.77;
    const height = Math.max(
      290,
      230 +
        order.items.length * 45 +
        (order.invoice?.payments.length ?? 0) * 23,
    );
    const document = new PDFDocument({
      size: [width, height],
      margins: { top: 12, bottom: 12, left: 12, right: 12 },
    });
    const done = this.collect(document);
    const contentWidth = width - 24;
    document
      .font('Courier-Bold')
      .fontSize(12)
      .text(order.outlet.branch.name.toUpperCase(), 12, 14, {
        width: contentWidth,
        align: 'center',
      });
    document
      .font('Courier')
      .fontSize(9)
      .text(order.outlet.name, 12, document.y + 4, {
        width: contentWidth,
        align: 'center',
      });
    if (order.outlet.branch.phone)
      document.text(order.outlet.branch.phone, 12, document.y + 2, {
        width: contentWidth,
        align: 'center',
      });
    document.moveDown(0.4);
    this.dashLine(document, contentWidth);
    document
      .font('Courier-Bold')
      .fontSize(11)
      .text('TICKET DE CAISSE', 12, document.y + 8, {
        width: contentWidth,
        align: 'center',
      });
    document
      .font('Courier')
      .fontSize(8)
      .text(`Commande : ${order.code}`, 12, document.y + 7, {
        width: contentWidth,
      });
    document.text(
      this.date(order.createdAt, order.outlet.branch.timezone),
      12,
      document.y + 3,
      { width: contentWidth },
    );
    if (order.tableLabel)
      document.text(`Table : ${order.tableLabel}`, 12, document.y + 3, {
        width: contentWidth,
      });
    if (order.reservation) {
      const guestName = order.reservation.guest
        ? `${order.reservation.guest.firstName} ${order.reservation.guest.lastName}`
        : '';
      document.text(
        `Séjour : ${order.reservation.code}${guestName ? ` · ${guestName}` : ''}`,
        12,
        document.y + 3,
        { width: contentWidth },
      );
    }
    this.dashLine(document, contentWidth);
    for (const item of order.items) {
      const title = item.menuItem?.name ?? item.product?.name ?? 'Article';
      document
        .font('Courier-Bold')
        .fontSize(8)
        .text(title, 12, document.y + 8, { width: contentWidth });
      const line = `${item.quantity} x ${this.money(item.unitPrice, order.outlet.branch.currency)}`;
      const total = this.money(
        item.unitPrice.mul(item.quantity),
        order.outlet.branch.currency,
      );
      document
        .font('Courier')
        .fontSize(8)
        .text(line, 12, document.y + 2, { width: contentWidth - 75 });
      document.text(total, 12, document.y - 10, {
        width: contentWidth,
        align: 'right',
      });
      if (item.notes)
        document.fontSize(7).text(`Note: ${item.notes}`, 12, document.y + 3, {
          width: contentWidth,
        });
    }
    this.dashLine(document, contentWidth);
    document
      .font('Courier-Bold')
      .fontSize(10)
      .text('TOTAL', 12, document.y + 8, { width: contentWidth - 90 });
    document.text(
      this.money(order.total, order.outlet.branch.currency),
      12,
      document.y - 12,
      { width: contentWidth, align: 'right' },
    );
    if (order.invoice) {
      document
        .font('Courier')
        .fontSize(8)
        .text(
          `Facture : ${order.invoice.number} (${order.invoice.status})`,
          12,
          document.y + 5,
          { width: contentWidth },
        );
      for (const payment of order.invoice.payments) {
        const paymentType = payment.provider
          ? `${payment.method}/${payment.provider}`
          : payment.method;
        document.text(
          `${paymentType}  ${this.money(payment.amount, order.outlet.branch.currency)}`,
          12,
          document.y + 3,
          { width: contentWidth },
        );
      }
    }
    this.dashLine(document, contentWidth);
    document
      .font('Courier')
      .fontSize(8)
      .text('Merci et à bientôt !', 12, document.y + 8, {
        width: contentWidth,
        align: 'center',
      });
    document.end();
    return { buffer: await done, filename: `${order.code}-ticket.pdf` };
  }

  async purchaseOrderPdf(
    id: number,
    actor: AuthenticatedUser,
  ): Promise<GeneratedPdf> {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: {
        id,
        ...(actor.branchId === null ? {} : { branchId: actor.branchId }),
      },
      select: {
        code: true,
        status: true,
        currency: true,
        subtotal: true,
        expectedAt: true,
        issuedAt: true,
        createdAt: true,
        notes: true,
        branch: {
          select: {
            name: true,
            address: true,
            city: true,
            phone: true,
            email: true,
            timezone: true,
          },
        },
        supplier: {
          select: {
            name: true,
            contactName: true,
            email: true,
            phone: true,
            address: true,
          },
        },
        createdBy: { select: { firstName: true, lastName: true } },
        items: {
          select: {
            quantityOrdered: true,
            quantityReceived: true,
            unitCost: true,
            lineTotal: true,
            product: { select: { sku: true, name: true } },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!order) throw new NotFoundException('Bon de commande introuvable');

    const document = new PDFDocument({
      size: 'A4',
      margins: { top: 44, bottom: 46, left: 48, right: 48 },
    });
    const done = this.collect(document);
    const left = 48;
    const contentWidth = 499;
    document
      .font('Helvetica-Bold')
      .fontSize(18)
      .fillColor('#18212b')
      .text(order.branch.name, left, 44, { width: 300 });
    document.font('Helvetica').fontSize(9).fillColor('#56616f');
    const branchInfo = [
      order.branch.address,
      order.branch.city,
      order.branch.phone,
      order.branch.email,
    ]
      .filter((value): value is string => Boolean(value))
      .join(' · ');
    if (branchInfo)
      document.text(branchInfo, left, document.y + 5, { width: 310 });
    document
      .font('Helvetica-Bold')
      .fontSize(18)
      .fillColor('#18212b')
      .text('BON DE COMMANDE', 340, 44, { width: 205, align: 'right' });
    document
      .font('Helvetica')
      .fontSize(10)
      .text(order.code, 340, 70, { width: 205, align: 'right' });
    document
      .fontSize(9)
      .fillColor('#56616f')
      .text(`Statut : ${order.status}`, 340, 87, {
        width: 205,
        align: 'right',
      });
    document.text(
      `Créé le : ${this.date(order.createdAt, order.branch.timezone)}`,
      340,
      101,
      { width: 205, align: 'right' },
    );
    if (order.expectedAt)
      document.text(
        `Livraison souhaitée : ${this.date(order.expectedAt, order.branch.timezone)}`,
        340,
        115,
        { width: 205, align: 'right' },
      );
    document
      .moveTo(left, 145)
      .lineTo(left + contentWidth, 145)
      .strokeColor('#cbd2da')
      .stroke();

    let y = 162;
    document
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#56616f')
      .text('FOURNISSEUR', left, y);
    y += 16;
    document
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#18212b')
      .text(order.supplier.name, left, y);
    y = document.y + 5;
    document.font('Helvetica').fontSize(9).fillColor('#56616f');
    const supplierInfo = [
      order.supplier.contactName,
      order.supplier.address,
      order.supplier.phone,
      order.supplier.email,
    ]
      .filter((value): value is string => Boolean(value))
      .join(' · ');
    if (supplierInfo)
      document.text(supplierInfo, left, y, { width: contentWidth });
    y = document.y + 23;

    const drawHeader = () => {
      document.rect(left, y, contentWidth, 25).fill('#eef2f6');
      document.font('Helvetica-Bold').fontSize(9).fillColor('#334155');
      document.text('ARTICLE', left + 8, y + 8, { width: 260 });
      document.text('QTÉ', left + 276, y + 8, { width: 45, align: 'right' });
      document.text('REÇUE', left + 327, y + 8, { width: 50, align: 'right' });
      document.text('PU', left + 383, y + 8, { width: 50, align: 'right' });
      document.text('TOTAL', left + 439, y + 8, { width: 52, align: 'right' });
      y += 25;
    };
    drawHeader();
    for (const item of order.items) {
      const description = `${item.product.sku} · ${item.product.name}`;
      const rowHeight = Math.max(
        26,
        document.heightOfString(description, { width: 255 }) + 10,
      );
      if (y + rowHeight > document.page.height - 140) {
        document.addPage();
        y = 48;
        drawHeader();
      }
      document
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#18212b')
        .text(description, left + 8, y + 8, { width: 255 });
      document.text(String(item.quantityOrdered), left + 276, y + 8, {
        width: 45,
        align: 'right',
      });
      document.text(String(item.quantityReceived), left + 327, y + 8, {
        width: 50,
        align: 'right',
      });
      document.text(
        this.money(item.unitCost, order.currency),
        left + 383,
        y + 8,
        { width: 50, align: 'right' },
      );
      document.text(
        this.money(item.lineTotal, order.currency),
        left + 439,
        y + 8,
        { width: 52, align: 'right' },
      );
      document
        .moveTo(left, y + rowHeight)
        .lineTo(left + contentWidth, y + rowHeight)
        .strokeColor('#e3e7ec')
        .stroke();
      y += rowHeight;
    }
    y += 18;
    document
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#18212b')
      .text('TOTAL COMMANDE', 320, y, { width: 110 });
    document.text(this.money(order.subtotal, order.currency), 430, y, {
      width: 117,
      align: 'right',
    });
    if (order.notes) {
      y += 40;
      document.font('Helvetica-Bold').fontSize(9).text('Notes', left, y);
      document
        .font('Helvetica')
        .fontSize(9)
        .text(order.notes, left, y + 14, { width: contentWidth });
    }
    const creator = order.createdBy
      ? `${order.createdBy.firstName} ${order.createdBy.lastName}`
      : '';
    if (creator)
      document
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#738091')
        .text(
          `Établi par ${creator}`,
          left,
          Math.min(document.y + 30, document.page.height - 38),
          { width: contentWidth, align: 'right' },
        );
    document.end();
    return { buffer: await done, filename: `${order.code}.pdf` };
  }

  private collect(document: PdfDoc): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      document.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      document.on('end', () => resolve(Buffer.concat(chunks)));
      document.on('error', reject);
    });
  }

  private date(date: Date, timezone: string) {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: timezone || 'Africa/Abidjan',
    }).format(date);
  }

  private money(value: Prisma.Decimal | number, currency: string) {
    const amount = typeof value === 'number' ? value : value.toNumber();
    const fixed = amount.toFixed(2).replace(/\.00$/, '');
    const [integer, decimals] = fixed.split('.');
    const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return `${grouped}${decimals ? `,${decimals}` : ''} ${currency}`;
  }

  private dashLine(document: PdfDoc, width: number) {
    document
      .moveDown(0.4)
      .font('Courier')
      .fontSize(8)
      .fillColor('#6b7280')
      .text('-'.repeat(Math.floor(width / 5)), 12, document.y, { width });
  }
}
