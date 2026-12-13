import React from 'react';
import type { NumberingContext } from '../../../types';
import { FieldMetadata, ValorCampo } from '../../../types';
import {
  aplicarMascaraCampo,
  exibirValorComMascara,
  formatarHora,
  normalizarValorCampo,
} from '../../../utils/documentUtils';
import { BlocoMarkup, RunMarkup, parsearValorMarkup } from '../../../utils/markupValorVariavel';
import { formatarRotuloSecao } from '../../../utils/numbering';

export interface DocumentInlineVariableProps {
  id: string;
  valorBruto: ValorCampo;
  valorExibido: string;
  /**
   * Valor com `{{outra_variavel}}` já resolvido, usado só para interpretar markup.
   * Editar continua sempre sobre `valorBruto` (o texto que o usuário digitou).
   */
  valorMarkup?: ValorCampo;
  filtro?: string;
  listaForeach?: boolean;
  campo?: FieldMetadata;
  tooltip: string;
  isHighlighted: boolean;
  edicaoInline: boolean;
  variaveisVermelhasWord: boolean;
  onFocusField: (fieldId: string) => void;
  onUpdateField: (fieldId: string, value: ValorCampo, origem?: string) => void;
  fontScale?: number;
  numeracaoInfo?: { contextoNumeracao?: NumberingContext; effectiveNivel: number; nivelBase: number; isNumerado: boolean; extraNumbers?: string[]; extraNumbersState?: { currentIndex: number }; prefixoNum?: string };
  extraNumbers?: string[];
}

/**
 * Componente de Variável Interativa com Edição Inline (Duplo Clique) e Localização (Clique Único)
 */
export const DocumentInlineVariable: React.FC<DocumentInlineVariableProps> = ({
  id,
  valorBruto,
  valorExibido,
  valorMarkup,
  filtro,
  listaForeach,
  campo,
  tooltip,
  isHighlighted,
  edicaoInline,
  variaveisVermelhasWord,
  onFocusField,
  onUpdateField,
  fontScale = 1,
  numeracaoInfo,
  extraNumbers,
}) => {
  const [editando, setEditando] = React.useState(false);
  const [valorTemp, setValorTemp] = React.useState(valorBruto ?? '');
  const containerRef = React.useRef<HTMLSpanElement>(null);
  const valorTempRef = React.useRef(valorTemp);
  valorTempRef.current = valorTemp;
  const clickTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Guarda de commit único por sessão de edição: evita que o clique-fora e o
  // blur do input gravem a mesma edição duas vezes (entrada duplicada no Ctrl+Z).
  const jaCommitadoRef = React.useRef(false);

  const tipoMascara = (campo?.tipoInput || filtro || '').toLowerCase();
  const isMasked = ['moeda', 'cpf', 'cnpj', 'cep', 'telefone'].includes(tipoMascara);
  const isTimeField =
    campo?.tipo === 'hora' ||
    campo?.tipoInput === 'hora' ||
    filtro === 'hora' ||
    filtro === 'horaPorExtenso';

  React.useEffect(() => {
    if (!editando) {
      setValorTemp(valorBruto ?? '');
    }
  }, [valorBruto, editando]);

  React.useEffect(() => {
    return () => {
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
      }
    };
  }, []);

  // Grava um valor direto (radio/checkbox/select/date) respeitando a guarda de
  // commit único. Só a primeira gravação da sessão é efetivada.
  const commitarValor = React.useCallback(
    (val: ValorCampo) => {
      if (jaCommitadoRef.current) return;
      jaCommitadoRef.current = true;
      onUpdateField(id, val, 'inline');
    },
    [id, onUpdateField]
  );

  // Caminho único de commit (blur, Enter e clique-fora). Lê o valor final do
  // ref (atualizado a cada render) para não gravar valor defasado.
  const salvar = React.useCallback(() => {
    const valFinal = isMasked
      ? normalizarValorCampo(valorTempRef.current, tipoMascara)
      : valorTempRef.current;
    commitarValor(valFinal);
    setEditando(false);
  }, [commitarValor, isMasked, tipoMascara]);

  const cancelar = () => {
    setValorTemp(valorBruto ?? '');
    valorTempRef.current = valorBruto ?? '';
    setEditando(false);
  };

  // Clicar fora confirma e salva automaticamente a alteração — mesma rota do
  // blur (`salvar`), protegida pela guarda de commit único.
  React.useEffect(() => {
    if (!editando) return;

    const handlePointerDownOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        salvar();
      }
    };

    document.addEventListener('mousedown', handlePointerDownOutside, true);
    document.addEventListener('touchstart', handlePointerDownOutside, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDownOutside, true);
      document.removeEventListener('touchstart', handlePointerDownOutside, true);
    };
  }, [editando, salvar]);

  const handleClick = (e: React.MouseEvent) => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      return;
    }

    e.stopPropagation();
    if (editando) return;
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
    }
    clickTimerRef.current = setTimeout(() => {
      const sel = window.getSelection();
      if (sel && sel.toString().trim().length > 0) return;
      onFocusField(id);
    }, 260);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    if (edicaoInline) {
      const valInicial = isMasked
        ? exibirValorComMascara(valorBruto ?? '', tipoMascara)
        : valorBruto ?? '';
      jaCommitadoRef.current = false;
      setValorTemp(valInicial);
      setEditando(true);
    }
  };

  if (editando) {
    if (campo?.tipo === 'radio') {
      const opcoes =
        campo.opcoesDetalhadas || campo.opcoes?.map(o => ({ label: o, valor: o })) || [];
      return (
        <span
          ref={containerRef}
          onClick={e => e.stopPropagation()}
          onMouseDown={e => e.stopPropagation()}
          className="inline-flex items-center gap-1.5 flex-wrap bg-white dark:bg-slate-800 border-2 border-blue-500 rounded-md px-2 py-0.5 shadow-md z-20 relative my-0.5 align-middle"
        >
          {opcoes.map((opt, i) => {
            const val = opt.valor ?? opt.label;
            const isChecked = String(valorTemp) === String(val);
            return (
              <label
                key={i}
                className={`inline-flex items-center gap-1 text-xs cursor-pointer px-1.5 py-0.5 rounded transition ${
                  isChecked
                    ? 'bg-blue-100 text-blue-900 font-semibold ring-1 ring-blue-300'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <input
                  type="radio"
                  name={`inline-radio-${id}`}
                  value={val}
                  checked={isChecked}
                  onChange={() => {
                    // Radio grava no change e fecha o editor: sem gravar de novo
                    // no fechamento (clique-fora/blur).
                    setValorTemp(val);
                    commitarValor(val);
                    setEditando(false);
                  }}
                  className="w-3.5 h-3.5 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                <span className="select-none">{opt.label}</span>
              </label>
            );
          })}
        </span>
      );
    }

    if (campo?.tipo === 'checkbox') {
      const isChecked = Boolean(valorTemp);
      return (
        <span
          ref={containerRef}
          onClick={e => e.stopPropagation()}
          onMouseDown={e => e.stopPropagation()}
          className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-800 border-2 border-blue-500 rounded-md px-2 py-0.5 shadow-md z-20 relative my-0.5 align-middle"
        >
          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer text-slate-800 font-medium">
            <input
              type="checkbox"
              checked={isChecked}
              onChange={e => {
                // Checkbox grava no change e fecha o editor (commit único).
                const checked = e.target.checked;
                setValorTemp(checked);
                commitarValor(checked);
                setEditando(false);
              }}
              className="w-3.5 h-3.5 text-blue-600 rounded cursor-pointer"
            />
            <span className="select-none">{campo.label || id}</span>
          </label>
        </span>
      );
    }

    if (isTimeField) {
      return (
        <span
          ref={containerRef}
          onClick={e => e.stopPropagation()}
          className="inline-block align-middle my-0.5 z-20 relative max-w-full"
        >
          <input
            type="time"
            step="1"
            value={formatarHora(valorTemp)}
            autoFocus
            onFocus={e => {
              try {
                (e.target as HTMLInputElement).showPicker?.();
              } catch {}
            }}
            onChange={e => {
              // O input nativo de horário emite `change` a cada segmento (hora e depois
              // minuto). Fechar o editor aqui descartava o resto da digitação — e como
              // `valorTempRef` só é atualizado no render, o `salvar` do blur gravava o
              // valor antigo: a edição inline das horas simplesmente não pegava.
              // Solução: manter o editor aberto e gravar só no blur/Enter.
              const novoVal = e.target.value;
              valorTempRef.current = novoVal;
              setValorTemp(novoVal);
            }}
            onBlur={salvar}
            onKeyDown={e => {
              if (e.key === 'Enter') salvar();
              if (e.key === 'Escape') cancelar();
            }}
            className="bg-white dark:bg-slate-900 dark:text-slate-100 border-2 border-blue-500 rounded px-2 py-1 text-xs text-slate-900 font-sans outline-none shadow-md font-medium cursor-pointer"
            style={{ fontSize: `${12 * fontScale}px` }}
          />
        </span>
      );
    }

    if (
      campo?.tipo === 'date' ||
      campo?.tipoInput === 'date' ||
      filtro === 'dataPorExtenso'
    ) {
      // ISO puro: o input nativo espera aaaa-mm-dd e é isso que fica guardado.
      const dateVal = String(valorTemp || '');
      return (
        <span
          ref={containerRef}
          onClick={e => e.stopPropagation()}
          className="inline-block align-middle my-0.5 z-20 relative max-w-full"
        >
          <input
            type="date"
            min={campo?.min === undefined ? undefined : String(campo.min)}
            max={campo?.max === undefined ? undefined : String(campo.max)}
            value={dateVal}
            autoFocus
            onFocus={e => {
              try {
                (e.target as HTMLInputElement).showPicker?.();
              } catch {}
            }}
            onChange={e => {
              // Data grava no change e fecha (commit único) — o blur seguinte é no-op.
              const novoVal = e.target.value;
              setValorTemp(novoVal);
              commitarValor(novoVal);
              setEditando(false);
            }}
            onBlur={salvar}
            onKeyDown={e => {
              if (e.key === 'Enter') salvar();
              if (e.key === 'Escape') cancelar();
            }}
            className="bg-white dark:bg-slate-900 dark:text-slate-100 border-2 border-blue-500 rounded px-2 py-1 text-xs text-slate-900 font-sans outline-none shadow-md font-medium cursor-pointer"
          />
        </span>
      );
    }

    if (campo?.tipo === 'select') {
      return (
        <span
          ref={containerRef}
          onClick={e => e.stopPropagation()}
          className="inline-block align-middle my-0.5 z-20 relative max-w-full"
        >
          <select
            value={String(valorTemp)}
            autoFocus
            onChange={e => {
              // Select grava no change e fecha (commit único) — o blur seguinte é no-op.
              const novoVal = e.target.value;
              setValorTemp(novoVal);
              commitarValor(novoVal);
              setEditando(false);
            }}
            onBlur={salvar}
            onKeyDown={e => {
              if (e.key === 'Enter') salvar();
              if (e.key === 'Escape') cancelar();
            }}
            className="bg-white dark:bg-slate-900 dark:text-slate-100 border-2 border-blue-500 rounded px-2.5 py-1 text-xs text-slate-900 font-sans outline-none shadow-md font-medium"
          >
            <option value="">Selecione...</option>
            {campo.opcoes?.map((op, i) => (
              <option key={i} value={op}>
                {op}
              </option>
            ))}
          </select>
        </span>
      );
    }

    if (campo?.tipo === 'textarea' || listaForeach) {
      return (
        <span
          ref={containerRef}
          onClick={e => e.stopPropagation()}
          className="inline-block w-full my-1 z-20 relative"
        >
          <textarea
            value={String(valorTemp)}
            autoFocus
            rows={3}
            onChange={e => setValorTemp(e.target.value)}
            onBlur={salvar}
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) salvar();
              if (e.key === 'Escape') cancelar();
            }}
            className="w-full bg-white dark:bg-slate-900 dark:text-slate-100 border-2 border-blue-500 rounded p-2 text-xs text-slate-900 font-sans outline-none shadow-md"
          />
        </span>
      );
    }

    const isNumberField = campo?.tipo === 'number' || filtro === 'number';

    return (
      <span
        ref={containerRef}
        onClick={e => e.stopPropagation()}
        className="inline-block align-middle my-0.5 z-20 relative max-w-full"
      >
        <input
          type={isNumberField && !isMasked ? 'number' : 'text'}
          inputMode={isNumberField || isMasked ? 'numeric' : undefined}
          pattern={isNumberField ? '[0-9]*' : undefined}
          min={campo?.min}
          max={campo?.max}
          step={campo?.step}
          value={String(valorTemp)}
          size={Math.max(String(valorTemp).length + 3, 16)}
          autoFocus
          onFocus={e => e.target.select()}
          onKeyDown={e => {
            if (isNumberField && !isMasked && e.key.length === 1 && !/^[0-9.,\-]$/.test(e.key)) {
              e.preventDefault();
            } else if (e.key === 'Enter') {
              salvar();
            } else if (e.key === 'Escape') {
              cancelar();
            }
          }}
          onChange={e => {
            const raw = e.target.value;
            if (isMasked) {
              const formatado = aplicarMascaraCampo(raw, tipoMascara);
              setValorTemp(formatado);
            } else {
              setValorTemp(raw);
            }
          }}
          onBlur={salvar}
          className="bg-white dark:bg-slate-900 dark:text-slate-100 border-2 border-blue-500 rounded px-2.5 py-1 text-xs text-slate-900 font-sans outline-none shadow-md font-medium min-w-[200px] max-w-full"
        />
      </span>
    );
  }

  const hasValue = valorExibido !== '' && valorExibido !== undefined && valorExibido !== null;

  const temQuebra = typeof valorExibido === 'string' && valorExibido.includes('\n');

  // Tags no valor preenchido (<secao>, <b>, <i>, <u>, ...) viram blocos/runs formatados.
  // Filtros (hora, data, moeda) formatam o valor bruto, então nunca são markup.
  // `valorMarkup` já traz {{outra_variavel}} resolvido; editar continua sobre o valor bruto.
  const blocosMarkup = !filtro ? parsearValorMarkup(valorMarkup !== undefined ? valorMarkup : valorBruto) : null;

  const renderRuns = (runs: RunMarkup[], chave: string) =>
    runs.map((run, i) => {
      let conteudo: React.ReactNode = run.texto;
      if (run.subscrito) conteudo = <sub>{conteudo}</sub>;
      if (run.sobrescrito) conteudo = <sup>{conteudo}</sup>;
      if (run.riscado) conteudo = <s>{conteudo}</s>;
      if (run.marcado) conteudo = <mark>{conteudo}</mark>;
      if (run.sublinhado) conteudo = <u>{conteudo}</u>;
      if (run.italico) conteudo = <em>{conteudo}</em>;
      if (run.negrito) conteudo = <strong>{conteudo}</strong>;
      // `data-cor` é o que os exportadores leem; o `style` é o que pinta na tela.
      if (run.cor) conteudo = <span data-cor={run.cor} style={{ color: run.cor }}>{conteudo}</span>;
      return <React.Fragment key={`${chave}_${i}`}>{conteudo}</React.Fragment>;
    });

  const renderBlocosMarkup = (blocos: BlocoMarkup[]) => {
    const nums = extraNumbers || numeracaoInfo?.extraNumbers;
    // Número do próprio parágrafo (ex.: "3.1."): é a base do subnúmero dos itens.
    const prefixoSecao = String(numeracaoInfo?.prefixoNum || '').replace(/\.$/, '');

    // Destaque do campo nos itens de bloco: o span externo é inline e não pinta
    // fundo atrás de filhos de bloco (itens com recuo), então cada item recebe a
    // mesma marca para o verde aparecer quando o campo está em foco.
    const destaqueItem = isHighlighted
      ? 'bg-emerald-200 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 rounded'
      : undefined;

    // Subitens de <secao>: contador por nível, reiniciando os níveis internos.
    const contadorSecao: Record<number, number> = {};
    // Rótulos locais (alpha/romano), por tipo e nível.
    const contadorLocal: Record<string, number> = {};

    // Linhas SEM <secao> continuam sendo irmãs do parágrafo e consomem os números
    // do documento (reservados antes, para um subitem não roubar o número delas).
    const rotulosIrmaos: Record<number, string> = {};
    let irmaoIdx = 0;
    blocos.forEach((b, i) => {
      if (b.emSecao || i === 0) return;
      if (!b.numerado || b.tipo !== 'numero') return;
      if (nums && irmaoIdx < nums.length) {
        rotulosIrmaos[i] = nums[irmaoIdx];
        irmaoIdx++;
      }
    });

    return blocos.map((bloco, idx) => {
      const ehSecao = Boolean(bloco.emSecao);
      const ehItemLista = Boolean(bloco.lista);

      // Só a primeira linha SEM seção e SEM lista continua na frase do parágrafo.
      if (idx === 0 && !ehSecao && !ehItemLista) {
        return <React.Fragment key={`${id}_mk_0`}>{renderRuns(bloco.runs, `${id}_mk_r0`)}</React.Fragment>;
      }

      let rotulo = '';
      let literal = false;
      let recuoCm = 0;

      if (ehItemLista) {
        const nivel = Math.max(1, bloco.nivel || 1);
        // Item de lista: mesmo recuo do marcador da <lista> do modelo (0,5 cm
        // por nível). O rótulo é literal — a lista não usa a numeração do
        // documento — e conta dentro da própria lista: a), i), 1)…
        recuoCm = nivel * 0.5;
        literal = true;
        if (bloco.marcador) {
          rotulo = bloco.marcador;
        } else {
          const chave = `lista:${bloco.tipo}:${nivel}`;
          contadorLocal[chave] = (contadorLocal[chave] || 0) + 1;
          // Sufixo "." igual ao marcador nativo da lista do modelo (a., i., 1.)
          // na tela, no Word e no PDF.
          rotulo = `${formatarRotuloSecao(contadorLocal[chave], bloco.tipo)}.`;
        }
      } else if (ehSecao) {
        const nivel = Math.max(1, bloco.nivel || 1);
        // Item de <secao> fica um degrau abaixo do parágrafo (0,5 cm por nível).
        recuoCm = nivel * 0.5;
        literal = true;
        if (bloco.numerado) {
          if (bloco.tipo !== 'numero') {
            const chave = `${bloco.tipo}:${nivel}`;
            contadorLocal[chave] = (contadorLocal[chave] || 0) + 1;
            rotulo = `${formatarRotuloSecao(contadorLocal[chave], bloco.tipo)})`;
          } else if (prefixoSecao) {
            contadorSecao[nivel] = (contadorSecao[nivel] || 0) + 1;
            Object.keys(contadorSecao)
              .map(Number)
              .filter(n => n > nivel)
              .forEach(n => delete contadorSecao[n]);
            let sufixo = '';
            for (let k = 1; k <= nivel; k++) sufixo += `.${contadorSecao[k] || 1}`;
            rotulo = `${prefixoSecao}${sufixo}.`;
          }
        }
      } else if (bloco.numerado) {
        if (bloco.tipo !== 'numero') {
          const chave = `${bloco.tipo}:1`;
          contadorLocal[chave] = (contadorLocal[chave] || 0) + 1;
          rotulo = `${formatarRotuloSecao(contadorLocal[chave], bloco.tipo)})`;
          literal = true;
        } else {
          rotulo = rotulosIrmaos[idx] || '';
        }
      }

      const numEl = rotulo ? (
        // `data-ignore-export`: o rótulo já vai na quebra (data-word-num). Sem isso, no
        // ramo com recuo o extrator emitia o número duas vezes no PDF.
        <span
          data-word-num="true"
          data-num-prefix="true"
          data-ignore-export="true"
          className="font-bold mr-2 text-slate-900 dark:text-slate-100"
        >
          {rotulo}
        </span>
      ) : null;

      const atributosQuebra = {
        'data-word-num': rotulo,
        ...(literal ? { 'data-word-num-literal': 'true' } : {}),
        ...(recuoCm > 0 ? { 'data-word-indent-cm': String(recuoCm) } : {}),
      };

      // Item de seção ganha linha própria com recuo; irmã do parágrafo segue inline.
      if (recuoCm > 0) {
        return (
          <React.Fragment key={`${id}_mk_${idx}`}>
            {/*
              Marcador da quebra. O Word e o PDF leem os `data-word-*` DESTE
              elemento para abrir o parágrafo e escrever o rótulo, então ele
              continua no DOM. Mas ele não pode desenhar linha vazia: o item
              abaixo já é um bloco, e o `<br>` inline entre dois blocos criava
              uma caixa de linha vazia — era o que fazia o subitem do valor
              "respirar" mais que um item de `<lista>`.
            */}
            <span
              data-word-type="soft-paragraph-break"
              {...atributosQuebra}
              style={{ display: 'block', height: 0, lineHeight: 0, fontSize: 0, overflow: 'hidden' }}
            >
              <br />
            </span>
            <span
              // O span externo é inline e os itens são blocos: fundo de inline não
              // pinta atrás de filhos de bloco. Sem a classe aqui, o destaque verde
              // do campo fica invisível em valores com `<secao>`/`<lista>`.
              className={destaqueItem}
              style={{ display: 'block', marginLeft: `${recuoCm}cm` }}
            >
              {numEl}
              {renderRuns(bloco.runs, `${id}_mk_r${idx}`)}
            </span>
          </React.Fragment>
        );
      }

      return (
        <React.Fragment key={`${id}_mk_${idx}`}>
          <span data-word-type="soft-paragraph-break" {...atributosQuebra}>
            <br />
            {numEl}
          </span>
          {renderRuns(bloco.runs, `${id}_mk_r${idx}`)}
        </React.Fragment>
      );
    });
  };

  return (
    <span
      data-vars={id}
      title={`${tooltip}\n(${campo ? 'Clique: localizar no formulário | ' : ''}Duplo-clique: ${
        edicaoInline ? 'editar aqui' : 'edição desativada'
      })`}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      className={`inline cursor-pointer px-1 py-0.5 rounded border transition-colors duration-500 ease-in-out select-text ${
        hasValue
          ? isHighlighted
            ? 'bg-emerald-200 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 border-emerald-400 dark:border-emerald-500'
            : variaveisVermelhasWord
            ? 'text-red-600 dark:text-rose-400 bg-red-50 dark:bg-rose-950/40 border-transparent dark:border-rose-900/30 hover:bg-red-100 dark:hover:bg-rose-900/60 hover:border-red-400 dark:hover:border-rose-600/60'
            : 'text-slate-900 dark:text-slate-100 bg-blue-50/80 dark:bg-slate-800/70 border-transparent dark:border-slate-700/50 hover:bg-blue-100 dark:hover:bg-slate-700 hover:border-blue-400 dark:hover:border-blue-500'
          : isHighlighted
          ? 'bg-emerald-200 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 font-mono text-xs border-emerald-500'
          : 'text-amber-700 dark:text-amber-300 bg-amber-100/90 dark:bg-amber-950/50 font-mono text-xs border-amber-300 dark:border-amber-700/60 hover:bg-amber-200 dark:hover:bg-amber-900/60'
      }`}
    >
      {blocosMarkup ? (
        renderBlocosMarkup(blocosMarkup)
      ) : hasValue ? (
        temQuebra ? (
          (() => {
            const lines = String(valorExibido).split(/\r?\n/);
            const nums = extraNumbers || numeracaoInfo?.extraNumbers;
            let extraIdx = 0;

            return lines.map((linha, idx) => {
              if (idx === 0) {
                return (
                  <React.Fragment key={idx}>
                    {linha}
                  </React.Fragment>
                );
              }

              const hasText = linha.trim().length > 0;
              let extraNum: string | null = null;
              if (hasText && nums && extraIdx < nums.length) {
                extraNum = nums[extraIdx];
                extraIdx++;
              }

              return (
                <React.Fragment key={idx}>
                  <span data-word-type="soft-paragraph-break" data-word-num={extraNum || ''}>
                    <br />
                    {extraNum && (
                      <span data-word-num="true" data-num-prefix="true" className="font-bold mr-2 text-slate-900 dark:text-slate-100">
                        {extraNum}
                      </span>
                    )}
                  </span>
                  {linha}
                </React.Fragment>
              );
            });
          })()
        ) : (
          valorExibido
        )
      ) : (
        `{{${id}${filtro ? ' | ' + filtro : ''}}}`
      )}
    </span>
  );
};
