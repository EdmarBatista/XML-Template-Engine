/**
 * Avaliador de expressões lógicas e de comparação para tags <if expr="...">
 */
import type { DadosDocumento, ValorCampo } from '../types';
import { GRAMATICA_CAMINHO, obterValorPorCaminho } from './caminhos';

const RE_CAMINHO_COMPLETO = new RegExp(`^${GRAMATICA_CAMINHO}$`);

/** Resolve identificador simples ou caminho pontuado (ex.: item.coluna). */
function obterValorDaVariavel(dados: DadosDocumento, caminho: string): ValorCampo {
  const valor = Object.prototype.hasOwnProperty.call(dados, caminho)
    ? dados[caminho]
    : obterValorPorCaminho(dados, caminho);
  // Mantém o comportamento anterior para campo simples ausente/undefined.
  return valor === undefined || valor === null ? '' : valor;
}

/**
 * Indica se um token de expressão corresponde a um caminho que existe em `dados`.
 * Só resolve como variável quando é um caminho de fato presente; caso contrário o
 * token continua sendo tratado como literal (ex.: `situacao == aprovado`).
 */
function caminhoExisteEmDados(dados: DadosDocumento, caminho: string): boolean {
  if (!caminho) return false;
  if (Object.prototype.hasOwnProperty.call(dados, caminho)) return true;
  if (!RE_CAMINHO_COMPLETO.test(caminho)) return false;
  // Para caminhos pontuados/indexados, considera existente quando resolve algo.
  if (!caminho.includes('.') && !caminho.includes('[')) return false;
  const valor = obterValorPorCaminho(dados, caminho);
  return valor !== '' && valor !== undefined && valor !== null;
}

function dividirExpressao(expr: string, operador: string): [string, string] | null {
  let aspas: string | null = null;
  let nivel = 0;
  for (let i = 0; i <= expr.length - operador.length; i++) {
    const c = expr[i];
    if (c === "'" || c === '"') {
      if (aspas === c && expr[i - 1] !== '\\') aspas = null;
      else if (!aspas) aspas = c;
      continue;
    }
    if (aspas) continue;
    if (c === '(') nivel++;
    else if (c === ')') nivel--;

    if (nivel === 0 && expr.slice(i, i + operador.length) === operador) {
      return [expr.slice(0, i).trim(), expr.slice(i + operador.length).trim()];
    }
  }
  return null;
}

/**
 * Remove somente os parênteses que envolvem a expressão inteira.
 * "((a == 1) || b)" vira "(a == 1) || b"; "(a == 1) && b" não muda.
 * O operando entre parênteses nunca deve chegar ao regex de comparação.
 */
function removerParentesesExternos(expr: string): string {
  let atual = expr.trim();

  while (atual.length >= 2 && atual.startsWith('(') && atual.endsWith(')')) {
    let aspas: string | null = null;
    let nivel = 0;
    let fechaNoFim = false;

    for (let i = 0; i < atual.length; i++) {
      const c = atual[i];
      if (c === "'" || c === '"') {
        if (aspas === c && atual[i - 1] !== '\\') aspas = null;
        else if (!aspas) aspas = c;
        continue;
      }
      if (aspas) continue;

      if (c === '(') nivel++;
      else if (c === ')') {
        nivel--;
        if (nivel === 0) {
          fechaNoFim = i === atual.length - 1;
          break;
        }
      }
    }

    if (!fechaNoFim) break;
    atual = atual.slice(1, -1).trim();
  }

  return atual;
}

/** Converte as strings "true"/"false" nos booleanos correspondentes. */
function normalizarBooleano(valor: ValorCampo): ValorCampo {
  if (valor === 'true') return true;
  if (valor === 'false') return false;
  return valor;
}

/**
 * Resolve o operando à direita de uma comparação. Mantém literais (com aspas,
 * booleanos e números) funcionando e só resolve como variável quando o token é,
 * de fato, o caminho de um campo existente em `dados`.
 */
function resolverOperandoDireito(dados: DadosDocumento, rawValue: string): ValorCampo {
  const token = rawValue.trim();

  const aspasSimples = token.length >= 2 && token.startsWith("'") && token.endsWith("'");
  const aspasDuplas = token.length >= 2 && token.startsWith('"') && token.endsWith('"');
  if (aspasSimples || aspasDuplas) {
    return token.slice(1, -1);
  }

  if (token === 'true') return true;
  if (token === 'false') return false;
  if (token !== '' && !isNaN(Number(token))) return Number(token);

  if (caminhoExisteEmDados(dados, token)) {
    return obterValorDaVariavel(dados, token);
  }

  return token;
}

function compararValores(leftValue: ValorCampo, operator: string, rightValue: ValorCampo): boolean {
  const normLeft = normalizarBooleano(leftValue);
  const normRight = normalizarBooleano(rightValue);

  const algumBooleano = typeof normLeft === 'boolean' || typeof normRight === 'boolean';
  const numLeft = Number(normLeft);
  const numRight = Number(normRight);
  const isBothNumeric =
    !algumBooleano &&
    normLeft !== '' && normRight !== '' &&
    normLeft !== null && normLeft !== undefined &&
    normRight !== null && normRight !== undefined &&
    !isNaN(numLeft) && !isNaN(numRight);

  switch (operator) {
    case '==':
      if (algumBooleano) {
        return Boolean(normLeft) === Boolean(normRight);
      }
      if (isBothNumeric) {
        return numLeft === numRight;
      }
      return String(normLeft).trim() === String(normRight).trim();
    case '!=':
      if (algumBooleano) {
        return Boolean(normLeft) !== Boolean(normRight);
      }
      if (isBothNumeric) {
        return numLeft !== numRight;
      }
      return String(normLeft).trim() !== String(normRight).trim();
    case '>':
      return isBothNumeric ? numLeft > numRight : String(normLeft) > String(normRight);
    case '<':
      return isBothNumeric ? numLeft < numRight : String(normLeft) < String(normRight);
    case '>=':
      return isBothNumeric ? numLeft >= numRight : String(normLeft) >= String(normRight);
    case '<=':
      return isBothNumeric ? numLeft <= numRight : String(normLeft) <= String(normRight);
    default:
      return false;
  }
}

function avaliarComparacao(expr: string, dados: DadosDocumento): boolean {
  expr = removerParentesesExternos(expr).trim();

  // Identificador simples, caminho pontuado ou acesso indexado (ex.: itens[1].nome).
  const match = expr.match(
    new RegExp(`^(${GRAMATICA_CAMINHO})\\s*(==|!=|>=|<=|>|<)\\s*(.+)$`)
  );
  if (!match) {
    // Caso de expressão booleana simples como "urgente", "!urgente" ou "item.ativo".
    const singleVarMatch = expr.match(new RegExp(`^(!)?(${GRAMATICA_CAMINHO})$`));
    if (singleVarMatch) {
      const isNeg = singleVarMatch[1] === '!';
      const varName = singleVarMatch[2];
      const val = Boolean(obterValorDaVariavel(dados, varName));
      return isNeg ? !val : val;
    }
    return false;
  }

  const [, varName, operator, rawValue] = match;
  const leftValue = obterValorDaVariavel(dados, varName);
  const rightValue = resolverOperandoDireito(dados, rawValue);
  return compararValores(leftValue, operator, rightValue);
}

export function decodificarEntidadesXml(str: string): string {
  if (!str) return '';
  let res = String(str);
  let prev = '';
  // Decodifica repetidamente enquanto houver entidades aninhadas (ex: &amp;apos; -> &apos; -> ')
  while (res !== prev && res.includes('&')) {
    prev = res;
    res = res
      .replace(/&amp;/g, '&')
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&gt;/g, '>')
      .replace(/&lt;/g, '<');
  }
  return res;
}

export function avaliarExpressao(expr: string, dados: DadosDocumento): boolean {
  if (!expr) return true;
  let limpa = decodificarEntidadesXml(expr).trim();
  limpa = removerParentesesExternos(limpa);

  // Tratamento de operadores OR (|| ou OR)
  const ou = dividirExpressao(limpa, '||') || dividirExpressao(limpa, ' OR ');
  if (ou) {
    return avaliarExpressao(ou[0], dados) || avaliarExpressao(ou[1], dados);
  }

  // Tratamento de operadores AND (&& ou AND)
  const e = dividirExpressao(limpa, '&&') || dividirExpressao(limpa, ' AND ');
  if (e) {
    return avaliarExpressao(e[0], dados) && avaliarExpressao(e[1], dados);
  }

  // Negação: `!(expr)` e `not expr` / `not (expr)`.
  // (Aplicada por último para que `&&`/`||` respeitem a precedência da negação.)
  const negacaoCom = limpa.match(/^!\s*([\s\S]+)$/);
  if (negacaoCom && !negacaoCom[1].trim().startsWith('=')) {
    return !avaliarExpressao(negacaoCom[1], dados);
  }
  const negacaoNot = limpa.match(/^not\b\s*([\s\S]+)$/i);
  if (negacaoNot) {
    return !avaliarExpressao(negacaoNot[1], dados);
  }

  return avaliarComparacao(limpa, dados);
}

export function extrairVariaveisDaExpressao(expr: string): string[] {
  if (!expr) return [];
  const decodificado = decodificarEntidadesXml(expr);
  const limpo = decodificado
    // Preserva a relação do caminho: itens[1].nome vira itens.nome (uma variável).
    .replace(/\[\d+\]/g, '')
    .replace(/'[^']*'/g, '')
    .replace(/"[^"]*"/g, '')
    .replace(/[=!<>+&|()[\],]+/g, ' ')
    .replace(/\b(true|false|null|undefined|AND|OR|and|or|not)\b/gi, ' ')
    .replace(/\b\d+(\.\d+)?\b/g, ' ');

  return limpo
    .split(/\s+/)
    .map(token => token.trim())
    .filter(token => /^[a-zA-Z_][a-zA-Z0-9_\.]*$/.test(token));
}
