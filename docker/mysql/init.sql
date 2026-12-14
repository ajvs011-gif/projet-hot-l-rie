-- Prisma Migrate (en développement) crée une base "fantôme" temporaire pour
-- comparer les migrations : l'utilisateur doit donc pouvoir créer des bases.
-- Réservé au développement.
GRANT ALL PRIVILEGES ON *.* TO 'hotel'@'%';
FLUSH PRIVILEGES;
