

import {
  anoDe,
  anoPorExtensoDe,
  aplicarAritmeticaData,
  dataPorExtenso,
  diaDe,
  diaPorExtensoDe,
  formatarHora,
  horaPorExtenso,
  formatarMoeda,
  limparSimboloMoeda,
  mesDe,
  mesPorExtensoDe,
  numeroPorExtenso,
  moedaPorExtenso,
  converterParaRomano,
} from './formatacao';

export function formatarCPF(valor: ValorCampo): string {
  if (valor === null || valor === undefined) return '';
  const cpf = String(valor).replace(/\D/g, '').substring(0, 11);

  if (cpf.length > 9) {
    return cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4');
  }
  if (cpf.length > 6) {
    return cpf.replace(/^(\d{3})(\d{3})(\d{0,3})/, '$1.$2.$3');
  }
  if (cpf.length > 3) {
    return cpf.replace(/^(\d{3})(\d{0,3})/, '$1.$2');
  }
  return cpf;
}


export function formatarCNPJ(valor: ValorCampo): string {
  if (valor === null || valor === undefined) return '';
  const cnpj = String(valor).replace(/\D/g, '').substring(0, 14);

  if (cnpj.length > 12) {
    return cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  }
  if (cnpj.length > 8) {
    return cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{0,4})/, '$1.$2.$3/$4');
  }
  if (cnpj.length > 5) {
    return cnpj.replace(/^(\d{2})(\d{3})(\d{0,3})/, '$1.$2.$3');
  }
  if (cnpj.length > 2) {
    return cnpj.replace(/^(\d{2})(\d{0,3})/, '$1.$2');
  }
  return cnpj;
}


export function normalizarDigitos(valor: ValorCampo): string {
  return String(valor ?? '').replace(/\D/g, '');
}


export function formatarCEP(valor: ValorCampo): string {
  if (valor === null || valor === undefined) return '';
  let cep = String(valor).replace(/\D/g, '').substring(0, 8);
  if (cep.length > 5) {
    cep = cep.replace(/^(\d{5})(\d{1,3})/, '$1-$2');
  }
  return cep;
}

export function formatarTelefone(valor: ValorCampo): string {
  if (valor === null || valor === undefined) return '';
  const digits = String(valor).replace(/\D/g, '').substring(0, 11);
  if (digits.length > 10) {
    return digits.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3');
  }
  if (digits.length > 6) {
    return digits.replace(/^(\d{2})(\d{4})(\d{0,4})$/, '($1) $2-$3');
  }
  if (digits.length > 2) {
    return digits.replace(/^(\d{2})(\d{0,5})$/, '($1) $2');
  }
  return digits;
}


import { DocumentFilterType, ValorCampo } from '../types';

export function aplicarMascaraCampo(valor: ValorCampo, tipo: DocumentFilterType | string): string {
  if (!tipo) return String(valor ?? '');
  const nome = String(tipo).toLowerCase().trim();
  switch (nome) {
    case 'moeda':
      return formatarMoeda(valor);
    case 'cpf':
      return formatarCPF(valor);
    case 'cnpj':
      return formatarCNPJ(valor);
    case 'cep':
      return formatarCEP(valor);
    case 'telefone':
      return formatarTelefone(valor);
    default:
      return String(valor ?? '');
  }
}


/**
 * Valor de um campo com máscara como ele deve APARECER na tela (barra lateral, tabela,
 * documento): normaliza com a mesma regra que o documento usa e só então aplica a máscara.
 * Sem isso, um valor guardado como texto (JSON importado ou edição direta) era lido como
 * centavos num lugar ("100" virava 1,00) e como reais no documento (100,00).
 *
 * A digitação continua chamando `aplicarMascaraCampo` direto, onde os dígitos são centavos.
 */
export function exibirValorComMascara(valor: ValorCampo, tipo: DocumentFilterType | string): string {
  return aplicarMascaraCampo(normalizarValorCampo(valor, tipo), tipo);
}

export function normalizarValorCampo(valor: ValorCampo, tipo: DocumentFilterType | string): ValorCampo {
  const nome = String(tipo || '').toLowerCase().trim();
  if (valor === null || valor === undefined || valor === '') {
    return '';
  }

  if (nome === 'cpf') {
    return String(valor).replace(/\D/g, '').substring(0, 11);
  }

  if (nome === 'cnpj') {
    return String(valor).replace(/\D/g, '').substring(0, 14);
  }

  if (nome === 'cep') {
    return String(valor).replace(/\D/g, '').substring(0, 8);
  }

  if (nome === 'telefone') {
    return String(valor).replace(/\D/g, '').substring(0, 11);
  }

  if (nome === 'moeda') {
    if (typeof valor === 'number') {
      return Number.isFinite(valor) ? valor : '';
    }
    // Tolerante a "R$ 1.234,56" (valor copiado do texto do documento): o símbolo sai antes de
    // interpretar, senão o campo e o documento discordariam do mesmo valor.
    const texto = limparSimboloMoeda(valor);
    if (!texto) return '';

    if (texto.includes(',')) {
      const numero = parseFloat(texto.replace(/\./g, '').replace(',', '.'));
      return Number.isFinite(numero) ? numero : '';
    }
    const numero = Number(texto);
    return Number.isFinite(numero) ? numero : '';
  }

  return valor;
}


/** Nome do filtro com argumentos opcionais: `somarMeses(1)`. */
const RE_FILTRO = /^([a-zA-ZÀ-ÿ][\wÀ-ÿ]*)\s*(?:\((.*)\))?$/;

/**
 * Aplica UM filtro. Filtros de formatação devolvem texto final; os de aritmética
 * devolvem a data em ISO, para permitir encadeamento com os demais.
 */
function aplicarFiltroUnico(valor: ValorCampo, segmento: string): string {
  const match = RE_FILTRO.exec(segmento.trim());
  const chave = (match?.[1] ?? segmento).trim().toLowerCase();
  const quantidade = Number(
    (match?.[2] ?? '')
      .split(',')
      .map(a => a.trim())
      .filter(Boolean)[0]
  );

  switch (chave) {
    case 'moeda': {
      const bruto = normalizarValorCampo(valor, 'moeda');
      return formatarMoeda(bruto);
    }
    case 'dataporextenso':
      return dataPorExtenso(valor);
    case 'hora':
      return formatarHora(valor);
    case 'horaporextenso':
      return horaPorExtenso(valor);
    case 'numeroporextenso':
      return numeroPorExtenso(valor);
    case 'moedaporextenso':
      return moedaPorExtenso(valor);
    case 'romano':
      return converterParaRomano(valor);
    case 'cpf':
      return formatarCPF(normalizarValorCampo(valor, 'cpf'));
    case 'cnpj':
      return formatarCNPJ(normalizarValorCampo(valor, 'cnpj'));
    case 'cep':
      return formatarCEP(normalizarValorCampo(valor, 'cep'));
    case 'telefone':
      return formatarTelefone(valor);
    case 'email':
      return String(valor);

    // Partes da data (entrada sempre ISO: aaaa-mm-dd)
    case 'dia':
      return diaDe(valor);
    case 'mes':
      return mesDe(valor);
    case 'ano':
      return anoDe(valor);
    case 'diaporextenso':
      return diaPorExtensoDe(valor);
    case 'mesporextenso':
      return mesPorExtensoDe(valor);
    case 'anoporextenso':
      return anoPorExtensoDe(valor);

    // Aritmética de calendário (devolve ISO, para encadear)
    case 'somardias':
      return aplicarAritmeticaData(valor, 'dias', quantidade);
    case 'somarmeses':
      return aplicarAritmeticaData(valor, 'meses', quantidade);
    case 'somaranos':
      return aplicarAritmeticaData(valor, 'anos', quantidade);
    case 'subtrairdias':
      return aplicarAritmeticaData(valor, 'dias', -quantidade);
    case 'subtrairmeses':
      return aplicarAritmeticaData(valor, 'meses', -quantidade);
    case 'subtrairanos':
      return aplicarAritmeticaData(valor, 'anos', -quantidade);

    default:
      return String(valor);
  }
}

/**
 * Aplica o filtro (ou a cadeia de filtros) da variável.
 *
 * Suporta encadeamento separado por `|`: `{{data | somarMeses(1) | mesPorExtenso}}`.
 * O filtro `data` foi removido — a data é formatada automaticamente na exibição.
 */
export function aplicarFiltroDocumento(valor: ValorCampo, filtro: DocumentFilterType | string): string {
  if (valor === null || valor === undefined || valor === '') {
    return '';
  }

  const segmentos = String(filtro ?? '')
    .split('|')
    .map(s => s.trim())
    .filter(Boolean);

  if (segmentos.length === 0) return String(valor);

  let resultado = String(valor);
  for (const segmento of segmentos) {
    resultado = aplicarFiltroUnico(resultado, segmento);
    if (resultado === '') return '';
  }
  return resultado;
}

/**
 * Formata um item individual de um loop foreach, removendo aspas externas caso existam.
 */
