-- Commercial partners, quotes and commission tracking. Existing reservations are preserved.
ALTER TABLE `Reservation`
    ADD COLUMN `commercialPartnerId` INTEGER NULL,
    ADD INDEX `Reservation_commercialPartnerId_createdAt_idx`(`commercialPartnerId`, `createdAt`);

CREATE TABLE `CommercialPartner` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branchId` INTEGER NOT NULL,
    `salesUserId` INTEGER NULL,
    `type` ENUM('COMPANY', 'AGENCY') NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `legalName` VARCHAR(150) NULL,
    `contactName` VARCHAR(120) NULL,
    `email` VARCHAR(120) NULL,
    `phone` VARCHAR(30) NULL,
    `address` VARCHAR(255) NULL,
    `commissionRate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `CommercialPartner_salesUserId_key`(`salesUserId`),
    UNIQUE INDEX `CommercialPartner_branchId_name_key`(`branchId`, `name`),
    INDEX `CommercialPartner_branchId_type_isActive_idx`(`branchId`, `type`, `isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `CommercialQuote` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(30) NOT NULL,
    `branchId` INTEGER NOT NULL,
    `partnerId` INTEGER NOT NULL,
    `createdById` INTEGER NOT NULL,
    `guestName` VARCHAR(160) NOT NULL,
    `guestEmail` VARCHAR(120) NULL,
    `guestPhone` VARCHAR(30) NULL,
    `checkInDate` DATE NOT NULL,
    `checkOutDate` DATE NOT NULL,
    `adults` INTEGER NOT NULL DEFAULT 1,
    `children` INTEGER NOT NULL DEFAULT 0,
    `roomTypeName` VARCHAR(80) NOT NULL,
    `roomCount` INTEGER NOT NULL DEFAULT 1,
    `subtotal` DECIMAL(12, 2) NOT NULL,
    `discountAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `totalAmount` DECIMAL(12, 2) NOT NULL,
    `currency` VARCHAR(3) NOT NULL DEFAULT 'XOF',
    `status` ENUM('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED') NOT NULL DEFAULT 'DRAFT',
    `validUntil` DATE NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `CommercialQuote_code_key`(`code`),
    INDEX `CommercialQuote_branchId_status_createdAt_idx`(`branchId`, `status`, `createdAt`),
    INDEX `CommercialQuote_partnerId_status_idx`(`partnerId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `CommercialCommission` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branchId` INTEGER NOT NULL,
    `partnerId` INTEGER NOT NULL,
    `reservationId` INTEGER NOT NULL,
    `rate` DECIMAL(5, 2) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `currency` VARCHAR(3) NOT NULL DEFAULT 'XOF',
    `status` ENUM('PENDING', 'APPROVED', 'PAID', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `paidAt` DATETIME(3) NULL,
    `reference` VARCHAR(100) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `CommercialCommission_reservationId_key`(`reservationId`),
    INDEX `CommercialCommission_branchId_status_createdAt_idx`(`branchId`, `status`, `createdAt`),
    INDEX `CommercialCommission_partnerId_status_idx`(`partnerId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `CommercialPartner`
    ADD CONSTRAINT `CommercialPartner_branchId_fkey` FOREIGN KEY (`branchId`) REFERENCES `Branch`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `CommercialPartner_salesUserId_fkey` FOREIGN KEY (`salesUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `Reservation`
    ADD CONSTRAINT `Reservation_commercialPartnerId_fkey` FOREIGN KEY (`commercialPartnerId`) REFERENCES `CommercialPartner`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `CommercialQuote`
    ADD CONSTRAINT `CommercialQuote_branchId_fkey` FOREIGN KEY (`branchId`) REFERENCES `Branch`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `CommercialQuote_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CommercialPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `CommercialQuote_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `CommercialCommission`
    ADD CONSTRAINT `CommercialCommission_branchId_fkey` FOREIGN KEY (`branchId`) REFERENCES `Branch`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `CommercialCommission_partnerId_fkey` FOREIGN KEY (`partnerId`) REFERENCES `CommercialPartner`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `CommercialCommission_reservationId_fkey` FOREIGN KEY (`reservationId`) REFERENCES `Reservation`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
