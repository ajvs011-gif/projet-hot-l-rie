-- Track scheduled preventive cycles and avoid generating the same occurrence twice.
ALTER TABLE `MaintenanceIntervention`
    ADD COLUMN `preventiveEquipmentId` INTEGER NULL,
    ADD COLUMN `preventiveDueAt` DATETIME(3) NULL,
    ADD UNIQUE INDEX `MaintInterv_preventive_due_key`(`preventiveEquipmentId`, `preventiveDueAt`),
    ADD CONSTRAINT `MaintenanceIntervention_preventiveEquipmentId_fkey`
        FOREIGN KEY (`preventiveEquipmentId`) REFERENCES `MaintenanceEquipment`(`id`)
        ON DELETE SET NULL ON UPDATE CASCADE;
