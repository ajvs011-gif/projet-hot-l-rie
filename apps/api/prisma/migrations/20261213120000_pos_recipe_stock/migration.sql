-- Recipes describe how many stock units each menu item consumes per sale unit.
CREATE TABLE `MenuRecipeIngredient` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `menuItemId` INTEGER NOT NULL,
    `productId` INTEGER NOT NULL,
    `quantityPerUnit` INTEGER NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `MenuRecipeIngredient_menuItemId_productId_key`(`menuItemId`, `productId`),
    INDEX `MenuRecipeIngredient_productId_isActive_idx`(`productId`, `isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `MenuRecipeIngredient`
    ADD CONSTRAINT `MenuRecipeIngredient_menuItemId_fkey`
    FOREIGN KEY (`menuItemId`) REFERENCES `MenuItem`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `MenuRecipeIngredient_productId_fkey`
    FOREIGN KEY (`productId`) REFERENCES `Product`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;
