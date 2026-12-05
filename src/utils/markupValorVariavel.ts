/**
 * Markup permitido dentro do VALOR de uma variável de texto.
 *
 * Até aqui o único "formato" aceito no preenchimento era a quebra de linha: cada linha
 * virava um subitem numerado do parágrafo (mecanismo `soft-paragraph-break` + `data-word-num`).
 * Este módulo estende isso para aceitar um subconjunto de tags no valor digitado:
 *
 *   - `<secao>`            → bloco numerado (mesma numeração hierárquica das quebras de linha)
 *   - `<secao numerar="false">` → bloco sem número
 *   - `<p>`                → delimita um bloco dentro da seção
 *   - `<b>` / `<strong>`   → negrito
 *   - `<i>` / `<em>`       → itálico
 *   - `<u>`                → sublinhado
 *   - `<br>`               → quebra de linha sem numeração
 *
 * O parser é tolerante de propósito: só as tags acima são reconhecidas. Qualquer outra
 * coisa (inclusive `<` solto, "5 < 10", `&amp;`) continua sendo texto literal, para não
 * transformar em markup um valor que nunca quis ser markup.
 */

export interface RunMarkup {
  texto: string;
  negrito?: boolean;
  italico?: boolean;
  sublinhado?: boolean;
}

export interface BlocoMarkup {
  /** Recebe o próximo número da hierarquia? `false` para `<secao numerar="false">` e `<br>`. */
  numerado: boolean;
  runs: RunMarkup[];
}

const TAGS_INLINE = new Set(['b', 'strong', 'i', 'em', 'u']);
const TAGS_BLOCO = new Set(['secao', 'p', 'br']);
/** Tags reconhecidas: só nelas o valor é tratado como markup. */
const RE_TEM_MARKUP = /<\s*\/?\s*(?:secao|p|b|strong|i|em|u|br)\b[^>]*>/i;
const RE_TAG = /<\s*(\/?)\s*([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)\s*(\/?)\s*>/g;

const ENTIDADES: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
};

function decodificarEntidades(texto: string): string {
  return texto.replace(/&(?:lt|gt|amp|quot|apos|#39);/g, m => ENTIDADES[m] ?? m);
}

/** Lê `numerar="false"` (com aspas simples ou duplas) dos atributos de uma tag. */
function numerarDesativado(atributos: string): boolean {
  const m = /numerar\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+))/i.exec(atributos);
  if (!m) return false;
  const valor = (m[1] ?? m[2] ?? m[3] ?? '').trim().toLowerCase();
  return valor === 'false' || valor === '0' || valor === 'nao' || valor === 'não';
}

/**
 * Converte o valor digitado em blocos de runs formatados.
 *
 * Devolve `null` quando o valor não tem nenhuma tag reconhecida — nesse caso o chamador
 * segue pelo caminho antigo (texto puro, quebras de linha numeradas).
 */
export function parsearValorMarkup(valor: unknown): BlocoMarkup[] | null {
  if (typeof valor !== 'string' || valor.trim() === '') return null;
  if (!RE_TEM_MARKUP.test(valor)) return null;

  const blocos: BlocoMarkup[] = [];
  const estilo = { negrito: false, italico: false, sublinhado: false };
  let atual: BlocoMarkup | null = null;
  let numeradoAtual = true;

  const estiloAtual = (): Pick<RunMarkup, 'negrito' | 'italico' | 'sublinhado'> => ({
    ...(estilo.negrito ? { negrito: true } : {}),
    ...(estilo.italico ? { italico: true } : {}),
    ...(estilo.sublinhado ? { sublinhado: true } : {}),
  });

  const iniciarBloco = (numerado: boolean): BlocoMarkup => {
    if (!atual) atual = { numerado, runs: [] };
    return atual;
  };

  /** Fecha o bloco corrente. Blocos só com espaço em branco são descartados. */
  const fecharBloco = () => {
    if (!atual) return;
    const temTexto = atual.runs.some(r => r.texto.trim() !== '');
    if (temTexto) {
      // Apara só as bordas: o espaçamento interno entre runs é significativo.
      const primeiro = atual.runs.find(r => r.texto.trim() !== '');
      const ultimo = [...atual.runs].reverse().find(r => r.texto.trim() !== '');
      if (primeiro) primeiro.texto = primeiro.texto.replace(/^\s+/, '');
      if (ultimo) ultimo.texto = ultimo.texto.replace(/\s+$/, '');
      blocos.push(atual);
    }
    atual = null;
  };

  const adicionarTexto = (texto: string) => {
    if (!texto) return;
    const bloco = iniciarBloco(numeradoAtual);
    bloco.runs.push({ texto: decodificarEntidades(texto), ...estiloAtual() });
  };

  /** Quebra de linha literal (`\n`) ou `<br>`: fecha o bloco e abre o próximo. */
  const quebrar = (numerado: boolean) => {
    fecharBloco();
    numeradoAtual = numerado;
  };

  let ultimoIndex = 0;
  let m: RegExpExecArray | null;
  RE_TAG.lastIndex = 0;

  while ((m = RE_TAG.exec(valor)) !== null) {
    const [tagInteira, fechamento, nomeBruto, atributos] = m;
    const nome = nomeBruto.toLowerCase();
    const reconhecida = TAGS_INLINE.has(nome) || TAGS_BLOCO.has(nome);

    if (!reconhecida) {
      // Não é markup: entra como texto literal (inclusive os `<...>`).
      adicionarTexto(valor.slice(ultimoIndex, m.index) + tagInteira);
      ultimoIndex = m.index + tagInteira.length;
      continue;
    }

    adicionarTexto(valor.slice(ultimoIndex, m.index));
    ultimoIndex = m.index + tagInteira.length;

    if (TAGS_INLINE.has(nome)) {
      const ligado = fechamento !== '/';
      if (nome === 'b' || nome === 'strong') estilo.negrito = ligado;
      else if (nome === 'i' || nome === 'em') estilo.italico = ligado;
      else estilo.sublinhado = ligado;
      continue;
    }

    if (nome === 'br') {
      quebrar(false);
      continue;
    }

    if (nome === 'p') {
      // `<p>` apenas delimita blocos; quem numera é a <secao> que o contém.
      fecharBloco();
      continue;
    }

    // secao
    if (fechamento === '/') {
      fecharBloco();
      numeradoAtual = true;
    } else {
      fecharBloco();
      numeradoAtual = !numerarDesativado(atributos);
    }
  }

  adicionarTexto(valor.slice(ultimoIndex));
  fecharBloco();
  numeradoAtual = true;

  if (blocos.length === 0) return null;
  return blocos;
}

/**
 * Quantas quebras de linha recebem número.
 *
 * É a contagem que o renderizador precisa para reservar os números das continuações
 * (`extraNumbers`) — o primeiro bloco fica na linha do próprio parágrafo.
 * Aceita tanto valores com markup quanto texto puro com `\n`.
 */
export function contarQuebrasNumeradas(valor: unknown): number {
  if (typeof valor !== 'string' || valor.trim() === '') return 0;

  const blocos = parsearValorMarkup(valor);
  if (blocos) {
    return blocos.slice(1).filter(b => b.numerado).length;
  }

  const linhas = valor.split(/\r?\n/);
  let total = 0;
  for (let i = 1; i < linhas.length; i++) {
    if (linhas[i].trim().length > 0) total++;
  }
  return total;
}

/** O valor contém as tags reconhecidas? Usado para decidir entre markup e texto puro. */
export function valorTemMarkup(valor: unknown): boolean {
  return typeof valor === 'string' && RE_TEM_MARKUP.test(valor);
}
