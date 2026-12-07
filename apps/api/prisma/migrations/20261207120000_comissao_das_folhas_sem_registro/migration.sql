-- Recupera a comissao dos salarios gerados sem ela nas colunas.
--
-- A tela Gerar Folha calculava a comissao, mas nao a enviava ao criar a conta
-- do salario: as colunas ficavam em zero e o "Gasto com vendas" do dashboard
-- so mostrava diaristas e avulsos. A fonte e a mesma do backfill
-- 20260813120000_comissao_das_folhas_antigas: a observacao que a propria folha
-- escreveu ao gerar, que e o registro do que foi pago.
--
-- So mexe em salario com as duas colunas zeradas: o que ja esta gravado nao se
-- reescreve. Envelopado para nao derrubar o deploy.
DO $backfill$
BEGIN
  WITH lido AS (
    SELECT
      id,
      regexp_match(
        observacao,
        'COMISS[^:]*: ([0-9]+) x R[$] [0-9.,]+ = R[$] ([0-9.,]+)'
      ) AS partes
    FROM "contas_pagar"
    WHERE tipo = 'SALARIO'
      AND vendas = 0
      AND comissao_vendas = 0
      AND observacao LIKE '%COMISS%'
  )
  UPDATE "contas_pagar" c
  SET
    vendas = (lido.partes)[1]::int,
    -- "1.234,56" -> "1234.56": tira o ponto de milhar, virgula vira ponto.
    comissao_vendas =
      replace(replace((lido.partes)[2], '.', ''), ',', '.')::numeric
  FROM lido
  WHERE c.id = lido.id AND lido.partes IS NOT NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Comissao das folhas sem registro nao foi recuperada: %', SQLERRM;
END
$backfill$;
