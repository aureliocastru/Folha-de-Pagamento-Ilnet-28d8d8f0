-- CreateTable
CREATE TABLE "recibos_de_indicacao" (
    "id" TEXT NOT NULL,
    "id_fn_apagar" INTEGER NOT NULL,
    "conta_pagar_id" TEXT,
    "vendas" INTEGER NOT NULL DEFAULT 1,
    "token" TEXT NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "descricao" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "como_recebeu" TEXT,
    "nome_recebedor" TEXT NOT NULL,
    "cpf_assinante" TEXT,
    "empresa_nome" TEXT NOT NULL,
    "empresa_cnpj" TEXT,
    "assinatura_png" TEXT,
    "assinado_em" TIMESTAMP(3),
    "modo" "ModoAssinatura" NOT NULL DEFAULT 'DESENHADA',
    "nome_assinante" TEXT,
    "ip" TEXT,
    "user_agent" TEXT,
    "criado_por" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recibos_de_indicacao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recibos_de_indicacao_id_fn_apagar_key" ON "recibos_de_indicacao"("id_fn_apagar");
CREATE UNIQUE INDEX "recibos_de_indicacao_conta_pagar_id_key" ON "recibos_de_indicacao"("conta_pagar_id");
CREATE UNIQUE INDEX "recibos_de_indicacao_token_key" ON "recibos_de_indicacao"("token");
CREATE INDEX "recibos_de_indicacao_data_idx" ON "recibos_de_indicacao"("data");

-- AddForeignKey
ALTER TABLE "recibos_de_indicacao" ADD CONSTRAINT "recibos_de_indicacao_conta_pagar_id_fkey" FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar"("id") ON DELETE SET NULL ON UPDATE CASCADE;
