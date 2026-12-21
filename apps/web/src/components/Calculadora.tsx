import { useEffect, useRef, useState } from 'react';

/** Onde a conta e as últimas contas ficam enquanto a aba do navegador viver. */
const CHAVE = 'calculadora';
const MAX_HISTORICO = 8;

type Guardado = { conta: string; historico: { conta: string; resultado: number }[] };

function lerGuardado(): Guardado {
  try {
    const bruto = sessionStorage.getItem(CHAVE);
    if (bruto) return JSON.parse(bruto) as Guardado;
  } catch {
    // Sem armazenamento, ou algo estranho guardado: começa do zero.
  }
  return { conta: '', historico: [] };
}

function guardar(g: Guardado) {
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify(g));
  } catch {
    // Janela anônima: a conta vale só enquanto a aba vive.
  }
}

/**
 * Um número escrito do jeito daqui: vírgula para os centavos, ponto para o
 * milhar. "1.500,50" é mil e quinhentos. O ponto só vira separador decimal
 * quando não pode ser milhar ("2.5"), porque é assim que muita gente digita no
 * teclado numérico.
 */
function lerNumero(texto: string): number {
  let t = texto;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return Number(t);
}

/**
 * A conta, lida sem `eval`.
 *
 * Aceita + − × ÷ (e * / x), parênteses e porcentagem. A porcentagem faz o que
 * a calculadora de mesa faz: "200 + 10%" é 220, "200 − 10%" é 180, e
 * "200 × 10%" é 20.
 */
export function calcular(expressao: string): number | null {
  const s = expressao
    .replace(/\s+/g, '')
    .replace(/[×xX]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-');
  if (!s) return null;
  let i = 0;

  function numero(): number {
    const m = /^[\d.,]+/.exec(s.slice(i));
    if (!m) throw new Error('número');
    i += m[0].length;
    const n = lerNumero(m[0]);
    if (Number.isNaN(n)) throw new Error('número');
    return n;
  }

  function fator(): number {
    if (s[i] === '-') {
      i++;
      return -fator();
    }
    if (s[i] === '+') {
      i++;
      return fator();
    }
    if (s[i] === '(') {
      i++;
      const v = soma();
      if (s[i] === ')') i++;
      return v;
    }
    return numero();
  }

  /** Um fator com o "%" atrás: o valor em fração, e a marca de que era %. */
  function fatorComPorcento(): { v: number; pct: boolean } {
    const v = fator();
    if (s[i] === '%') {
      i++;
      return { v: v / 100, pct: true };
    }
    return { v, pct: false };
  }

  function produto(): { v: number; pct: boolean } {
    let { v, pct } = fatorComPorcento();
    while (s[i] === '*' || s[i] === '/') {
      const op = s[i++];
      const d = fatorComPorcento().v;
      v = op === '*' ? v * d : v / d;
      pct = false;
    }
    return { v, pct };
  }

  function soma(): number {
    let v = produto().v;
    while (s[i] === '+' || s[i] === '-') {
      const op = s[i++];
      const t = produto();
      const parcela = t.pct ? v * t.v : t.v;
      v = op === '+' ? v + parcela : v - parcela;
    }
    return v;
  }

  try {
    const v = soma();
    if (i < s.length) return null;
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** O resultado do jeito que se lê aqui: 1.234,56. */
export function formatar(n: number): string {
  const arredondado = Math.round(n * 1e8) / 1e8;
  return arredondado.toLocaleString('pt-BR', { maximumFractionDigits: 8 });
}

const TECLAS = [
  ['C', '(', ')', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['%', '0', ',', '='],
] as const;

/**
 * A calculadora do canto da tela, na mesma moldura do bloco de notas.
 *
 * É para a conta rápida no meio do trabalho: somar três boletos, tirar 10% de
 * um valor. Digita-se direto no campo, como numa conta escrita, e o resultado
 * aparece enquanto se digita. Enter fecha a conta e guarda no histórico.
 */
export function Calculadora() {
  const [inicial] = useState(lerGuardado);
  const [conta, setConta] = useState(inicial.conta);
  const [historico, setHistorico] = useState(inicial.historico);
  const [copiado, setCopiado] = useState(false);
  const campoRef = useRef<HTMLInputElement>(null);

  useEffect(() => guardar({ conta, historico }), [conta, historico]);

  const resultado = calcular(conta);
  // Um número sozinho não é conta: só mostra o "=" quando há operação.
  const temConta = resultado !== null && /[\d)%][+\-−*/×÷x%]/.test(conta.replace(/\s/g, ''));

  function fecharConta() {
    if (resultado === null) return;
    if (temConta) {
      setHistorico((h) => [{ conta, resultado }, ...h].slice(0, MAX_HISTORICO));
    }
    setConta(formatar(resultado));
  }

  function apertar(tecla: (typeof TECLAS)[number][number]) {
    if (tecla === 'C') setConta('');
    else if (tecla === '=') fecharConta();
    else setConta((c) => c + tecla);
    campoRef.current?.focus();
  }

  async function copiar(n: number) {
    try {
      await navigator.clipboard.writeText(formatar(n));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1200);
    } catch {
      // Sem permissão de área de transferência: nada a fazer.
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      <div className="px-4 pt-3">
        <input
          ref={campoRef}
          autoFocus
          value={conta}
          onChange={(e) => setConta(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === '=') {
              e.preventDefault();
              fecharConta();
            }
          }}
          inputMode="decimal"
          spellCheck={false}
          placeholder="1.500,00 + 10%"
          aria-label="Conta"
          className="w-full rounded-xl border-2 border-amber-200 bg-amber-50/50 px-3 py-2 text-right text-lg font-bold text-slate-800 placeholder:font-semibold placeholder:text-amber-700/35 focus:border-amber-400 focus:outline-none"
        />
        <div className="flex h-9 items-center justify-end gap-2">
          {temConta && resultado !== null && (
            <span className="text-xl font-extrabold text-amber-900">= {formatar(resultado)}</span>
          )}
          {conta.trim() !== '' && resultado === null && (
            <span className="text-xs font-semibold text-amber-700/60">conta incompleta</span>
          )}
          {resultado !== null && (
            <button
              type="button"
              onClick={() => void copiar(resultado)}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-amber-800 transition hover:bg-amber-200"
            >
              {copiado ? 'copiado' : 'copiar'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5 px-4">
        {TECLAS.flat().map((t) => (
          <button
            key={t}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => apertar(t)}
            className={`h-9 rounded-lg text-base font-bold transition ${
              t === '='
                ? 'bg-amber-400 text-amber-950 hover:bg-amber-300'
                : t === 'C'
                  ? 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                  : /[0-9,]/.test(t)
                    ? 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="rolagem-fina mt-2 min-h-0 flex-1 overflow-y-auto border-t-2 border-amber-400 bg-amber-100 px-4 py-1.5">
        {historico.length === 0 ? (
          <p className="py-1 text-[11px] font-semibold text-amber-800">
            Enter fecha a conta. As últimas ficam aqui.
          </p>
        ) : (
          historico.map((h, n) => (
            <button
              key={n}
              type="button"
              title="Usar este resultado"
              onClick={() => {
                setConta(formatar(h.resultado));
                campoRef.current?.focus();
              }}
              className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-0.5 text-left text-[11px] font-semibold text-amber-800 transition hover:bg-amber-200"
            >
              <span className="truncate">{h.conta}</span>
              <span className="shrink-0 font-extrabold text-amber-950">= {formatar(h.resultado)}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
