import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

/**
 * O aviso grande do login trocado para o do IXC (18/12/2026): mostra o usuário
 * e a senha novos da própria pessoa, para ela tirar print. Não fecha clicando
 * fora — só no botão, e o botão apaga a cópia da senha no servidor.
 */
export function AvisoDeAcessoNovo() {
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const aviso = useQuery({
    queryKey: ['acesso-novo', usuario?.id],
    enabled: !!usuario,
    queryFn: async () =>
      (await api.get<{ acesso: { usuario: string; senha: string } | null }>('/usuarios/eu/acesso-novo'))
        .data.acesso,
  });
  const visto = useMutation({
    mutationFn: () => api.post('/usuarios/eu/acesso-novo/visto'),
    onSuccess: () => qc.setQueryData(['acesso-novo', usuario?.id], null),
  });

  const acesso = aviso.data;
  if (!usuario || !acesso) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="acesso-novo-titulo"
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border-4 border-amber-400 bg-white p-6 text-center shadow-2xl dark:bg-tinta-900">
        <div className="mb-2 text-5xl" aria-hidden>
          ⚠️
        </div>
        <h2 id="acesso-novo-titulo" className="text-2xl font-bold text-tinta-900 dark:text-white">
          Seu acesso mudou
        </h2>
        <p className="mt-2 text-base text-tinta-700 dark:text-tinta-200">
          Agora você entra com o mesmo usuário do IXC.{' '}
          <strong>Tire um print desta tela agora.</strong>
        </p>

        <dl className="mt-5 space-y-3 rounded-xl bg-amber-50 p-4 text-left dark:bg-amber-500/10">
          <div>
            <dt className="text-sm font-medium text-tinta-600 dark:text-tinta-300">Usuário</dt>
            <dd className="select-all break-all font-mono text-2xl font-bold text-tinta-900 dark:text-white">
              {acesso.usuario}
            </dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-tinta-600 dark:text-tinta-300">Senha</dt>
            <dd className="select-all break-all font-mono text-2xl font-bold text-tinta-900 dark:text-white">
              {acesso.senha}
            </dd>
          </div>
        </dl>

        <p className="mt-4 text-sm text-tinta-600 dark:text-tinta-300">
          Depois de fechar, esta senha não aparece mais. Para trocar, use "Trocar minha senha".
        </p>

        <button
          onClick={() => visto.mutate()}
          disabled={visto.isPending}
          className="btn btn-primario mt-5 w-full py-3 text-base"
        >
          {visto.isPending ? 'Fechando…' : 'Já tirei o print'}
        </button>
        {visto.isError && (
          <p className="mt-2 text-sm text-rose-600">Não consegui fechar. Tente de novo.</p>
        )}
      </div>
    </div>
  );
}
