import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Carregando, Janela } from '../../../components/ui';
import { api, mensagemErro } from '../../../lib/api';

interface Plano {
  trocar: Array<{ id: string; nome: string; de: string; para: string }>;
  jaIguais: Array<{ id: string; nome: string; email: string }>;
  fora: Array<{ id: string; nome: string; email: string; motivo: string }>;
}

/**
 * Deixa o usuário de cada login igual ao do IXC. Mostra antes quem troca e quem
 * fica; quem troca ganha senha nova e vê o aviso grande na próxima tela.
 */
export function IgualAoIxc() {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button onClick={() => setAberta(true)} className="btn btn-neutro">
        Igualar ao IXC
      </button>
      {aberta && <JanelaIgualAoIxc onFechar={() => setAberta(false)} />}
    </>
  );
}

function JanelaIgualAoIxc({ onFechar }: { onFechar: () => void }) {
  const qc = useQueryClient();
  const previa = useQuery({
    queryKey: ['usuarios', 'igual-ao-ixc'],
    queryFn: async () => (await api.get<Plano>('/usuarios/igual-ao-ixc')).data,
    gcTime: 0,
  });
  const aplicar = useMutation({
    mutationFn: async () =>
      (await api.post<{ trocados: number }>('/usuarios/igual-ao-ixc')).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['usuarios'] }),
  });

  const plano = previa.data;
  return (
    <Janela titulo="Login igual ao do IXC" onFechar={onFechar} media>
      {previa.isLoading && <Carregando />}
      {previa.isError && <p className="text-sm text-rose-600">{mensagemErro(previa.error)}</p>}

      {aplicar.isSuccess ? (
        <div className="space-y-3 text-sm">
          <p className="font-medium text-emerald-700 dark:text-emerald-300">
            {aplicar.data.trocados} login(s) trocado(s). Cada pessoa vai ver o aviso com o usuário e a
            senha novos.
          </p>
          <button onClick={onFechar} className="btn btn-primario w-full">
            Fechar
          </button>
        </div>
      ) : (
        plano && (
          <div className="space-y-4 text-sm">
            <section>
              <h3 className="mb-1 font-semibold text-tinta-900 dark:text-white">
                Vão trocar ({plano.trocar.length})
              </h3>
              {plano.trocar.length === 0 && <p className="text-tinta-400">Ninguém.</p>}
              <ul className="divide-y divide-tinta-100 rounded-lg border border-tinta-200">
                {plano.trocar.map((t) => (
                  <li key={t.id} className="px-3 py-1.5">
                    <div className="font-medium">{t.nome}</div>
                    <div className="text-xs text-tinta-500">
                      {t.de} → <strong className="text-tinta-900 dark:text-white">{t.para}</strong>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            {plano.fora.length > 0 && (
              <section>
                <h3 className="mb-1 font-semibold text-amber-700 dark:text-amber-300">
                  ⚠ Ficam como estão ({plano.fora.length})
                </h3>
                <ul className="divide-y divide-tinta-100 rounded-lg border border-amber-300">
                  {plano.fora.map((f) => (
                    <li key={f.id} className="px-3 py-1.5">
                      <div className="font-medium">{f.nome}</div>
                      <div className="text-xs text-tinta-500">
                        {f.email} · {f.motivo}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {plano.jaIguais.length > 0 && (
              <p className="text-xs text-tinta-500">
                Já entram com o usuário do IXC: {plano.jaIguais.map((j) => j.nome).join(', ')}.
              </p>
            )}

            {aplicar.isError && <p className="text-rose-600">{mensagemErro(aplicar.error)}</p>}
            <button
              onClick={() => aplicar.mutate()}
              disabled={aplicar.isPending || plano.trocar.length === 0}
              className="btn btn-primario w-full"
            >
              {aplicar.isPending ? 'Trocando…' : `Trocar ${plano.trocar.length} login(s)`}
            </button>
          </div>
        )
      )}
    </Janela>
  );
}
