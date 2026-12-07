import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { caminhoDaConta } from '../lib/modulos';
import { IconeBanco, IconeChave, IconePessoas, IconeSetinha } from './icones';

/**
 * O cabeçalho escuro de fora dos módulos: a marca, e à direita quem está logado.
 *
 * É o da tela de módulos, e é também o de Usuários: gerenciar logins não é de
 * módulo nenhum — morava na Folha só por ter nascido lá, e quem cuida dos
 * acessos do almoxarifado tinha de entrar na folha de pagamento para achar.
 */
export function CabecalhoDeFora({ voltarParaModulos = false }: { voltarParaModulos?: boolean }) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  function sair() {
    logout();
    navigate('/login');
  }

  return (
    /* pr generoso: o bloco de notas mora encostado nesta quina, e sem folga o
       "Sair" ficava debaixo dele. */
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-barra py-4 pl-4 pr-14 sm:gap-4 sm:py-5 sm:pl-10 sm:pr-20">
      <div className="flex items-center gap-3.5">
        <Link to="/modulos" title="Voltar para a escolha de módulos">
          <img src="/logo-ilnet.png" alt="ilnet" width={110} height={68} className="h-auto w-[92px]" />
        </Link>
        <span className="text-[10px] font-medium uppercase tracking-[0.22em] text-white/45">
          Finance
        </span>
        {voltarParaModulos && (
          <Link
            to="/modulos"
            className="ml-1 rounded-lg border border-white/10 px-3 py-1.5 text-[12px] font-medium text-white/70 transition hover:border-white/20 hover:bg-white/5 hover:text-white"
          >
            ‹ Módulos
          </Link>
        )}
      </div>

      {/* `ml-auto`: no celular este grupo cai para a segunda linha, e o menu do
          nome precisa continuar encostado à direita para não sair da tela. */}
      <div className="ml-auto flex items-center gap-3">
        <MenuDeQuemEntrou />
        <button
          onClick={sair}
          className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/70 transition hover:border-white/20 hover:bg-white/5 hover:text-white"
        >
          Sair
        </button>
      </div>
    </header>
  );
}

/**
 * Quem está logado. Para o administrador o nome abre um menu com o que é só
 * dele — os logins e o backup do banco —, que antes eram dois botões soltos no
 * cabeçalho (07/12/2026). Para os outros não há o que listar, e o nome leva
 * direto à conta.
 *
 * Esconder do menu não é a trava: a API recusa quem não é administrador.
 */
function MenuDeQuemEntrou() {
  const { usuario } = useAuth();
  const { pathname } = useLocation();
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const administra = usuario?.role === 'ADMIN';

  // Mudou de tela, o menu fecha.
  useEffect(() => setAberto(false), [pathname]);

  // E fecha no toque fora dele ou no Esc.
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false);
    };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  const quem = (
    <>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-500/20 font-display text-xs font-semibold text-brand-300">
        {(usuario?.nome ?? '?').slice(0, 2).toUpperCase()}
      </span>
      <span className="hidden text-[13px] font-medium text-white sm:block">{usuario?.nome}</span>
    </>
  );
  const botao = 'flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition hover:bg-white/5';

  if (!administra) {
    return (
      <Link to={caminhoDaConta(usuario)} className={botao} title="Minha conta">
        {quem}
      </Link>
    );
  }

  const itens = [
    { para: caminhoDaConta(usuario), nome: 'Minha conta', icone: IconePessoas },
    { para: '/usuarios', nome: 'Usuários', icone: IconeChave },
    { para: '/backup', nome: 'Backup', icone: IconeBanco },
  ];

  return (
    <div ref={caixa} className="relative">
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        className={botao}
        title="Conta, usuários e backup"
      >
        {quem}
        <IconeSetinha
          className={`h-3.5 w-3.5 text-white/50 transition-transform ${aberto ? '-rotate-90' : 'rotate-90'}`}
        />
      </button>
      {aberto && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-48 overflow-hidden rounded-xl border border-white/15 bg-[#12264A] p-1 shadow-2xl"
        >
          {itens.map(({ para, nome, icone: Icone }) => (
            <Link
              key={para}
              to={para}
              role="menuitem"
              onClick={() => setAberto(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10 hover:text-white"
            >
              <Icone className="h-4 w-4 text-white/50" />
              {nome}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Uma tela de fora dos módulos: o cabeçalho escuro, e o conteúdo no fundo claro. */
export function TelaDeFora({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-fundo">
      <CabecalhoDeFora voltarParaModulos />
      {children}
    </div>
  );
}
