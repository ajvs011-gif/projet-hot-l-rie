-- Additive return/refund records. Existing sales, payments, and stock movements stay intact.
CREATE TABLE `BoutiqueReturn` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(30) NOT NULL,
    `posOrderId` INTEGER NOT NULL,
    `invoiceId` INTEGER NOT NULL,
    `reason` VARCHAR(255) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `refundMethod` ENUM('CASH', 'CARD', 'VISA', 'CHEQUE', 'MOBILE_MONEY', 'BANK_TRANSFER') NOT NULL,
    `refundProvider` ENUM('WAVE', 'ORANGE_MONEY', 'MTN_MONEY', 'MOOV_MONEY', 'OTHER') NULL,
    `refundReference` VARCHAR(80) NULL,
    `processedById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `BoutiqueReturn_code_key`(`code`),
    INDEX `BoutiqueReturn_posOrderId_createdAt_idx`(`posOrderId`, `createdAt`),
    INDEX `BoutiqueReturn_invoiceId_createdAt_idx`(`invoiceId`, `createdAt`),
    INDEX `BoutiqueReturn_processedById_idx`(`processedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `BoutiqueReturnItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `returnId` INTEGER NOT NULL,
    `orderItemId` INTEGER NOT NULL,
    `productId` INTEGER NOT NULL,
    `quantity` INTEGER NOT NULL,
    `unitPrice` DECIMAL(12, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `BoutiqueReturnItem_orderItemId_idx`(`orderItemId`),
    INDEX `BoutiqueReturnItem_productId_idx`(`productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `StockMovement`
    ADD COLUMN `boutiqueReturnItemId` INTEGER NULL,
    ADD UNIQUE INDEX `StockMovement_boutiqueReturnItemId_key`(`boutiqueReturnItemId`);

ALTER TABLE `BoutiqueReturn`
    ADD CONSTRAINT `BoutiqueReturn_posOrderId_fkey`
    FOREIGN KEY (`posOrderId`) REFERENCES `PosOrder`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `BoutiqueReturn_invoiceId_fkey`
    FOREIGN KEY (`invoiceId`) REFERENCES `Invoice`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `BoutiqueReturn_processedById_fkey`
    FOREIGN KEY (`processedById`) REFERENCES `User`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `BoutiqueReturnItem`
    ADD CONSTRAINT `BoutiqueReturnItem_returnId_fkey`
    FOREIGN KEY (`returnId`) REFERENCES `BoutiqueReturn`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `BoutiqueReturnItem_orderItemId_fkey`
    FOREIGN KEY (`orderItemId`) REFERENCES `PosOrderItem`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `BoutiqueReturnItem_productId_fkey`
    FOREIGN KEY (`productId`) REFERENCES `Product`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `StockMovement`
    ADD CONSTRAINT `StockMovement_boutiqueReturnItemId_fkey`
    FOREIGN KEY (`boutiqueReturnItemId`) REFERENCES `BoutiqueReturnItem`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;
