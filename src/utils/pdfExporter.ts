/**
 * Motor de Exportação para Adobe PDF (.pdf)
 * Gera documentos PDF vetoriais com fidelidade tipográfica e estrutural a partir do HTML/DOM renderizado,
 * utilizando as constantes centralizadas de DOCUMENT_THEME.
 */

import { DOCUMENT_THEME, PdfExportOptions } from '../constants/documentTheme';
import { normalizarAlinhamento } from './alinhamento';
import {
  ehNivelRaiz,
  lerNivelDeNumeracao,
  lerNumeracaoPropria,
  WORD_ATTR_ALIGN,
  WORD_ATTR_IGNORE,
  WORD_ATTR_NUMERADA,
  WORD_ATTR_TIPO,
  WORD_ATTR_TIPO_LISTA,
  WORD_TIPO_ITEM,
  WORD_TIPO_LISTA,
  WORD_TIPO_PARAGRAFO,
  WORD_TIPO_SECAO,
  WORD_TIPO_SECAO_CONTEUDO,
  WORD_TIPO_SECAO_TITULO,
  WORD_TIPO_SUBTITULO,
  WORD_TIPO_TABELA_CONTAINER,
  WORD_TIPO_TITULO,
} from './wordDom';
import {
  calcularLargurasColunasTabela,
  calcularRecuoHierarquicoCm,
  cmParaPt,
  extrairSegmentosDeDom,
  normalizarSegmentos,
  paraHexCorComHash,
  SegmentoDom,
} from './domDocumentExtractor';

// Re-exporta tipo de opções para compatibilidade
export type { PdfExportOptions };

/**
 * Resolve a instância do pdfmake.
 *
 * =====================================================================
 * POR QUE VIA CDN (e não importado do npm):
 * Para reduzir o index.html gerado pelo vite-plugin-singlefile, as libs
 * `pdfmake` + `vfs_fonts` deixaram de ser importadas aqui e passaram a ser
 * carregadas via <script> CDN no index.html, expostas em `window.pdfMake`.
 *   - Antes: index.html ≈ 3,26 MB  (gzip ≈ 1,24 MB)
 *   - Depois: index.html ≈ 1,39 MB (gzip ≈ 414 KB)  -> redução ~57%
 * Isso só é viável porque o app usa <script> externo (ver index.html),
 * o que é compatível com o bundle singlefile.
 *
 * SE VOLTAR PARA 100% OFFLINE: restaure os imports e remova os <script>
 * de CDN do index.html:
 *   import pdfMake from 'pdfmake/build/pdfmake';
 *   import pdfFonts from 'pdfmake/build/vfs_fonts';
 *   (pdfMake as any).vfs = pdfFonts?.pdfMake?.vfs || pdfFonts;
 * =====================================================================
 */
function getPdfMake(): PdfMakeGlobal | null {
  const inst = (window as unknown as { pdfMake?: PdfMakeGlobal }).pdfMake;
  if (!inst) {
    console.warn(
      'pdfmake não está disponível. Verifique se os scripts CDN (pdfmake.min.js + vfs_fonts.js) foram carregados no index.html.'
    );
    return null;
  }
  return inst;
}

const PDF_PADROES: Required<PdfExportOptions> = {
  ...DOCUMENT_THEME.pdf.defaultOptions,
};

/** Converte o alinhamento publicado no DOM (`esquerda`, `centro`, ...) para o pdfmake. */
function alinhamentoPdf(valor?: string | null): 'left' | 'center' | 'right' | 'justify' {
  const alinhamento = normalizarAlinhamento(valor, 'esquerda');
  if (alinhamento === 'centro') return 'center';
  if (alinhamento === 'direita') return 'right';
  if (alinhamento === 'justificado') return 'justify';
  return 'left';
}

/**
 * Subconjunto das estruturas de conteudo do pdfmake que este projeto escreve.
 *
 * O pdfmake entra por CDN em tempo de execucao (ver getPdfMake). Estes tipos cobrem
 * apenas os campos que este modulo escreve, com foco na grade da tabela — onde uma
 * posicao `undefined` faz o pdfmake abortar a exportacao inteira com
 * "Malformed table row, a cell is undefined".
 */
interface PdfTexto {
  text: string;
  fontSize?: number;
  bold?: boolean;
  italics?: boolean;
  decoration?: ('underline' | 'lineThrough')[];
  background?: string;
  color?: string;
  /** Sobrescrito / subscrito (o pdfmake reduz e desloca o run). */
  sup?: boolean;
  sub?: boolean;
}

interface PdfCelula {
  text?: string | PdfTexto[];
  fontSize?: number;
  bold?: boolean;
  fillColor?: string;
  lineHeight?: number;
  colSpan?: number;
  rowSpan?: number;
}

interface PdfTabela {
  table: {
    headerRows: number;
    widths: (string | number)[];
    body: PdfCelula[][];
  };
  layout: Record<string, () => number | string>;
  margin: number[];
}

/**
 * O pdfmake entra pelo CDN no `index.html` e fica exposto em `window.pdfMake`. A
 * tipagem oficial (@types/pdfmake) modela o conteudo pela uniao `Content`, que usa
 * `ForbidOtherElementProperties` para proibir campos de tipos distintos no mesmo
 * objeto — incompativel com a definicao montada dinamicamente aqui. Este contrato
 * minimo cobre apenas o que o modulo chama.
 */
interface PdfMakeGlobal {
  createPdf: (definicao: unknown) => {
    // pdfmake >= 0.3 devolve Promise; a 0.2 devolvia undefined e só aceitava callback.
    download: (nome: string) => Promise<unknown> | void;
  };
}

/** Posicao da grade da tabela: `null` = coberta por mesclagem, `undefined` = ainda vazia. */
type PosicaoGradeTabela = PdfCelula | null | undefined;

/** Tipos de lista aceitos pelo pdfmake nos itens `ol` e `ul`. */
type PdfTipoLista = 'upper-roman' | 'lower-roman' | 'lower-alpha' | 'upper-alpha' | 'circle' | 'square';

function segmentosParaPdfText(segmentos: SegmentoDom[], corPadrao?: string): PdfTexto[] {
  return (segmentos || []).map(seg => {
    const decorations: ('underline' | 'lineThrough')[] = [];
    if (seg.underline) decorations.push('underline');
    if (seg.strike) decorations.push('lineThrough');
    const cor = seg.cor ? paraHexCorComHash(seg.cor) : (corPadrao ? paraHexCorComHash(corPadrao) : undefined);
    return {
      text: seg.texto,
      fontSize: seg.tamanhoFonte,
      bold: seg.bold,
      italics: seg.italic,
      decoration: decorations.length > 0 ? decorations : undefined,
      background: seg.mark ? 'yellow' : undefined,
      color: cor,
      sup: seg.superScript ? true : undefined,
      sub: seg.subScript ? true : undefined,
    };
  });
}

/**
 * Converte tabela HTML em estrutura de tabela vetorial do pdfMake.
 */
function converterTabelaDomPdf(
  tabelaEl: HTMLElement,
  opcoes: Required<PdfExportOptions>
): PdfTabela | null {
  const trElements = Array.from(tabelaEl.querySelectorAll('tr'));
  if (!trElements.length) return null;

  // O pdfmake exige uma GRADE RETANGULAR: toda linha precisa ter exatamente o
  // mesmo número de posições que `widths`, e as posições cobertas por colspan /
  // rowspan devem existir como células vazias ({}). Contar apenas os th/td de cada
  // linha (como era feito antes) deixava linhas mais curtas que `widths` quando o
  // documento usava células mescladas — o pdfmake então abortava com
  // "Malformed table row, a cell is undefined".
  const grid: PosicaoGradeTabela[][] = [];   // grid[r][c]: célula, null = posição coberta
  const textos: string[][] = [];    // texto bruto por posição, para o cálculo de larguras

  trElements.forEach((tr, rIdx) => {
    const cellElements = Array.from(tr.querySelectorAll('th, td')).filter(
      c => c.getAttribute('data-ignore-export') !== 'true' &&
           c.getAttribute(WORD_ATTR_IGNORE) !== 'true'
    );
    const isHeaderRow = tr.querySelector('th') !== null || rIdx === 0;
    if (!grid[rIdx]) grid[rIdx] = [];
    if (!textos[rIdx]) textos[rIdx] = [];

    let col = 0;
    cellElements.forEach(cell => {
      // Pula posições já ocupadas por um rowspan vindo de linha anterior
      while (grid[rIdx][col] !== undefined) col++;

      const isHeader = cell.tagName.toLowerCase() === 'th' || isHeaderRow;
      const rawText = cell.textContent?.trim() || '';
      const colSpan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
      const rowSpan = Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1);

      const segmentos = extrairSegmentosDeDom(
        cell,
        {
          bold: isHeader,
          tamanhoFonte: isHeader ? DOCUMENT_THEME.typography.sizes.tableHeaderPt : DOCUMENT_THEME.typography.sizes.tableBodyPt,
          cor: isHeader ? DOCUMENT_THEME.colors.text : undefined,
        },
        isHeader ? { ...opcoes, variaveisVermelhas: false } : opcoes
      );
      const normalizados = normalizarSegmentos(segmentos);
      const textRuns = segmentosParaPdfText(normalizados);

      const celulaPdf: PdfCelula = {
        text: textRuns.length ? textRuns : rawText,
        fontSize: isHeader ? DOCUMENT_THEME.typography.sizes.tableHeaderPt : DOCUMENT_THEME.typography.sizes.tableBodyPt,
        bold: isHeader,
        fillColor: isHeader ? DOCUMENT_THEME.colors.tableHeaderBg : undefined,
        lineHeight: DOCUMENT_THEME.typography.lineHeights.table,
      };
      if (colSpan > 1) celulaPdf.colSpan = colSpan;
      if (rowSpan > 1) celulaPdf.rowSpan = rowSpan;

      grid[rIdx][col] = celulaPdf;
      textos[rIdx][col] = rawText;

      // Posições cobertas pelo colspan, na mesma linha
      for (let k = 1; k < colSpan; k++) {
        grid[rIdx][col + k] = null;
        textos[rIdx][col + k] = '';
      }

      // Posições cobertas pelo rowspan, nas linhas seguintes
      for (let rr = rIdx + 1; rr < rIdx + rowSpan && rr < trElements.length; rr++) {
        if (!grid[rr]) grid[rr] = [];
        if (!textos[rr]) textos[rr] = [];
        for (let k = 0; k < colSpan; k++) {
          if (grid[rr][col + k] === undefined) grid[rr][col + k] = null;
          if (textos[rr][col + k] === undefined) textos[rr][col + k] = '';
        }
      }

      col += colSpan;
    });
  });

  const maxCols = Math.max(...grid.map(r => r?.length || 0), 1);
  if (!grid.length || maxCols < 1) return null;

  // Fecha a grade: buraco vira célula vazia
  const body = grid.map(linha => {
    const out: PdfCelula[] = [];
    for (let c = 0; c < maxCols; c++) {
      const cel = linha ? linha[c] : undefined;
      out.push(cel === undefined || cel === null ? {} : cel);
    }
    return out;
  });

  if (!body.length) return null;

  const cellTexts: string[][] = textos.map(linha => {
    const out: string[] = [];
    for (let c = 0; c < maxCols; c++) out.push(linha && linha[c] != null ? String(linha[c]) : '');
    return out;
  });

  const widths = calcularLargurasColunasTabela(cellTexts, maxCols);

  // Só as linhas realmente marcadas como cabeçalho (<th>) repetem entre páginas.
  let headerRows = 0;
  while (headerRows < trElements.length && trElements[headerRows].querySelector('th')) {
    headerRows++;
  }

  return {
    table: {
      headerRows: headerRows > 0 ? headerRows : undefined,
      widths,
      body,
    },
    layout: {
      hLineWidth: () => DOCUMENT_THEME.borders.tableBorderWidthPt,
      vLineWidth: () => DOCUMENT_THEME.borders.tableBorderWidthPt,
      hLineColor: () => DOCUMENT_THEME.borders.tableBorderColor,
      vLineColor: () => DOCUMENT_THEME.borders.tableBorderColor,
      paddingLeft: () => DOCUMENT_THEME.table.cellPadding.leftPt,
      paddingRight: () => DOCUMENT_THEME.table.cellPadding.rightPt,
      paddingTop: () => DOCUMENT_THEME.table.cellPadding.topPt,
      paddingBottom: () => DOCUMENT_THEME.table.cellPadding.bottomPt,
    },
    margin: [
      DOCUMENT_THEME.table.margin.leftPt,
      DOCUMENT_THEME.table.margin.topPt,
      DOCUMENT_THEME.table.margin.rightPt,
      DOCUMENT_THEME.table.margin.bottomPt,
    ],
  };
}

/**
 * Converte recursivamente os blocos do DOM em nós estruturados do pdfMake,
 * aplicando com exatidão numeração hierárquica e recuos calculados.
 */
function converterElementosBlocoDomPdf(
  container: HTMLElement,
  opcoes: Required<PdfExportOptions>,
  nivelSecao = 0,
  recuoSecaoCm = 0
): any[] {
  const resultado: any[] = [];
  const filhos = Array.from(container.children) as HTMLElement[];

  filhos.forEach(el => {
    if (!el || el.getAttribute('data-ignore-export') === 'true') return;

    const wordType = el.getAttribute(WORD_ATTR_TIPO);
    const tag = el.tagName.toLowerCase();

    // 1. Título do Documento (<titulo> ou <h1 data-word-type="titulo">)
    if (wordType === WORD_TIPO_TITULO || tag === 'h1') {
      const opcoesTitulo: Required<PdfExportOptions> = {
        ...opcoes,
        corTexto: DOCUMENT_THEME.colors.text,
        corVariavel: DOCUMENT_THEME.colors.text,
        variaveisVermelhas: false,
      };
      const segmentos = extrairSegmentosDeDom(el, {
        bold: true,
        tamanhoFonte: DOCUMENT_THEME.typography.sizes.titlePt,
        cor: DOCUMENT_THEME.colors.text,
      }, opcoesTitulo);
      const textRuns = segmentosParaPdfText(normalizarSegmentos(segmentos));

      resultado.push({
        text: textRuns.length > 0 ? textRuns : (el.textContent?.trim() || ''),
        fontSize: DOCUMENT_THEME.typography.sizes.titlePt,
        bold: true,
        alignment: alinhamentoPdf(el.getAttribute(WORD_ATTR_ALIGN) || 'centro'),
        margin: [0, DOCUMENT_THEME.spacing.title.beforePt, 0, DOCUMENT_THEME.spacing.title.afterPt],
        color: DOCUMENT_THEME.colors.text,
      });
      return;
    }

    // 2. Subtítulo (<subtitulo> ou <h2 data-word-type="subtitulo">)
    if (wordType === WORD_TIPO_SUBTITULO || tag === 'h2') {
      // O renderizador publica o alinhamento do XML em data-word-align; o PDF
      // não pode fixar "center" e ignorar, por exemplo, alinhamento="esquerda".
      const alinhamento = alinhamentoPdf(el.getAttribute(WORD_ATTR_ALIGN) || 'esquerda');
      const segmentos = extrairSegmentosDeDom(el, {
        tamanhoFonte: DOCUMENT_THEME.typography.sizes.subtitlePt,
        cor: DOCUMENT_THEME.colors.text,
      }, opcoes);
      const textRuns = segmentosParaPdfText(normalizarSegmentos(segmentos));

      resultado.push({
        text: textRuns.length > 0 ? textRuns : (el.textContent?.trim() || ''),
        fontSize: DOCUMENT_THEME.typography.sizes.subtitlePt,
        alignment: alinhamento,
        margin: [0, DOCUMENT_THEME.spacing.subtitle.beforePt, 0, DOCUMENT_THEME.spacing.subtitle.afterPt],
        color: DOCUMENT_THEME.colors.text,
      });
      return;
    }

    // 3. Container de Seção (<div data-word-type="secao">)
    if (wordType === 'secao') {
      const currentLevel = lerNivelDeNumeracao(el, nivelSecao);
      const numerarSecao = lerNumeracaoPropria(el);

      const tituloH3 = el.querySelector(`:scope > [${WORD_ATTR_TIPO}="${WORD_TIPO_SECAO_TITULO}"], :scope > h3`) as HTMLElement | null;

      if (tituloH3) {
        const opcoesTitulo: Required<PdfExportOptions> = {
          ...opcoes,
          corTexto: DOCUMENT_THEME.colors.text,
          corVariavel: DOCUMENT_THEME.colors.text,
          variaveisVermelhas: false,
        };

        const segmentos = extrairSegmentosDeDom(tituloH3, {
          bold: true,
          tamanhoFonte: ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.typography.sizes.sectionTitlePt : opcoes.tamanhoFonte,
          cor: DOCUMENT_THEME.colors.text,
        }, opcoesTitulo);
        const textRuns = segmentosParaPdfText(normalizarSegmentos(segmentos));

        const recuoTituloCm = calcularRecuoHierarquicoCm(currentLevel);
        const recuoTituloPt = cmParaPt(recuoTituloCm);

        resultado.push({
          text: textRuns.length > 0 ? textRuns : (tituloH3.textContent?.trim() || ''),
          fontSize: ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.typography.sizes.sectionTitlePt : opcoes.tamanhoFonte,
          bold: true,
          alignment: 'left',
          margin: [recuoTituloPt, ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.spacing.sectionTitle.beforePt : DOCUMENT_THEME.spacing.sectionTitle.afterPt, 0, DOCUMENT_THEME.spacing.sectionTitle.afterPt],
          color: DOCUMENT_THEME.colors.text,
        });
      }

      const proximoNivel = numerarSecao ? currentLevel + 1 : currentLevel;
      const recuoConteudoCm = calcularRecuoHierarquicoCm(proximoNivel);

      const conteudoContainer = (el.querySelector(`:scope > [${WORD_ATTR_TIPO}="${WORD_TIPO_SECAO_CONTEUDO}"]`) || el) as HTMLElement;
      const filhosAProcessar = conteudoContainer === el
        ? Array.from(el.children).filter(child => child !== tituloH3) as HTMLElement[]
        : Array.from(conteudoContainer.children) as HTMLElement[];

      const wrapperVirtual = document.createElement('div');
      filhosAProcessar.forEach(c => wrapperVirtual.appendChild(c.cloneNode(true)));

      resultado.push(
        ...converterElementosBlocoDomPdf(
          wrapperVirtual,
          opcoes,
          proximoNivel,
          recuoConteudoCm
        )
      );
      return;
    }

    // 4. Título de Seção isolado (<h3 data-word-type="secao-titulo">)
    if (wordType === WORD_TIPO_SECAO_TITULO || (tag === 'h3' && !el.closest(`[${WORD_ATTR_TIPO}="${WORD_TIPO_SECAO}"]`))) {
      const currentLevel = lerNivelDeNumeracao(el, nivelSecao);

      const opcoesTitulo: Required<PdfExportOptions> = {
        ...opcoes,
        corTexto: DOCUMENT_THEME.colors.text,
        corVariavel: DOCUMENT_THEME.colors.text,
        variaveisVermelhas: false,
      };

      const segmentos = extrairSegmentosDeDom(el, {
        bold: true,
        tamanhoFonte: ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.typography.sizes.sectionTitlePt : opcoes.tamanhoFonte,
        cor: DOCUMENT_THEME.colors.text,
      }, opcoesTitulo);
      const textRuns = segmentosParaPdfText(normalizarSegmentos(segmentos));

      const recuoTituloCm = calcularRecuoHierarquicoCm(currentLevel);
      const recuoTituloPt = cmParaPt(recuoTituloCm);

      resultado.push({
        text: textRuns.length > 0 ? textRuns : (el.textContent?.trim() || ''),
        fontSize: ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.typography.sizes.sectionTitlePt : opcoes.tamanhoFonte,
        bold: true,
        alignment: 'left',
        margin: [recuoTituloPt, ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.spacing.sectionTitle.beforePt : DOCUMENT_THEME.spacing.sectionTitle.afterPt, 0, DOCUMENT_THEME.spacing.sectionTitle.afterPt],
        color: DOCUMENT_THEME.colors.text,
      });
      return;
    }

    // 5. Parágrafo (<p> ou <div data-word-type="paragrafo">)
    if (wordType === WORD_TIPO_PARAGRAFO || tag === 'p') {
      const levelPara = lerNivelDeNumeracao(el, nivelSecao);

      const tableInside = el.querySelector(`table, [${WORD_ATTR_TIPO}="${WORD_TIPO_TABELA_CONTAINER}"]`);
      if (tableInside) {
        const childNodes = Array.from(el.childNodes);
        let bufferNodes: Node[] = [];

        const flushBufferAsPdfParagraph = () => {
          if (bufferNodes.length === 0) return;
          const tempDiv = document.createElement('div');
          bufferNodes.forEach(n => tempDiv.appendChild(n.cloneNode(true)));
          const segmentos = extrairSegmentosDeDom(tempDiv, {}, opcoes);
          const normalizados = normalizarSegmentos(segmentos);
          bufferNodes = [];

          if (normalizados.length > 0) {
            // O nível efetivo do parágrafo manda; o recuo da seção não o substitui.
            const recuoFinalPt = cmParaPt(calcularRecuoHierarquicoCm(levelPara));

            resultado.push({
              text: segmentosParaPdfText(normalizados),
              fontSize: opcoes.tamanhoFonte,
              alignment: alinhamentoPdf(
              el.getAttribute(WORD_ATTR_ALIGN) || el.style.textAlign || opcoes.alinhamento || 'justificar'
            ),
              margin: [recuoFinalPt, DOCUMENT_THEME.spacing.paragraph.beforePt, 0, DOCUMENT_THEME.spacing.paragraph.afterPt],
              lineHeight: DOCUMENT_THEME.typography.lineHeights.body,
              color: opcoes.corTexto,
            });
          }
        };

        for (const child of childNodes) {
          if (child.nodeType === Node.ELEMENT_NODE) {
            const childEl = child as HTMLElement;
            if (
              childEl.tagName === 'TABLE' ||
              childEl.getAttribute(WORD_ATTR_TIPO) === WORD_TIPO_TABELA_CONTAINER ||
              childEl.querySelector('table')
            ) {
              flushBufferAsPdfParagraph();
              const actualTable = childEl.tagName === 'TABLE' ? childEl : childEl.querySelector('table');
              if (actualTable) {
                const tabela = converterTabelaDomPdf(actualTable as HTMLElement, opcoes);
                if (tabela) resultado.push(tabela);
              }
              continue;
            }
          }
          bufferNodes.push(child);
        }
        flushBufferAsPdfParagraph();
        return;
      }

      const segmentos = extrairSegmentosDeDom(el, {}, opcoes);
      const normalizados = normalizarSegmentos(segmentos);

      if (normalizados.length > 0) {
        // Mesma regra do Word: recuo do nível efetivo do parágrafo.
        const recuoFinalPt = cmParaPt(calcularRecuoHierarquicoCm(levelPara));
        const alinhamento = alinhamentoPdf(
          el.getAttribute(WORD_ATTR_ALIGN) || el.style.textAlign || opcoes.alinhamento || 'justificar'
        );

        // Subníveis de <secao> dentro do valor têm recuo próprio por linha. O pdfmake
        // não aplica recuo a uma linha isolada dentro do mesmo texto, então o parágrafo
        // é dividido em blocos — só quando existe algum recuo, para não alterar a saída
        // dos documentos que não usam markup.
        const temIndentacao = normalizados.some(s => (s.indentCm || 0) > 0);
        if (temIndentacao) {
          const blocos: { segmentos: typeof normalizados; indentCm: number }[] = [];
          let atual: typeof normalizados = [];
          let indentAtual = 0;
          normalizados.forEach(seg => {
            if (seg.isParagraphBreak) {
              blocos.push({ segmentos: atual, indentCm: indentAtual });
              atual = [];
              indentAtual = seg.indentCm || 0;
            } else {
              atual.push(seg);
            }
          });
          blocos.push({ segmentos: atual, indentCm: indentAtual });

          blocos.forEach((bloco, i) => {
            if (!bloco.segmentos.some(s => s.texto.trim().length > 0)) return;
            resultado.push({
              text: segmentosParaPdfText(bloco.segmentos),
              fontSize: opcoes.tamanhoFonte,
              alignment: alinhamento,
              margin: [
                recuoFinalPt + cmParaPt(bloco.indentCm),
                i === 0 ? DOCUMENT_THEME.spacing.paragraph.beforePt : 0,
                0,
                i === blocos.length - 1 ? DOCUMENT_THEME.spacing.paragraph.afterPt : 0,
              ],
              lineHeight: DOCUMENT_THEME.typography.lineHeights.body,
              color: opcoes.corTexto,
            });
          });
        } else {
          resultado.push({
            text: segmentosParaPdfText(normalizados),
            fontSize: opcoes.tamanhoFonte,
            alignment: alinhamento,
            margin: [recuoFinalPt, DOCUMENT_THEME.spacing.paragraph.beforePt, 0, DOCUMENT_THEME.spacing.paragraph.afterPt],
            lineHeight: DOCUMENT_THEME.typography.lineHeights.body,
            color: opcoes.corTexto,
          });
        }
      }
      return;
    }

    // 6. Listas (<ol>, <ul>, <div data-word-type="lista">)
    if (wordType === WORD_TIPO_LISTA || tag === 'ol' || tag === 'ul') {
      const isOl = tag === 'ol' || el.getAttribute(WORD_ATTR_NUMERADA) === 'true';
      const tipoLista = (el.getAttribute(WORD_ATTR_TIPO_LISTA) || '').toLowerCase();
      const itensEl = Array.from(el.querySelectorAll(`:scope > li, :scope > [${WORD_ATTR_TIPO}="${WORD_TIPO_ITEM}"]`));

      const itens = itensEl.map(item => {
        const segs = extrairSegmentosDeDom(item, {}, opcoes);
        const norm = normalizarSegmentos(segs);
        // `bold: false` explícito: o nó da lista vai em negrito para o MARCADOR
        // sair em negrito (o pdfmake aplica o estilo da lista ao marcador) e o
        // texto do item precisa voltar ao normal. Runs com `<b>` mantêm o próprio.
        return norm.length > 0
          ? { text: segmentosParaPdfText(norm), bold: false }
          : { text: item.textContent?.trim() || '', bold: false };
      });

      // REGRA: a lista é sempre "texto + 0,5 cm" — o recuo da seção SOMA (mesma
      // regra do Word), então o marcador fica 0,5 cm à direita do texto do bloco.
      const recuoPt = cmParaPt(recuoSecaoCm + DOCUMENT_THEME.margins.indentation.listIndentCm);

      if (isOl) {
        let pdfListType: PdfTipoLista | undefined;
        if (tipoLista === 'upper-roman' || tipoLista === 'romano') pdfListType = 'upper-roman';
        else if (tipoLista === 'lower-roman' || tipoLista === 'romano_minusculo') pdfListType = 'lower-roman';
        else if (tipoLista === 'lower-alpha' || tipoLista === 'letra') pdfListType = 'lower-alpha';
        else if (tipoLista === 'upper-alpha' || tipoLista === 'letra_maiuscula') pdfListType = 'upper-alpha';

        resultado.push({
          ol: itens,
          ...(pdfListType ? { type: pdfListType } : {}),
          // Marcador em negrito: o pdfmake usa o estilo da LISTA no marcador
          // (`buildOrderedMarker` recebe o styleStack da lista) e o `bold: false`
          // de cada item devolve o texto ao peso normal.
          bold: true,
          margin: [recuoPt, DOCUMENT_THEME.spacing.list.beforePt, 0, DOCUMENT_THEME.spacing.list.afterPt],
        });
      } else {
        let pdfListType: PdfTipoLista | undefined;
        if (tipoLista === 'circle' || tipoLista === 'circulo') pdfListType = 'circle';
        else if (tipoLista === 'square' || tipoLista === 'quadrado') pdfListType = 'square';

        resultado.push({
          ul: itens,
          ...(pdfListType ? { type: pdfListType } : {}),
          bold: true, // marcador (•, ◦, ▪) em negrito — ver o caso de `ol` acima
          margin: [recuoPt, DOCUMENT_THEME.spacing.list.beforePt, 0, DOCUMENT_THEME.spacing.list.afterPt],
        });
      }
      return;
    }

    // 7. Tabelas (<table>, <div data-word-type="tabela-container">)
    if (tag === 'table') {
      const tabela = converterTabelaDomPdf(el, opcoes);
      if (tabela) resultado.push(tabela);
      return;
    }
    // Só trata como tabela o container explícito ou uma tabela FILHA DIRETA.
    // O antigo `el.querySelector('table')` também casava com qualquer ancestral
    // (por exemplo, o div de um bloco <if>) que tivesse uma tabela em qualquer
    // profundidade: nesse caso só a primeira tabela era exportada e os demais
    // filhos (título, parágrafos, segunda tabela) eram descartados.
    const tabelaFilhaDireta = el.querySelector(':scope > table') as HTMLElement | null;
    if (wordType === WORD_TIPO_TABELA_CONTAINER || tabelaFilhaDireta) {
      const tableEl = tabelaFilhaDireta || (el.querySelector('table') as HTMLElement | null);
      if (tableEl) {
        const tabela = converterTabelaDomPdf(tableEl, opcoes);
        if (tabela) resultado.push(tabela);
        return;
      }
    }

    // 8. Linha horizontal (<hr>)
    if (tag === 'hr') {
      resultado.push({
        table: { widths: ['*'], body: [['']] },
        layout: {
          hLineWidth: () => DOCUMENT_THEME.borders.hrBorderWidthPt,
          vLineWidth: () => 0,
          hLineColor: () => DOCUMENT_THEME.borders.hrBorderColor,
        },
        margin: [0, DOCUMENT_THEME.spacing.hr.beforePt, 0, DOCUMENT_THEME.spacing.hr.afterPt],
      });
      return;
    }

    // 9. Demais containers / Blocos aninhados / if-bloco
    if (el.children.length > 0) {
      resultado.push(
        ...converterElementosBlocoDomPdf(
          el,
          opcoes,
          nivelSecao,
          recuoSecaoCm
        )
      );
    } else {
      const segmentos = extrairSegmentosDeDom(el, {}, opcoes);
      const normalizados = normalizarSegmentos(segmentos);
      if (normalizados.length > 0) {
        const recuoPt = cmParaPt(recuoSecaoCm);
        resultado.push({
          text: segmentosParaPdfText(normalizados),
          fontSize: opcoes.tamanhoFonte,
          alignment: alinhamentoPdf(
              el.getAttribute(WORD_ATTR_ALIGN) || el.style.textAlign || opcoes.alinhamento || 'justificar'
            ),
          margin: [recuoPt, 0, 0, DOCUMENT_THEME.spacing.paragraph.afterPt],
          lineHeight: DOCUMENT_THEME.typography.lineHeights.body,
          color: opcoes.corTexto,
        });
      }
    }
  });

  return resultado;
}

/**
 * Exporta o documento PDF diretamente a partir do elemento HTML renderizado no DOM.
 */
export async function exportarParaPdf(
  elementoDom: HTMLElement,
  nomeArquivo: string = 'documento.pdf',
  opcoes?: PdfExportOptions
): Promise<void> {
  const opts: Required<PdfExportOptions> = { ...PDF_PADROES, ...(opcoes || {}) };
  const nomeFinal = nomeArquivo.toLowerCase().endsWith('.pdf') ? nomeArquivo : `${nomeArquivo}.pdf`;

  const content = converterElementosBlocoDomPdf(elementoDom, opts, 0, 0);

  const docDefinition: any = {
    pageSize: 'A4',
    pageOrientation: 'portrait',
    pageMargins: [opts.margemEsquerdaPt, opts.margemSuperiorPt, opts.margemDireitaPt, opts.margemInferiorPt],
    content: content.length > 0 ? content : [{ text: 'Documento sem conteúdo.', fontSize: 11 }],
    defaultStyle: {
      font: 'Roboto',
      fontSize: opts.tamanhoFonte,
      color: opts.corTexto,
      lineHeight: DOCUMENT_THEME.typography.lineHeights.body,
    },
    footer: (currentPage: number, pageCount: number) => {
      return {
        text: `${currentPage} / ${pageCount}`,
        alignment: 'right',
        fontSize: DOCUMENT_THEME.typography.sizes.footerPt,
        color: DOCUMENT_THEME.colors.textMuted,
        margin: [0, 0, opts.margemDireitaPt, 20],
      };
    },
  };

  const pdfMakeInst = getPdfMake();
  if (!pdfMakeInst) {
    throw new Error('pdfmake não carregado (CDN).');
  }

  const pdfDocGenerator = pdfMakeInst.createPdf(docDefinition);
  try {
    // `Promise.resolve` aceita as duas gerações da API: a 0.3 devolve a Promise do
    // download e ignora callback; a 0.2 era callback-only e devolvia undefined.
    // Antes havia um `resolve` fixo em 800 ms — a exportação era dada como concluída
    // mesmo quando nenhum arquivo saía, escondendo falha de geração ou de CDN.
    await Promise.resolve(pdfDocGenerator.download(nomeFinal));
  } catch (err) {
    console.error('Erro no pdfMake ao exportar PDF do HTML:', err);
    throw err;
  }
}

