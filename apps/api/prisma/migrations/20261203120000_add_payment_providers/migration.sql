-- Preserve all existing payment methods and add dedicated VISA and cheque entries.
ALTER TABLE `Payment`
    MODIFY `method` ENUM('CASH', 'CARD', 'VISA', 'CHEQUE', 'MOBILE_MONEY', 'BANK_TRANSFER') NOT NULL;

ALTER TABLE `Payment`
    ADD COLUMN `provider` ENUM('WAVE', 'ORANGE_MONEY', 'MTN_MONEY', 'MOOV_MONEY', 'OTHER') NULL AFTER `method`;
