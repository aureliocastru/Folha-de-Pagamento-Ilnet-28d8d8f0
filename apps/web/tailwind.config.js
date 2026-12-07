/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // O tema escuro é ligado por classe no <html> (ver `lib/tema.ts`), e não só
  // pelo `prefers-color-scheme`: quem trabalha com estas telas o dia inteiro
  // escolhe o tema uma vez e ele fica — inclusive contrariando o sistema.
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // O azul do app de cobrança (07/12/2026): os dois apps com a mesma
        // cara. `600` é o dos botões sólidos e `500` o fim do degradê.
        brand: {
          50: '#EAF0FE',
          100: '#DBE6FD',
          200: '#BFD3FB',
          300: '#9EC1FB',
          400: '#6A9DF8',
          500: '#3B82F6',
          600: '#1D4ED8',
          700: '#1A45C2',
          800: '#1638A8',
          900: '#132F85',
          950: '#0B1B4A',
        },
        /** A luz da fibra: detalhe sobre o azul-marinho. */
        celeste: '#38B6E6',
        // Tinta de livro-caixa: do fundo da página ao texto forte.
        //
        // Os valores moram em variáveis CSS (ver `index.css`) porque a escala
        // inteira vira do avesso no tema escuro: `tinta-50` deixa de ser o
        // papel quase branco e passa a ser o fundo quase preto, `tinta-900`
        // deixa de ser o texto preto e passa a ser o texto quase branco. Assim
        // todo `text-tinta-700` já escrito nas telas continua querendo dizer a
        // mesma coisa — "texto de leitura" — nos dois temas, sem precisar de um
        // `dark:` em cada linha do app.
        tinta: {
          50: 'rgb(var(--tinta-50) / <alpha-value>)',
          100: 'rgb(var(--tinta-100) / <alpha-value>)',
          200: 'rgb(var(--tinta-200) / <alpha-value>)',
          300: 'rgb(var(--tinta-300) / <alpha-value>)',
          400: 'rgb(var(--tinta-400) / <alpha-value>)',
          500: 'rgb(var(--tinta-500) / <alpha-value>)',
          600: 'rgb(var(--tinta-600) / <alpha-value>)',
          700: 'rgb(var(--tinta-700) / <alpha-value>)',
          800: 'rgb(var(--tinta-800) / <alpha-value>)',
          900: 'rgb(var(--tinta-900) / <alpha-value>)',
        },
        /**
         * A superfície onde o conteúdo se apoia: cartão, campo, janela. Era
         * `bg-white` — que no escuro seria uma folha de papel acesa no meio da
         * tela.
         */
        papel: 'rgb(var(--papel) / <alpha-value>)',
        /** O fundo da página, atrás dos cartões. */
        fundo: 'rgb(var(--fundo) / <alpha-value>)',
        /** A divisória entre uma linha e outra, nas tabelas e nas listas. */
        fio: 'rgb(var(--fio) / <alpha-value>)',
        /**
         * O fundo do campo de digitar. Tem cor própria porque precisa se
         * distinguir do cartão e da página ao mesmo tempo — usar a de uma
         * delas faz o campo sumir na outra.
         */
        campo: 'rgb(var(--campo) / <alpha-value>)',
        'campo-foco': 'rgb(var(--campo-foco) / <alpha-value>)',
        /**
         * A tinta escura que não vira do avesso: barra lateral, botão de ação,
         * fundo da tela de módulos. São superfícies que já eram escuras no tema
         * claro e continuam escuras no escuro — com texto branco em cima nos
         * dois casos.
         */
        barra: 'rgb(var(--barra) / <alpha-value>)',
        /** O cinza do cabeçalho: faixa do título e nome das colunas. */
        cabecalho: 'rgb(var(--cabecalho) / <alpha-value>)',
        /** A faixa do título de cartão e janela. */
        titulo: 'rgb(var(--titulo) / <alpha-value>)',
        /** A caixa de resumo dentro de um cartão ou janela. */
        realce: 'rgb(var(--realce) / <alpha-value>)',
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
        display: ['"Space Grotesk"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: [
          '"Instrument Sans"',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'sans-serif',
        ],
      },
      boxShadow: {
        royal: '0 6px 16px -5px rgb(29 78 216 / 0.55)',
        // Sombras em camadas rasas: papel sobre papel, não caixa flutuante.
        card: '0 1px 2px rgb(11 27 51 / 0.06)',
        'card-hover': '0 8px 24px -6px rgb(11 27 51 / 0.14)',
        aba: '0 1px 0 0 rgb(10 16 32 / 0.04)',
      },
      borderRadius: {
        xl: '0.625rem',
        '2xl': '0.75rem',
      },
      keyframes: {
        surgir: {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'none' },
        },
        crescer: {
          from: { transform: 'scaleY(0)' },
          to: { transform: 'scaleY(1)' },
        },
        // A gaveta do menu no celular: entra pela beirada de onde foi chamada.
        gaveta: {
          from: { transform: 'translateX(-100%)' },
          to: { transform: 'none' },
        },
      },
      animation: {
        surgir: 'surgir 0.4s cubic-bezier(0.16, 1, 0.3, 1) both',
        crescer: 'crescer 0.7s cubic-bezier(0.16, 1, 0.3, 1) both',
        gaveta: 'gaveta 0.22s cubic-bezier(0.16, 1, 0.3, 1) both',
      },
    },
  },
  plugins: [],
};
