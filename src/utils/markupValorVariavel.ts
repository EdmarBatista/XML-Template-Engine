/**
 * Markup permitido dentro do VALOR de uma variável de texto.
 *
 * Até aqui o único "formato" aceito no preenchimento era a quebra de linha: cada linha
 * virava um subitem numerado do parágrafo (mecanismo `soft-paragraph-break` + `data-word-num`).
 * Este módulo estende isso para aceitar um subconjunto de tags no valor digitado:
 *
 *   Blocos
 *   - `<secao>`                     → bloco numerado (numeração hierárquica do documento)
 *   - `<secao numerar="false">`     → bloco sem número (não consome a contagem)
 *   - `<secao tipo="alpha">`        → bloco com rótulo local a), b), c)… (não consome a contagem)
 *   - `<p>`                         → delimita um bloco dentro da seção
 *   - `<br>`                        → quebra de linha sem numeração
 *
 *   Runs (formatação)
 *   - `<b>` / `<strong>`            → negrito
 *   - `<i>` / `<em>`                → itálico
 *   - `<u>`                         → sublinhado
 *   - `<s>` / `<del>` / `<strike>`  → riscado
 *   - `<mark>`                      → marca-texto
 *   - `<cor cor="#RRGGBB">`         → cor do texto
 *   - `<sup>` / `<sub>`             → sobrescrito / subscrito
 *
 *   Interpolação
 *   - `{{outra_variavel}}` (e `{{outra | filtro}}`) dentro do valor é resolvida antes
 *     da renderização, com limite de profundidade para não entrar em laço.
 *
 * O parser é tolerante de propósito: só as tags acima são reconhecidas. Qualquer outra
 * coisa (inclusive `<` solto, "5 < 10", `&amp;`) continua sendo texto literal, para não
 * transformar em markup um valor que nunca quis ser markup.
 */

import { obterValorPorCaminho } from './caminhos';
import { aplicarFiltroDocumento } from './mascaras';
import type { DadosDocumento, ValorCampo } from '../types';
import { motivoDoErro } from './erros';

export interface RunMarkup {
  texto: string;
  negrito?: boolean;
  italico?: boolean;
  sublinhado?: boolean;
  riscado?: boolean;
  marcado?: boolean;
  /** Cor no formato aceito pelo extrator (#RRGGBB, rgb(...) ou nome CSS). */
  cor?: string;
  sobrescrito?: boolean;
  subscrito?: boolean;
}

export type TipoRotulo = 'numero' | 'alpha';

export interface BlocoMarkup {
  /** Recebe rótulo? `false` para `<secao numerar="false">` e `<br>`. */
  numerado: boolean;
  /**
   * `numero` usa a hierarquia do documento (7.10.1., 7.10.2. …);
   * `alpha` usa rótulo local a), b), c)… dentro do próprio valor.
   */
  tipo: TipoRotulo;
  /**
   * Profundidade do bloco dentro do valor: 1 = filho direto do texto; cada
   * `<secao>` aninhada acrescenta um nível. Níveis > 1 recebem subnúmero
   * (7.10.3.1.) e recuo de 0,5 cm por nível.
   */
  nivel: number;
  runs: RunMarkup[];
}

const TAGS_INLINE = new Set([
  'b', 'strong', 'i', 'em', 'u', 's', 'del', 'strike', 'mark', 'sup', 'sub', 'cor',
]);
const TAGS_BLOCO = new Set(['secao', 'p', 'br']);
/** Tags reconhecidas: só nelas o valor é tratado como markup. */
const RE_TEM_MARKUP =
  /<\s*\/?\s*(?:secao|p|b|strong|i|em|u|s|del|strike|mark|sup|sub|cor|br)\b[^>]*>/i;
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

/** Valor de um atributo (aspas simples, duplas ou sem aspas). */
function lerAtributo(atributos: string, nome: string): string | null {
  const re = new RegExp(`${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s/>]+))`, 'i');
  const m = re.exec(atributos);
  if (!m) return null;
  return (m[1] ?? m[2] ?? m[3] ?? '').trim();
}

/**
 * Lê `numerar="false"`.
 *
 * Tolera variações digitadas à mão ("falso", "false", erro de digitação como "falsae"):
 * o atributo é texto livre no valor do campo, não passa por validação de XML.
 */
function numerarDesativado(atributos: string): boolean {
  const valor = (lerAtributo(atributos, 'numerar') ?? '').trim().toLowerCase();
  if (!valor) return false;
  if (valor === '0' || valor === 'nao' || valor === 'não' || valor === 'no') return true;
  return valor.startsWith('fals');
}

/** Lê `tipo="alpha"` (aceita também "letras" e "alfabetico"). */
function tipoDoBloco(atributos: string): TipoRotulo {
  const valor = (lerAtributo(atributos, 'tipo') ?? '').toLowerCase();
  if (['alpha', 'alfa', 'letras', 'letra', 'alfabetico', 'alfabético', 'abc'].includes(valor)) {
    return 'alpha';
  }
  return 'numero';
}

/** Índice 0 → "a", 25 → "z", 26 → "aa" (planilha). */
export function rotuloAlfabetico(indice: number): string {
  let n = Math.max(0, Math.floor(indice));
  let resultado = '';
  do {
    resultado = String.fromCharCode(97 + (n % 26)) + resultado;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `${resultado})`;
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
  const estilo = {
    negrito: false,
    italico: false,
    sublinhado: false,
    riscado: false,
    marcado: false,
    sobrescrito: false,
    subscrito: false,
  };
  const cores: (string | undefined)[] = [];
  let atual: BlocoMarkup | null = null;
  let numeradoAtual = true;
  let tipoAtual: TipoRotulo = 'numero';
  /**
   * Pilha das <secao> abertas. `numerar="false"` desliga a numeração do próprio
   * bloco e de tudo que estiver aninhado nele; o tamanho da pilha é o nível.
   */
  const pilhaSecoes: boolean[] = [];

  const estiloAtual = (): RunMarkup => ({
    texto: '',
    ...(estilo.negrito ? { negrito: true } : {}),
    ...(estilo.italico ? { italico: true } : {}),
    ...(estilo.sublinhado ? { sublinhado: true } : {}),
    ...(estilo.riscado ? { riscado: true } : {}),
    ...(estilo.marcado ? { marcado: true } : {}),
    ...(estilo.sobrescrito ? { sobrescrito: true } : {}),
    ...(estilo.subscrito ? { subscrito: true } : {}),
    ...(cores.length && cores[cores.length - 1] ? { cor: cores[cores.length - 1] } : {}),
  });

  const nivelAtual = () => Math.max(1, pilhaSecoes.length);
  const numeracaoHerdada = () => pilhaSecoes.every(Boolean);

  const iniciarBloco = (): BlocoMarkup => {
    if (!atual) {
      atual = {
        numerado: numeradoAtual && numeracaoHerdada(),
        tipo: tipoAtual,
        nivel: nivelAtual(),
        runs: [],
      };
    }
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
    const bloco = iniciarBloco();
    const run = estiloAtual();
    run.texto = decodificarEntidades(texto);
    bloco.runs.push(run);
  };

  /** Quebra de linha literal (`\n`) ou `<br>`: fecha o bloco e abre o próximo. */
  const quebrar = (numerado: boolean) => {
    fecharBloco();
    numeradoAtual = numerado;
    tipoAtual = 'numero';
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
      switch (nome) {
        case 'b':
        case 'strong':
          estilo.negrito = ligado;
          break;
        case 'i':
        case 'em':
          estilo.italico = ligado;
          break;
        case 'u':
          estilo.sublinhado = ligado;
          break;
        case 's':
        case 'del':
        case 'strike':
          estilo.riscado = ligado;
          break;
        case 'mark':
          estilo.marcado = ligado;
          break;
        case 'sup':
          estilo.sobrescrito = ligado;
          break;
        case 'sub':
          estilo.subscrito = ligado;
          break;
        case 'cor': {
          if (ligado) {
            cores.push(lerAtributo(atributos, 'cor') ?? lerAtributo(atributos, 'color') ?? undefined);
          } else {
            cores.pop();
          }
          break;
        }
      }
      continue;
    }

    if (nome === 'br') {
      quebrar(false);
      continue;
    }

    if (nome === 'p') {
      // `<p>` apenas delimita blocos; quem define numeração é a <secao> que o contém.
      fecharBloco();
      continue;
    }

    // secao
    if (fechamento === '/') {
      fecharBloco();
      pilhaSecoes.pop();
      numeradoAtual = true;
      tipoAtual = 'numero';
    } else {
      fecharBloco();
      pilhaSecoes.push(!numerarDesativado(atributos));
      numeradoAtual = !numerarDesativado(atributos);
      tipoAtual = tipoDoBloco(atributos);
    }
  }

  adicionarTexto(valor.slice(ultimoIndex));
  fecharBloco();

  if (blocos.length === 0) return null;
  return blocos;
}

/**
 * Quantas quebras de linha consomem número da hierarquia do documento.
 *
 * Blocos `<secao numerar="false">` e `<secao tipo="alpha">` (rótulo local) NÃO entram:
 * o primeiro bloco fica na linha do próprio parágrafo e os demais é que consomem número.
 * Aceita tanto valores com markup quanto texto puro com `\n`.
 */
export function contarQuebrasNumeradas(valor: unknown): number {
  if (typeof valor !== 'string' || valor.trim() === '') return 0;

  const blocos = parsearValorMarkup(valor);
  if (blocos) {
    // Só o nível mais raso entre as continuações consome a numeração do documento;
    // os níveis internos recebem subnúmero (7.10.3.1.) derivado do rótulo do pai.
    // O invólucro <secao> que embrulha o valor inteiro não conta como nível.
    return contarConsumidoresDeNumero(blocos);
  }

  const linhas = valor.split(/\r?\n/);
  let total = 0;
  for (let i = 1; i < linhas.length; i++) {
    if (linhas[i].trim().length > 0) total++;
  }
  return total;
}

/**
 * Quantos blocos consomem número da hierarquia do documento e qual o nível-base.
 *
 * O nível-base é o mais raso entre as continuações numeradas: o `<secao>` que apenas
 * embrulha o valor não desloca os itens para subnível. O renderizador usa o mesmo
 * cálculo para decidir entre número do documento e subnúmero.
 */
export function analisarNiveisDosBlocos(blocos: BlocoMarkup[]): {
  nivelBase: number;
  consumidores: number;
} {
  const continuacoes = blocos
    .slice(1)
    .filter(b => b.numerado && b.tipo === 'numero');
  if (continuacoes.length === 0) return { nivelBase: 1, consumidores: 0 };
  const nivelBase = Math.min(...continuacoes.map(b => b.nivel));
  return {
    nivelBase,
    consumidores: continuacoes.filter(b => b.nivel === nivelBase).length,
  };
}

/** Contagem usada internamente por `contarQuebrasNumeradas`. */
function contarConsumidoresDeNumero(blocos: BlocoMarkup[]): number {
  return analisarNiveisDosBlocos(blocos).consumidores;
}

/** O valor contém as tags reconhecidas? Usado para decidir entre markup e texto puro. */
export function valorTemMarkup(valor: unknown): boolean {
  return typeof valor === 'string' && RE_TEM_MARKUP.test(valor);
}

const RE_VARIAVEL = /\{\{\s*([^}|]+?)\s*(?:\|\s*([^}]+?)\s*)?\}\}/g;
const PROFUNDIDADE_MAXIMA_INTERPOLACAO = 3;

/**
 * Resolve `{{outra_variavel}}` (e `{{outra | filtro}}`) dentro do valor digitado.
 *
 * É o que permite um texto de faturamento citar outro campo — ex.:
 * `"vigência de {{prazo_vigencia}} meses, {{valor | moeda}}"`.
 *
 * Regras:
 * - chave inexistente (ou vazia) mantém o `{{...}}` literal, para o usuário ver o que falta;
 * - a interpolação é recursiva até 3 níveis, o que evita laço quando um campo se cita;
 * - o resultado continua sujeito ao parser de markup (tags do campo citado são interpretadas).
 */
export function resolverVariaveisEmValor(
  valor: unknown,
  escopo: Record<string, unknown> | undefined,
  profundidade = 0
): string {
  if (typeof valor !== 'string' || !valor.includes('{{') || !escopo) return String(valor ?? '');
  if (profundidade >= PROFUNDIDADE_MAXIMA_INTERPOLACAO) return valor;

  return valor.replace(RE_VARIAVEL, (inteiro, chaveBruta: string, filtroBruto?: string) => {
    const chave = String(chaveBruta).trim();
    const filtro = filtroBruto ? String(filtroBruto).trim() : undefined;

    let bruto: unknown =
      Object.prototype.hasOwnProperty.call(escopo, chave)
        ? escopo[chave]
        : obterValorPorCaminho(escopo as DadosDocumento, chave);

    if (bruto === undefined || bruto === null || bruto === '') return inteiro;

    let texto: string;
    try {
      texto = filtro ? aplicarFiltroDocumento(bruto as ValorCampo, filtro) : String(bruto);
    } catch (err) {
      // Filtro desconhecido não pode derrubar a renderização do documento.
      console.warn('Filtro inválido em variável interpolada:', motivoDoErro(err));
      return inteiro;
    }

    if (texto.includes('{{')) {
      return resolverVariaveisEmValor(texto, escopo, profundidade + 1);
    }
    return texto;
  });
}
