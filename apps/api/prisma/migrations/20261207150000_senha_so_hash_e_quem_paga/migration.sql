-- Seguranca (07/12/2026), a pedido do dono.
--
-- 1. Quem pode pagar contas passa a ser marcado login a login. Publicar nao
--    muda o que ninguem faz: quem ja pagava nasce marcado. O administrador paga
--    sempre, e nao precisa de marca.
ALTER TABLE "users" ADD COLUMN "pode_pagar" BOOLEAN NOT NULL DEFAULT false;

UPDATE "users" AS u SET "pode_pagar" = true
WHERE u."role" = 'RH'
  AND (
    (
      u."perfil_id" IS NULL
      AND (COALESCE(cardinality(u."modulos"), 0) = 0 OR 'contas-pagar' = ANY(u."modulos"))
    )
    OR EXISTS (
      SELECT 1 FROM "perfis_de_acesso" AS p
      WHERE p."id" = u."perfil_id" AND p."permissoes" ->> 'contas-pagar' = 'mexer'
    )
  );

-- 2. Ninguem mais ve a senha de ninguem: as copias guardadas sao apagadas. A
--    entrada continua pela conferencia do hash, e nenhuma senha muda.
UPDATE "users" SET "senha_cifrada" = NULL WHERE "senha_cifrada" IS NOT NULL;
