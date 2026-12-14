-- Extend the existing notification table into a retryable, deduplicated outbox.
ALTER TABLE `Notification`
    ADD COLUMN `templateKey` VARCHAR(40) NOT NULL DEFAULT 'CUSTOM',
    ADD COLUMN `attempts` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `nextAttemptAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `lockedAt` DATETIME(3) NULL,
    ADD COLUMN `dedupeKey` VARCHAR(120) NULL,
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD UNIQUE INDEX `Notification_dedupeKey_key`(`dedupeKey`),
    ADD INDEX `Notification_status_nextAttemptAt_idx`(`status`, `nextAttemptAt`);
