import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Aviso,
  CabecalhoPagina,
  Carregando,
  FichaEmAbas,
  Pagina,
  PainelDaAba,
  Selo,
} from '../../components/ui';
import { api, mensagemErro } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { combina } from '../../lib/busca';
import type { PerfilDeAcesso, UsuarioAdmin } from '../../lib/types';
import {
  comoVaiFicar,
  dadosDoAcesso,
  niveisDoAcesso,
  nomeDoAcesso,
  pagaContas,
  perfisComoVaoFicar,
  semPerfil,
  valorDoAcesso,
  type ColaboradorParaLigar,
} from './acessos/acesso';
import { BarraDeAplicar } from './acessos/BarraDeAplicar';
import { FichaDoLogin } from './acessos/FichaDoLogin';
import { IgualAoIxc } from './acessos/IgualAoIxc';
import { OQueVe, SeletorDePerfil } from './acessos/pecas';
import { Perfis } from './acessos/Perfis';
import { SenhaDoLogin } from './acessos/SenhaDoLogin';

type Aba = 'perfis' | 'pessoas';

/**
 * Quem entra no sistema, em duas abas: nos **Perfis** se marca o que cada um
 * vê; em **Pessoas** só se escolhe o perfil de cada login.
 *
 * O que muda o que alguém pode fazer fica marcado, e só vale no Aplicar da
 * barra no pé da tela. A tela mostra como vai ficar.
 */
export function Usuarios() {
  const qc = useQueryClient();
  const { usuario: eu } = useAuth();
  // A aba mora no endereço: recarregar ou voltar cai no mesmo lugar.
  const [parametros, setParametros] = useSearchParams();
  const aba: Aba = parametros.get('aba') === 'pessoas' ? 'pessoas' : 'perfis';
  const irPara = (qual: Aba) => setParametros({ aba: qual }, { replace: true });

  const [feedback, setFeedback] = useState<string | null>(null);
  const [erro, setErro] = useState(false);
  /** A ficha aberta: um login que existe, ou um novo. */
  const [ficha, setFicha] = useState<UsuarioAdmin | 'novo' | null>(null);
  const [senhaDe, setSenhaDe] = useState<UsuarioAdmin | null>(null);

  const lista = useQuery({
    queryKey: ['usuarios'],
    queryFn: async () => (await api.get<UsuarioAdmin[]>('/usuarios')).data,
  });
  const perfis = useQuery({
    queryKey: ['usuarios', 'perfis'],
    queryFn: async () => (await api.get<PerfilDeAcesso[]>('/usuarios/perfis')).data,
  });
  const colaboradores = useQuery({
    queryKey: ['usuarios', 'colaboradores'],
    queryFn: async () =>
      (await api.get<ColaboradorParaLigar[]>('/usuarios/colaboradores')).data,
  });

  function avisar(texto: string, falhou = false) {
    setErro(falhou);
    setFeedback(texto);
    if (!falhou) setTimeout(() => setFeedback(null), 4000);
  }
  function invalidar() {
    void qc.invalidateQueries({ queryKey: ['usuarios'] });
  }

  const perfisFuturos = perfisComoVaoFicar(perfis.data ?? []);
  const loginsFuturos = (lista.data ?? []).map((u) => comoVaiFicar(u, perfisFuturos));

  const trocarPerfil = useMutation({
    mutationFn: async ({ id, valor }: { id: string; valor: string }) =>
      (await api.patch<UsuarioAdmin>(`/usuarios/${id}`, dadosDoAcesso(valor))).data,
    onSuccess: (u) => {
      avisar(
        u.rascunho
          ? `Marcado para ${u.nome}. Clique em Aplicar para valer.`
          : `${u.nome} fica como está hoje.`,
      );
      invalidar();
    },
    onError: (err) => avisar(mensagemErro(err), true),
  });

  return (
    <Pagina>
      <CabecalhoPagina secao="Usuários" titulo="Quem entra no sistema" />

      {feedback && <Aviso tom={erro ? 'erro' : 'marca'}>{feedback}</Aviso>}

      <FichaEmAbas<Aba>
        className="surgir surgir-1"
        abas={[
          { id: 'perfis', rotulo: 'Perfis', selo: perfis.data?.length },
          { id: 'pessoas', rotulo: 'Pessoas', selo: lista.data?.length },
        ]}
        atual={aba}
        onTrocar={irPara}
      >
        <PainelDaAba aberta={aba === 'perfis'}>
          <Perfis
            perfis={perfis.data ?? []}
            carregando={perfis.isLoading}
            logins={loginsFuturos}
            onVerPessoas={() => irPara('pessoas')}
          />
        </PainelDaAba>
        <PainelDaAba aberta={aba === 'pessoas'}>
          <Pessoas
            logins={lista.data}
            perfis={perfis.data ?? []}
            perfisFuturos={perfisFuturos}
            meuId={eu?.id}
            pendente={trocarPerfil.isPending}
            onNovo={() => setFicha('novo')}
            onEditar={setFicha}
            onPerfil={(u, valor) => {
              if (
                valor === 'ADMIN' &&
                !confirm(`Dar a ${u.nome} acesso total, como administrador?`)
              ) {
                return;
              }
              trocarPerfil.mutate({ id: u.id, valor });
            }}
          />
        </PainelDaAba>
      </FichaEmAbas>

      <BarraDeAplicar
        logins={lista.data ?? []}
        perfis={perfis.data ?? []}
        onFeito={(aviso) => {
          avisar(aviso);
          invalidar();
        }}
      />

      {ficha && (
        <FichaDoLogin
          usuario={ficha === 'novo' ? null : ficha}
          perfis={perfisFuturos}
          colaboradores={colaboradores.data ?? []}
          logins={lista.data ?? []}
          souEu={ficha !== 'novo' && ficha.id === eu?.id}
          onFechar={() => setFicha(null)}
          onSalvo={(aviso) => {
            setFicha(null);
            avisar(aviso);
            invalidar();
          }}
          onSenha={() => {
            if (ficha === 'novo') return;
            setSenhaDe(ficha);
            setFicha(null);
          }}
        />
      )}

      {senhaDe && (
        <SenhaDoLogin
          usuario={senhaDe}
          onFechar={() => setSenhaDe(null)}
          onMudou={invalidar}
        />
      )}
    </Pagina>
  );
}

const COLUNAS =
  'md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,6fr)_auto] md:items-center md:gap-3';

/** Os logins, um por linha: quem é, o perfil, o que vê com ele. */
function Pessoas({
  logins,
  perfis,
  perfisFuturos,
  meuId,
  pendente,
  onNovo,
  onEditar,
  onPerfil,
}: {
  logins: UsuarioAdmin[] | undefined;
  /** O que vale hoje. */
  perfis: PerfilDeAcesso[];
  /** O que vai valer depois do Aplicar. */
  perfisFuturos: PerfilDeAcesso[];
  meuId: string | undefined;
  pendente: boolean;
  onNovo: () => void;
  onEditar: (u: UsuarioAdmin) => void;
  onPerfil: (u: UsuarioAdmin, valor: string) => void;
}) {
  const [busca, setBusca] = useState('');
  const achados = (logins ?? []).filter((u) =>
    combina([u.nome, u.email, u.role, u.perfil?.nome, u.colaborador?.nomeCompleto], busca),
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <input
          type="search"
          className="campo max-w-xs"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Procurar pelo nome, e-mail ou perfil"
          aria-label="Procurar login"
          autoComplete="off"
        />
        <div className="flex gap-2">
          <IgualAoIxc />
          <button onClick={onNovo} className="btn btn-primario">
            Novo login
          </button>
        </div>
      </div>

      {!logins && <Carregando />}
      {logins && achados.length === 0 && (
        <p className="text-sm text-tinta-400">
          Nenhum login com "{busca.trim()}" no nome, no e-mail ou no perfil.
        </p>
      )}

      {achados.length > 0 && (
        <ul className="overflow-hidden rounded-xl border border-tinta-200 text-sm">
          <li className={`eyebrow faixa-titulo hidden px-3.5 py-2 ${COLUNAS}`}>
            <span>Pessoa</span>
            <span>Perfil</span>
            <span>O que vê</span>
            <span className="w-16" />
          </li>
          {achados.map((u) => {
            const souEu = u.id === meuId;
            // A linha mostra como vai ficar; o "Hoje" lembra o que ainda vale.
            const depois = comoVaiFicar(u, perfisFuturos);
            const valor = valorDoAcesso(depois);
            // Muda também quem não foi mexido, quando o perfil dele foi.
            const falta =
              !!u.rascunho ||
              perfis.some((p) => p.id === depois.perfil?.id && !!p.permissoesNovas);
            return (
              <li
                key={u.id}
                className={`linha flex flex-col gap-2 px-3.5 py-2.5 ${COLUNAS} ${
                  u.ativo ? '' : 'opacity-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 font-medium text-tinta-900">
                    {u.nome}
                    {souEu && (
                      <span className="text-[11px] font-normal text-tinta-400">você</span>
                    )}
                    {!u.ativo && <Selo tom="neutro">Desligado</Selo>}
                    {depois.role !== 'ADMIN' && pagaContas(depois, perfisFuturos) && (
                      <Selo tom="info">Paga contas</Selo>
                    )}
                    {falta && <Selo tom="atencao">Falta aplicar</Selo>}
                    {u.foraDoIxc && (
                      <Selo tom="erro" titulo="Este login não é o de nenhum usuário ativo do IXC. A troca não mexeu nele.">
                        ⚠ Não é do IXC
                      </Selo>
                    )}
                    {u.avisoPendente && (
                      <Selo tom="info" titulo="Ainda não viu o aviso com o usuário e a senha novos.">
                        Aviso não visto
                      </Selo>
                    )}
                  </div>
                  <div className="truncate text-xs text-tinta-400">{u.email}</div>
                  <ColaboradorDoLogin usuario={u} />
                </div>
                <div>
                  <SeletorDePerfil
                    valor={valor}
                    perfis={perfis}
                    antigo={semPerfil(u) ? u.role : null}
                    disabled={souEu || pendente}
                    rotulo={`Perfil de ${u.nome}`}
                    onChange={(novo) => onPerfil(u, novo)}
                    className={`campo disabled:opacity-60 ${
                      semPerfil(depois) ? '!border-amber-400' : ''
                    }`}
                  />
                  {valor !== valorDoAcesso(u) && (
                    <p className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-300">
                      Hoje: {nomeDoAcesso(u)}
                    </p>
                  )}
                </div>
                <div>
                  <OQueVe
                    acesso={valor}
                    niveis={niveisDoAcesso(valor, perfisFuturos, depois.modulos)}
                  />
                </div>
                <button
                  onClick={() => onEditar(u)}
                  className="btn btn-neutro btn-p w-16 self-start md:self-center"
                  aria-label={`Editar ${u.nome}`}
                >
                  Editar
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/**
 * Quem este login é no cadastro, embaixo do nome, na lista.
 *
 * Sem ninguém ligado, o aviso aparece em qualquer perfil: sem o vínculo, a
 * Minha área não mostra a pontuação — e o almoxarife ou o escritório também
 * têm pontos. O veículo não depende disso: ele pode ficar no nome do login. Só o
 * administrador fica em cinza: é quase sempre o login genérico da casa.
 */
function ColaboradorDoLogin({ usuario }: { usuario: UsuarioAdmin }) {
  const c = usuario.colaborador;
  if (!c) {
    return (
      <div
        className={`mt-0.5 text-[11px] font-medium ${
          usuario.role === 'ADMIN' ? 'text-tinta-400' : 'text-amber-600 dark:text-amber-300'
        }`}
      >
        sem cadastro ligado
      </div>
    );
  }
  return (
    <div
      className="mt-0.5 text-[11px] text-tinta-500"
      title={
        c.automatico
          ? 'Achado pelo nome. Se estiver errado, escolha a pessoa em "Editar".'
          : 'Ligado pelo administrador.'
      }
    >
      é {c.nomeCompleto}
      {c.automatico && <span className="text-tinta-400"> · pelo nome</span>}
    </div>
  );
}
