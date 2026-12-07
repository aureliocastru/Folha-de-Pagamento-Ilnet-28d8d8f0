-- O numero da nota nas contas que ja nasceram das notas do almoxarifado.
--
-- A confirmacao escrevia o numero so no texto da conta; o campo "No da nota
-- fiscal" (e a Contabilidade) leem "notas_fiscais_dos_titulos", que ficava
-- vazia. A fonte e a propria nota guardada, que tem o numero do titulo de cada
-- parcela. O que ja foi escrito a mao numa conta nao e trocado.
--
-- Envelopado para nao derrubar o deploy.
DO $backfill$
BEGIN
  INSERT INTO "notas_fiscais_dos_titulos"
    ("id_fn_apagar", "numero", "atualizado_por", "created_at", "updated_at")
  SELECT DISTINCT ON ((p.parcela ->> 'idFnApagar')::int)
    (p.parcela ->> 'idFnApagar')::int,
    n."numero_nota",
    n."decidida_por",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
  FROM "notas_de_compra" n
  CROSS JOIN LATERAL jsonb_array_elements(n."parcelas") AS p(parcela)
  WHERE jsonb_typeof(p.parcela -> 'idFnApagar') = 'number'
    AND btrim(n."numero_nota") <> ''
  ORDER BY (p.parcela ->> 'idFnApagar')::int, n."created_at" DESC
  ON CONFLICT ("id_fn_apagar") DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Numero da nota nas parcelas antigas nao foi gravado: %', SQLERRM;
END
$backfill$;
