-- Compatibility entry point: run after both POS discount migrations.
-- The managed suite creates isolated role/business fixtures and rolls them back.
\ir managed_discounts.sql
