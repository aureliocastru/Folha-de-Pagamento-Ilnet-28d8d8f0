import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Aviso, Janela } from '../../../components/ui';
import { api, mensagemErro } from '../../../lib/api';
import type { PerfilDeAcesso, UsuarioAdmin } from '../../../lib/types';
import { pendencias } from './acesso';

/**
 * A barra no pé da tela, enquanto há mudança marcada que ainda não vale.
 *
 * Aplicar abre antes o resumo: é dinheiro e acesso, e se confere o que vai
 * mudar para cada um antes de confirmar.
 */
export function BarraDeAplicar({
  logins,
  perfis,
  onFeito,
}: {
  logins: UsuarioAdmin[];
  perfis: PerfilDeAcesso[];
  onFeito: (aviso: string) => void;
}) {
  const [conferindo, setConferindo] = useState(false);

  const aplicar = useMutation({
    mutationFn: async () => {
      await api.post('/usuarios/acessos/aplicar');
    },
    onSuccess: () => {
      setConferindo(false);
      onFeito('Mudanças aplicadas. Já estão valendo.');
    },
  });

  const descartar = useMutation({
    mutationFn: async () => {
      await api.post('/usuarios/acessos/descartar');
    },
    onSuccess: () => onFeito('Mudanças descartadas. Ficou tudo como estava.'),
  });

  const quantas =
    perfis.filter((p) => p.permissoesNovas).length + logins.filter((u) => u.rascunho).length;
  if (quantas === 0) return null;

  const lista = pendencias(logins, perfis);
  const erro = aplicar.error ?? descartar.error;

  return (
    <>
      {/* A folga é só para a barra não cobrir a última linha. */}
      <div className="h-24" />
      <div className="fixed inset-x-2 bottom-2 z-30 mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2 rounded-xl bg-barra px-3.5 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] text-sm text-white shadow-lg">
        <span className="font-semibold">
          {quantas === 1 ? '1 mudança esperando' : `${quantas} mudanças esperando`}
        </span>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => {
              if (confirm('Descartar tudo o que está marcado e ainda não foi aplicado?')) {
                descartar.mutate();
              }
            }}
            disabled={descartar.isPending}
            className="btn btn-p border border-white/30 text-white hover:bg-white/10"
          >
            Descartar
          </button>
          <button
            type="button"
            onClick={() => setConferindo(true)}
            className="btn btn-primario btn-p"
          >
            Aplicar
          </button>
        </div>
      </div>

      {conferindo && (
        <Janela titulo="Aplicar mudanças" onFechar={() => setConferindo(false)}>
          <ul className="lista-dividida rounded-xl border border-tinta-200">
            {lista.map((p) => (
              <li key={p.id} className="px-3 py-2">
                <p className="text-sm font-semibold text-tinta-900">{p.titulo}</p>
                {p.linhas.map((linha) => (
                  <p
                    key={linha}
                    className={`text-[13px] ${
                      linha.startsWith('Deixa de')
                        ? 'font-semibold text-rose-600'
                        : 'text-tinta-600'
                    }`}
                  >
                    {linha}
                  </p>
                ))}
              </li>
            ))}
          </ul>

          {erro && <Aviso tom="erro">{mensagemErro(erro)}</Aviso>}

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setConferindo(false)}
              className="btn btn-neutro"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={() => aplicar.mutate()}
              disabled={aplicar.isPending}
              className="btn btn-primario"
            >
              {aplicar.isPending ? 'Aplicando…' : 'Aplicar agora'}
            </button>
          </div>
        </Janela>
      )}
    </>
  );
}
