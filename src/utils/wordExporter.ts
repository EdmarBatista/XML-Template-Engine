/**
 * Motor de Exportação para Microsoft Word (.docx)
 * Gera documentos Word com fidelidade tipográfica e estrutural a partir do HTML/DOM renderizado,
 * utilizando as constantes centralizadas de DOCUMENT_THEME.
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { DOCUMENT_THEME } from '../constants/documentTheme';
import { normalizarAlinhamento } from './alinhamento';
import { WordExportOptions } from '../types';
import {
  ehNivelRaiz,
  lerNivelDeNumeracao,
  lerNumeracaoEfetiva,
  lerNumeracaoPropria,
  lerReinicio,
  contarReiniciosDeSecao,
  nivelParaIlvl,
  WORD_ATTR_ALIGN,
  WORD_ATTR_IGNORE,
  WORD_ATTR_NUM,
  WORD_ATTR_NUMERADA,
  WORD_ATTR_NUMERADO,
  WORD_ATTR_OUTLINE_LEVEL,
  WORD_ATTR_TIPO,
  WORD_ATTR_TIPO_LISTA,
  WORD_TIPO_LISTA,
  WORD_TIPO_PARAGRAFO,
  WORD_TIPO_SECAO,
  WORD_TIPO_SECAO_CONTEUDO,
  WORD_TIPO_SECAO_TITULO,
  WORD_ATTR_ROTULO_LITERAL,
  lerRotuloLiteral,
  WORD_TIPO_SUBTITULO,
  WORD_TIPO_TABELA_CONTAINER,
  WORD_TIPO_TITULO,
  WORD_TIPO_ITEM,
} from './wordDom';
import {
  calcularRecuoHierarquicoCm,
  cmParaTwip,
  extrairSegmentosDeDom,
  limparTexto,
  normalizarSegmentos,
  paraHexCor,
  ptParaHalfPoint,
  SegmentoDom,
} from './domDocumentExtractor';

const WORD_PADROES: Required<WordExportOptions> = {
  ...DOCUMENT_THEME.word.defaultOptions,
};

function obterNivelOutline(nivelNum: number): { heading: (typeof HeadingLevel)[keyof typeof HeadingLevel]; outlineLevel: number } {
  const map: Record<number, { heading: (typeof HeadingLevel)[keyof typeof HeadingLevel]; outlineLevel: number }> = {
    1: { heading: HeadingLevel.HEADING_1, outlineLevel: 0 },
    2: { heading: HeadingLevel.HEADING_2, outlineLevel: 1 },
    3: { heading: HeadingLevel.HEADING_3, outlineLevel: 2 },
    4: { heading: HeadingLevel.HEADING_4, outlineLevel: 3 },
    5: { heading: HeadingLevel.HEADING_5, outlineLevel: 4 },
    6: { heading: HeadingLevel.HEADING_6, outlineLevel: 5 },
  };
  return map[nivelNum] || { heading: HeadingLevel.HEADING_2, outlineLevel: 1 };
}

function segmentosParaRuns(segmentos: SegmentoDom[], opcoes: Required<WordExportOptions>): TextRun[] {
  return (segmentos || []).map(segmento => {
    return new TextRun({
      text: limparTexto(segmento.texto),
      break: (segmento.texto === '\n' || segmento.texto === '\r\n') ? 1 : undefined,
      font: segmento.fonte || opcoes.fonte,
      size: ptParaHalfPoint(segmento.tamanhoFonte ?? opcoes.tamanhoFonte),
      color: paraHexCor(segmento.cor || opcoes.corTexto),
      bold: Boolean(segmento.bold),
      italics: Boolean(segmento.italic),
      underline: segmento.underline ? {} : undefined,
      strike: Boolean(segmento.strike),
      highlight: segmento.mark ? 'yellow' : undefined,
      superScript: Boolean(segmento.superScript),
      subScript: Boolean(segmento.subScript),
    });
  });
}

function alinhamentoWord(valor?: string): (typeof AlignmentType)[keyof typeof AlignmentType] {
  const alinhamento = normalizarAlinhamento(valor);
  if (alinhamento === 'centro') {
    return AlignmentType.CENTER;
  }
  if (alinhamento === 'direita') {
    return AlignmentType.RIGHT;
  }
  if (alinhamento === 'esquerda') {
    return AlignmentType.LEFT;
  }
  return AlignmentType.JUSTIFIED;
}

/** Espacamento do paragrafo, em pontos, sobrescrevendo o padrao das opcoes. */
interface AjustesEspacamento {
  espacoAntes?: number;
  espacoDepois?: number;
  entreLinhas?: number;
}

/**
 * Referencia de numeracao nativa do Word. `indiceAtual` conta quantos reinicios de
 * secao ja ocorreram e compoe o nome da referencia (`edmsecoes_1`, `edmsecoes_2`, ...):
 * cada reinicio precisa de um `abstractNum` proprio, senao herda a contagem anterior.
 */
interface ReferenciaNumeracao {
  reference: string;
  indiceAtual?: number;
}

function espacoParagrafo(opcoes: Required<WordExportOptions>, ajustes: AjustesEspacamento = {}) {
  return {
    before: Math.max(0, Math.round(Number(ajustes.espacoAntes ?? opcoes.espacoAntes ?? DOCUMENT_THEME.spacing.paragraph.beforePt) * 20)),
    after: Math.max(0, Math.round(Number(ajustes.espacoDepois ?? opcoes.espacoDepois ?? DOCUMENT_THEME.spacing.paragraph.afterPt) * 20)),
    line: Math.max(1, Math.round(Number(ajustes.entreLinhas ?? opcoes.entreLinhas ?? DOCUMENT_THEME.typography.lineHeights.body) * 240)),
  };
}

function criarParagrafo(
  runs: TextRun[],
  opcoes: Required<WordExportOptions>,
  ajustes: {
    alinhamento?: string;
    recuoEsquerdo?: number;
    espacoAntes?: number;
    espacoDepois?: number;
    /** Entrelinha em múltiplos da fonte (1.35 = corpo, 1.15 = tabela). */
    entreLinhas?: number;
    numbering?: { reference: string; level: number };
    bullet?: { level: number };
    heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel];
    outlineLevel?: number;
  } = {}
): Paragraph {
  const alinhamento = alinhamentoWord(ajustes.alinhamento || opcoes.alinhamento);
  const recuoCm = ajustes.recuoEsquerdo !== undefined ? ajustes.recuoEsquerdo : (opcoes.recuoEsquerdo || 0);

  return new Paragraph({
    alignment: alinhamento,
    indent: {
      // Sem hanging: o marcador, o texto e as linhas seguintes compartilham o
      // mesmo recuo. É o mesmo comportamento do PDF e da visualização.
      left: cmParaTwip(recuoCm),
    },
    spacing: espacoParagrafo(opcoes, ajustes),
    numbering: ajustes.numbering,
    bullet: ajustes.bullet,
    heading: ajustes.heading,
    outlineLevel: ajustes.outlineLevel,
    children: runs.length ? runs : [new TextRun({ text: '' })],
  });
}

/**
 * Converte tabela HTML em tabela nativa do Word com preenchimento de cabeçalho, bordas e padding calibrados.
 *
 * Mesclagens (colspan/rowspan) são lidas da própria célula e repassadas ao docx como
 * `columnSpan`/`rowSpan`. A grade é montada em forma de matriz para permanecer
 * retangular: cada posição guarda a célula ORIGEM e as posições cobertas viram `null`.
 * Só as origens viram `TableCell`; o docx 9.16 gera sozinho as células de continuação
 * (`w:vMerge w:val="continue"`) a partir do `rowSpan`, no índice de coluna correto — é o
 * mesmo layout que o PDF monta manualmente, mas sem duplicar as continuações.
 */
function converterTabelaDom(
  tabelaEl: HTMLElement,
  opcoes: Required<WordExportOptions>
): Table | Paragraph {
  const trElements = Array.from(tabelaEl.querySelectorAll('tr'));
  // grid[r][c]: TableCell ORIGEM daquela posição; `null` = posição coberta por mesclagem.
  const grid: (TableCell | null)[][] = [];

  trElements.forEach((tr, rIdx) => {
    const cellElements = Array.from(tr.querySelectorAll('th, td')).filter(
      c => c.getAttribute('data-ignore-export') !== 'true' &&
           c.getAttribute(WORD_ATTR_IGNORE) !== 'true'
    );
    // Sem <cabecalho> o renderizador não emite <th>; a 1ª linha é dado comum.
    const isHeaderRow = tr.querySelector('th') !== null;
    if (!grid[rIdx]) grid[rIdx] = [];

    let col = 0;
    cellElements.forEach(cell => {
      // Pula posições já ocupadas por um rowspan vindo de uma linha anterior.
      while (grid[rIdx][col] !== undefined) col++;

      const isHeader = cell.tagName.toLowerCase() === 'th' || isHeaderRow;
      const colSpan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
      const rowSpan = Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1);

      const segmentos = extrairSegmentosDeDom(
        cell,
        {
          bold: isHeader,
          tamanhoFonte: isHeader ? DOCUMENT_THEME.typography.sizes.tableHeaderPt : DOCUMENT_THEME.typography.sizes.tableBodyPt,
          cor: isHeader ? DOCUMENT_THEME.colors.textHex : undefined,
        },
        isHeader ? { ...opcoes, variaveisVermelhas: false } : opcoes,
        false
      );
      const runs = segmentosParaRuns(normalizarSegmentos(segmentos), opcoes);

      grid[rIdx][col] = new TableCell({
        shading: isHeader ? { fill: DOCUMENT_THEME.colors.tableHeaderBgHex } : undefined,
        margins: {
          top: DOCUMENT_THEME.table.cellPadding.topTwips,
          bottom: DOCUMENT_THEME.table.cellPadding.bottomTwips,
          left: DOCUMENT_THEME.table.cellPadding.leftTwips,
          right: DOCUMENT_THEME.table.cellPadding.rightTwips,
        },
        ...(colSpan > 1 ? { columnSpan: colSpan } : {}),
        ...(rowSpan > 1 ? { rowSpan } : {}),
        children: [
          criarParagrafo(runs, opcoes, {
            alinhamento: 'esquerda',
            espacoAntes: 0,
            espacoDepois: 0,
            // Células de tabela seguem o mesmo espaçamento compacto do PDF.
            entreLinhas: DOCUMENT_THEME.typography.lineHeights.table,
          }),
        ],
      });

      // Posições cobertas pelo colspan, na mesma linha.
      for (let k = 1; k < colSpan; k++) grid[rIdx][col + k] = null;

      // Posições cobertas pelo rowspan, nas linhas seguintes.
      for (let rr = rIdx + 1; rr < rIdx + rowSpan && rr < trElements.length; rr++) {
        if (!grid[rr]) grid[rr] = [];
        for (let k = 0; k < colSpan; k++) {
          if (grid[rr][col + k] === undefined) grid[rr][col + k] = null;
        }
      }

      col += colSpan;
    });
  });

  const maxCols = Math.max(1, ...grid.map(linha => linha?.length || 0));

  // Cada linha envia só as suas células ORIGEM. Uma linha totalmente coberta por
  // rowspans acima fica com `children` vazio de propósito: o docx preenche as
  // continuações antes de gravar, mantendo a grade fechada.
  const rows: TableRow[] = grid.map((linha, rIdx) => {
    const cells = (linha || []).filter((c): c is TableCell => c != null);
    const isHeaderRow = trElements[rIdx]?.querySelector('th') !== null;
    return new TableRow({ children: cells, tableHeader: isHeaderRow, cantSplit: DOCUMENT_THEME.table.cantSplit });
  });

  if (rows.length === 0 || maxCols < 1) {
    return new Paragraph({
      children: [new TextRun({ text: '' })],
      spacing: { before: 0, after: 0 },
    });
  }

  const borderConfig = {
    color: DOCUMENT_THEME.borders.tableBorderColorHex,
    size: DOCUMENT_THEME.borders.tableBorderWidthWord,
    style: BorderStyle.SINGLE,
  };

  // Uma coluna de grid por coluna LÓGICA (já contando as mesclagens), senão o
  // w:tblGrid fica mais curto que o número de células e a tabela desalinha.
  const columnWidths = Array(maxCols).fill(Math.floor(100 / maxCols));

  return new Table({
    width: {
      size: 100,
      type: WidthType.PERCENTAGE,
    },
    columnWidths,
    borders: {
      top: borderConfig,
      bottom: borderConfig,
      left: borderConfig,
      right: borderConfig,
      insideHorizontal: borderConfig,
      insideVertical: borderConfig,
    },
    rows,
  });
}

function converterListaDom(
  listaEl: HTMLElement,
  opcoes: Required<WordExportOptions>,
  contadorListas: { valor: number },
  recuoSecao = 0
): Paragraph[] {
  const isOl = listaEl.tagName.toLowerCase() === 'ol' || listaEl.getAttribute(WORD_ATTR_NUMERADA) === 'true';
  const tipoLista = (listaEl.getAttribute(WORD_ATTR_TIPO_LISTA) || '').toLowerCase();
  const itens = Array.from(listaEl.querySelectorAll(`:scope > li, :scope > [${WORD_ATTR_TIPO}="${WORD_TIPO_ITEM}"]`));
  const resultado: Paragraph[] = [];
  // O recuo da lista respeita a seção que a contém (mesma regra do PDF): dentro de
  // uma seção aninhada, o recuo da seção substitui o recuo padrão da lista na raiz.
  // REGRA: a lista é sempre "texto + 0,5 cm" — o recuo da seção SOMA, não
  // substitui. Assim o marcador fica 0,5 cm à direita de onde começa o texto
  // do bloco que a contém, na raiz e em qualquer nível de seção.
  const recuoListaCm = recuoSecao + DOCUMENT_THEME.margins.indentation.listIndentCm;

  let refLista = '';
  let refListaBullet = '';
  // Cada lista (numerada ou não) recebe um índice próprio: as referências do
  // numbering.xml são criadas aos pares (`edmlista_*_i` / `edmlista_bullet_i`).
  contadorListas.valor += 1;
  const idx = Math.min(contadorListas.valor, 50);
  if (isOl) {
    if (tipoLista === 'upper-roman' || tipoLista === 'romano') {
      refLista = `edmlista_uroman_${idx}`;
    } else if (tipoLista === 'lower-roman' || tipoLista === 'romano_minusculo') {
      refLista = `edmlista_lroman_${idx}`;
    } else if (tipoLista === 'lower-alpha' || tipoLista === 'letra') {
      refLista = `edmlista_lalpha_${idx}`;
    } else if (tipoLista === 'upper-alpha' || tipoLista === 'letra_maiuscula') {
      refLista = `edmlista_ualpha_${idx}`;
    } else {
      refLista = `edmlista_dec_${idx}`;
    }
  } else {
    refListaBullet = `edmlista_bullet_${idx}`;
  }

  itens.forEach(item => {
    const segmentos = extrairSegmentosDeDom(item, {}, opcoes, false);
    const normalizados = normalizarSegmentos(segmentos);
    const runs = segmentosParaRuns(normalizados, opcoes);

    if (isOl) {
      resultado.push(
        criarParagrafo(runs, opcoes, {
          alinhamento: opcoes.alinhamento || 'justificado',
          numbering: { reference: refLista, level: 0 },
          // Sobrescreve o recuo do nível de numeração para acompanhar a seção.
          recuoEsquerdo: recuoListaCm,
          // Cada item usa o espaçamento do parágrafo (2 pt / 4 pt): é o mesmo
          // ritmo dos subitens do valor (`<secao>`/`<lista>`), 6 pt entre itens.
          espacoAntes: DOCUMENT_THEME.spacing.list.beforePt,
          espacoDepois: DOCUMENT_THEME.spacing.list.afterPt,
        })
      );
    } else {
      resultado.push(
        criarParagrafo(runs, opcoes, {
          alinhamento: opcoes.alinhamento || 'justificado',
          // Referência própria (em vez de `bullet: { level: 0 }`, que usa o
          // numbering interno do docx): garante o marcador em negrito.
          numbering: { reference: refListaBullet, level: 0 },
          recuoEsquerdo: recuoListaCm,
          espacoAntes: DOCUMENT_THEME.spacing.list.beforePt,
          espacoDepois: DOCUMENT_THEME.spacing.list.afterPt,
        })
      );
    }
  });

  return resultado;
}

function converterElementosBlocoDom(
  container: HTMLElement,
  opcoes: Required<WordExportOptions>,
  nivelSecao = 0,
  numbering: ReferenciaNumeracao | null = null,
  contadorListas: { valor: number } = { valor: 0 },
  recuoSecao = 0
): (Paragraph | Table)[] {
  const resultado: (Paragraph | Table)[] = [];
  const filhos = Array.from(container.children) as HTMLElement[];

  filhos.forEach(el => {
    if (!el || el.getAttribute('data-ignore-export') === 'true') return;

    const wordType = el.getAttribute(WORD_ATTR_TIPO);
    const tag = el.tagName.toLowerCase();

    // 1. Título do Documento (<titulo> ou <h1 data-word-type="titulo">)
    if (wordType === WORD_TIPO_TITULO || tag === 'h1') {
      const opcoesTitulo: Required<WordExportOptions> = {
        ...opcoes,
        corTexto: DOCUMENT_THEME.colors.textHex,
        corVariavel: DOCUMENT_THEME.colors.textHex,
        variaveisVermelhas: false,
      };
      const segmentos = extrairSegmentosDeDom(el, {
        bold: Boolean(opcoes.tituloNegrito),
        tamanhoFonte: opcoes.tituloTamanhoFonte || DOCUMENT_THEME.typography.sizes.titlePt,
        cor: DOCUMENT_THEME.colors.textHex,
        underline: opcoes.tituloSublinhado,
      }, opcoesTitulo, false);
      const runs = segmentosParaRuns(normalizarSegmentos(segmentos), opcoesTitulo);

      resultado.push(
        criarParagrafo(runs, opcoesTitulo, {
          alinhamento: el.getAttribute(WORD_ATTR_ALIGN) || 'centro',
          heading: HeadingLevel.TITLE,
          outlineLevel: 0,
          espacoAntes: DOCUMENT_THEME.spacing.title.beforePt,
          espacoDepois: DOCUMENT_THEME.spacing.title.afterPt,
        })
      );
      return;
    }

    // 2. Subtítulo (<subtitulo> ou <h2 data-word-type="subtitulo">)
    if (wordType === WORD_TIPO_SUBTITULO || tag === 'h2') {
      const rawOutline = el.getAttribute(WORD_ATTR_OUTLINE_LEVEL);
      const nivelOutline = rawOutline ? parseInt(rawOutline, 10) : 2;
      const { heading, outlineLevel } = obterNivelOutline(nivelOutline);

      const alinhamento = el.getAttribute(WORD_ATTR_ALIGN) || 'esquerda';
      const segmentos = extrairSegmentosDeDom(el, {
        bold: true,
        tamanhoFonte: DOCUMENT_THEME.typography.sizes.subtitlePt,
        cor: DOCUMENT_THEME.colors.textHex,
      }, opcoes, false);
      const runs = segmentosParaRuns(normalizarSegmentos(segmentos), opcoes);

      resultado.push(
        criarParagrafo(runs, opcoes, {
          alinhamento,
          heading,
          outlineLevel,
          espacoAntes: DOCUMENT_THEME.spacing.subtitle.beforePt,
          espacoDepois: DOCUMENT_THEME.spacing.subtitle.afterPt,
        })
      );
      return;
    }

    // 3. Container de Seção (<div data-word-type="secao">)
    if (wordType === WORD_TIPO_SECAO) {
      const currentLevel = lerNivelDeNumeracao(el, nivelSecao);
      // A numeracao efetiva considera o contexto herdado: uma secao dentro de outra com
      // numerar="false" nao e numerada pelo renderizador, entao o Word tambem nao pode
      // numera-la — senao a contagem seguinte toda se desloca.
      const numerarEfetivo = lerNumeracaoEfetiva(el);
      const reiniciarAttr = lerReinicio(el);

      if (reiniciarAttr && numbering) {
        numbering.indiceAtual = (numbering.indiceAtual || 0) + 1;
        numbering.reference = `edmsecoes_${numbering.indiceAtual}`;
      }

      const tituloH3 = el.querySelector(`:scope > [${WORD_ATTR_TIPO}="${WORD_TIPO_SECAO_TITULO}"], :scope > h3`) as HTMLElement | null;

      if (tituloH3) {
        const opcoesTitulo: Required<WordExportOptions> = {
          ...opcoes,
          corTexto: DOCUMENT_THEME.colors.textHex,
          corVariavel: DOCUMENT_THEME.colors.textHex,
          variaveisVermelhas: false,
        };

        const rawOutline = tituloH3.getAttribute(WORD_ATTR_OUTLINE_LEVEL);
        const nivelSecaoNum = rawOutline ? parseInt(rawOutline, 10) : (currentLevel + 1);
        const { heading, outlineLevel } = obterNivelOutline(nivelSecaoNum);

        // Seção com tipo="alpha|romano|romano-maiusculo": o rótulo vem escrito do DOM.
        const deveUsarNumeracaoNativa = Boolean(numbering && numerarEfetivo && !lerRotuloLiteral(el));
        const segmentos = extrairSegmentosDeDom(tituloH3, {
          bold: Boolean(opcoes.secaoNegrito),
          tamanhoFonte: ehNivelRaiz(currentLevel) ? (opcoes.secaoTamanhoFonte || DOCUMENT_THEME.typography.sizes.sectionTitlePt) : opcoes.tamanhoFonte,
          cor: DOCUMENT_THEME.colors.textHex,
          underline: opcoes.secaoSublinhado,
        }, opcoesTitulo, deveUsarNumeracaoNativa);

        const runs = segmentosParaRuns(normalizarSegmentos(segmentos), opcoesTitulo);
        const recuoTitulo = calcularRecuoHierarquicoCm(currentLevel);

        if (deveUsarNumeracaoNativa) {
          resultado.push(
            criarParagrafo(runs, opcoesTitulo, {
              alinhamento: 'esquerda',
              recuoEsquerdo: recuoTitulo,
              heading,
              outlineLevel,
              numbering: {
                reference: numbering!.reference,
                level: nivelParaIlvl(currentLevel, opcoes.nivelMaximoNumeracao),
              },
              espacoAntes: ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.spacing.sectionTitle.beforePt : DOCUMENT_THEME.spacing.sectionTitle.afterPt,
              espacoDepois: DOCUMENT_THEME.spacing.sectionTitle.afterPt,
            })
          );
        } else {
          resultado.push(
            criarParagrafo(runs, opcoesTitulo, {
              alinhamento: 'esquerda',
              recuoEsquerdo: recuoTitulo,
              heading,
              outlineLevel,
              espacoAntes: ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.spacing.sectionTitle.beforePt : DOCUMENT_THEME.spacing.sectionTitle.afterPt,
              espacoDepois: DOCUMENT_THEME.spacing.sectionTitle.afterPt,
            })
          );
        }
      }

      const proximoNivel = numerarEfetivo ? currentLevel + 1 : currentLevel;
      const recuoConteudo = calcularRecuoHierarquicoCm(proximoNivel);

      const conteudoContainer = (el.querySelector(`:scope > [${WORD_ATTR_TIPO}="${WORD_TIPO_SECAO_CONTEUDO}"]`) || el) as HTMLElement;
      const filhosAProcessar = conteudoContainer === el
        ? Array.from(el.children).filter(child => child !== tituloH3) as HTMLElement[]
        : Array.from(conteudoContainer.children) as HTMLElement[];

      const wrapperVirtual = document.createElement('div');
      // O conteúdo é clonado para um wrapper fora da árvore: sem repetir o marcador,
      // parágrafos de uma seção com rótulo literal (i., I., a.) voltariam a numerar
      // nativamente no Word.
      if (lerRotuloLiteral(el)) {
        wrapperVirtual.setAttribute(WORD_ATTR_ROTULO_LITERAL, 'true');
      }
      filhosAProcessar.forEach(c => wrapperVirtual.appendChild(c.cloneNode(true)));

      resultado.push(
        ...converterElementosBlocoDom(
          wrapperVirtual,
          opcoes,
          proximoNivel,
          numbering,
          contadorListas,
          recuoConteudo
        )
      );
      return;
    }

    // 4. Título de Seção isolado (<h3 data-word-type="secao-titulo">)
    if (wordType === WORD_TIPO_SECAO_TITULO || (tag === 'h3' && !el.closest(`[${WORD_ATTR_TIPO}="${WORD_TIPO_SECAO}"]`))) {
      const currentLevel = lerNivelDeNumeracao(el, nivelSecao);
      const numerarSecao = lerNumeracaoPropria(el);

      const opcoesTitulo: Required<WordExportOptions> = {
        ...opcoes,
        corTexto: DOCUMENT_THEME.colors.textHex,
        corVariavel: DOCUMENT_THEME.colors.textHex,
        variaveisVermelhas: false,
      };

      // Seção com tipo="alpha|romano|romano-maiusculo": o rótulo vem escrito do DOM.
      const deveUsarNumeracaoNativa = Boolean(numbering && numerarSecao && !lerRotuloLiteral(el));
      const segmentos = extrairSegmentosDeDom(el, {
        bold: Boolean(opcoes.secaoNegrito),
        tamanhoFonte: ehNivelRaiz(currentLevel) ? (opcoes.secaoTamanhoFonte || DOCUMENT_THEME.typography.sizes.sectionTitlePt) : opcoes.tamanhoFonte,
        cor: DOCUMENT_THEME.colors.textHex,
        underline: opcoes.secaoSublinhado,
      }, opcoesTitulo, deveUsarNumeracaoNativa);

      const runs = segmentosParaRuns(normalizarSegmentos(segmentos), opcoesTitulo);
      const recuoTitulo = calcularRecuoHierarquicoCm(currentLevel);

      if (deveUsarNumeracaoNativa) {
        resultado.push(
          criarParagrafo(runs, opcoesTitulo, {
            alinhamento: 'esquerda',
            recuoEsquerdo: recuoTitulo,
            numbering: {
              reference: numbering!.reference,
              level: nivelParaIlvl(currentLevel, opcoes.nivelMaximoNumeracao),
            },
            espacoAntes: ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.spacing.sectionTitle.beforePt : DOCUMENT_THEME.spacing.sectionTitle.afterPt,
            espacoDepois: DOCUMENT_THEME.spacing.sectionTitle.afterPt,
          })
        );
      } else {
        resultado.push(
          criarParagrafo(runs, opcoesTitulo, {
            alinhamento: 'esquerda',
            recuoEsquerdo: recuoTitulo,
            espacoAntes: ehNivelRaiz(currentLevel) ? DOCUMENT_THEME.spacing.sectionTitle.beforePt : DOCUMENT_THEME.spacing.sectionTitle.afterPt,
            espacoDepois: DOCUMENT_THEME.spacing.sectionTitle.afterPt,
          })
        );
      }
      return;
    }

    // 5. Parágrafo (<p> ou <div data-word-type="paragrafo">)
    if (wordType === WORD_TIPO_PARAGRAFO || tag === 'p') {
      const levelPara = lerNivelDeNumeracao(el, nivelSecao);
      const isNumerado =
        (el.getAttribute(WORD_ATTR_NUMERADO) === 'true' || Boolean(el.querySelector(`[${WORD_ATTR_NUM}]`))) &&
        !lerRotuloLiteral(el);
      const alignAttr = el.getAttribute(WORD_ATTR_ALIGN) || el.style.textAlign;
      // O renderizador publica centro/esquerda/direita/justificar; a conversão
      // final (alinhamentoWord) aceita essa grafia e a inglesa.
      const alinhamentoFinal = alignAttr || opcoes.alinhamento || 'justificado';

      const tableInside = el.querySelector(`table, [${WORD_ATTR_TIPO}="${WORD_TIPO_TABELA_CONTAINER}"]`);
      if (tableInside) {
        const childNodes = Array.from(el.childNodes);
        let bufferNodes: Node[] = [];

        const flushBufferAsParagraph = (isFirst: boolean) => {
          if (bufferNodes.length === 0) return;
          const tempDiv = document.createElement('div');
          bufferNodes.forEach(n => tempDiv.appendChild(n.cloneNode(true)));
          const deveUsarNumeracao = Boolean(numbering && isNumerado && isFirst);
          const segmentos = extrairSegmentosDeDom(tempDiv, {}, opcoes, deveUsarNumeracao);
          const normalizados = normalizarSegmentos(segmentos);
          bufferNodes = [];
          // O nível do parágrafo é a fonte da verdade. O recuo herdado da seção
          // só vale para nós sem nível próprio (tratados no ramo 9); usá-lo aqui
          // achatava os níveis 2..6 no recuo do conteúdo da seção.
          const recuoFinal = calcularRecuoHierarquicoCm(levelPara);

          const chunks: { segmentos: import('./domDocumentExtractor').SegmentoDom[]; numerar: boolean; indentCm: number }[] = [];
            let currentChunk: import('./domDocumentExtractor').SegmentoDom[] = [];
            // A quebra carrega o número da continuação (`data-word-num`, vindo do markup
            // ou das quebras de linha). Sem número — `<secao numerar="false">` ou `<br>` —
            // o trecho seguinte NÃO pode receber numeração nativa do Word.
            let numerarChunk = true;
            let indentChunk = 0;
            normalizados.forEach(seg => {
              if (seg.isParagraphBreak) {
                chunks.push({ segmentos: currentChunk, numerar: numerarChunk, indentCm: indentChunk });
                currentChunk = [];
                // Rótulo literal (a), b), c)) não vem do numbering.xml: não numera nativamente.
                numerarChunk = Boolean(seg.customNum) && !seg.rotuloLiteral;
                indentChunk = seg.indentCm || 0;
              } else {
                currentChunk.push(seg);
              }
            });
            chunks.push({ segmentos: currentChunk, numerar: numerarChunk, indentCm: indentChunk });

            chunks.forEach(chunkAtual => {
              const chunk = chunkAtual.segmentos;
              const hasText = chunk.some(s => s.texto.trim().length > 0);
              const applyNumbering = deveUsarNumeracao && chunkAtual.numerar && hasText;
              const recuoChunk = recuoFinal + (chunkAtual.indentCm || 0);

              if (applyNumbering) {
                resultado.push(
                  criarParagrafo(segmentosParaRuns(chunk, opcoes), opcoes, {
                    alinhamento: alinhamentoFinal,
                    recuoEsquerdo: recuoChunk,
                    numbering: {
                      reference: numbering!.reference,
                      level: nivelParaIlvl(levelPara, opcoes.nivelMaximoNumeracao),
                    },
                    espacoAntes: DOCUMENT_THEME.spacing.paragraph.beforePt,
                    espacoDepois: DOCUMENT_THEME.spacing.paragraph.afterPt,
                  })
                );
              } else {
                resultado.push(
                  criarParagrafo(segmentosParaRuns(chunk, opcoes), opcoes, {
                    alinhamento: alinhamentoFinal,
                    recuoEsquerdo: recuoChunk,
                    espacoAntes: DOCUMENT_THEME.spacing.paragraph.beforePt,
                    espacoDepois: DOCUMENT_THEME.spacing.paragraph.afterPt,
                  })
                );
              }
            });
        };

        let isFirstPart = true;
        for (const child of childNodes) {
          if (child.nodeType === Node.ELEMENT_NODE) {
            const childEl = child as HTMLElement;
            if (
              childEl.tagName === 'TABLE' ||
              childEl.getAttribute(WORD_ATTR_TIPO) === WORD_TIPO_TABELA_CONTAINER ||
              childEl.querySelector('table')
            ) {
              flushBufferAsParagraph(isFirstPart);
              isFirstPart = false;
              const actualTable = childEl.tagName === 'TABLE' ? childEl : childEl.querySelector('table');
              if (actualTable) {
                resultado.push(converterTabelaDom(actualTable as HTMLElement, opcoes));
              }
              continue;
            }
          }
          bufferNodes.push(child);
        }
        flushBufferAsParagraph(isFirstPart);
        return;
      }

      const deveUsarNumeracaoNativa = Boolean(numbering && isNumerado);
      const segmentos = extrairSegmentosDeDom(el, {}, opcoes, deveUsarNumeracaoNativa);
      const normalizados = normalizarSegmentos(segmentos);

      const chunks: { segmentos: import('./domDocumentExtractor').SegmentoDom[]; numerar: boolean; indentCm: number }[] = [];
      let currentChunk: import('./domDocumentExtractor').SegmentoDom[] = [];
      // Como no parágrafo com tabela: sem número na quebra (<secao numerar="false">,
      // <br>), o trecho seguinte não recebe numeração nativa do Word.
      let numerarChunk = true;
      let indentChunk = 0;
      normalizados.forEach(seg => {
        if (seg.isParagraphBreak) {
          chunks.push({ segmentos: currentChunk, numerar: numerarChunk, indentCm: indentChunk });
          currentChunk = [];
          numerarChunk = Boolean(seg.customNum) && !seg.rotuloLiteral;
          indentChunk = seg.indentCm || 0;
        } else {
          currentChunk.push(seg);
        }
      });
      chunks.push({ segmentos: currentChunk, numerar: numerarChunk, indentCm: indentChunk });

      // Mesma regra do parágrafo dentro de tabela: o recuo vem do nível efetivo
      // do parágrafo, nunca do recuo herdado da seção.
      const recuoFinal = calcularRecuoHierarquicoCm(levelPara);

      chunks.forEach(chunkAtual => {
        const chunk = chunkAtual.segmentos;
        const hasText = chunk.some(s => s.texto.trim().length > 0);
        const applyNumbering = deveUsarNumeracaoNativa && chunkAtual.numerar && hasText;
        const recuoChunk = recuoFinal + (chunkAtual.indentCm || 0);

        if (applyNumbering) {
          resultado.push(
            criarParagrafo(segmentosParaRuns(chunk, opcoes), opcoes, {
              alinhamento: alinhamentoFinal,
              recuoEsquerdo: recuoChunk,
              numbering: {
                reference: numbering!.reference,
                level: nivelParaIlvl(levelPara, opcoes.nivelMaximoNumeracao),
              },
              espacoAntes: DOCUMENT_THEME.spacing.paragraph.beforePt,
              espacoDepois: DOCUMENT_THEME.spacing.paragraph.afterPt,
            })
          );
        } else {
          resultado.push(
            criarParagrafo(segmentosParaRuns(chunk, opcoes), opcoes, {
              alinhamento: alinhamentoFinal,
              recuoEsquerdo: recuoChunk,
              espacoAntes: DOCUMENT_THEME.spacing.paragraph.beforePt,
              espacoDepois: DOCUMENT_THEME.spacing.paragraph.afterPt,
            })
          );
        }
      });
      return;
    }

    // 6. Listas (<ol>, <ul>, <div data-word-type="lista">)
    if (wordType === WORD_TIPO_LISTA || tag === 'ol' || tag === 'ul') {
      resultado.push(...converterListaDom(el, opcoes, contadorListas, recuoSecao));
      return;
    }

    // 7. Tabelas (<table>, <div data-word-type="tabela-container">)
    if (tag === 'table') {
      resultado.push(converterTabelaDom(el, opcoes));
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
        resultado.push(converterTabelaDom(tableEl, opcoes));
        return;
      }
    }

    // 8. Linha horizontal (<hr>)
    if (tag === 'hr') {
      resultado.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          border: {
            bottom: {
              color: DOCUMENT_THEME.borders.hrBorderColorHex,
              space: 1,
              style: BorderStyle.SINGLE,
              size: DOCUMENT_THEME.borders.tableBorderWidthWord,
            },
          },
          spacing: {
            before: DOCUMENT_THEME.spacing.hr.beforePt * 20,
            after: DOCUMENT_THEME.spacing.hr.afterPt * 20,
          },
          children: [new TextRun({ text: '' })],
        })
      );
      return;
    }

    // 9. Demais containers / Blocos aninhados / if-bloco
    if (el.children.length > 0) {
      resultado.push(
        ...converterElementosBlocoDom(
          el,
          opcoes,
          nivelSecao,
          numbering,
          contadorListas,
          recuoSecao
        )
      );
    } else {
      const segmentos = extrairSegmentosDeDom(el, {}, opcoes, false);
      const normalizados = normalizarSegmentos(segmentos);
      if (normalizados.length > 0) {
        resultado.push(
          criarParagrafo(segmentosParaRuns(normalizados, opcoes), opcoes, {
            recuoEsquerdo: recuoSecao,
            alinhamento: opcoes.alinhamento || 'justificado',
          })
        );
      }
    }
  });

  return resultado;
}

function criarOpcoesNumeracao(opcoes: Required<WordExportOptions>, referencia = 'edmsecoes') {
  return {
    reference: referencia,
    levels: Array.from({ length: 9 }, (_, level) => {
      // `level` aqui é o ilvl do Word (base 0); a regra de recuo trabalha com o
      // nível semântico (base 1), como o `data-word-level` publicado no DOM.
      // Sem o +1, o numbering.xml ficava meio centímetro atrás do parágrafo.
      const recuo = calcularRecuoHierarquicoCm(level + 1);
      return {
        level,
        format: LevelFormat.DECIMAL,
        text: Array.from({ length: level + 1 }, (_, idx) => `%${idx + 1}.`).join(''),
        alignment: AlignmentType.LEFT,
        start: 1,
        style: {
          run: {
            font: opcoes.fonte,
            size: ptParaHalfPoint(level === 0 ? opcoes.secaoTamanhoFonte : opcoes.tamanhoFonte),
            color: paraHexCor(opcoes.corTexto, DOCUMENT_THEME.colors.textHex),
            // O número da numeração nativa (1., 1.1., 1.1.1., ...) é sempre negrito;
            // isso não altera o texto do parágrafo, só o rótulo gerado pelo Word.
            bold: true,
          },
          paragraph: {
            indent: {
              left: cmParaTwip(recuo),
              hanging: 0,
            },
          },
        },
      };
    }),
  };
}

function criarOpcoesLista(
  referencia: string,
  opcoes: Required<WordExportOptions>,
  formato: (typeof LevelFormat)[keyof typeof LevelFormat] = LevelFormat.DECIMAL,
  textoTemplate: string = '%1.'
) {
  return {
    reference: referencia,
    levels: [
      {
        level: 0,
        format: formato,
        text: textoTemplate,
        alignment: AlignmentType.LEFT,
        start: 1,
        style: {
          // O `run` do nível é o run do MARCADOR (i., II., a., 1.). Em negrito,
          // igual à tela (`[data-word-type='lista'] > li::marker`) e ao PDF.
          run: { bold: true },
          paragraph: {
            indent: {
              left: cmParaTwip(opcoes.recuoLista),
              hanging: 0,
            },
          },
        },
      },
    ],
  };
}

/**
 * Exporta o documento Word (.docx) diretamente a partir do elemento HTML renderizado no DOM.
 */
export async function exportarParaWord(
  documentElement: HTMLElement,
  nomeArquivo = 'documento.docx',
  opcoesUsuario: WordExportOptions = {}
): Promise<Blob> {
  if (!documentElement || !(documentElement instanceof HTMLElement)) {
    throw new Error('Elemento HTML do documento visualizado não foi encontrado.');
  }

  const cfg: Required<WordExportOptions> = {
    ...WORD_PADROES,
    ...opcoesUsuario,
  };

  const contadorListas = { valor: 0 };
  const numberingConfig: any[] = [];

  if (cfg.ativarNumeracaoDocumento) {
    numberingConfig.push(criarOpcoesNumeracao(cfg, 'edmsecoes'));
    // Cada seção com reiniciar="true" consome uma referência própria (edmsecoes_N).
    // O docx 9.21+ valida que toda referência usada existe no numbering.config,
    // então geramos referências suficientes para todos os reinícios do DOM.
    const totalReiniciosSecao = contarReiniciosDeSecao(documentElement);
    const totalReferenciasSecao = Math.max(20, totalReiniciosSecao);
    for (let s = 1; s <= totalReferenciasSecao; s++) {
      numberingConfig.push(criarOpcoesNumeracao(cfg, `edmsecoes_${s}`));
    }
  }

  for (let i = 1; i <= 50; i++) {
    numberingConfig.push(criarOpcoesLista(`edmlista_dec_${i}`, cfg, LevelFormat.DECIMAL, '%1.'));
    numberingConfig.push(criarOpcoesLista(`edmlista_uroman_${i}`, cfg, LevelFormat.UPPER_ROMAN, '%1.'));
    numberingConfig.push(criarOpcoesLista(`edmlista_lroman_${i}`, cfg, LevelFormat.LOWER_ROMAN, '%1.'));
    numberingConfig.push(criarOpcoesLista(`edmlista_lalpha_${i}`, cfg, LevelFormat.LOWER_LETTER, '%1.'));
    numberingConfig.push(criarOpcoesLista(`edmlista_ualpha_${i}`, cfg, LevelFormat.UPPER_LETTER, '%1.'));
    numberingConfig.push(criarOpcoesLista(`edmlista${i}`, cfg, LevelFormat.DECIMAL, '%1.'));
    // Bullet com config própria: o `bullet: { level: 0 }` do docx usa o numbering
    // interno dele (sem negrito e com outro recuo). Aqui o marcador segue o mesmo
    // desenho dos numerados — inclusive `run: { bold: true }`.
    numberingConfig.push(criarOpcoesLista(`edmlista_bullet_${i}`, cfg, LevelFormat.BULLET, '●'));
  }

  const numberingState = cfg.ativarNumeracaoDocumento
    ? { reference: 'edmsecoes', indiceAtual: 0 }
    : null;

  const elements = converterElementosBlocoDom(
    documentElement,
    cfg,
    0,
    numberingState,
    contadorListas,
    0
  );

  const doc = new Document({
    creator: 'Gerador de Documentos EDM',
    title: String(nomeArquivo).replace(/\.docx$/i, ''),
    description: 'Documento gerado com fidelidade visual a partir do motor EDM.',
    numbering: {
      config: numberingConfig,
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: cmParaTwip(21),
              height: cmParaTwip(29.7),
            },
            margin: {
              top: cmParaTwip(cfg.margemSuperiorCm),
              right: cmParaTwip(cfg.margemDireitaCm),
              bottom: cmParaTwip(cfg.margemInferiorCm),
              left: cmParaTwip(cfg.margemEsquerdaCm),
              header: cmParaTwip(cfg.cabecalhoDistancia),
              footer: cmParaTwip(cfg.rodapeDistancia),
            },
          },
        },
        children: elements as any,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);

  const { saveAs } = await import('file-saver');
  saveAs(blob, String(nomeArquivo || 'documento.docx').replace(/\.docx$/i, '') + '.docx');
  return blob;


}
