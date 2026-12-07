-- Mudancas de acesso esperam o botao Aplicar (07/12/2026): ficam aqui ate la.
ALTER TABLE "users" ADD COLUMN "rascunho_de_acesso" JSONB;
ALTER TABLE "perfis_de_acesso" ADD COLUMN "permissoes_novas" JSONB;
