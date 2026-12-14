-- Allows several served POS orders to be posted to one draft room invoice.
ALTER TABLE `PosOrder`
    ADD COLUMN `roomInvoiceId` INTEGER NULL,
    ADD INDEX `PosOrder_roomInvoiceId_idx`(`roomInvoiceId`);

ALTER TABLE `PosOrder`
    ADD CONSTRAINT `PosOrder_roomInvoiceId_fkey`
    FOREIGN KEY (`roomInvoiceId`) REFERENCES `Invoice`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;
