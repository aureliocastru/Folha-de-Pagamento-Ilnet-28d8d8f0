import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { FormularioEmPassos } from '../../../components/FormularioEmPassos';
import { SeletorComBusca } from '../../../components/SeletorComBusca';
import { Aviso, Janela } from '../../../components/ui';
import { api, mensagemErro } from '../../../lib/api';
import { AREAS_DO_COLABORADOR, AREAS_PADRAO } from '../../../lib/colaborador';
import type { PerfilDeAcesso, UsuarioAdmin } from '../../../lib/types';
import {
  comoVaiFicar,
  dadosDoAcesso,
  niveisDoAcesso,
  ROTULO_DA_AREA,
  semPerfil,
  senhaAleatoria,
  valorDoAcesso,
  type ColaboradorParaLigar,
} from './acesso';
import { OQueVe, SeletorDePerfil } from './pecas';

/**
 * Tudo de um login numa janela só — a mesma para criar e para editar.
 *
 * O que a pessoa vê nos módulos vem do perfil; aqui só se escolhe qual. Fora
 * dele ficam as marcas que são de cada pessoa: o que é dela mesma, e poder
 * pagar contas.
 *
 * Num login que já existe, perfil e marcas só valem no Aplicar; a janela mostra
 * o que já está marcado.
 */
export function FichaDoLogin({
  usuario,
  perfis,
  colaboradores,
  logins,
  souEu,
  onFechar,
  onSalvo,
  onSenha,
}: {
  /** Null = login novo. */
  usuario: UsuarioAdmin | null;
  perfis: PerfilDeAcesso[];
  colaboradores: ColaboradorParaLigar[];
  /** Os logins que já existem: é por eles que se sabe se a pessoa já entra. */
  logins: UsuarioAdmin[];
  /** O próprio administrador logado: a API não o deixa rebaixar-se. */
  souEu: boolean;
  onFechar: () => void;
  onSalvo: (aviso: string) => void;
  onSenha: () => void;
}) {
  const marcado = usuario ? comoVaiFicar(usuario, perfis) : null;
  const acessoDeAntes = marcado ? valorDoAcesso(marcado) : '';
  const [nome, setNome] = useState(usuario?.nome ?? '');
  const [email, setEmail] = useState(usuario?.email ?? '');
  const [senha, setSenha] = useState('');
  const [acesso, setAcesso] = useState(acessoDeAntes);
  const [ativo, setAtivo] = useState(usuario?.ativo ?? true);
  /** Só o ligado à mão vem escolhido; o achado pelo nome é o "vazio". */
  const [funcionarioId, setFuncionarioId] = useState(
    usuario?.colaborador && !usuario.colaborador.automatico ? usuario.colaborador.id : '',
  );
  const [minhaArea, setMinhaArea] = useState<string[]>(
    marcado ? marcado.minhaArea ?? [] : AREAS_PADRAO,
  );
  const [podePagar, setPodePagar] = useState(marcado?.podePagar ?? false);

  const niveis = niveisDoAcesso(acesso, perfis, usuario?.modulos ?? []);

  /** Alguma coisa diferente do que vale hoje, que vai esperar o Aplicar. */
  const esperaAplicar =
    !!usuario &&
    (acesso !== valorDoAcesso(usuario) ||
      podePagar !== !!usuario.podePagar ||
      [...minhaArea].sort().join() !== [...(usuario.minhaArea ?? [])].sort().join());

  // Uma pessoa, um login: a escolhida já entrando por outro, não se cria.
  const jaEntra =
    !usuario && funcionarioId
      ? logins.find((l) => l.colaborador?.id === funcionarioId) ?? null
      : null;

  const valido =
    nome.trim().length >= 2 &&
    email.trim().length >= 2 &&
    (!!usuario || (senha.length >= 8 && acesso !== '' && !jaEntra));

  const salvar = useMutation({
    mutationFn: async () => {
      const dados = {
        nome: nome.trim(),
        email: email.trim(),
        minhaArea,
        podePagar,
        // Sem mudar o perfil, o acesso não vai: o login antigo fica como está.
        ...(acesso !== acessoDeAntes ? dadosDoAcesso(acesso) : {}),
      };
      if (usuario) {
        await api.patch(`/usuarios/${usuario.id}`, {
          ...dados,
          funcionarioId: funcionarioId || null,
          ...(souEu ? {} : { ativo }),
        });
      } else {
        const { perfilId, ...resto } = dados;
        await api.post('/usuarios', {
          ...resto,
          senha,
          ...(perfilId ? { perfilId } : {}),
          ...(funcionarioId ? { funcionarioId } : {}),
        });
      }
    },
    onSuccess: () => {
      if (!usuario) {
        onSalvo(`Login de ${nome.trim()} criado. Passe a senha para a pessoa.`);
      } else if (esperaAplicar) {
        onSalvo(`Mudanças de ${nome.trim()} marcadas. Clique em Aplicar para valer.`);
      } else {
        onSalvo(`Login de ${nome.trim()} atualizado.`);
      }
    },
  });

  const excluir = useMutation({
    mutationFn: async () => {
      await api.delete(`/usuarios/${usuario!.id}`);
    },
    onSuccess: () => onSalvo('Login excluído.'),
  });

  function confirmarESalvar() {
    if (
      acesso === 'ADMIN' &&
      acessoDeAntes !== 'ADMIN' &&
      !confirm(`Dar a ${nome.trim()} acesso total, como administrador?`)
    ) {
      return;
    }
    salvar.mutate();
  }

  function trocarPerfil(valor: string) {
    setAcesso(valor);
    // O técnico de campo é quem instala e retira aparelho: as ordens de
    // serviço já vêm marcadas, como no script dos logins de campo.
    if (!usuario && valor === 'TECNICO') {
      setMinhaArea((areas) => (areas.includes('os') ? areas : [...areas, 'os']));
    }
  }

  const erro = salvar.error ?? excluir.error;
  const areasEscritas = minhaArea.map((a) => ROTULO_DA_AREA[a] ?? a).join(', ');

  return (
    <Janela
      titulo={usuario ? `Editar — ${usuario.nome}` : 'Novo login'}
      onFechar={onFechar}
    >
      <FormularioEmPassos ativo={!usuario}>
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="rotulo" htmlFor="login-nome">
              Nome
            </label>
            <input
              id="login-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className="campo"
              placeholder="Ex.: Maria Souza"
              autoComplete="off"
              autoFocus={!usuario}
            />
          </div>
          <div>
            <label className="rotulo" htmlFor="login-email">
              Usuário (é com ele que se entra)
            </label>
            <input
              id="login-email"
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="campo"
              placeholder="Ex.: maria ou maria@empresa.com"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
          {!usuario && (
            <div>
              <label className="rotulo" htmlFor="login-senha">
                Senha
              </label>
              <div className="flex gap-2">
                <input
                  id="login-senha"
                  type="text"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className="campo min-w-0 flex-1"
                  placeholder="mínimo 8 caracteres"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setSenha(senhaAleatoria())}
                  className="btn btn-neutro shrink-0"
                  title="Gerar uma senha de dez letras e números"
                >
                  Gerar
                </button>
              </div>
            </div>
          )}
          <div>
            <label className="rotulo" htmlFor="login-perfil">
              Perfil
            </label>
            <SeletorDePerfil
              id="login-perfil"
              valor={acesso}
              perfis={perfis}
              antigo={usuario && semPerfil(usuario) ? usuario.role : null}
              vazio={!usuario}
              disabled={souEu}
              onChange={trocarPerfil}
              className="campo disabled:opacity-60"
            />
            <div className="mt-1.5">
              <OQueVe acesso={acesso} niveis={niveis} />
            </div>
          </div>
          <div>
            <label className="rotulo" htmlFor="login-colaborador">
              Quem é no cadastro de funcionários
            </label>
            <SeletorComBusca
              id="login-colaborador"
              value={funcionarioId}
              onChange={(id) => {
                setFuncionarioId(id);
                if (usuario) return;
                // O nome do login sai do cadastro, se ainda não foi digitado
                // (ou se o que está lá é o de outra pessoa escolhida antes).
                const escolhido = colaboradores.find((c) => c.id === id);
                const nomeDoCadastro = colaboradores.some((c) => c.nome === nome);
                if (escolhido && (!nome.trim() || nomeDoCadastro)) setNome(escolhido.nome);
              }}
              vazio="Achar pelo nome"
              opcoes={colaboradores.map((c) => ({
                valor: c.id,
                rotulo: c.apelido ? `${c.nome} (${c.apelido})` : c.nome,
              }))}
              procurar="Procurar pelo nome ou apelido…"
            />
            {jaEntra && (
              <p className="mt-1 text-xs font-semibold text-rose-600">
                Essa pessoa já entra pelo login de {jaEntra.nome} ({jaEntra.email}). Uma
                pessoa, um login: use aquele.
              </p>
            )}
            {usuario && !funcionarioId && (
              <p className="ajuda">
                {usuario.colaborador?.automatico
                  ? `Achado pelo nome: ${usuario.colaborador.nomeCompleto}.`
                  : 'Pelo nome não se achou ninguém. Escolha a pessoa.'}
              </p>
            )}
          </div>

          <div data-passo="O que é da própria pessoa" data-passo-valor={areasEscritas || 'nada'}>
            <p className="rotulo">O que é da própria pessoa</p>
            <div className="flex flex-col gap-1.5">
              {AREAS_DO_COLABORADOR.map((a) => (
                <label key={a.id} className="opcao">
                  <input
                    type="checkbox"
                    className="marcador"
                    checked={minhaArea.includes(a.id)}
                    onChange={(e) =>
                      setMinhaArea((areas) =>
                        e.target.checked ? [...areas, a.id] : areas.filter((x) => x !== a.id),
                      )
                    }
                  />
                  {ROTULO_DA_AREA[a.id] ?? a.nome}
                </label>
              ))}
            </div>
          </div>

          <div data-passo="Pagar contas" data-passo-valor={podePagar ? 'pode' : 'não pode'}>
            <p className="rotulo">Dinheiro</p>
            {acesso === 'ADMIN' ? (
              <p className="text-sm text-tinta-500">Administrador sempre pode pagar contas.</p>
            ) : (
              <>
                <label className="opcao">
                  <input
                    type="checkbox"
                    className="marcador"
                    checked={podePagar}
                    onChange={(e) => setPodePagar(e.target.checked)}
                  />
                  Pode pagar contas
                </label>
                {podePagar && acesso !== '' && niveis['contas-pagar'] !== 'mexer' && (
                  <p className="mt-1 text-xs font-semibold text-amber-600 dark:text-amber-300">
                    Só vale se o perfil mexer em Contas a Pagar.
                  </p>
                )}
              </>
            )}
          </div>

          {usuario && !souEu && (
            <div>
              <p className="rotulo">Entrada</p>
              <label className="opcao">
                <input
                  type="checkbox"
                  className="marcador"
                  checked={ativo}
                  onChange={(e) => setAtivo(e.target.checked)}
                />
                Pode entrar no sistema
              </label>
            </div>
          )}
        </div>

        {esperaAplicar && (
          <p className="mt-3 text-xs font-semibold text-amber-600 dark:text-amber-300">
            Perfil, o que é da pessoa e pagar contas só valem depois de Aplicar.
          </p>
        )}

        {erro && <Aviso tom="erro">{mensagemErro(erro)}</Aviso>}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {usuario && (
            <div className="mr-auto flex flex-wrap gap-2">
              <button type="button" onClick={onSenha} className="btn btn-neutro btn-p">
                Trocar senha
              </button>
              {!souEu && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      confirm(
                        `Excluir o login de ${usuario.nome}? Se for só afastamento, prefira desmarcar "Pode entrar".`,
                      )
                    ) {
                      excluir.mutate();
                    }
                  }}
                  disabled={excluir.isPending}
                  className="btn btn-perigo btn-p"
                >
                  Excluir
                </button>
              )}
            </div>
          )}
          <button type="button" onClick={onFechar} className="btn btn-neutro">
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmarESalvar}
            disabled={!valido || salvar.isPending}
            className="btn btn-primario"
          >
            {salvar.isPending ? 'Salvando…' : usuario ? 'Salvar' : 'Criar login'}
          </button>
        </div>
      </FormularioEmPassos>
    </Janela>
  );
}
