import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Aviso, Janela } from '../../../components/ui';
import { api, mensagemErro } from '../../../lib/api';
import type { UsuarioAdmin } from '../../../lib/types';

/**
 * A senha de um login: gerar uma nova ou digitar uma.
 *
 * Ninguém vê a senha atual de ninguém. A nova aparece só nesta janela, na hora
 * em que é criada, para ser passada à pessoa.
 */
export function SenhaDoLogin({
  usuario,
  onFechar,
  onMudou,
}: {
  usuario: UsuarioAdmin;
  onFechar: () => void;
  onMudou: () => void;
}) {
  const [senha, setSenha] = useState<string | null>(null);
  const [copiada, setCopiada] = useState(false);
  const [digitada, setDigitada] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);

  const gerar = useMutation({
    mutationFn: async () =>
      (await api.post<{ senha: string }>(`/usuarios/${usuario.id}/gerar-senha`)).data.senha,
    onSuccess: (s) => {
      setSenha(s);
      setAviso('Senha nova gravada. A antiga não entra mais — passe esta para a pessoa.');
      onMudou();
    },
  });

  const definir = useMutation({
    mutationFn: async () => {
      await api.patch(`/usuarios/${usuario.id}`, { senha: digitada });
      return digitada;
    },
    onSuccess: (s) => {
      setSenha(s);
      setDigitada('');
      setAviso('Senha trocada. A antiga não entra mais.');
      onMudou();
    },
  });

  async function copiar() {
    if (!senha) return;
    try {
      await navigator.clipboard.writeText(senha);
      setCopiada(true);
      setTimeout(() => setCopiada(false), 2000);
    } catch {
      // Navegador que recusa a área de transferência: a senha está na tela.
    }
  }

  const erro = gerar.error ?? definir.error;

  return (
    <Janela titulo={`Senha — ${usuario.nome}`} onFechar={onFechar}>
      <p className="mb-4 text-sm text-tinta-500">
        Entra com <strong className="text-tinta-800">{usuario.email}</strong>.
      </p>

      <div className="rounded-2xl bg-realce p-4">
        <p className="eyebrow mb-2">{senha ? 'Senha nova' : 'Senha'}</p>
        {senha ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="num select-all rounded-lg border border-tinta-200 bg-papel px-3 py-2 font-mono text-lg font-semibold tracking-wide text-tinta-900">
              {senha}
            </span>
            <button type="button" onClick={copiar} className="btn btn-neutro btn-p">
              {copiada ? 'Copiada!' : 'Copiar'}
            </button>
          </div>
        ) : (
          <p className="text-sm text-tinta-600">
            A senha atual não pode ser vista. Gere ou digite uma nova aqui embaixo.
          </p>
        )}
        {aviso && <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">{aviso}</p>}
      </div>

      <div className="mt-4 grid max-w-2xl grid-cols-1 gap-3">
        <div>
          <p className="rotulo">Senha nova, sorteada</p>
          <button
            type="button"
            onClick={() => {
              if (confirm(`Gerar uma senha nova para ${usuario.nome}? A atual deixa de entrar.`)) {
                gerar.mutate();
              }
            }}
            disabled={gerar.isPending}
            className="btn btn-neutro w-full"
          >
            {gerar.isPending ? 'Gerando…' : 'Gerar senha nova'}
          </button>
        </div>
        <div>
          <label className="rotulo" htmlFor="senha-digitada">
            Ou digite uma
          </label>
          <div className="flex gap-2">
            <input
              id="senha-digitada"
              type="text"
              value={digitada}
              onChange={(e) => setDigitada(e.target.value)}
              className="campo min-w-0 flex-1"
              placeholder="mínimo 8 caracteres"
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={() => definir.mutate()}
              disabled={digitada.length < 8 || definir.isPending}
              className="btn btn-primario shrink-0"
            >
              Salvar
            </button>
          </div>
        </div>
      </div>

      {erro && <Aviso tom="erro">{mensagemErro(erro)}</Aviso>}
    </Janela>
  );
}
