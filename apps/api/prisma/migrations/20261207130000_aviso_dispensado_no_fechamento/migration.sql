-- Os avisos de sobra e falta dos fechamentos ja feitos saem da tela, a pedido
-- do dono (07/12/2026). O calculado e o contado ficam como foram assinados.
ALTER TABLE "fechamentos_caixa"
  ADD COLUMN "diferenca_dispensada" BOOLEAN NOT NULL DEFAULT false;

-- So os assinados ate o dia do pedido: um fechamento novo com diferenca
-- continua avisando, mesmo que esta migracao rode depois dele.
UPDATE "fechamentos_caixa"
SET "diferenca_dispensada" = true
WHERE "saldo_contado" IS NOT NULL
  AND "saldo_contado" <> "saldo_final"
  AND "created_at" < TIMESTAMP '2026-12-08 00:00:00';
