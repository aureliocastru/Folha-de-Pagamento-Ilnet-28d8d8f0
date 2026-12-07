import { MODULOS_DISTRIBUIVEIS as MODULOS } from '../../../lib/modulos';
import { PERFIL_LABEL } from '../../../lib/status';
import type { PerfilDeAcesso, PerfilUsuario } from '../../../lib/types';
import { valorDoPerfil, type Niveis } from './acesso';

/**
 * O seletor de perfil: os criados primeiro, depois os dois fixos.
 *
 * `antigo` é o papel de um login que ainda não tem perfil: aparece escolhido,
 * e some da lista assim que a pessoa recebe um.
 */
export function SeletorDePerfil({
  id,
  valor,
  perfis,
  antigo,
  vazio = false,
  disabled,
  className = 'campo',
  rotulo,
  onChange,
}: {
  id?: string;
  valor: string;
  perfis: PerfilDeAcesso[];
  antigo?: PerfilUsuario | null;
  /** No login novo: nada vem escolhido. */
  vazio?: boolean;
  disabled?: boolean;
  className?: string;
  /** Para o leitor de tela, quando não há rótulo ao lado. */
  rotulo?: string;
  onChange: (valor: string) => void;
}) {
  return (
    <select
      id={id}
      value={valor}
      disabled={disabled}
      aria-label={rotulo}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      {vazio && <option value="">Escolha o perfil…</option>}
      {antigo && <option value={antigo}>Sem perfil (como antes)</option>}
      {perfis.map((p) => (
        <option key={p.id} value={valorDoPerfil(p.id)}>
          {p.nome}
        </option>
      ))}
      <option value="ADMIN">{PERFIL_LABEL.ADMIN}</option>
      <option value="TECNICO">{PERFIL_LABEL.TECNICO}</option>
    </select>
  );
}

const CHIP = 'rounded-full border px-2 py-0.5 text-[11px] font-medium';
const MEXE =
  'border-emerald-300 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-300';
const SO_VE =
  'border-sky-300 bg-sky-500/10 text-sky-700 dark:border-sky-500/40 dark:text-sky-300';

/**
 * O que um acesso vê, de relance: verde mexe, azul só vê, e o que não vê nem
 * aparece — a linha fica curta.
 */
export function OQueVe({ acesso, niveis }: { acesso: string; niveis: Niveis }) {
  if (!acesso) return null;
  if (acesso === 'ADMIN') {
    return <span className="text-xs text-tinta-500">Tudo, e cuida dos logins</span>;
  }
  if (acesso === 'TECNICO') {
    return <span className="text-xs text-tinta-500">Só a tela do colaborador</span>;
  }

  const abertos = MODULOS.filter((m) => niveis[m.id] === 'ver' || niveis[m.id] === 'mexer');
  if (abertos.length === 0) {
    return <span className="text-xs font-medium text-rose-600">Nenhum módulo</span>;
  }
  if (abertos.length === MODULOS.length && abertos.every((m) => niveis[m.id] === 'mexer')) {
    return <span className={`${CHIP} ${MEXE}`}>Mexe em todos os módulos</span>;
  }
  return (
    <span className="flex flex-wrap gap-1.5">
      {abertos.map((m) => {
        const mexe = niveis[m.id] === 'mexer';
        return (
          <span key={m.id} className={`${CHIP} ${mexe ? MEXE : SO_VE}`}>
            {m.nome}
            {!mexe && ' · só vê'}
          </span>
        );
      })}
    </span>
  );
}
