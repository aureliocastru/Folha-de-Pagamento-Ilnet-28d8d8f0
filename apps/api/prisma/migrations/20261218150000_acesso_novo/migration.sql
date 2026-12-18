-- Login igual ao do IXC (18/12/2026): o acesso novo de cada um espera aqui
-- ate a pessoa ver o aviso. Visto o aviso, a coluna volta a ficar vazia.
ALTER TABLE "users" ADD COLUMN "acesso_novo" JSONB;
