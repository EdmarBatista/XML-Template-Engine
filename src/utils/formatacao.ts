
import type { ValorCampo } from '../types';
import {
  dataParaIso,
  formatarDataBr,
  formatarDataPorExtenso,
  nomeMes,
  parseDataIso,
  somarAnos as somarAnosCivil,
  somarDias as somarDiasCivil,
  somarMeses as somarMesesCivil,
} from './datas';

export function formatarMoeda(valor: ValorCampo): string {
  if (valor === null || valor === undefined || valor === '') {
    return '';
  }

  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return '';
    return valor
      .toFixed(2)
      .replace('.', ',')
      .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  const numeros = String(valor).replace(/\D/g, '');
  if (!numeros) return '';

  const numero = parseInt(numeros, 10) / 100;
  return numero
    .toFixed(2)
    .replace('.', ',')
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}


/** `2026-08-12` → `12 de agosto de 2026`. O armazenamento é ISO (BR não é aceito). */
export function dataPorExtenso(valor: ValorCampo): string {
  return formatarDataPorExtenso(parseDataIso(valor));
}

/**
 * Exibição automática da data: valor ISO válido sai `dd/mm/aaaa` sem precisar de filtro.
 * Qualquer outro texto volta intacto (o armazenamento continua ISO).
 */
export function formatarDataParaExibicao(valor: ValorCampo): string {
  const data = parseDataIso(valor);
  return data ? formatarDataBr(data) : String(valor ?? '');
}

/** `2026-08-12` → `08` (mês com dois dígitos). */
export function mesDe(valor: ValorCampo): string {
  const data = parseDataIso(valor);
  return data ? String(data.mes).padStart(2, '0') : '';
}

/** `2026-08-12` → `12`. */
export function diaDe(valor: ValorCampo): string {
  const data = parseDataIso(valor);
  return data ? String(data.dia).padStart(2, '0') : '';
}

/** `2026-08-12` → `2026`. */
export function anoDe(valor: ValorCampo): string {
  const data = parseDataIso(valor);
  return data ? String(data.ano) : '';
}

/** `2026-08-12` → `agosto`. */
export function mesPorExtensoDe(valor: ValorCampo): string {
  const data = parseDataIso(valor);
  return data ? nomeMes(data.mes) : '';
}

/** `2026-08-12` → `doze`. */
export function diaPorExtensoDe(valor: ValorCampo): string {
  const data = parseDataIso(valor);
  return data ? numeroPorExtenso(data.dia) : '';
}

/** `2026-08-12` → `dois mil e vinte e seis`. */
export function anoPorExtensoDe(valor: ValorCampo): string {
  const data = parseDataIso(valor);
  return data ? numeroPorExtenso(data.ano) : '';
}

export type OperacaoData = 'dias' | 'meses' | 'anos';

/**
 * Aritmética de calendário; devolve o resultado em **ISO** para permitir encadear
 * com `dataPorExtenso`, `mesPorExtenso` etc. Entrada inválida → ''.
 *
 * Dias seguem o calendário (25/11 + 10 = 05/12); meses e anos fazem clamp no último
 * dia válido (31/01 + 1 mês = 28/02; 29/02/2024 + 1 ano = 28/02/2025).
 */
export function aplicarAritmeticaData(
  valor: ValorCampo,
  operacao: OperacaoData,
  quantidade: number
): string {
  const data = parseDataIso(valor);
  if (!data || !Number.isFinite(quantidade)) return '';

  const resultado =
    operacao === 'dias'
      ? somarDiasCivil(data, quantidade)
      : operacao === 'meses'
      ? somarMesesCivil(data, quantidade)
      : somarAnosCivil(data, quantidade);

  return dataParaIso(resultado);
}


function extensoGrupoCentenas(n: number, numDois = true): string {
  if (n === 0) return '';
  const dois = numDois ? 'dois' : 'duas';
  const unidades = ['', 'um', dois, 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const especiais = [
    'dez',
    'onze',
    'doze',
    'treze',
    'catorze',
    'quinze',
    'dezesseis',
    'dezessete',
    'dezoito',
    'dezenove',
  ];
  const dezenas = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const centenas = [
    '',
    'cento',
    'duzentos',
    'trezentos',
    'quatrocentos',
    'quinhentos',
    'seiscentos',
    'setecentos',
    'oitocentos',
    'novecentos',
  ];

  if (n === 100) return 'cem';

  let res = '';
  const c = Math.floor(n / 100);
  const d = Math.floor((n % 100) / 10);
  const u = n % 10;

  if (c > 0) {
    res += centenas[c];
  }

  const resto = n % 100;
  if (resto > 0) {
    if (res.length > 0) res += ' e ';
    if (resto < 10) {
      res += unidades[resto];
    } else if (resto < 20) {
      res += especiais[resto - 10];
    } else {
      res += dezenas[d];
      if (u > 0) res += ' e ' + unidades[u];
    }
  }

  return res;
}


interface NumeroDecompostoExtenso {
  negativo: boolean;
  inteiro: number;
  decimalDigitos: string;
}

/**
 * Decompõe a entrada preservando os dígitos decimais do texto (inclusive zeros à direita).
 * Aceita `0,05`, `1.234,56`, `1234.56`, `1.000` e number.
 */
function decomporNumeroParaExtenso(valor: ValorCampo): NumeroDecompostoExtenso | null {
  if (valor === null || valor === undefined || valor === '') return null;

  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return null;
    const negativo = valor < 0;
    // Ruído de ponto flutuante (0,1 + 0,2 = 0,30000000000000004) não pode virar extenso
    // dígito a dígito; 10 casas é bem mais do que qualquer valor de documento.
    const [inteiroTexto, decimalTexto = ''] = String(Number(Math.abs(valor).toFixed(10))).split('.');
    if (!/^\d+$/.test(inteiroTexto)) return null;
    return { negativo, inteiro: Number(inteiroTexto), decimalDigitos: decimalTexto };
  }

  let texto = limparSimboloMoeda(valor).replace(/\s+/g, '');
  if (!texto) return null;

  let negativo = false;
  if (texto.startsWith('-')) {
    negativo = true;
    texto = texto.slice(1);
  } else if (texto.startsWith('+')) {
    texto = texto.slice(1);
  }

  if (texto.includes(',')) {
    // Formato brasileiro: ponto de milhar + vírgula decimal.
    texto = texto.replace(/\./g, '').replace(',', '.');
  } else if (texto.includes('.')) {
    // Sem vírgula: ponto é decimal, exceto nos agrupamentos de milhar (1.000 / 1.000.000).
    const pontos = (texto.match(/\./g) || []).length;
    const pareceMilhar = /^\d{1,3}(?:\.\d{3})+$/.test(texto) && !texto.startsWith('0.');
    if (pontos > 1 || pareceMilhar) {
      texto = texto.replace(/\./g, '');
    }
  }

  const match = texto.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  return {
    negativo,
    inteiro: Number(match[1]),
    decimalDigitos: match[2] ?? '',
  };
}

function digitoPorExtenso(digito: string, numDois: boolean): string {
  const unidades = ['zero', 'um', numDois ? 'dois' : 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  return unidades[Number(digito)] || '';
}

function numeroInteiroPorExtenso(numero: number, numDois: boolean): string {
  if (numero === 0) return 'zero';
  if (numero < 0) return 'menos ' + numeroInteiroPorExtenso(Math.abs(numero), numDois);

  const classes = [
    { valor: Math.floor(numero / 1000000000000), singular: 'trilhão', plural: 'trilhões' },
    { valor: Math.floor((numero % 1000000000000) / 1000000000), singular: 'bilhão', plural: 'bilhões' },
    { valor: Math.floor((numero % 1000000000) / 1000000), singular: 'milhão', plural: 'milhões' },
    { valor: Math.floor((numero % 1000000) / 1000), singular: 'mil', plural: 'mil' },
    { valor: numero % 1000, singular: '', plural: '' },
  ];

  const ativas = classes.filter(c => c.valor > 0);

  const partes: { texto: string; valor: number; singular: string }[] = [];

  for (let i = 0; i < ativas.length; i++) {
    const item = ativas[i];
    let textoGrupo = '';

    if (item.singular === 'mil' && item.valor === 1) {
      textoGrupo = 'mil';
    } else {
      const ext = extensoGrupoCentenas(item.valor, numDois);
      if (item.singular) {
        const suf = item.valor === 1 ? item.singular : item.plural;
        textoGrupo = `${ext} ${suf}`;
      } else {
        textoGrupo = ext;
      }
    }
    partes.push({ texto: textoGrupo, valor: item.valor, singular: item.singular });
  }

  if (partes.length === 1) {
    return partes[0].texto;
  }

  // Conectar as classes numéricas conforme a convenção de documentos administrativos:
  // SEM vírgula entre classes. A conjunção " e " entra quando a classe seguinte é menor que 100
  // ou uma centena exata, em qualquer posição — ex.: 1.234 -> "mil duzentos e trinta e quatro";
  // 1.500 -> "mil e quinhentos"; 1.001.001 -> "um milhão e mil e um".
  let resultado = partes[0].texto;

  for (let i = 1; i < partes.length; i++) {
    const atual = partes[i];
    const v = atual.valor;
    const ehCentenaExata = v % 100 === 0;
    const ehMenorQue100 = v < 100;

    if (ehMenorQue100 || ehCentenaExata) {
      resultado += ' e ' + atual.texto;
    } else {
      resultado += ' ' + atual.texto;
    }
  }

  return resultado;
}

export function numeroPorExtenso(numeroInput: ValorCampo, numDois = true): string {
  const decomposto = decomporNumeroParaExtenso(numeroInput);
  if (!decomposto) return '';

  const { negativo, inteiro, decimalDigitos } = decomposto;
  const prefixo = negativo ? 'menos ' : '';
  const extensoInteiro = numeroInteiroPorExtenso(inteiro, numDois);

  if (!decimalDigitos || /^0+$/.test(decimalDigitos)) {
    return prefixo + extensoInteiro;
  }

  // Primeiro dígito decimal zero: lê dígito a dígito (0,05 -> zero vírgula zero cinco).
  const extensoDecimal = decimalDigitos.startsWith('0')
    ? decimalDigitos.split('').map(d => digitoPorExtenso(d, numDois)).join(' ')
    : numeroInteiroPorExtenso(Number(decimalDigitos), numDois);

  return `${prefixo}${extensoInteiro} vírgula ${extensoDecimal}`;
}



/**
 * Remove símbolo de moeda e espaços de um valor digitado ou colado no documento
 * (ex.: "R$ 1.234,56" -> "1.234,56"). Sem isso, um valor copiado do próprio texto do
 * documento não era reconhecido e o extenso saía vazio.
 */
export function limparSimboloMoeda(valor: ValorCampo): string {
  return String(valor ?? '')
    .replace(/R\$|BRL|US\$|\$/gi, '')
    .replace(/\s+/g, '')
    .trim();
}

export function parseNumeroMoeda(valor: ValorCampo): number {
  if (valor === null || valor === undefined || valor === '') {
    return NaN;
  }
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? valor : NaN;
  }
  let str = limparSimboloMoeda(valor);
  if (!str) return NaN;

  // Se contiver vírgula (ex: "1.234,56" ou "0,10" ou "11000,23")
  if (str.includes(',')) {
    str = str.replace(/\./g, '').replace(',', '.');
  }
  const num = Number(str);
  return Number.isFinite(num) ? num : NaN;
}


export function moedaPorExtenso(numeroInput: ValorCampo): string {
  if (numeroInput === null || numeroInput === undefined || numeroInput === '') {
    return '';
  }

  const numero = parseNumeroMoeda(numeroInput);
  if (!Number.isFinite(numero) || numero < 0) return '';

  // Arredonda para 2 casas decimais para evitar imprecisões de ponto flutuante
  const arredondado = Math.round(numero * 100) / 100;
  const inteiro = Math.floor(arredondado);
  const centavos = Math.round((arredondado - inteiro) * 100);

  if (inteiro === 0 && centavos === 0) return 'zero reais';

  let extenso = '';

  if (inteiro > 0) {
    if (inteiro === 1) {
      extenso += 'um real';
    } else {
      const inteiroExtenso = numeroPorExtenso(inteiro, true);
      // Se for milhão, bilhão ou trilhão redondo (sem milhares ou unidades), usa "de reais"
      if (inteiro >= 1000000 && inteiro % 1000000 === 0) {
        extenso += inteiroExtenso + ' de reais';
      } else {
        extenso += inteiroExtenso + ' reais';
      }
    }
  } else {
    // R$ 0,01 -> "zero reais e um centavo": o extenso começa pela mesma quantia de reais
    // que aparece nos algarismos, mesmo quando ela é zero.
    extenso = 'zero reais';
  }

  if (centavos > 0) {
    if (extenso.length > 0) {
      extenso += ' e ';
    }
    if (centavos === 1) {
      extenso += 'um centavo';
    } else {
      extenso += numeroPorExtenso(centavos, true) + ' centavos';
    }
  }

  return extenso;
}


export function converterParaRomano(numeroInput: ValorCampo): string {
  let numero = Number(numeroInput);
  if (!Number.isFinite(numero) || numero <= 0) return '';
  numero = Math.floor(numero);

  const romanos = [
    { value: 1000, symbol: 'M' },
    { value: 900, symbol: 'CM' },
    { value: 500, symbol: 'D' },
    { value: 400, symbol: 'CD' },
    { value: 100, symbol: 'C' },
    { value: 90, symbol: 'XC' },
    { value: 50, symbol: 'L' },
    { value: 40, symbol: 'XL' },
    { value: 10, symbol: 'X' },
    { value: 9, symbol: 'IX' },
    { value: 5, symbol: 'V' },
    { value: 4, symbol: 'IV' },
    { value: 1, symbol: 'I' },
  ];

  let resultado = '';
  for (const romano of romanos) {
    while (numero >= romano.value) {
      resultado += romano.symbol;
      numero -= romano.value;
    }
  }
  return resultado;
}

export interface HoraNormalizada {
  horas: number;
  minutos: number;
  /** Presente apenas quando a entrada trouxe segundos (`HH:MM:SS`). */
  segundos?: number;
}

/**
 * Formato ÚNICO aceito: `HH:MM` ou `HH:MM:SS` (24h, dois dígitos em cada campo).
 * Qualquer outra forma (`9:30`, `9h30`, `0930`, `9h`) é inválida — devolve null.
 */
export function normalizarHora(valor: ValorCampo): HoraNormalizada | null {
  if (valor === null || valor === undefined || valor === '') return null;

  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(valor).trim());
  if (!match) return null;

  const horas = Number(match[1]);
  const minutos = Number(match[2]);
  const segundos = match[3] !== undefined ? Number(match[3]) : undefined;

  if (horas > 23 || minutos > 59) return null;
  if (segundos !== undefined && segundos > 59) return null;

  return segundos === undefined ? { horas, minutos } : { horas, minutos, segundos };
}

/** Normaliza para `HH:MM` (ou `HH:MM:SS`, se houver segundos); inválida → ''. */
export function formatarHora(valor: ValorCampo): string {
  const hora = normalizarHora(valor);
  if (!hora) return '';

  const base = `${String(hora.horas).padStart(2, '0')}:${String(hora.minutos).padStart(2, '0')}`;
  return hora.segundos === undefined
    ? base
    : `${base}:${String(hora.segundos).padStart(2, '0')}`;
}

/** Ex.: `09:00` → "9 horas"; `09:30` → "9 horas e 30 minutos"; `09:30:15` → "9 horas, 30 minutos e 15 segundos". */
export function horaPorExtenso(valor: ValorCampo): string {
  const hora = normalizarHora(valor);
  if (!hora) return '';

  const partes: string[] = [];
  if (hora.horas > 0) partes.push(`${hora.horas} ${hora.horas === 1 ? 'hora' : 'horas'}`);
  if (hora.minutos > 0) partes.push(`${hora.minutos} ${hora.minutos === 1 ? 'minuto' : 'minutos'}`);
  if (hora.segundos) partes.push(`${hora.segundos} ${hora.segundos === 1 ? 'segundo' : 'segundos'}`);

  if (partes.length === 0) return '0 hora';
  if (partes.length === 1) return partes[0];
  return `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`;
}

