import type { CSSProperties } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { IconeBomba, IconeChecklist, IconeTrofeu, type Icone } from '../components/icones';
import { recarregarDoServidor } from '../components/AvisoDeVersaoNova';
import { CabecalhoDeFora } from '../components/TelaDeFora';
import { useAuth } from '../lib/auth';
import { cartoesDoColaborador, useInicioDoColaborador } from '../lib/colaborador';
import { caminhoInicial, modulosDoUsuario, TELA_DO_CAMPO } from '../lib/modulos';

/**
 * A primeira tela depois do login: escolher em qual módulo trabalhar. Fundo
 * escuro para emendar no painel de marca do login — e para o módulo, quando
 * abrir, chegar como clareira.
 *
 * Enxuta no celular de propósito (pedido do dono, 22/09/2026): é uma sala de
 * espera, não um lugar de trabalho. No computador, onde sobra tela, ganhou
 * saudação, cartões com a cor de cada área e a luz de fibra do app de cobrança
 * (07/12/2026).
 */
export function Modulos() {
  const { usuario } = useAuth();
  // Quem trabalha nos módulos também é colaborador: tem pontos, pode ter um
  // veículo no nome, e pode coordenar. Cada um é um cartão, ao lado dos
  // módulos, quando o administrador marcou — e quando há o que mostrar.
  const inicio = useInicioDoColaborador(usuario?.role !== 'TECNICO');
  const cartoes = cartoesDoColaborador(inicio.data, usuario);
  const daArea: Array<{ para: string; nome: string; descricao: string; icone: Icone; tom: string }> = [
    ...(cartoes.pontuacao
      ? [{
          para: '/campo/pontuacao',
          nome: 'Minha pontuação',
          descricao: 'Seus pontos do mês, o motivo de cada um e em que lugar você está',
          icone: IconeTrofeu,
          tom: 'bg-amber-400/15 text-amber-300',
        }]
      : []),
    ...(cartoes.abastecimento
      ? [{
          para: '/campo/abastecimento',
          nome: 'Abastecimento',
          descricao: 'O km ou o horímetro e a foto da nota do posto, no veículo que está com você',
          icone: IconeBomba,
          tom: 'bg-sky-500/15 text-sky-300',
        }]
      : []),
    ...(cartoes.pontuar
      ? [{
          para: '/campo/pontuar',
          nome: 'Pontuar',
          descricao: 'Dar ou tirar pontos dos funcionários, com o motivo e a foto',
          icone: IconeChecklist,
          tom: 'bg-emerald-500/15 text-emerald-300',
        }]
      : []),
  ];

  // O técnico de campo não escolhe módulo: ele tem uma tela, e é esta. Chegar
  // aqui (pelo endereço, ou vindo de um módulo que ele não abre) é ser levado
  // de volta ao lugar onde ele tem o que fazer.
  if (usuario?.role === 'TECNICO') {
    return <Navigate to={TELA_DO_CAMPO} replace />;
  }

  const modulos = modulosDoUsuario(usuario);
  const agora = new Date();
  const hora = agora.getHours();
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const nome = usuario?.nome?.trim().split(/\s+/)[0];
  const hoje = agora.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-barra to-[#081225]">
      {/* O fundo do app de cobrança: um clarão azul no alto, a trama de pontos
          e a luz que corre pela fibra. Tudo enfeite, e nada recebe toque. */}
      {/* `overflow-hidden` aqui: o feixe é mais largo que a tela e, sem isto,
          a página inteira podia ser empurrada para o lado. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(900px 520px at 78% -12%, rgba(29,78,216,0.42), transparent 70%),' +
              'radial-gradient(700px 460px at 4% 108%, rgba(56,182,230,0.18), transparent 70%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-60"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
        <span className="feixe-de-fibra top-[30%]" />
        <span className="feixe-de-fibra top-[72%]" style={{ animationDelay: '3.5s' }} />
      </div>

      <div className="relative [&>header]:bg-transparent">
        <CabecalhoDeFora />
      </div>

      <main className="relative mx-auto w-full max-w-[1200px] px-4 py-5 sm:px-10 sm:py-10">
        <div className="surgir">
          <p className="eyebrow mb-1 text-celeste first-letter:uppercase">{hoje}</p>
          <h1 className="font-display text-[22px] font-bold leading-tight tracking-[-0.02em] text-white sm:text-[36px]">
            {saudacao}
            {nome && (
              <>
                ,{' '}
                <span className="bg-gradient-to-r from-celeste to-brand-300 bg-clip-text text-transparent">
                  {nome}
                </span>
              </>
            )}
          </h1>
          <p className="mt-1 text-[13px] text-white/55 sm:text-[15px]">
            Escolha a área que deseja acessar
          </p>
        </div>

        {/*
          No celular cada área continua sendo uma linha baixa, para escolher sem
          rolar; no computador vira um cartão com a cor da área.

          Só o que este perfil enxerga: um cartão que leva a um lugar onde
          todo clique é recusado é pior que cartão nenhum.
        */}
        <div className="mt-4 grid gap-2 sm:mt-8 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {modulos.map((modulo, i) => (
            <CartaoDeArea
              key={modulo.id}
              ordem={i}
              para={caminhoInicial(modulo, usuario)}
              nome={modulo.nome}
              descricao={modulo.descricao}
              icone={modulo.icone}
              tom={modulo.tom}
            />
          ))}
        </div>

        {daArea.length > 0 && (
          <>
            <h2 className="mb-2 mt-6 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.14em] text-white/45 sm:mb-3 sm:mt-9">
              Para você
              <span className="h-px flex-1 bg-white/10" />
            </h2>
            <div className="grid gap-2 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
              {daArea.map((c, i) => (
                <CartaoDeArea
                  key={c.para}
                  ordem={modulos.length + i}
                  compacto
                  para={c.para}
                  nome={c.nome}
                  descricao={c.descricao}
                  icone={c.icone}
                  tom={c.tom}
                />
              ))}
            </div>
          </>
        )}

        {/*
          Atualizar à mão, pedido do dono em 23/09/2026: o app da tela inicial
          do iPhone seguia na versão velha depois de uma mudança, e não havia
          onde tocar para buscar a nova. A data diz qual versão está aberta.
        */}
        <div className="mt-8 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
          <span className="text-[12px] text-white/40">Versão de {__VERSAO__}</span>
          <button
            type="button"
            onClick={recarregarDoServidor}
            className="rounded-lg border border-white/15 px-4 py-2.5 text-[13px] font-semibold text-white/80 transition hover:bg-white/5 active:bg-white/10"
          >
            Atualizar o sistema
          </button>
        </div>
      </main>
    </div>
  );
}

/** A cor viva de cada área, a partir do `tom` dela ("text-emerald-300"). */
const CORES: Record<string, string> = {
  emerald: '#34D399',
  violet: '#A78BFA',
  sky: '#38BDF8',
  cyan: '#22D3EE',
  amber: '#FBBF24',
  rose: '#FB7185',
  fuchsia: '#E879F9',
};

function corDoTom(tom: string): string {
  return CORES[/text-([a-z]+)-/.exec(tom)?.[1] ?? ''] ?? '#38B6E6';
}

/**
 * Uma área: no celular, uma linha com ícone, nome e explicação; no computador,
 * um cartão com a cor dela, que sobe e acende sob o ponteiro.
 *
 * A linha inteira é o alvo, com 60px de altura — acima dos 44px que o dedo
 * pede. A explicação fica numa linha só no celular (`line-clamp-1`): ela
 * ajuda a escolher da primeira vez e atrapalha em todas as outras.
 */
function CartaoDeArea({
  para,
  nome,
  descricao,
  icone: Icone,
  tom,
  ordem,
  compacto = false,
}: {
  para: string;
  nome: string;
  descricao: string;
  icone: Icone;
  tom: string;
  /** A posição na tela: cada cartão entra um instante depois do anterior. */
  ordem: number;
  /** Os atalhos da própria pessoa ficam em linha também no computador. */
  compacto?: boolean;
}) {
  const cor = corDoTom(tom);
  return (
    // A entrada fica no invólucro: a animação prende o `transform`, e o cartão
    // não subiria mais sob o ponteiro.
    <div className="surgir" style={{ animationDelay: `${60 + ordem * 45}ms` }}>
      <Link
        to={para}
        style={{ '--cor': cor } as CSSProperties}
        className={`group relative flex h-full min-h-[60px] items-center gap-3 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-white/[0.08] to-white/[0.02] p-3 backdrop-blur-sm transition duration-200 hover:-translate-y-1 hover:border-[color:var(--cor)] hover:shadow-[0_18px_40px_-18px_var(--cor)] focus-visible:border-[color:var(--cor)] sm:rounded-2xl ${
          compacto ? 'sm:p-4' : 'sm:min-h-[190px] sm:flex-col sm:items-start sm:gap-0 sm:p-5'
        }`}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[3px] origin-left scale-x-[0.3] transition-transform duration-300 group-hover:scale-x-100"
          style={{ background: `linear-gradient(90deg, ${cor}, transparent)` }}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full opacity-[0.14] blur-2xl transition-opacity duration-300 group-hover:opacity-40"
          style={{ background: cor }}
        />

        <span
          className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110 ${
            compacto ? '' : 'sm:h-12 sm:w-12'
          }`}
          style={{
            background: `linear-gradient(135deg, ${cor}45, ${cor}12)`,
            boxShadow: `inset 0 0 0 1px ${cor}40`,
            color: cor,
          }}
        >
          <Icone className={compacto ? 'h-5 w-5' : 'h-5 w-5 sm:h-6 sm:w-6'} />
        </span>

        <span className={`relative min-w-0 ${compacto ? '' : 'sm:mt-4'}`}>
          <span
            className={`block truncate font-display text-[15px] font-semibold text-white ${
              compacto ? 'sm:text-[15px]' : 'sm:text-[18px]'
            }`}
          >
            {nome}
          </span>
          {/* Sem `block`: ele venceria o `display:-webkit-box` do line-clamp, e
              a explicação voltaria a ocupar três linhas. */}
          <span
            className={`line-clamp-1 text-[12px] leading-snug text-white/60 sm:text-[13px] ${
              compacto ? 'sm:line-clamp-2' : 'sm:mt-1 sm:line-clamp-3'
            }`}
          >
            {descricao}
          </span>
        </span>

        {compacto ? (
          <span aria-hidden className="relative ml-auto pr-0.5 text-white/30 group-hover:text-white">
            ›
          </span>
        ) : (
          <>
            <span aria-hidden className="relative ml-auto pr-0.5 text-white/30 sm:hidden">
              ›
            </span>
            <span
              aria-hidden
              className="relative mt-auto hidden items-center gap-1.5 pt-3 text-[12.5px] font-semibold opacity-70 transition-opacity group-hover:opacity-100 sm:flex"
              style={{ color: cor }}
            >
              Abrir
              <span className="transition-transform duration-200 group-hover:translate-x-1">→</span>
            </span>
          </>
        )}
      </Link>
    </div>
  );
}
