import React from 'react';
import { AstNode, NumberingContext, ContextoLocal } from '../../../types';
import { formatarItemForeach, obterValorPorCaminho, valoresDaLista } from '../../../utils/documentUtils';
import { renderDocumentSectionNode } from './DocumentSectionNode';
import { DocumentTableNode } from './DocumentTableNode';
import { DocumentBlockConditionalNode } from '../logic/DocumentConditionalNode';
import { DocumentListNode } from './DocumentListNode';
import { renderDocumentParagraphNodes } from './DocumentParagraphNode';
import { InlineRenderContext, renderInlineAstNodes } from '../inline/DocumentInlineRenderer';
import { processarTextoComVariaveis } from '../inline/textVariableProcessor';
import { DocumentInlineAutoTable } from '../inline/DocumentInlineAutoTable';
import { avaliarExpressao } from '../../../utils/expressionEvaluator';
import { normalizarAlinhamento } from '../../../utils/alinhamento';

export interface BlockDispatcherContext extends InlineRenderContext {
  contextoNumeracao?: NumberingContext;
  comentarios?: import('../../../types').WordComment[];
}

/**
 * Tipos de nó que são renderizados em linha (dentro de um parágrafo), incluindo os
 * aliases de formatação emitidos por paste/DOCX (strong, em, del, strike) e
 * sub/sobrescrito. Sem isso, esses nós caíam no fluxo de blocos e o texto sumia.
 */
const TIPOS_INLINE = new Set<string>([
  'texto',
  'b', 'strong',
  'i', 'em',
  'u',
  's', 'del', 'strike',
  'mark',
  'cor',
  'a',
  'br',
  'sup', 'sub',
]);

export function renderDocumentAstBlocks(
  blocos: AstNode[],
  ctxNum: NumberingContext,
  prefix: string = 'blk',
  ctxLocal: ContextoLocal | undefined,
  nivel: number,
  ctx: BlockDispatcherContext
): React.ReactNode[] {
  const {
    dados,
    estrutura,
    destaquesAtivos,
    onFocusField,
    onUpdateField,
    edicaoInline,
    variaveisVermelhasWord,
    fontScale,
  } = ctx;

  const escopo = { ...dados, ...(ctxLocal || {}) };
  const elementos: React.ReactNode[] = [];
  let inlineBuffer: AstNode[] = [];

  const selfRenderInline = (
    childInlineNodes: AstNode[],
    childPath: string = 'inline',
    childCtxLocal?: ContextoLocal,
    numeracaoInfo?: { contextoNumeracao?: NumberingContext; effectiveNivel: number; nivelBase: number; isNumerado: boolean; extraNumbers?: string[]; extraNumbersState?: { currentIndex: number }; prefixoNum?: string }
  ) => renderInlineAstNodes(childInlineNodes, childPath, childCtxLocal, { ...ctx, numeracaoInfo });

  const selfRenderBlocks = (
    childBlocos: AstNode[],
    childCtxNum: NumberingContext,
    childPrefix: string = 'blk',
    childCtxLocal?: ContextoLocal,
    childNivel: number = 0
  ) => renderDocumentAstBlocks(childBlocos, childCtxNum, childPrefix, childCtxLocal, childNivel, ctx);

  const flushInlineBuffer = (idx: number) => {
    if (inlineBuffer.length > 0) {
      // Ignora se o buffer contiver apenas espaços em branco entre tags
      const hasMeaningfulContent = inlineBuffer.some(n => {
        if (n.tipo === 'texto') return Boolean((n.texto || '').trim());
        return true;
      });

      if (hasMeaningfulContent) {
        const key = `${prefix}_p_buffered_${idx}`;
        elementos.push(
          ...renderDocumentParagraphNodes({
            nos: inlineBuffer,
            pPath: key,
            contextoNumeracao: ctxNum,
            fontScale,
            nivel,
            renderInlineNodes: selfRenderInline,
            contextoLocal: ctxLocal,
            dados,
          })
        );
      }
      inlineBuffer = [];
    }
  };

  blocos.forEach((node, idx) => {
    const blockKey = `${prefix}_${idx}`;

    if (node.tipo === 'texto') {
      const trimmed = (node.texto || '').trim();
      const match = trimmed.match(/^\{\{\s*([a-zA-Z0-9_]+)(?:\|[^}]+)?\s*\}\}$/);
      if (match) {
        const varName = match[1];
        const valorVar = escopo[varName];
        const isTable =
          estrutura?.campos?.[varName]?.tipo === 'tabela' ||
          (Array.isArray(valorVar) && valorVar.some(it => typeof it === 'object' && it !== null));
        if (isTable) {
          flushInlineBuffer(idx);
          const colunasSet = new Set<string>();
          if (Array.isArray(valorVar)) {
            valorVar.forEach(row => {
              if (typeof row === 'object' && row !== null) {
                Object.keys(row).forEach(k => {
                  if (k !== '_index' && k !== '_indice') colunasSet.add(k);
                });
              }
            });
          }
          const colunasMeta = estrutura?.campos?.[varName]?.colunas;
          const colunas = colunasMeta && colunasMeta.length > 0 ? colunasMeta.map(c => c.id) : Array.from(colunasSet);
          if (colunas.length > 0) {
            elementos.push(
              <DocumentInlineAutoTable
                key={`${blockKey}_standalone_table_${varName}`}
                chaveReal={varName}
                colunas={colunas}
                valorFormatado={valorVar}
                dados={dados}
                estrutura={estrutura}
                destaquesAtivos={destaquesAtivos}
                edicaoInline={edicaoInline}
                variaveisVermelhasWord={variaveisVermelhasWord}
                fontScale={fontScale}
                onFocusField={onFocusField}
                onUpdateField={onUpdateField}
              />
            );
            return;
          }
        }
      }
    }

    if (TIPOS_INLINE.has(node.tipo)) {
      inlineBuffer.push(node);
      return;
    }

    flushInlineBuffer(idx);

    if (node.tipo === 'if') {
      const expr = node.atributos?.expr || '';
      const avaliado = avaliarExpressao(expr, escopo);
      
      if (avaliado) {
        const renderedChildren = selfRenderBlocks(node.filhos || [], ctxNum, `${blockKey}_if`, ctxLocal, nivel);
        elementos.push(
          <DocumentBlockConditionalNode
            key={blockKey}
            node={node}
            blockKey={blockKey}
            escopo={escopo}
            destaquesAtivos={destaquesAtivos}
            onFocusField={onFocusField}
            renderedChildren={renderedChildren}
          />
        );
      }
    } else if (node.tipo === 'foreach') {
      const varName = node.atributos?.var || 'item';
      const listaNome = node.atributos?.lista || '';

      if (listaNome) {
        const valorListaBruto = escopo[listaNome] !== undefined ? escopo[listaNome] : obterValorPorCaminho(escopo, listaNome);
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
            ...ctxLocal,
            [varName]: itemFormatado,
            __edmListaOrigem: {
              ...(ctxLocal?.__edmListaOrigem || {}),
              [varName]: listaNome,
            },
            __edmLoopIndex: {
              ...(ctxLocal?.__edmLoopIndex || {}),
              [varName]: idxLoop,
            },
          };

          elementos.push(
            ...selfRenderBlocks(
              node.filhos || [],
              ctxNum,
              `${blockKey}_each_${idxLoop}`,
              loopCtx,
              nivel
            )
          );
        });
      }
    } else if (node.tipo === 'secao') {
      elementos.push(
        renderDocumentSectionNode(
          node,
          blockKey,
          ctxNum,
          nivel,
          fontScale,
          (texto, key, localCtx) =>
            processarTextoComVariaveis({
              textoOriginal: texto,
              prefixKey: key,
              ctxLocal: localCtx,
              dados,
              estrutura,
              destaquesAtivos,
              onFocusField,
              onUpdateField,
              edicaoInline,
              variaveisVermelhasWord,
              fontScale,
            }),
          selfRenderBlocks,
          ctxLocal
        )
      );
    } else if (node.tipo === 'titulo' || node.tipo === 'subtitulo') {
      // titulo = nível 1 (h1), subtitulo = nível 2 (h2)
      const tag = node.tipo === 'titulo' ? 'h1' : 'h2';
      // Título do documento continua centralizado; subtítulo sem atributo fica
      // à esquerda, alinhado aos itens 1.1 do documento de referência.
      const padrao = node.tipo === 'titulo' ? 'centro' : 'esquerda';
      const alinhamento = normalizarAlinhamento(node.atributos?.alinhamento, padrao);
      const alignClass =
        alinhamento === 'centro'
          ? 'text-center'
          : alinhamento === 'direita'
          ? 'text-right'
          : alinhamento === 'esquerda'
          ? 'text-left'
          : 'text-justify';

      const HeadingTag = tag as 'h1' | 'h2';
      const fontSize = tag === 'h1' ? 20 * fontScale : 16 * fontScale;

      const outlineLvl = node.atributos?.nivel || (node.tipo === 'titulo' ? '1' : '2');

      elementos.push(
        <HeadingTag
          key={blockKey}
          data-word-type={node.tipo}
          data-word-outline-level={outlineLvl}
          data-word-align={alinhamento}
          className={`font-bold text-slate-900 dark:text-slate-100 my-4 tracking-tight uppercase select-text ${alignClass}`}
          style={{ fontSize: `${fontSize}px`, lineHeight: 1.3 }}
        >
          {selfRenderInline(node.filhos || [], blockKey, ctxLocal)}
        </HeadingTag>
      );
    } else if (node.tipo === 'p' || node.tipo === 'paragrafo') {
      const alinhamento = node.atributos?.alinhamento || 'justificar';
      elementos.push(
        ...renderDocumentParagraphNodes({
          nos: node.filhos || [],
          pPath: blockKey,
          contextoNumeracao: ctxNum,
          fontScale,
          nivel,
          node,
          alinhamentoPadrao: alinhamento,
          renderInlineNodes: selfRenderInline,
          contextoLocal: ctxLocal,
          dados,
        })
      );
    } else if (node.tipo === 'hr') {
      elementos.push(
        <hr
          key={blockKey}
          data-word-type="divisor"
          className="border-t border-slate-300 dark:border-slate-600 my-4"
        />
      );
    } else if (node.tipo === 'lista' || node.tipo === 'lista_numerada') {
      elementos.push(
        <DocumentListNode
          key={blockKey}
          node={node}
          blockKey={blockKey}
          fontScale={fontScale}
          escopo={escopo}
          nivel={nivel}
          renderInlineNodes={selfRenderInline}
          contextoLocal={ctxLocal}
          destaquesAtivos={destaquesAtivos}
          onFocusField={onFocusField}
        />
      );
    } else if (node.tipo === 'tabela') {
      elementos.push(
        <DocumentTableNode
          key={blockKey}
          node={node}
          blockKey={blockKey}
          fontScale={fontScale}
          renderInlineNodes={selfRenderInline}
          contextoLocal={ctxLocal}
          dados={dados}
          estrutura={estrutura}
          destaquesAtivos={destaquesAtivos}
          onFocusField={onFocusField}
          edicaoInline={edicaoInline}
          variaveisVermelhasWord={variaveisVermelhasWord}
          onUpdateField={onUpdateField}
        />
      );
    }
  });

  flushInlineBuffer(blocos.length);
  return elementos;
}
