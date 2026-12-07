import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormularioEmPassos } from '../../../components/FormularioEmPassos';
import { Aviso, Carregando, Janela, Selo } from '../../../components/ui';
import { api, mensagemErro } from '../../../lib/api';
import { MODULOS_DISTRIBUIVEIS as MODULOS } from '../../../lib/modulos';
import type { NivelDeAcesso, PerfilDeAcesso, UsuarioAdmin } from '../../../lib/types';
import { nomesDe, semPerfil, todosOsModulos, valorDoPerfil, type Niveis } from './acesso';
import { OQueVe } from './pecas';

const NIVEIS: Array<{ valor: NivelDeAcesso; rotulo: string; ligado: string }> = [
  { valor: 'nao', rotulo: 'Não vê', ligado: 'bg-rose-600 text-white' },
  { valor: 'ver', rotulo: 'Só vê', ligado: 'bg-sky-600 text-white' },
  { valor: 'mexer', rotulo: 'Mexe', ligado: 'bg-emerald-600 text-white' },
];

/**
 * A aba dos perfis. Cada um diz, módulo por módulo, se não vê, se só vê ou se
 * mexe — e vale para todos os logins que o usam.
 */
export function Perfis({
  perfis,
  carregando,
  logins,
  onVerPessoas,
}: {
  perfis: PerfilDeAcesso[];
  carregando: boolean;
  logins: UsuarioAdmin[];
  onVerPessoas: () => void;
}) {
  const [editando, setEditando] = useState<PerfilDeAcesso | 'novo' | null>(null);
  const antigos = nomesDe(logins, semPerfil);

  return (
    <>
      <div className="mb-3">
        <button onClick={() => setEditando('novo')} className="btn btn-primario">
          Novo perfil
        </button>
      </div>

      {antigos.length > 0 && (
        <Aviso
          tom="atencao"
          acao={
            <button onClick={onVerPessoas} className="btn btn-neutro btn-p">
              Escolher o perfil
            </button>
          }
        >
          <strong>Ainda sem perfil:</strong> {antigos.join(', ')}. Continuam vendo o que viam.
        </Aviso>
      )}

      {carregando && <Carregando />}
      {!carregando && perfis.length === 0 && (
        <p className="mb-3 text-sm text-tinta-500">
          Nenhum perfil criado. Dê um nome, como "Financeiro", e marque o que ele vê.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {perfis.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setEditando(p)}
            className="flex flex-col items-start rounded-2xl border border-tinta-200 p-3.5 text-left transition hover:border-brand-400 hover:bg-brand-500/5"
          >
            <span className="flex w-full items-center justify-between gap-2">
              <span className="font-display text-base font-semibold text-tinta-900">
                {p.nome}
              </span>
              <span className="text-xs font-semibold text-brand-600 dark:text-brand-300">
                Configurar
              </span>
            </span>
            {p.descricao && (
              <span className="mt-0.5 text-xs text-tinta-500">{p.descricao}</span>
            )}
            {p.permissoesNovas && (
              <span className="mt-1.5">
                <Selo tom="atencao">Falta aplicar</Selo>
              </span>
            )}
            <span className="mt-2 block">
              <OQueVe
                acesso={valorDoPerfil(p.id)}
                niveis={p.permissoesNovas ?? p.permissoes}
              />
            </span>
            <QuemTem nomes={nomesDe(logins, (u) => u.perfil?.id === p.id)} />
          </button>
        ))}

        <PerfilFixo
          nome="Administrador"
          resumo="Vê e faz tudo, e cuida dos logins."
          nomes={nomesDe(logins, (u) => u.role === 'ADMIN')}
        />
        <PerfilFixo
          nome="Técnico de campo"
          resumo="Só a tela do colaborador, no celular."
          nomes={nomesDe(logins, (u) => u.role === 'TECNICO')}
        />
      </div>

      {editando && (
        <EditorDoPerfil
          perfil={editando === 'novo' ? null : editando}
          nomes={
            editando === 'novo' ? [] : nomesDe(logins, (u) => u.perfil?.id === editando.id)
          }
          onFechar={() => setEditando(null)}
        />
      )}
    </>
  );
}

function QuemTem({ nomes }: { nomes: string[] }) {
  return (
    <span className="mt-2 block text-xs text-tinta-400">
      {nomes.length === 0 ? 'Ninguém usa ainda' : nomes.join(', ')}
    </span>
  );
}

/** Administrador e técnico não se configuram: são sempre iguais. */
function PerfilFixo({
  nome,
  resumo,
  nomes,
}: {
  nome: string;
  resumo: string;
  nomes: string[];
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-dashed border-tinta-200 p-3.5">
      <span className="flex items-center justify-between gap-2">
        <span className="font-display text-base font-semibold text-tinta-900">{nome}</span>
        <span className="text-xs text-tinta-400">fixo</span>
      </span>
      <span className="mt-0.5 text-xs text-tinta-500">{resumo}</span>
      <QuemTem nomes={nomes} />
    </div>
  );
}

function EditorDoPerfil({
  perfil,
  nomes,
  onFechar,
}: {
  perfil: PerfilDeAcesso | null;
  /** Quem usa este perfil hoje. */
  nomes: string[];
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const [nome, setNome] = useState(perfil?.nome ?? '');
  const [descricao, setDescricao] = useState(perfil?.descricao ?? '');
  // Abre no que já está marcado, mesmo que ainda não valha.
  const [permissoes, setPermissoes] = useState<Niveis>(() => {
    const marcadas = perfil?.permissoesNovas ?? perfil?.permissoes;
    return Object.fromEntries(MODULOS.map((m) => [m.id, marcadas?.[m.id] ?? 'nao']));
  });

  function pronto() {
    void qc.invalidateQueries({ queryKey: ['usuarios'] });
    onFechar();
  }

  const salvar = useMutation({
    mutationFn: async () => {
      const dados = { nome: nome.trim(), descricao: descricao.trim() || null, permissoes };
      if (perfil) await api.patch(`/usuarios/perfis/${perfil.id}`, dados);
      else {
        await api.post('/usuarios/perfis', {
          ...dados,
          descricao: dados.descricao ?? undefined,
        });
      }
    },
    onSuccess: pronto,
  });

  const apagar = useMutation({
    mutationFn: async () => {
      await api.delete(`/usuarios/perfis/${perfil!.id}`);
    },
    onSuccess: pronto,
  });

  const erro = salvar.error ?? apagar.error;
  const marcados = MODULOS.filter((m) => permissoes[m.id] !== 'nao')
    .map((m) => `${m.nome}${permissoes[m.id] === 'ver' ? ' (só vê)' : ''}`)
    .join(', ');

  return (
    <Janela titulo={perfil ? `Perfil — ${perfil.nome}` : 'Novo perfil'} onFechar={onFechar}>
      <FormularioEmPassos ativo={!perfil}>
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="rotulo" htmlFor="perfil-nome">
              Nome
            </label>
            <input
              id="perfil-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className="campo"
              placeholder="Financeiro, Almoxarife"
              autoComplete="off"
              autoFocus={!perfil}
            />
          </div>
          <div>
            <label className="rotulo" htmlFor="perfil-descricao">
              Para quem é (opcional)
            </label>
            <input
              id="perfil-descricao"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              className="campo"
              autoComplete="off"
            />
          </div>

          <div data-passo="O que este perfil vê" data-passo-valor={marcados || 'nada'}>
            <div className="mb-1.5 flex flex-wrap items-end justify-between gap-2">
              <p className="rotulo !mb-0">O que este perfil vê</p>
              <div className="flex items-center gap-1 text-[11.5px] text-tinta-400">
                Tudo:
                {NIVEIS.map((n) => (
                  <button
                    key={n.valor}
                    type="button"
                    onClick={() => setPermissoes(todosOsModulos(n.valor))}
                    className="rounded-md border border-tinta-200 px-1.5 py-0.5 font-semibold text-tinta-600 transition hover:border-brand-400 hover:text-brand-700"
                  >
                    {n.rotulo}
                  </button>
                ))}
              </div>
            </div>
            <ul className="lista-dividida rounded-xl border border-tinta-200">
              {MODULOS.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-col gap-1.5 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2"
                >
                  <span className="text-[13px] font-medium text-tinta-800">{m.nome}</span>
                  <span
                    role="group"
                    aria-label={m.nome}
                    className="grid grid-cols-3 gap-1 rounded-lg bg-tinta-100 p-0.5"
                  >
                    {NIVEIS.map((n) => {
                      const escolhido = permissoes[m.id] === n.valor;
                      return (
                        <button
                          key={n.valor}
                          type="button"
                          aria-pressed={escolhido}
                          onClick={() =>
                            setPermissoes((atual) => ({ ...atual, [m.id]: n.valor }))
                          }
                          className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold transition ${
                            escolhido ? n.ligado : 'text-tinta-500 hover:text-tinta-800'
                          }`}
                        >
                          {n.rotulo}
                        </button>
                      );
                    })}
                  </span>
                </li>
              ))}
            </ul>
            {!!perfil?.usuarios && (
              <p className="ajuda mt-1.5">
                Só vale depois de Aplicar
                {nomes.length > 0 ? `, para: ${nomes.join(', ')}` : ''}.
              </p>
            )}
          </div>
        </div>

        {erro && <Aviso tom="erro">{mensagemErro(erro)}</Aviso>}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {perfil && (
            <button
              type="button"
              onClick={() => {
                if (confirm(`Apagar o perfil ${perfil.nome}?`)) apagar.mutate();
              }}
              disabled={apagar.isPending}
              className="btn btn-perigo btn-p mr-auto"
            >
              Apagar perfil
            </button>
          )}
          <button type="button" onClick={onFechar} className="btn btn-neutro">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => salvar.mutate()}
            disabled={nome.trim().length < 2 || salvar.isPending}
            className="btn btn-primario"
          >
            {salvar.isPending ? 'Salvando…' : perfil ? 'Salvar' : 'Criar perfil'}
          </button>
        </div>
      </FormularioEmPassos>
    </Janela>
  );
}
