import type { ValorCampo } from '../types';
/**
 * Utilitário compartilhado para extração e processamento semântico de documentos DOM.
 * Utilizado pelos exportadores de Word (DOCX) e PDF para garantir 100% de paridade.
 */

export interface SegmentoDom {
  texto: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  mark?: boolean;
  cor?: string;
  tamanhoFonte?: number;
  fonte?: string;
  isParagraphBreak?: boolean;
  customNum?: string;
  /**
   * O rótulo da quebra é literal (ex.: "a)" de `<secao tipo="alpha">`), não vem da
   * numeração nativa do Word. Nesse caso o texto do rótulo entra no run mesmo quando
   * a numeração nativa está ativa, e o parágrafo sai sem `numPr`.
   */
  rotuloLiteral?: boolean;
  /** Recuo do bloco (cm), usado pelos subníveis de <secao> dentro do valor. */
  indentCm?: number;
  superScript?: boolean;
  subScript?: boolean;
  /** Segmento vindo de uma variável interpolada; a fronteira com o texto seguinte não ganha espaço. */
  origem?: 'variavel';
}

export interface OpcoesBaseDocumento {
  fonte?: string;
  tamanhoFonte?: number;
  corTexto?: string;
  corVariavel?: string;
  variaveisVermelhas?: boolean;
  alinhamento?: string;
}

export function limparTexto(valor: ValorCampo): string {
  return String(valor ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function precisaEspaco(anterior?: string, atual?: string): boolean {
  const a = String(anterior || '');
  const b = String(atual || '');
  if (!a || !b || /\s$/.test(a) || /^\s/.test(b)) return false;
  if (/^[,.;!?%)\]}]/.test(b) || /[(\[{]$/.test(a)) return false;
  return /[\p{L}\p{N}:.]$/u.test(a) && /^[\p{L}\p{N}]/u.test(b);
}

export function cmParaTwip(cm: number): number {
  const n = Number(cm);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 567) : 0;
}

export function cmParaPt(cm: number): number {
  const n = Number(cm);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 28.3464567 * 100) / 100 : 0;
}

export function ptParaHalfPoint(pt: number): number {
  const n = Number(pt);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 2) : 20;
}

export function paraHexCor(valor?: string, padrao = '000000'): string {
  if (!valor) return padrao;
  const str = String(valor).trim();
  if (!str) return padrao;

  // Se já for hex de 6 dígitos (#0284c7 ou 0284c7)
  const hex6Match = str.match(/^#?([0-9a-fA-F]{6})$/);
  if (hex6Match) {
    return hex6Match[1].toUpperCase();
  }

  // Se for hex de 3 dígitos (#08c -> 0088CC)
  const hex3Match = str.match(/^#?([0-9a-fA-F]{3})$/);
  if (hex3Match) {
    const r = hex3Match[1][0];
    const g = hex3Match[1][1];
    const b = hex3Match[1][2];
    return `${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }

  // Se for rgb ou rgba: rgb(2, 132, 199) ou rgba(2, 132, 199, 1)
  const rgbMatch = str.match(/rgba?\s*\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgbMatch) {
    const r = Math.min(255, Math.max(0, parseInt(rgbMatch[1], 10))).toString(16).padStart(2, '0');
    const g = Math.min(255, Math.max(0, parseInt(rgbMatch[2], 10))).toString(16).padStart(2, '0');
    const b = Math.min(255, Math.max(0, parseInt(rgbMatch[3], 10))).toString(16).padStart(2, '0');
    return `${r}${g}${b}`.toUpperCase();
  }

  // Nomes de cores CSS mais comuns
  const CORES_NOME: Record<string, string> = {
    black: '000000',
    white: 'FFFFFF',
    red: 'FF0000',
    blue: '0000FF',
    green: '008000',
    gray: '808080',
    grey: '808080',
    yellow: 'FFFF00',
    orange: 'FFA500',
    purple: '800080',
    cyan: '00FFFF',
    magenta: 'FF00FF',
  };
  const nomeLower = str.toLowerCase();
  if (CORES_NOME[nomeLower]) {
    return CORES_NOME[nomeLower];
  }

  return padrao;
}

export function paraHexCorComHash(valor?: string, padrao = '#000000'): string {
  if (!valor) return padrao;
  const hex = paraHexCor(valor, padrao.replace('#', ''));
  return `#${hex}`;
}

/**
 * REGRA DE IDENTAÇÃO HIERÁRQUICA DO DOCUMENTO:
 * - O deslocamento / recuo à esquerda deve ocorrer no Word (.docx), no PDF e na visualização em tela.
 * - O primeiro nível a ter deslocamento é o nível >= 3 (ex: 5.16.1, três segmentos).
 * - Nível 0 (Seção principal, ex: 1. / 5.): recuo = 0 cm.
 * - Nível 1 (Seção, ex: 1. / 5.): recuo = 0 cm.
 * - Nível 2 (Item de primeiro grau, ex: 1.1 / 5.16): recuo = 0 cm.
 * - Nível >= 3 (Subitens subordinados, ex: 1.1.1 / 5.16.1): recuo = (nivel - 2) * 0.5 cm.
 *   Fórmula: nivel <= 2 ? 0 : (nivel - 2) * 0.5
 *
 * O nível 2 fica alinhado ao nível 1 de propósito: o documento de referência
 * mantém "1." e "1.1." na mesma margem, e só os subitens (1.1.1 em diante)
 * recebem o degrau progressivo.
 */
export function calcularRecuoHierarquicoCm(nivel: number): number {
  return nivel <= 2 ? 0 : Math.round((nivel - 2) * 0.5 * 100) / 100;
}

/**
 * Extrai recursivamente segmentos de texto formatado a partir de nós inline do DOM.
 */
export function extrairSegmentosDeDom(
  node: Node,
  estiloAtual: Partial<SegmentoDom>,
  opcoes: OpcoesBaseDocumento,
  ignorarSpanNumeracao: boolean = false
): SegmentoDom[] {
  const segmentos: SegmentoDom[] = [];

  if (node.nodeType === Node.TEXT_NODE) {
    const texto = node.textContent || '';
    if (texto) {
      segmentos.push({
        texto,
        ...estiloAtual,
        cor: estiloAtual.cor || opcoes.corTexto,
      });
    }
    return segmentos;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return segmentos;
  }

  const el = node as HTMLElement;

  if (
    el.getAttribute('data-ignore-export') === 'true' ||
    el.getAttribute('data-word-ignore') === 'true' ||
    el.tagName === 'BUTTON'
  ) {
    return segmentos;
  }

  // Não extrair tabelas inteiras como texto corrido de parágrafo
  if (
    el.getAttribute('data-word-type') === 'tabela-container' ||
    el.tagName === 'TABLE'
  ) {
    return [];
  }

  if (el.getAttribute('data-word-type') === 'soft-paragraph-break') {
    const customNum = el.getAttribute('data-word-num') || undefined;
    const rotuloLiteral = el.getAttribute('data-word-num-literal') === 'true';
    const indentAttr = el.getAttribute('data-word-indent-cm');
    const indentCm = indentAttr ? Number(indentAttr) || 0 : 0;
    const segs: SegmentoDom[] = [
      {
        texto: '\n',
        isParagraphBreak: true,
        customNum,
        // Só entra quando é literal: mantém o formato dos segmentos das quebras comuns.
        ...(rotuloLiteral ? { rotuloLiteral: true } : {}),
        ...(indentCm > 0 ? { indentCm } : {}),
        ...estiloAtual,
      },
    ];
    // Com numeração nativa do Word o rótulo vem do numbering.xml; o literal (a), b), c))
    // não existe lá e precisa continuar como texto.
    if (customNum && (!ignorarSpanNumeracao || rotuloLiteral)) {
      segs.push({ texto: `${customNum} `, bold: true, ...estiloAtual });
    }
    return segs;
  }

  const isWordNum =
    el.getAttribute('data-word-num') === 'true' ||
    el.getAttribute('data-num-prefix') === 'true';
  if (isWordNum && ignorarSpanNumeracao) {
    return [];
  }

  // Suporte a inputs / forms / selects
  if (el.tagName === 'INPUT') {
    const inputEl = el as HTMLInputElement;
    if (inputEl.type === 'checkbox' || inputEl.type === 'radio') {
      if (inputEl.checked) {
        segmentos.push({ texto: 'Sim', ...estiloAtual });
      }
    } else {
      segmentos.push({ texto: inputEl.value || '', ...estiloAtual });
    }
    return segmentos;
  }

  if (el.tagName === 'SELECT') {
    const selEl = el as HTMLSelectElement;
    const optTexto = selEl.options[selEl.selectedIndex]?.text || selEl.value || '';
    segmentos.push({ texto: optTexto, ...estiloAtual });
    return segmentos;
  }

  if (el.tagName === 'TEXTAREA') {
    const txtEl = el as HTMLTextAreaElement;
    const value = txtEl.value || '';
    if (value.includes('\n')) {
      const parts = value.split('\n');
      parts.forEach((part, index) => {
        segmentos.push({ texto: part, ...estiloAtual });
        if (index < parts.length - 1) {
          segmentos.push({ texto: '\n', ...estiloAtual });
        }
      });
    } else {
      segmentos.push({ texto: value, ...estiloAtual });
    }
    return segmentos;
  }

  if (el.tagName === 'BR') {
    return [{ texto: '\n', ...estiloAtual }];
  }

  const novoEstilo: Partial<SegmentoDom> = { ...estiloAtual };

  if (isWordNum) {
    // O número (1., 1.1., 1.1.1., ...) é sempre negrito no texto extraído; no Word com
    // numeração nativa ele vem de numbering.xml, mas no PDF e nos demais destinos ele é
    // um run próprio e precisa carregar o negrito explicitamente.
    novoEstilo.bold = true;
  } else {
    if (
      el.tagName === 'B' ||
      el.tagName === 'STRONG' ||
      el.classList.contains('font-bold') ||
      el.classList.contains('font-semibold')
    ) {
      novoEstilo.bold = true;
    }
  }

  if (
    el.tagName === 'I' ||
    el.tagName === 'EM' ||
    el.classList.contains('italic')
  ) {
    novoEstilo.italic = true;
  }

  if (
    el.tagName === 'U' ||
    el.classList.contains('underline')
  ) {
    novoEstilo.underline = true;
  }

  if (
    el.tagName === 'S' ||
    el.tagName === 'DEL' ||
    el.classList.contains('line-through')
  ) {
    novoEstilo.strike = true;
  }

  if (el.tagName === 'SUP') {
    novoEstilo.superScript = true;
  }

  if (el.tagName === 'SUB') {
    novoEstilo.subScript = true;
  }

  if (
    el.tagName === 'MARK' ||
    el.classList.contains('bg-amber-200')
  ) {
    novoEstilo.mark = true;
  }

  const attrCor =
    el.getAttribute('data-cor') ||
    el.getAttribute('color') ||
    el.style.color;
  if (attrCor) {
    novoEstilo.cor = attrCor;
  }

  const isTableStructure =
    el.getAttribute('data-word-type') === 'tabela-container' ||
    el.tagName === 'TABLE' ||
    el.tagName === 'THEAD' ||
    el.tagName === 'TH';
  const isVariavel = !isTableStructure && (el.hasAttribute('data-vars') || el.classList.contains('variavel-doc'));
  if (isVariavel && opcoes.variaveisVermelhas) {
    novoEstilo.cor = opcoes.corVariavel || '#dc2626';
  }
  // O conteúdo de uma variável interpolada é um segmento próprio; o XML é a fonte
  // da verdade do espaçamento ({{hora}}h deve sair "08:00h", não "08:00 h").
  // Wrappers condicionais também têm data-vars, mas não são a variável em si.
  if (isVariavel && el.getAttribute('data-word-conditional') !== 'true') {
    novoEstilo.origem = 'variavel';
  }

  Array.from(el.childNodes).forEach(filho => {
    segmentos.push(...extrairSegmentosDeDom(filho, novoEstilo, opcoes, ignorarSpanNumeracao));
  });

  return segmentos;
}

/**
 * Normaliza e insere espaçamento apropriado entre palavras consecutivas.
 */
export function normalizarSegmentos(segmentos: SegmentoDom[]): SegmentoDom[] {
  const resultado: SegmentoDom[] = [];
  let ultimoTexto = '';

  (segmentos || []).forEach(segmento => {
    if (!segmento || segmento.texto == null) return;
    if (segmento.texto === '\n' || segmento.texto === '\r\n') {
      resultado.push(segmento);
      ultimoTexto = '';
      return;
    }
    
    let texto = limparTexto(segmento.texto);
    if (!texto || texto === 'undefined' || texto === 'null') return;

    // Fronteira variável -> texto literal: o XML manda no espaçamento.
    const anterior = resultado[resultado.length - 1];
    if (anterior?.origem !== 'variavel' && precisaEspaco(ultimoTexto, texto)) {
      texto = ' ' + texto;
    }

    resultado.push({ ...segmento, texto });
    ultimoTexto = texto;
  });

  return resultado;
}

/**
 * Calcula dinamicamente as larguras das colunas de tabelas no pdfMake.
 * Analisa a proporção e volume de texto de cada coluna para replicar fielmente
 * o comportamento de layout de tabela do HTML/Word (colunas curtas compactas com 'auto',
 * colunas equilibradas com proporções ideais e colunas de texto longo com '*').
 */
export function calcularLargurasColunasTabela(
  textosPorLinhaEColuna: string[][],
  maxCols: number
): (string | number)[] {
  if (maxCols <= 1) return ['*'];

  // Determinar o comprimento máximo e médio de caracteres em cada coluna
  maxCols = Math.max(1, Math.floor(Number(maxCols) || 1));
  const maxLenPerCol: number[] = Array(maxCols).fill(0);
  const totalLenPerCol: number[] = Array(maxCols).fill(0);
  const rowCountsPerCol: number[] = Array(maxCols).fill(0);

  textosPorLinhaEColuna.forEach(linha => {
    linha.forEach((texto, cIdx) => {
      if (cIdx < maxCols) {
        const raw = (texto || '').trim();
        const len = raw.length;
        if (len > maxLenPerCol[cIdx]) {
          maxLenPerCol[cIdx] = len;
        }
        totalLenPerCol[cIdx] += len;
        rowCountsPerCol[cIdx] += 1;
      }
    });
  });

  const avgLenPerCol = maxLenPerCol.map((max, idx) => {
    const count = rowCountsPerCol[idx] || 1;
    return Math.max(Math.round(totalLenPerCol[idx] / count), Math.min(max, 5));
  });

  const globalMax = Math.max(...maxLenPerCol, 1);
  const widths: (string | number)[] = [];

  // Se todas as colunas tiverem volume de texto parecido, divide igualmente
  const isUniform = maxLenPerCol.every(len => len > 15 && len >= globalMax * 0.7);
  if (isUniform) {
    return Array(maxCols).fill('*');
  }

  for (let c = 0; c < maxCols; c++) {
    const maxLen = maxLenPerCol[c];
    const avgLen = avgLenPerCol[c];

    // Colunas curtas (códigos, datas, status, números, IDs, índices, tags curtas)
    // No HTML e Word ficam ajustadas compactamente ao texto (auto)
    if (maxLen <= 22 || (maxLen <= 40 && avgLen <= 25 && maxLen < globalMax * 0.45)) {
      widths.push('auto');
    } else {
      widths.push('*');
    }
  }

  // Garantir que pelo menos uma coluna com mais conteúdo expanda com '*'
  if (!widths.includes('*')) {
    let maxIdx = 0;
    let maxVal = -1;
    maxLenPerCol.forEach((v, idx) => {
      if (v > maxVal) {
        maxVal = v;
        maxIdx = idx;
      }
    });
    widths[maxIdx] = '*';
  }

  return widths;
}
