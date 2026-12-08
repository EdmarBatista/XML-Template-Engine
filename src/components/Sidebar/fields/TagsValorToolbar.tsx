import React from 'react';
import { Braces } from 'lucide-react';

interface TagsValorToolbarProps {
  /**
   * Elemento onde a tag será inserida (input ou textarea do campo). É um getter porque o
   * mesmo componente serve aos dois tipos de campo sem unir os refs (o ref de um input
   * não é atribuível ao ref de um textarea).
   */
  obterAlvo: () => HTMLInputElement | HTMLTextAreaElement | null;
  valor: string;
  onChange: (novoValor: string) => void;
}

interface Snippet {
  rotulo: string;
  titulo: string;
  abre: string;
  fecha: string;
  className?: string;
}

/**
 * Snippets do markup aceito no VALOR de uma variável (ver utils/markupValorVariavel).
 * A barra fica recolhida por padrão: o formulário continua limpo para quem só digita texto.
 */
const SNIPPETS_FORMATO: Snippet[] = [
  { rotulo: 'B', titulo: 'Negrito <b>', abre: '<b>', fecha: '</b>', className: 'font-bold' },
  { rotulo: 'I', titulo: 'Itálico <i>', abre: '<i>', fecha: '</i>', className: 'italic' },
  { rotulo: 'U', titulo: 'Sublinhado <u>', abre: '<u>', fecha: '</u>', className: 'underline' },
  { rotulo: 'S', titulo: 'Riscado <s>', abre: '<s>', fecha: '</s>', className: 'line-through' },
  { rotulo: 'M', titulo: 'Marca-texto <mark>', abre: '<mark>', fecha: '</mark>' },
  { rotulo: 'x²', titulo: 'Sobrescrito <sup>', abre: '<sup>', fecha: '</sup>' },
  { rotulo: 'x₂', titulo: 'Subscrito <sub>', abre: '<sub>', fecha: '</sub>' },
];

const SNIPPETS_BLOCO: Snippet[] = [
  {
    // Sem <p>: o texto digitado já vira linha numerada; o <p> só poluía o valor.
    rotulo: '1)',
    titulo: 'Subitem numerado <secao>',
    abre: '<secao>',
    fecha: '</secao>',
  },
  {
    rotulo: 'a)',
    titulo: 'Subitem alfabético <secao tipo="alpha">',
    abre: '<secao tipo="alpha">',
    fecha: '</secao>',
  },
  {
    rotulo: 'sem nº',
    titulo: 'Subitem sem número <secao numerar="false">',
    abre: '<secao numerar="false">',
    fecha: '</secao>',
  },
  {
    rotulo: 'a.',
    titulo: 'Lista alfabética <lista tipo="letra"> — cada <item> é um item',
    abre: '<lista tipo="letra">\n<item>',
    fecha: '</item>\n</lista>',
  },
  {
    rotulo: 'i.',
    titulo: 'Lista romana <lista tipo="romano">',
    abre: '<lista tipo="romano">\n<item>',
    fecha: '</item>\n</lista>',
  },
  {
    rotulo: '1.',
    titulo: 'Lista numerada <lista numerada="true">',
    abre: '<lista numerada="true">\n<item>',
    fecha: '</item>\n</lista>',
  },
  {
    rotulo: '•',
    titulo: 'Lista com marcadores <lista>',
    abre: '<lista>\n<item>',
    fecha: '</item>\n</lista>',
  },
  {
    rotulo: '+ item',
    titulo: 'Mais um item <item> (dentro de uma <lista> aberta)',
    abre: '<item>',
    fecha: '</item>',
  },
];

export const TagsValorToolbar: React.FC<TagsValorToolbarProps> = ({
  obterAlvo,
  valor,
  onChange,
}) => {
  const [aberto, setAberto] = React.useState(false);

  const inserir = (abre: string, fecha: string) => {
    const el = obterAlvo();
    const inicio = el?.selectionStart ?? valor.length;
    const fim = el?.selectionEnd ?? inicio;
    const selecionado = valor.slice(inicio, fim);
    // Campo de uma linha (<input>) não tem quebra de linha: as tags entram coladas.
    // Só o textarea (onde ficam os textos longos) recebe o snippet multilinha.
    const ehTextarea = el instanceof HTMLTextAreaElement;
    const semQuebras = (t: string) => t.replace(/\s*\n\s*/g, '');
    const abreUsada = ehTextarea ? abre : semQuebras(abre);
    const fechaUsada = ehTextarea ? fecha : semQuebras(fecha);
    const inserido = abreUsada + selecionado + fechaUsada;
    const caret = inicio + abreUsada.length + selecionado.length;

    // `insertText` entra no histórico nativo do campo: o Ctrl+Z desfaz a inserção da
    // tag (e, antes dela, o texto digitado). Escrever no valor por estado do React
    // apagaria esse histórico, que é justamente o que o usuário espera manter.
    if (el && document.activeElement === el && typeof document.execCommand === 'function') {
      try {
        if (document.execCommand('insertText', false, inserido)) {
          el.setSelectionRange(caret, caret);
          return;
        }
      } catch {
        // Navegador sem suporte: cai no caminho controlado abaixo.
      }
    }

    onChange(valor.slice(0, inicio) + inserido + valor.slice(fim));

    // O React reescreve o valor no próximo render; o caret é recolocado depois dele.
    requestAnimationFrame(() => {
      const atual = obterAlvo();
      if (!atual) return;
      atual.focus();
      atual.setSelectionRange(caret, caret);
    });
  };

  const botao = (s: Snippet) => (
    <button
      key={s.rotulo}
      type="button"
      title={s.titulo}
      onMouseDown={e => e.preventDefault()} // não tirar o foco/seleção do campo
      onClick={() => inserir(s.abre, s.fecha)}
      className={`px-1.5 py-0.5 text-[10px] leading-tight bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 rounded hover:bg-blue-50 dark:hover:bg-slate-700 hover:border-blue-400 transition ${s.className ?? ''}`}
    >
      {s.rotulo}
    </button>
  );

  return (
    <div className="mb-1">
      <button
        type="button"
        onClick={() => setAberto(v => !v)}
        className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition"
        title="Mostrar/ocultar a barra de inserção de tags"
      >
        <Braces className="w-3 h-3" />
        <span>Tags</span>
        <span className="text-[9px]">{aberto ? '▾' : '▸'}</span>
      </button>

      {aberto && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {SNIPPETS_FORMATO.map(botao)}
          <input
            type="color"
            aria-label="Inserir cor do texto <cor>"
            title="Inserir cor do texto <cor>"
            defaultValue="#dc2626"
            onMouseDown={e => e.preventDefault()}
            onChange={e => inserir(`<cor cor="${e.target.value}">`, '</cor>')}
            className="w-5 h-5 p-0 border border-slate-300 dark:border-slate-600 rounded cursor-pointer bg-transparent"
          />
          {SNIPPETS_BLOCO.map(botao)}
        </div>
      )}
    </div>
  );
};
