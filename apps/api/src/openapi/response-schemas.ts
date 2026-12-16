import type { OpenAPIObject } from '@nestjs/swagger';
import type {
  ParameterObject,
  ReferenceObject,
  SchemaObject,
} from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';

const id: SchemaObject = { type: 'integer', example: 1 };
const text: SchemaObject = { type: 'string', example: 'Exemple' };
const date: SchemaObject = {
  type: 'string',
  format: 'date-time',
  nullable: true,
};
const money: SchemaObject = {
  oneOf: [{ type: 'number' }, { type: 'string' }],
  example: '25000.00',
};
const bool: SchemaObject = { type: 'boolean', example: true };

function object(properties: Record<string, SchemaObject>): SchemaObject {
  return { type: 'object', properties };
}

function array(items: SchemaObject): SchemaObject {
  return { type: 'array', items };
}

const branch = object({ id, code: text, name: text });
const chatMessage = object({
  id,
  channelId: id,
  senderId: id,
  content: text,
  createdAt: date,
  sender: object({ id, firstName: text, lastName: text }),
});
const chatLastMessage = object({
  id,
  senderId: id,
  content: text,
  createdAt: date,
});
const chatChannel = object({
  id,
  type: text,
  name: { type: 'string', nullable: true },
  createdAt: date,
  members: array(
    object({
      joinedAt: date,
      user: object({ id, firstName: text, lastName: text, branchId: id }),
    }),
  ),
  lastMessage: { ...chatLastMessage, nullable: true },
});
const pagination = {
  total: { type: 'integer', example: 42 },
  limit: { type: 'integer', example: 50 },
  offset: { type: 'integer', example: 0 },
};
const user = object({
  id,
  email: { type: 'string', format: 'email' },
  firstName: text,
  lastName: text,
  phone: text,
  isActive: bool,
  branchId: id,
  role: object({ id, name: text, description: text }),
  createdAt: date,
  lastLoginAt: date,
});
const guest = object({
  id,
  firstName: text,
  lastName: text,
  email: text,
  phone: text,
  nationality: text,
  dateOfBirth: { type: 'string', format: 'date' },
  address: text,
  notes: text,
  createdAt: date,
  updatedAt: date,
});
const reservation = object({
  id,
  code: text,
  branchId: id,
  status: text,
  source: text,
  checkInDate: { type: 'string', format: 'date-time' },
  checkOutDate: { type: 'string', format: 'date-time' },
  adults: id,
  children: id,
  totalAmount: money,
  commercialPartnerId: id,
  commercialPartner: object({ id, name: text, type: text }),
  commercialCommission: object({
    id,
    rate: money,
    amount: money,
    status: text,
  }),
  notes: text,
  cancelledAt: date,
  cancellationReason: text,
  createdAt: date,
  guest: object({
    id,
    firstName: text,
    lastName: text,
    email: text,
    phone: text,
  }),
  rooms: array(
    object({
      id,
      roomTypeId: id,
      roomId: id,
      checkInDate: date,
      checkOutDate: date,
      nightlyRate: money,
      roomType: object({ id, name: text }),
      room: object({ id, number: text }),
    }),
  ),
});
const roomType = object({
  id,
  branchId: id,
  name: text,
  description: text,
  capacity: id,
  basePrice: money,
  amenities: { type: 'array', items: { type: 'string' } },
  isActive: bool,
  createdAt: date,
  updatedAt: date,
  branch: object({ code: text, name: text, currency: text }),
  roomCount: id,
});
const room = object({
  id,
  branchId: id,
  roomTypeId: id,
  number: text,
  pavilionId: id,
  floor: id,
  housekeepingStatus: text,
  isOutOfService: bool,
  createdAt: date,
  updatedAt: date,
  roomType: object({
    id,
    name: text,
    capacity: id,
    basePrice: money,
    isActive: bool,
  }),
  pavilion: object({ id, code: text, name: text }),
  branch,
});
const housekeepingTask = object({
  id,
  roomId: id,
  assignedToId: id,
  type: text,
  status: text,
  priority: text,
  notes: text,
  scheduledFor: date,
  startedAt: date,
  completedAt: date,
  createdAt: date,
  updatedAt: date,
  room: object({
    id,
    number: text,
    floor: id,
    housekeepingStatus: text,
    isOutOfService: bool,
    roomType: object({ id, name: text }),
    pavilion: object({ id, code: text, name: text }),
    branch,
  }),
  assignedTo: object({ id, firstName: text, lastName: text, email: text }),
});
const space = object({
  id,
  branchId: id,
  pavilionId: id,
  type: text,
  name: text,
  floor: id,
  capacity: id,
  halfDayRate: money,
  fullDayRate: money,
  isActive: bool,
  branch: object({ id, code: text, name: text, currency: text }),
  pavilion: object({ id, code: text, name: text }),
});
const eventBooking = object({
  id,
  code: text,
  branchId: id,
  spaceId: id,
  guestId: id,
  title: text,
  organizerName: text,
  companyName: text,
  status: text,
  startAt: date,
  endAt: date,
  attendees: id,
  setup: text,
  price: money,
  notes: text,
  createdById: id,
  createdAt: date,
  updatedAt: date,
  branch: object({ id, code: text, name: text, currency: text }),
  space: object({
    id,
    name: text,
    type: text,
    floor: id,
    capacity: id,
    pavilion: object({ id, code: text, name: text }),
  }),
  guest: object({
    id,
    firstName: text,
    lastName: text,
    email: text,
    phone: text,
  }),
  createdBy: object({ id, firstName: text, lastName: text, email: text }),
});
const attendance = object({
  id,
  userId: id,
  branchId: id,
  clockIn: date,
  clockOut: date,
  clockInLat: { type: 'number', nullable: true },
  clockInLng: { type: 'number', nullable: true },
  clockOutLat: { type: 'number', nullable: true },
  clockOutLng: { type: 'number', nullable: true },
  clockInInZone: { type: 'boolean', nullable: true },
  createdAt: date,
  user: object({ id, firstName: text, lastName: text, email: text }),
  branch,
  distanceMeters: { type: 'number', nullable: true },
});
const invoice = object({
  id,
  number: text,
  branchId: id,
  reservationId: id,
  posOrderId: id,
  status: text,
  subtotal: money,
  taxAmount: money,
  discountAmount: money,
  total: money,
  currency: text,
  issuedAt: date,
  createdAt: date,
  branch,
  reservation: object({
    id,
    code: text,
    guest: object({ id, firstName: text, lastName: text }),
  }),
  items: array(
    object({
      id,
      itemType: text,
      description: text,
      quantity: { type: 'number' },
      unitPrice: money,
      taxRate: money,
      total: money,
    }),
  ),
  payments: array(
    object({
      id,
      method: text,
      provider: text,
      amount: money,
      reference: text,
      paidAt: date,
    }),
  ),
});
const payment = object({
  id,
  invoiceId: id,
  method: text,
  provider: text,
  amount: money,
  reference: text,
  paidAt: date,
  createdAt: date,
  invoice: object({
    id,
    number: text,
    branchId: id,
    status: text,
    total: money,
    currency: text,
  }),
  receivedBy: object({ id, firstName: text, lastName: text, email: text }),
});
const notification = object({
  id,
  channel: text,
  recipient: text,
  subject: text,
  body: text,
  status: text,
  templateKey: text,
  error: text,
  attempts: id,
  nextAttemptAt: date,
  sentAt: date,
  reservationId: id,
  createdAt: date,
  reservation: object({ code: text, branch }),
});
const boutiqueSale = object({
  id,
  code: text,
  outletId: id,
  status: text,
  reservationId: id,
  servedById: id,
  total: money,
  createdAt: date,
  outlet: object({ id, name: text, branchId: id }),
  reservation: object({ id, code: text, status: text }),
  servedBy: object({ id, firstName: text, lastName: text }),
  invoice: object({ id, number: text, status: text, total: money }),
  items: array(
    object({
      id,
      productId: id,
      quantity: { type: 'number' },
      unitPrice: money,
      product: object({ sku: text, name: text }),
    }),
  ),
  boutiqueReturns: array(
    object({
      id,
      code: text,
      reason: text,
      amount: money,
      refundMethod: text,
      refundProvider: text,
      refundReference: text,
      createdAt: date,
      items: array(
        object({
          id,
          orderItemId: id,
          productId: id,
          quantity: { type: 'number' },
          unitPrice: money,
        }),
      ),
    }),
  ),
});

const partner = object({
  id,
  branchId: id,
  salesUserId: id,
  type: { type: 'string', enum: ['COMPANY', 'AGENCY'] },
  name: text,
  legalName: text,
  contactName: text,
  email: { type: 'string', format: 'email' },
  phone: text,
  address: text,
  commissionRate: money,
  isActive: bool,
  createdAt: date,
  updatedAt: date,
  branch,
  salesUser: object({ id, firstName: text, lastName: text, email: text }),
});
const quote = object({
  id,
  code: text,
  branchId: id,
  partnerId: id,
  createdById: id,
  guestName: text,
  guestEmail: text,
  guestPhone: text,
  checkInDate: { type: 'string', format: 'date-time' },
  checkOutDate: { type: 'string', format: 'date-time' },
  adults: id,
  children: id,
  roomTypeName: text,
  roomCount: id,
  subtotal: money,
  discountAmount: money,
  totalAmount: money,
  currency: { type: 'string', example: 'XOF' },
  status: {
    type: 'string',
    enum: ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED'],
  },
  validUntil: date,
  notes: text,
  createdAt: date,
  updatedAt: date,
  partner: object({ id, type: text, name: text }),
});
const commission = object({
  id,
  partnerId: id,
  reservationId: id,
  amount: money,
  currency: text,
  status: {
    type: 'string',
    enum: ['PENDING', 'APPROVED', 'PAID', 'CANCELLED'],
  },
  approvedAt: date,
  paidAt: date,
  createdAt: date,
  updatedAt: date,
});
const product = object({
  id,
  branchId: id,
  sku: text,
  name: text,
  description: text,
  categoryId: id,
  artisanId: id,
  price: money,
  costPrice: money,
  isUniquePiece: bool,
  lowStockAlert: id,
  isActive: bool,
  createdAt: date,
  updatedAt: date,
  category: object({ id, name: text }),
  artisan: object({ id, name: text }),
  branch: object({ id, code: text, name: text, currency: text }),
  currentStock: { type: 'number', example: 12 },
});
const productDetail = object({
  ...product.properties,
  isLowStock: bool,
  movements: array(
    object({
      id,
      type: text,
      quantity: { type: 'number' },
      unitCost: money,
      note: text,
      posOrderItemId: id,
      createdAt: date,
      createdBy: object({ id, firstName: text, lastName: text }),
    }),
  ),
});
const supplier = object({
  id,
  branchId: id,
  name: text,
  contactName: text,
  email: text,
  phone: text,
  address: text,
  isActive: bool,
  createdAt: date,
  updatedAt: date,
  branch,
});
const purchaseOrder = object({
  id,
  code: text,
  branchId: id,
  supplierId: id,
  createdById: id,
  status: {
    type: 'string',
    enum: ['DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
  },
  currency: text,
  subtotal: money,
  expectedAt: date,
  issuedAt: date,
  receivedAt: date,
  notes: text,
  createdAt: date,
  updatedAt: date,
  branch: object({
    id,
    code: text,
    name: text,
    address: text,
    phone: text,
    email: text,
  }),
  supplier: object({
    id,
    name: text,
    contactName: text,
    email: text,
    phone: text,
    address: text,
  }),
  createdBy: object({ id, firstName: text, lastName: text }),
  items: array(
    object({
      id,
      productId: id,
      quantityOrdered: { type: 'number' },
      quantityReceived: { type: 'number' },
      unitCost: money,
      lineTotal: money,
      product: object({ id, sku: text, name: text }),
    }),
  ),
});
const intervention = object({
  id,
  ticketId: id,
  assignedToId: id,
  createdById: id,
  status: text,
  scheduledFor: date,
  preventiveEquipmentId: id,
  preventiveDueAt: date,
  startedAt: date,
  completedAt: date,
  observations: text,
  laborCost: money,
  totalCost: money,
  createdAt: date,
  updatedAt: date,
  assignedTo: object({ id, firstName: text, lastName: text, email: text }),
  createdBy: object({ id, firstName: text, lastName: text, email: text }),
  costs: array(
    object({
      id,
      name: text,
      quantity: { type: 'number' },
      unitCost: money,
      createdAt: date,
      updatedAt: date,
    }),
  ),
});
const ticket = object({
  id,
  branchId: id,
  roomId: id,
  spaceId: id,
  equipmentId: id,
  title: text,
  description: text,
  priority: text,
  status: text,
  reportedById: id,
  assignedToId: id,
  resolvedAt: date,
  closedAt: date,
  cancelledAt: date,
  cancellationReason: text,
  createdAt: date,
  updatedAt: date,
  branch,
  room: object({ id, number: text, floor: id, pavilion: branch }),
  space: object({ id, name: text, floor: id, pavilion: branch }),
  equipment: object({ id, name: text, category: text, serialNumber: text }),
  reportedBy: object({ id, firstName: text, lastName: text, email: text }),
  assignedTo: object({ id, firstName: text, lastName: text, email: text }),
  interventions: array(intervention),
});
const ticketSummary = object({
  id,
  branchId: id,
  roomId: id,
  spaceId: id,
  equipmentId: id,
  title: text,
  description: text,
  priority: text,
  status: text,
  reportedById: id,
  assignedToId: id,
  resolvedAt: date,
  closedAt: date,
  cancelledAt: date,
  cancellationReason: text,
  createdAt: date,
  updatedAt: date,
  branch,
  room: object({ id, number: text, floor: id, pavilion: branch }),
  space: object({ id, name: text, floor: id, pavilion: branch }),
  equipment: object({ id, name: text, category: text, serialNumber: text }),
  reportedBy: object({ id, firstName: text, lastName: text, email: text }),
  assignedTo: object({ id, firstName: text, lastName: text, email: text }),
});
const equipment = object({
  id,
  branchId: id,
  roomId: id,
  spaceId: id,
  name: text,
  category: text,
  manufacturer: text,
  model: text,
  serialNumber: text,
  installedAt: date,
  warrantyEndsAt: date,
  maintenanceIntervalDays: id,
  nextMaintenanceAt: date,
  isActive: bool,
  notes: text,
  createdAt: date,
  updatedAt: date,
  branch,
  room: object({ id, number: text, floor: id }),
  space: object({ id, name: text, floor: id, type: text }),
});
const menuItem = object({
  id,
  categoryId: id,
  name: text,
  description: text,
  price: money,
  isAvailable: bool,
  category: object({ id, name: text, outletId: id }),
});
const posOrder = object({
  id,
  code: text,
  outletId: id,
  status: text,
  tableLabel: text,
  reservationId: id,
  roomInvoiceId: id,
  servedById: id,
  total: money,
  createdAt: date,
  updatedAt: date,
  outlet: object({ id, name: text, type: text, branch }),
  reservation: object({ id, code: text, status: text }),
  servedBy: object({ id, firstName: text, lastName: text }),
  items: array(
    object({
      id,
      menuItemId: id,
      productId: id,
      quantity: { type: 'integer' },
      unitPrice: money,
      notes: text,
      kitchenStatus: text,
      menuItem: object({ id, name: text, description: text }),
      product: object({ id, sku: text, name: text }),
    }),
  ),
});

const schemas: Record<string, Record<string, SchemaObject | null>> = {
  AuthController_login: {
    200: object({
      accessToken: text,
      refreshToken: text,
      expiresIn: id,
      tokenType: { type: 'string', enum: ['Bearer'] },
      user: object({
        id,
        email: text,
        firstName: text,
        lastName: text,
        branchId: id,
        role: text,
        permissions: array(text),
      }),
    }),
  },
  AuthController_refresh: {
    200: object({
      accessToken: text,
      refreshToken: text,
      expiresIn: id,
      tokenType: { type: 'string', enum: ['Bearer'] },
      user: object({
        id,
        email: text,
        firstName: text,
        lastName: text,
        branchId: id,
        role: text,
        permissions: array(text),
      }),
    }),
  },
  AuthController_logout: { 204: null },
  AuthController_me: {
    200: object({
      id,
      email: text,
      firstName: text,
      lastName: text,
      branchId: id,
      role: text,
      permissions: array(text),
    }),
  },
  AuthController_changePassword: { 204: null },
  HealthController_check: {
    200: object({ status: text, database: text, timestamp: text }),
  },
  AdminController_listRoles: {
    200: array(
      object({
        id,
        name: text,
        description: text,
        isSystem: bool,
        createdAt: date,
        updatedAt: date,
        permissions: array(object({ id, code: text, description: text })),
        userCount: id,
      }),
    ),
  },
  AdminController_listPermissions: {
    200: array(object({ id, code: text, description: text })),
  },
  AdminController_createRole: {
    201: object({
      id,
      name: text,
      description: text,
      isSystem: bool,
      createdAt: date,
      updatedAt: date,
      permissions: array(object({ id, code: text, description: text })),
      userCount: id,
    }),
  },
  AdminController_updateRole: {
    200: object({
      id,
      name: text,
      description: text,
      isSystem: bool,
      createdAt: date,
      updatedAt: date,
      permissions: array(object({ id, code: text, description: text })),
      userCount: id,
    }),
  },
  AdminController_deleteRole: { 200: object({ id, deleted: bool }) },
  AdminController_listAuditLogs: {
    200: object({
      items: array(
        object({
          id,
          userId: id,
          action: text,
          entity: text,
          entityId: id,
          metadata: {
            type: 'object',
            nullable: true,
            additionalProperties: true,
          },
          ipAddress: text,
          createdAt: date,
          user: object({
            id,
            firstName: text,
            lastName: text,
            email: text,
            branchId: id,
          }),
        }),
      ),
      ...pagination,
    }),
  },
  AdminController_getBranchSettings: {
    200: object({
      id,
      code: text,
      name: text,
      address: text,
      city: text,
      country: text,
      phone: text,
      email: text,
      currency: text,
      timezone: text,
      latitude: { type: 'number', nullable: true },
      longitude: { type: 'number', nullable: true },
      geofenceRadiusM: id,
      isActive: bool,
      createdAt: date,
      updatedAt: date,
    }),
  },
  AdminController_updateBranchSettings: {
    200: object({
      id,
      code: text,
      name: text,
      address: text,
      city: text,
      country: text,
      phone: text,
      email: text,
      currency: text,
      timezone: text,
      latitude: { type: 'number', nullable: true },
      longitude: { type: 'number', nullable: true },
      geofenceRadiusM: id,
      isActive: bool,
      createdAt: date,
      updatedAt: date,
    }),
  },
  ChatController_listChannels: {
    200: object({ items: array(chatChannel), ...pagination }),
  },
  ChatController_createChannel: { 201: chatChannel },
  ChatController_listMessages: {
    200: object({ items: array(chatMessage), ...pagination }),
  },
  ChatController_sendMessage: { 201: chatMessage },
  UsersController_list: { 200: array(user) },
  UsersController_create: { 201: user },
  UsersController_listRoles: {
    200: array(object({ id, name: text, description: text })),
  },
  UsersController_updateRole: { 200: user },
  UsersController_deactivate: { 200: user },
  GuestsController_list: { 200: array(guest) },
  GuestsController_create: { 201: guest },
  GuestsController_get: { 200: guest },
  GuestsController_update: { 200: guest },
  ReservationsController_list: {
    200: object({ items: array(reservation), ...pagination }),
  },
  ReservationsController_create: { 201: reservation },
  ReservationsController_listRoomTypes: { 200: array(roomType) },
  ReservationsController_availability: {
    200: array(
      object({
        id,
        branchId: id,
        name: text,
        capacity: id,
        basePrice: money,
        availableCount: id,
        availableRooms: array(object({ id, number: text })),
      }),
    ),
  },
  ReservationsController_get: { 200: reservation },
  ReservationsController_update: { 200: reservation },
  ReservationsController_confirm: { 201: reservation },
  ReservationsController_noShow: { 201: reservation },
  ReservationsController_checkIn: { 201: reservation },
  ReservationsController_checkOut: { 201: reservation },
  ReservationsController_cancel: { 201: reservation },
  RoomsController_listRoomTypes: { 200: array(roomType) },
  RoomsController_createRoomType: { 201: roomType },
  RoomsController_getRoomType: { 200: roomType },
  RoomsController_updateRoomType: { 200: roomType },
  RoomsController_listRooms: { 200: array(room) },
  RoomsController_createRoom: { 201: room },
  RoomsController_availability: {
    200: object({
      branchId: id,
      checkInDate: text,
      checkOutDate: text,
      availabilityByType: array(
        object({
          roomTypeId: id,
          name: text,
          capacity: id,
          basePrice: money,
          branchAvailableCount: id,
          availableCount: id,
          rooms: array(room),
        }),
      ),
      rooms: array(room),
    }),
  },
  RoomsController_getRoom: { 200: room },
  RoomsController_updateRoom: { 200: room },
  HousekeepingController_list: {
    200: object({ items: array(housekeepingTask), ...pagination }),
  },
  HousekeepingController_create: { 201: housekeepingTask },
  HousekeepingController_get: { 200: housekeepingTask },
  HousekeepingController_update: { 200: housekeepingTask },
  HousekeepingController_assign: { 200: housekeepingTask },
  HousekeepingController_start: { 201: housekeepingTask },
  HousekeepingController_complete: { 201: housekeepingTask },
  HousekeepingController_cancel: { 201: housekeepingTask },
  EventsController_listSpaces: { 200: array(space) },
  EventsController_availability: {
    200: object({
      startAt: date,
      endAt: date,
      count: id,
      spaces: array(space),
    }),
  },
  EventsController_listBookings: {
    200: object({ items: array(eventBooking), ...pagination }),
  },
  EventsController_createBooking: { 201: eventBooking },
  EventsController_getBooking: { 200: eventBooking },
  EventsController_updateBooking: { 200: eventBooking },
  EventsController_confirmBooking: { 201: eventBooking },
  EventsController_cancelBooking: { 201: eventBooking },
  EventsController_completeBooking: { 201: eventBooking },
  InvoicesController_list: {
    200: object({ items: array(invoice), ...pagination }),
  },
  InvoicesController_create: { 201: invoice },
  InvoicesController_get: { 200: invoice },
  InvoicesController_pdf: { 200: { type: 'string', format: 'binary' } },
  InvoicesController_createFromPosOrder: { 201: invoice },
  InvoicesController_issue: { 201: invoice },
  InvoicesController_void: { 201: invoice },
  PaymentsController_methods: {
    200: array(
      object({
        code: text,
        label: text,
        requiresReference: bool,
        requiresProvider: bool,
        providers: array(object({ code: text, label: text })),
      }),
    ),
  },
  PaymentsController_list: { 200: array(payment) },
  PaymentsController_record: { 201: payment },
  NotificationsController_list: {
    200: object({ items: array(notification), ...pagination }),
  },
  NotificationsController_get: { 200: notification },
  NotificationsController_retry: { 201: notification },
  AttendanceController_clockIn: { 201: attendance },
  AttendanceController_clockOut: { 201: attendance },
  AttendanceController_getOpen: { 200: { ...attendance, nullable: true } },
  AttendanceController_listMine: {
    200: object({ items: array(attendance), ...pagination }),
  },
  AttendanceController_listForManagers: {
    200: object({ items: array(attendance), ...pagination }),
  },
  PublicBookingController_availability: {
    200: array(
      object({
        id,
        branchId: id,
        name: text,
        capacity: id,
        basePrice: money,
        availableCount: id,
        availableRooms: array(object({ id, number: text })),
      }),
    ),
  },
  PublicBookingController_createReservation: {
    201: object({
      id,
      code: text,
      status: text,
      source: text,
      checkInDate: date,
      checkOutDate: date,
      adults: id,
      children: id,
      totalAmount: money,
      branch: object({ id, name: text, currency: text }),
      rooms: array(
        object({
          roomTypeId: id,
          roomId: id,
          nightlyRate: money,
          roomType: object({ name: text }),
        }),
      ),
    }),
  },
  CommercialController_listPartners: { 200: array(partner) },
  CommercialController_createPartner: { 201: partner },
  CommercialController_updatePartner: { 200: partner },
  CommercialController_partnerReservations: {
    200: object({ items: array(reservation), ...pagination }),
  },
  CommercialController_myReservations: {
    200: object({ items: array(reservation), ...pagination }),
  },
  CommercialController_listQuotes: {
    200: object({ items: array(quote), ...pagination }),
  },
  CommercialController_createQuote: { 201: quote },
  CommercialController_updateQuoteStatus: { 200: quote },
  CommercialController_listCommissions: {
    200: object({ items: array(commission), ...pagination }),
  },
  CommercialController_approveCommission: { 201: commission },
  CommercialController_payCommission: { 201: commission },
  BoutiqueController_listOutlets: {
    200: array(object({ id, branchId: id, name: text, branch })),
  },
  BoutiqueController_createOutlet: {
    201: object({ id, branchId: id, name: text, branch }),
  },
  BoutiqueController_listSales: { 200: array(boutiqueSale) },
  BoutiqueController_createSale: { 201: boutiqueSale },
  BoutiqueController_getSale: { 200: boutiqueSale },
  BoutiqueController_listSaleReturns: {
    200: array(
      object({
        id,
        code: text,
        reason: text,
        amount: money,
        refundMethod: text,
        refundProvider: text,
        refundReference: text,
        createdAt: date,
        items: array(
          object({
            id,
            orderItemId: id,
            productId: id,
            quantity: { type: 'number' },
            unitPrice: money,
          }),
        ),
      }),
    ),
  },
  BoutiqueController_createReturn: { 201: boutiqueSale },
  StockController_listCategories: { 200: array(object({ id, name: text })) },
  StockController_createCategory: {
    201: object({ id, name: text, createdAt: date, updatedAt: date }),
  },
  StockController_listProducts: { 200: array(product) },
  StockController_createProduct: { 201: product },
  StockController_getProduct: { 200: productDetail },
  StockController_updateProduct: { 200: product },
  StockController_getProductMovements: {
    200: array(
      object({
        id,
        type: text,
        quantity: { type: 'number' },
        unitCost: money,
        note: text,
        posOrderItemId: id,
        createdAt: date,
        createdBy: object({ id, firstName: text, lastName: text }),
      }),
    ),
  },
  StockController_createMovement: {
    201: object({
      id,
      productId: id,
      branchId: id,
      type: text,
      quantity: { type: 'number' },
      unitCost: money,
      note: text,
      createdAt: date,
      createdBy: object({ id, firstName: text, lastName: text }),
      currentStock: { type: 'number' },
    }),
  },
  PurchasingController_listSuppliers: { 200: array(supplier) },
  PurchasingController_createSupplier: { 201: supplier },
  PurchasingController_listOrders: {
    200: object({ items: array(purchaseOrder), ...pagination }),
  },
  PurchasingController_createOrder: { 201: purchaseOrder },
  PurchasingController_getOrder: { 200: purchaseOrder },
  PurchasingController_orderPdf: { 200: { type: 'string', format: 'binary' } },
  PurchasingController_issueOrder: { 201: purchaseOrder },
  PurchasingController_receiveItems: { 201: purchaseOrder },
  PurchasingController_cancelOrder: { 201: purchaseOrder },
  MaintenanceController_generatePreventiveTasks: {
    201: object({
      generated: { type: 'integer' },
      checked: { type: 'integer' },
      dueBefore: date,
    }),
  },
  MaintenanceController_listTickets: {
    200: object({ items: array(ticketSummary), ...pagination }),
  },
  MaintenanceController_createTicket: { 201: ticket },
  MaintenanceController_getTicket: { 200: ticket },
  MaintenanceController_updateTicket: { 200: ticket },
  MaintenanceController_listEquipment: {
    200: object({ items: array(equipment), ...pagination }),
  },
  MaintenanceController_createEquipment: { 201: equipment },
  MaintenanceController_getEquipment: { 200: equipment },
  MaintenanceController_updateEquipment: { 200: equipment },
  MaintenanceController_cancelTicket: { 201: ticket },
  MaintenanceController_closeTicket: { 201: ticket },
  MaintenanceController_listInterventions: { 200: array(intervention) },
  MaintenanceController_createIntervention: { 201: intervention },
  MaintenanceController_updateIntervention: { 200: intervention },
  MaintenanceController_startIntervention: { 201: intervention },
  MaintenanceController_completeIntervention: { 201: intervention },
  MaintenanceController_cancelIntervention: { 201: intervention },
  MaintenanceController_createCostItem: { 201: intervention },
  MaintenanceController_updateCostItem: { 200: intervention },
  MaintenanceController_deleteCostItem: { 200: intervention },
  MaintenanceController_equipmentHistory: {
    200: object({
      equipment: object({ id, name: text, serialNumber: text }),
      tickets: array(ticket),
    }),
  },
  MaintenanceController_statistics: {
    200: object({
      pendingTickets: id,
      inProgressInterventions: id,
      completedInterventions: id,
      urgentTickets: id,
      totalInterventionCost: money,
      period: object({ from: text, to: text }),
    }),
  },
  PosController_listOutlets: {
    200: array(object({ id, branchId: id, name: text, type: text, branch })),
  },
  PosController_createOutlet: {
    201: object({ id, branchId: id, name: text, type: text, branch }),
  },
  PosController_getMenu: {
    200: object({
      id,
      name: text,
      type: text,
      categories: array(
        object({
          id,
          name: text,
          sortOrder: id,
          items: array(
            object({ id, name: text, description: text, price: money }),
          ),
        }),
      ),
    }),
  },
  PosController_getRecipe: {
    200: object({
      menuItem: menuItem,
      ingredients: array(
        object({
          id,
          productId: id,
          quantityPerUnit: { type: 'number' },
          isActive: bool,
          currentStock: { type: 'number' },
          product: object({
            sku: text,
            name: text,
            costPrice: money,
            isActive: bool,
          }),
        }),
      ),
    }),
  },
  PosController_addRecipeIngredient: {
    201: object({
      id,
      menuItemId: id,
      productId: id,
      quantityPerUnit: { type: 'number' },
      isActive: bool,
    }),
  },
  PosController_updateRecipeIngredient: {
    200: object({
      id,
      menuItemId: id,
      productId: id,
      quantityPerUnit: { type: 'number' },
      isActive: bool,
    }),
  },
  PosController_createCategory: {
    201: object({
      id,
      outletId: id,
      name: text,
      createdAt: date,
      updatedAt: date,
    }),
  },
  PosController_createMenuItem: { 201: menuItem },
  PosController_updateMenuItem: { 200: menuItem },
  PosController_createOrder: { 201: posOrder },
  PosController_listOrders: {
    200: object({ items: array(posOrder), ...pagination }),
  },
  PosController_kitchenOrders: { 200: array(posOrder) },
  PosController_getOrder: { 200: posOrder },
  PosController_receiptPdf: { 200: { type: 'string', format: 'binary' } },
  PosController_addItem: { 201: posOrder },
  PosController_updateItem: { 200: posOrder },
  PosController_removeItem: { 200: posOrder },
  PosController_sendToKitchen: { 201: posOrder },
  PosController_updateKitchenStatus: { 200: posOrder },
  PosController_serveOrder: { 201: posOrder },
  PosController_cancelOrder: { 201: posOrder },
};

const enumValues: Record<string, string[]> = {
  HousekeepingStatus: ['CLEAN', 'DIRTY', 'IN_PROGRESS', 'INSPECTED'],
  ReservationStatus: [
    'PENDING',
    'CONFIRMED',
    'CHECKED_IN',
    'CHECKED_OUT',
    'CANCELLED',
    'NO_SHOW',
  ],
  ReservationSource: ['ONLINE', 'WALK_IN', 'PHONE', 'WHATSAPP', 'AGENCY'],
  CommercialPartnerType: ['COMPANY', 'AGENCY'],
  CommercialQuoteStatus: [
    'DRAFT',
    'SENT',
    'ACCEPTED',
    'REJECTED',
    'EXPIRED',
    'CONVERTED',
  ],
  CommercialCommissionStatus: ['PENDING', 'APPROVED', 'PAID', 'CANCELLED'],
  InvoiceStatus: ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID'],
  PaymentMethod: [
    'CASH',
    'CARD',
    'VISA',
    'CHEQUE',
    'MOBILE_MONEY',
    'BANK_TRANSFER',
  ],
  PaymentProvider: ['WAVE', 'ORANGE_MONEY', 'MTN_MONEY', 'MOOV_MONEY', 'OTHER'],
  PosOrderStatus: ['OPEN', 'SENT_TO_KITCHEN', 'SERVED', 'PAID', 'CANCELLED'],
  KitchenStatus: ['PENDING', 'PREPARING', 'READY', 'DELIVERED'],
  TaskType: ['CHECKOUT_CLEAN', 'DAILY_CLEAN', 'TURNDOWN', 'INSPECTION'],
  TaskStatus: ['PENDING', 'IN_PROGRESS', 'DONE', 'CANCELLED'],
  Priority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
  TicketStatus: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'CANCELLED'],
  NotificationChannel: ['EMAIL', 'WHATSAPP', 'SMS'],
  NotificationStatus: ['PENDING', 'SENT', 'FAILED'],
  SpaceType: [
    'RECEPTION',
    'LOUNGE',
    'MEETING_ROOM',
    'CONFERENCE_ROOM',
    'BUSINESS_CENTER',
    'POLYVALENT_HALL',
    'VIP_ROOM',
    'ROOFTOP',
    'SPA_TREATMENT',
    'FITNESS',
    'POOL',
    'GAMES_ROOM',
    'RESTAURANT',
    'LOUNGE_BAR',
    'GARDEN',
    'PARKING',
    'OTHER',
  ],
  EventBookingStatus: ['TENTATIVE', 'CONFIRMED', 'CANCELLED', 'COMPLETED'],
  OutletType: ['RESTAURANT', 'BAR', 'BOUTIQUE', 'SPA', 'OTHER'],
  StockMovementType: ['RECEIPT', 'SALE', 'ADJUSTMENT', 'RETURN'],
  PurchaseOrderStatus: [
    'DRAFT',
    'ISSUED',
    'PARTIALLY_RECEIVED',
    'RECEIVED',
    'CANCELLED',
  ],
};

const dtoEnums: Record<string, Record<string, string>> = {
  CreateMaintenanceTicketDto: { priority: 'Priority' },
  UpdateMaintenanceTicketDto: { priority: 'Priority' },
  ListMaintenanceTicketsQueryDto: {
    status: 'TicketStatus',
    priority: 'Priority',
  },
  CreateHousekeepingTaskDto: { type: 'TaskType', priority: 'Priority' },
  UpdateHousekeepingTaskDto: { type: 'TaskType', priority: 'Priority' },
  ListHousekeepingTasksQueryDto: {
    type: 'TaskType',
    status: 'TaskStatus',
    priority: 'Priority',
  },
  CreateEventBookingDto: { status: 'EventBookingStatus' },
  UpdateEventBookingDto: { status: 'EventBookingStatus' },
  ListEventBookingsQueryDto: { status: 'EventBookingStatus' },
  ListSpacesQueryDto: { type: 'SpaceType' },
  EventAvailabilityQueryDto: { type: 'SpaceType' },
  CreatePosOutletDto: { type: 'OutletType' },
  UpdateKitchenStatusDto: { status: 'KitchenStatus' },
  ListPosOrdersQueryDto: { status: 'PosOrderStatus' },
  CreatePartnerDto: { type: 'CommercialPartnerType' },
  UpdatePartnerDto: { type: 'CommercialPartnerType' },
  ListCommercialQueryDto: {
    quoteStatus: 'CommercialQuoteStatus',
    commissionStatus: 'CommercialCommissionStatus',
  },
  UpdateQuoteStatusDto: { status: 'CommercialQuoteStatus' },
  CreateBoutiqueReturnDto: {
    refundMethod: 'PaymentMethod',
    refundProvider: 'PaymentProvider',
  },
  ListNotificationsQueryDto: {
    channel: 'NotificationChannel',
    status: 'NotificationStatus',
  },
  ListReservationsQueryDto: { status: 'ReservationStatus' },
  CreateReservationDto: { source: 'ReservationSource' },
  ListRoomsQueryDto: { housekeepingStatus: 'HousekeepingStatus' },
  CreateRoomDto: { housekeepingStatus: 'HousekeepingStatus' },
  UpdateRoomDto: { housekeepingStatus: 'HousekeepingStatus' },
  ListInvoicesQueryDto: { status: 'InvoiceStatus' },
  ListPaymentsQueryDto: { method: 'PaymentMethod' },
  RecordPaymentDto: { method: 'PaymentMethod', provider: 'PaymentProvider' },
  CreateStockMovementDto: { type: 'StockMovementType' },
  ListPurchaseOrdersQueryDto: { status: 'PurchaseOrderStatus' },
};

const queryEnums: Record<string, Record<string, string>> = {
  MaintenanceController_listTickets: {
    status: 'TicketStatus',
    priority: 'Priority',
  },
  HousekeepingController_list: {
    type: 'TaskType',
    status: 'TaskStatus',
    priority: 'Priority',
  },
  EventsController_listSpaces: { type: 'SpaceType' },
  EventsController_availability: { type: 'SpaceType' },
  EventsController_listBookings: { status: 'EventBookingStatus' },
  PosController_listOrders: { status: 'PosOrderStatus' },
  CommercialController_listQuotes: {
    quoteStatus: 'CommercialQuoteStatus',
    commissionStatus: 'CommercialCommissionStatus',
  },
  ReservationsController_list: { status: 'ReservationStatus' },
  RoomsController_listRooms: { housekeepingStatus: 'HousekeepingStatus' },
  InvoicesController_list: { status: 'InvoiceStatus' },
  PaymentsController_list: { method: 'PaymentMethod' },
  NotificationsController_list: {
    channel: 'NotificationChannel',
    status: 'NotificationStatus',
  },
  PurchasingController_listOrders: { status: 'PurchaseOrderStatus' },
};

const paginatedQueryOperations = new Set([
  'AdminController_listAuditLogs',
  'ChatController_listChannels',
  'ChatController_listMessages',
  'AttendanceController_listMine',
  'AttendanceController_listForManagers',
  'CommercialController_listPartners',
  'CommercialController_partnerReservations',
  'CommercialController_myReservations',
  'CommercialController_listQuotes',
  'CommercialController_listCommissions',
  'EventsController_listBookings',
  'GuestsController_list',
  'HousekeepingController_list',
  'InvoicesController_list',
  'MaintenanceController_listTickets',
  'MaintenanceController_listEquipment',
  'NotificationsController_list',
  'PaymentsController_list',
  'PosController_listOrders',
  'PurchasingController_listOrders',
  'ReservationsController_list',
  'StockController_listProducts',
]);

/** Attach response contracts to the generated operations without changing runtime responses. */
export function addResponseSchemas(document: OpenAPIObject): OpenAPIObject {
  for (const [schemaName, properties] of Object.entries(dtoEnums)) {
    const schema = document.components?.schemas?.[schemaName];
    if (!schema || !('properties' in schema) || !schema.properties) continue;
    for (const [propertyName, enumName] of Object.entries(properties)) {
      const property = schema.properties[propertyName];
      if (property && 'type' in property) {
        schema.properties[propertyName] = {
          ...property,
          type: 'string',
          enum: enumValues[enumName],
        };
      }
    }
  }
  for (const path of Object.values(document.paths)) {
    for (const operation of Object.values(path ?? {})) {
      if (
        !operation ||
        typeof operation !== 'object' ||
        !('operationId' in operation)
      )
        continue;
      const operationId = operation.operationId;
      if (typeof operationId !== 'string') continue;
      const responses = schemas[operationId];
      const operationEnums = queryEnums[operationId];
      if (operationEnums && 'parameters' in operation && operation.parameters) {
        for (const parameter of operation.parameters) {
          if (
            !('name' in parameter) ||
            !('schema' in parameter) ||
            !parameter.schema
          )
            continue;
          const enumName = operationEnums[parameter.name];
          if (enumName && 'type' in parameter.schema) {
            parameter.schema = {
              ...parameter.schema,
              type: 'string',
              enum: enumValues[enumName],
            };
          }
        }
      }
      if (
        paginatedQueryOperations.has(operationId) &&
        'parameters' in operation
      ) {
        const parameters = (operation.parameters ?? []) as Array<
          ParameterObject | ReferenceObject
        >;
        if (
          !parameters.some(
            (parameter) => 'name' in parameter && parameter.name === 'limit',
          )
        ) {
          parameters.push({
            name: 'limit',
            in: 'query',
            required: false,
            description:
              'Nombre maximal d’éléments (défaut : 50, maximum : 100).',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
          });
        }
        if (
          !parameters.some(
            (parameter) => 'name' in parameter && parameter.name === 'offset',
          )
        ) {
          parameters.push({
            name: 'offset',
            in: 'query',
            required: false,
            description: 'Nombre d’éléments à ignorer (défaut : 0).',
            schema: { type: 'integer', minimum: 0, default: 0 },
          });
        }
        operation.parameters = parameters;
      }
      if (!responses) continue;
      for (const [status, schema] of Object.entries(responses)) {
        operation.responses[status] = schema
          ? {
              description: 'Réponse réussie',
              content: { 'application/json': { schema } },
            }
          : { description: 'Requête exécutée sans contenu de réponse.' };
      }
    }
  }
  return document;
}
