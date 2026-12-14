import React from 'react';
import { AstNode, ListStyleType, ContextoLocal } from '../../../types';
import { avaliarExpressao, extrairVariaveisDaExpressao } from '../../../utils/expressionEvaluator';
import { formatarItemForeach, obterValorPorCaminho, valoresDaLista } from '../../../utils/documentUtils';
import { DOCUMENT_THEME } from '../../../constants/documentTheme';
import { calcularRecuoHierarquicoCm } from '../../../utils/domDocumentExtractor';

export interface DocumentListNodeProps {
  /** Nó AST da lista (<lista>, <ul>, <ol>) */
  node: AstNode;
  /** Chave única do bloco React */
  blockKey: string;
  /** Escala da fonte aplicada */
  fontScale: number;
  /** Escopo de dados atual para interpolação e repetições */
  escopo: ContextoLocal;
  /** Função de renderização de nós inline para o corpo dos itens */
  renderInlineNodes: (
    inlineNodes: AstNode[],
    path: string,
    contextoLocal?: ContextoLocal
  ) => React.ReactNode[];
  /** Contexto local de variáveis */
  contextoLocal?: ContextoLocal;
  /** Nível hierárquico do conteúdo que contém a lista (o mesmo passado aos parágrafos) */
  nivel?: number;
  /** Dicionário de destaques ativos */
  destaquesAtivos?: Record<string, number>;
  /** Callback para focar no campo do formulário ao clicar */
  onFocusField?: (fieldId: string) => void;
}

interface CondicionalContextoItem {
  expr: string;
  variaveisUsadas: string[];
  estaDestacado: boolean;
  primeiroId?: string;
}

/**
 * Componente que renderiza nós de lista (<lista>, <ul>, <ol>) com suporte a marcadores,
 * numeração sequencial, condicionais <if> e repetições <foreach> em itens.
 */
export const DocumentListNode: React.FC<DocumentListNodeProps> = ({
  node,
  blockKey,
  fontScale,
  escopo,
  renderInlineNodes,
  contextoLocal,
  nivel = 0,
  destaquesAtivos = {},
  onFocusField,
}) => {
  const rawTipo = (node.atributos?.tipo || node.atributos?.formato || node.atributos?.estilo || '').toLowerCase().trim();
  const isNumeradaAttr = node.atributos?.numerada === 'true' || node.atributos?.numerado === 'true';
  const isListaNumeradaTag = node.tipo === 'lista_numerada' || node.tipo === 'ol';

  let listStyleType: ListStyleType = 'disc';
  let isOrdered = false;

  if (rawTipo.includes('romano_minusculo') || rawTipo === 'lowerroman' || rawTipo === 'romano-minusculo' || rawTipo === 'i') {
    listStyleType = 'lower-roman';
    isOrdered = true;
  } else if (rawTipo.includes('romano') || rawTipo === 'upperroman' || rawTipo === 'romano_maiusculo' || rawTipo === 'romano-maiusculo') {
    listStyleType = 'upper-roman';
    isOrdered = true;
  } else if (rawTipo.includes('letra_maiuscula') || rawTipo === 'upperletter' || rawTipo === 'upper-alpha') {
    listStyleType = 'upper-alpha';
    isOrdered = true;
  } else if (rawTipo.includes('letra') || rawTipo.includes('alfabet') || rawTipo === 'lowerletter' || rawTipo === 'lower-alpha' || rawTipo === 'alinea') {
    listStyleType = 'lower-alpha';
    isOrdered = true;
  } else if (rawTipo === 'circulo' || rawTipo === 'circle') {
    listStyleType = 'circle';
    isOrdered = false;
  } else if (rawTipo === 'quadrado' || rawTipo === 'square') {
    listStyleType = 'square';
    isOrdered = false;
  } else if (rawTipo === 'numerada' || rawTipo === 'decimal' || rawTipo === '1' || isNumeradaAttr || isListaNumeradaTag) {
    listStyleType = 'decimal';
    isOrdered = true;
  } else {
    // Padrão: bolinhas / bullet
    listStyleType = 'disc';
    isOrdered = false;
  }

  const ListTag = isOrdered ? 'ol' : 'ul';

  const getStyleClass = () => {
    switch (listStyleType) {
      case 'upper-roman':
        return '[list-style-type:upper-roman]';
      case 'lower-roman':
        return '[list-style-type:lower-roman]';
      case 'lower-alpha':
        return '[list-style-type:lower-alpha]';
      case 'upper-alpha':
        return '[list-style-type:upper-alpha]';
      case 'circle':
        return '[list-style-type:circle]';
      case 'square':
        return '[list-style-type:square]';
      case 'decimal':
        return 'list-decimal';
      case 'disc':
      default:
        return 'list-disc';
    }
  };

  const listItems: React.ReactNode[] = [];

  const processarFilhosLista = (
    filhos: AstNode[],
    parentPath: string,
    localCtx?: ContextoLocal,
    condContext?: CondicionalContextoItem
  ) => {
    filhos.forEach((itemNode, lIdx) => {
      const itemKey = `${parentPath}_${lIdx}`;
      if (itemNode.tipo === 'item') {
        const estaCondicional = Boolean(condContext);
        const estaDestacado = Boolean(condContext?.estaDestacado);
        const primeiroId = condContext?.primeiroId;

        listItems.push(
          <li
            key={itemKey}
            data-vars={condContext?.variaveisUsadas?.join(' ') || undefined}
            data-word-type="item-lista"
            data-word-conditional={estaCondicional ? 'true' : undefined}
            onClick={
              primeiroId && onFocusField
                ? e => {
                    e.stopPropagation();
                    onFocusField(primeiroId);
                  }
                : undefined
            }
            title={
              condContext
                ? `Item Condicional IF: ${condContext.expr}${primeiroId ? ' (Clique para localizar no formulário)' : ''}`
                : undefined
            }
            className={`select-text transition-all rounded px-1.5 -ml-1.5 ${
              estaCondicional
                ? estaDestacado
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-200 border-l-2 border-emerald-500 font-semibold'
                  : 'bg-blue-50/70 dark:bg-slate-800/80 border-l-2 border-blue-400 dark:border-blue-500 text-blue-950 dark:text-blue-200'
                : ''
            } ${primeiroId && estaCondicional ? 'cursor-pointer hover:bg-blue-100/80 dark:hover:bg-slate-700/80' : ''}`}
          >
            {renderInlineNodes(itemNode.filhos || [], itemKey, localCtx)}
          </li>
        );
      } else if (itemNode.tipo === 'if') {
        const expr = itemNode.atributos?.expr || '';
        const escopoAtualizado = { ...escopo, ...(localCtx || {}) };
        if (avaliarExpressao(expr, escopoAtualizado)) {
          const variaveis = extrairVariaveisDaExpressao(expr);
          const dest = variaveis.some(v => Boolean(destaquesAtivos[v]));
          const subCond: CondicionalContextoItem = {
            expr,
            variaveisUsadas: variaveis,
            estaDestacado: dest,
            primeiroId: variaveis[0],
          };
          processarFilhosLista(itemNode.filhos || [], `${itemKey}_if`, localCtx, subCond);
        }
      } else if (itemNode.tipo === 'foreach') {
        const varName = itemNode.atributos?.var || 'item';
        const listaNome = itemNode.atributos?.lista || '';
        if (listaNome) {
          const valorListaBruto =
            escopo[listaNome] !== undefined
              ? escopo[listaNome]
              : obterValorPorCaminho(escopo, listaNome);
          const itens = valoresDaLista(valorListaBruto);

          itens.forEach((it, idxLoop) => {
            const itemFormatado =
              typeof it === 'object' && it !== null
                ? {
                    _index: idxLoop + 1,
                    ...it,
                  }
                : formatarItemForeach(it);

            const loopCtx = {
              ...localCtx,
              [varName]: itemFormatado,
              __edmListaOrigem: {
                ...(localCtx?.__edmListaOrigem || {}),
                [varName]: listaNome,
              },
              __edmLoopIndex: {
                ...(localCtx?.__edmLoopIndex || {}),
                [varName]: idxLoop,
              },
            };

            processarFilhosLista(
              itemNode.filhos || [],
              `${itemKey}_each_${idxLoop}`,
              loopCtx,
              condContext
            );
          });
        }
      }
    });
  };

  processarFilhosLista(node.filhos || [], `${blockKey}_list`, contextoLocal);

  return (
    <ListTag
      key={blockKey}
      data-word-type="lista"
      data-word-numerada={isOrdered ? 'true' : 'false'}
      data-word-tipo-lista={listStyleType}
      // Mesmo ritmo dos parágrafos e dos subitens do valor (`<secao>`/`<lista>`):
      // fonte do corpo, entrelinha do corpo (leading-relaxed) e itens em linhas
      // consecutivas. Sem `space-y` e sem `my`/`py` nos <li>: quem separa um item
      // do outro é só a entrelinha, como no texto corrido (e como no Word/PDF,
      // onde cada item usa o espaçamento de parágrafo — 2 pt antes, 4 pt depois).
      // Recuo: sempre "texto + 0,5 cm". O nível do conteúdo é o mesmo passado aos
      // parágrafos; o recuo da seção é descontado via `--edm-secao-indent` porque
      // os containers aninhados já acumulam o deslocamento. Assim a tela reproduz
      // exatamente o cálculo do Word/PDF (`recuoConteudo + listIndentCm`) — inclusive
      // quando a lista está sob um item numerado, como a lista "a–h" de 8.1.1.
      className={`text-slate-800 dark:text-slate-200 my-2 leading-relaxed select-text ${getStyleClass()}`}
      style={{
        fontSize: `${fontScale}rem`,
        // O recuo posiciona o TEXTO; o marcador (`outside`) é desenhado à esquerda
        // dele. Reservar o espaço do marcador põe o marcador na coluna do recuo
        // (0,5 cm) e o texto depois dele — o mesmo desenho do Word e do PDF.
        // Níveis 1–2 não têm recuo de conteúdo, então mantêm a expressão simples.
        paddingLeft:
          nivel <= 2
            ? `calc(${DOCUMENT_THEME.margins.indentation.listIndentCm}cm + ${DOCUMENT_THEME.margins.indentation.listMarkerOffsetCm}cm)`
            : `calc(${calcularRecuoHierarquicoCm(nivel)}cm - var(--edm-secao-indent, 0cm) + ${
                DOCUMENT_THEME.margins.indentation.listIndentCm
              }cm + ${DOCUMENT_THEME.margins.indentation.listMarkerOffsetCm}cm)`,
      }}
    >
      {listItems}
    </ListTag>
  );
};
