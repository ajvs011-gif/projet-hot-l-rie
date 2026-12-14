-- Extend existing maintenance requests without removing or rewriting existing records.
ALTER TABLE `MaintenanceTicket`
    MODIFY `status` ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    ADD COLUMN `spaceId` INTEGER NULL,
    ADD COLUMN `equipmentId` INTEGER NULL,
    ADD COLUMN `closedAt` DATETIME(3) NULL,
    ADD COLUMN `cancelledAt` DATETIME(3) NULL,
    ADD COLUMN `cancellationReason` VARCHAR(255) NULL,
    ADD INDEX `MaintenanceTicket_spaceId_idx`(`spaceId`),
    ADD INDEX `MaintenanceTicket_equipmentId_idx`(`equipmentId`),
    ADD INDEX `MaintenanceTicket_assignedToId_status_idx`(`assignedToId`, `status`);

CREATE TABLE `MaintenanceEquipment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branchId` INTEGER NOT NULL,
    `roomId` INTEGER NULL,
    `spaceId` INTEGER NULL,
    `name` VARCHAR(120) NOT NULL,
    `category` VARCHAR(80) NULL,
    `manufacturer` VARCHAR(100) NULL,
    `model` VARCHAR(100) NULL,
    `serialNumber` VARCHAR(100) NULL,
    `installedAt` DATETIME(3) NULL,
    `warrantyEndsAt` DATETIME(3) NULL,
    `maintenanceIntervalDays` INTEGER NULL,
    `nextMaintenanceAt` DATETIME(3) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `MaintenanceEquipment_branchId_serialNumber_key`(`branchId`, `serialNumber`),
    INDEX `MaintenanceEquipment_branchId_name_idx`(`branchId`, `name`),
    INDEX `MaintenanceEquipment_roomId_idx`(`roomId`),
    INDEX `MaintenanceEquipment_spaceId_idx`(`spaceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `MaintenanceIntervention` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ticketId` INTEGER NOT NULL,
    `assignedToId` INTEGER NULL,
    `createdById` INTEGER NOT NULL,
    `status` ENUM('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PLANNED',
    `scheduledFor` DATETIME(3) NULL,
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `observations` TEXT NULL,
    `laborCost` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `totalCost` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    INDEX `MaintenanceIntervention_ticketId_status_idx`(`ticketId`, `status`),
    INDEX `MaintenanceIntervention_assignedToId_status_idx`(`assignedToId`, `status`),
    INDEX `MaintenanceIntervention_scheduledFor_idx`(`scheduledFor`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `MaintenanceCostItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `interventionId` INTEGER NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `quantity` DECIMAL(12, 3) NOT NULL,
    `unitCost` DECIMAL(12, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    INDEX `MaintenanceCostItem_interventionId_idx`(`interventionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `MaintenanceTicket`
    ADD CONSTRAINT `MaintenanceTicket_spaceId_fkey` FOREIGN KEY (`spaceId`) REFERENCES `Space`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT `MaintenanceTicket_equipmentId_fkey` FOREIGN KEY (`equipmentId`) REFERENCES `MaintenanceEquipment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `MaintenanceEquipment`
    ADD CONSTRAINT `MaintenanceEquipment_branchId_fkey` FOREIGN KEY (`branchId`) REFERENCES `Branch`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `MaintenanceEquipment_roomId_fkey` FOREIGN KEY (`roomId`) REFERENCES `Room`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT `MaintenanceEquipment_spaceId_fkey` FOREIGN KEY (`spaceId`) REFERENCES `Space`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `MaintenanceIntervention`
    ADD CONSTRAINT `MaintenanceIntervention_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `MaintenanceTicket`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `MaintenanceIntervention_assignedToId_fkey` FOREIGN KEY (`assignedToId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT `MaintenanceIntervention_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `MaintenanceCostItem`
    ADD CONSTRAINT `MaintenanceCostItem_interventionId_fkey` FOREIGN KEY (`interventionId`) REFERENCES `MaintenanceIntervention`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
