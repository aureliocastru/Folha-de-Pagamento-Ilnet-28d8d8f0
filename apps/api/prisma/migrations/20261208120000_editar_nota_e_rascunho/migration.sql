-- Parcelas que se editam enquanto a nota aguarda o financeiro, e o rascunho da
-- que foi fechada sem lancar (08/12/2026).
ALTER TABLE "notas_de_compra" ADD COLUMN "editada_em" TIMESTAMP(3);

CREATE TABLE "rascunhos_de_nota" (
    "id" TEXT NOT NULL,
    "dados" JSONB NOT NULL,
    "criado_por" TEXT NOT NULL,
    "atualizado_por" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rascunhos_de_nota_pkey" PRIMARY KEY ("id")
);
