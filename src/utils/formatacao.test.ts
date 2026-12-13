import { describe, expect, it } from 'vitest';
import {
  anoDe,
  anoPorExtensoDe,
  aplicarAritmeticaData,
  converterParaRomano,
  dataPorExtenso,
  diaDe,
  diaPorExtensoDe,
  formatarHora,
  formatarMoeda,
  formatarDataParaExibicao,
  horaPorExtenso,
  mesDe,
  mesPorExtensoDe,
  moedaPorExtenso,
  numeroPorExtenso,
  parseNumeroMoeda,
} from './formatacao';

describe('formatarMoeda', () => {
  it('formata número com duas casas e separador de milhar', () => {
    expect(formatarMoeda(1234.56)).toBe('1.234,56');
    expect(formatarMoeda(0)).toBe('0,00');
    expect(formatarMoeda(1000000)).toBe('1.000.000,00');
  });

  it('trata texto como centavos digitados (sem separador)', () => {
    expect(formatarMoeda('123456')).toBe('1.234,56');
    expect(formatarMoeda('R$ 1.234,56')).toBe('1.234,56');
    expect(formatarMoeda('50')).toBe('0,50');
  });

  it('devolve vazio para entrada vazia ou não numérica', () => {
    expect(formatarMoeda('')).toBe('');
    expect(formatarMoeda(null)).toBe('');
    expect(formatarMoeda(undefined)).toBe('');
    expect(formatarMoeda(Number.NaN)).toBe('');
    expect(formatarMoeda('abc')).toBe('');
  });
});

describe('dataPorExtenso', () => {
  it('escreve a data ISO em português', () => {
    expect(dataPorExtenso('2026-08-12')).toBe('12 de agosto de 2026');
    expect(dataPorExtenso('2026-03-01')).toBe('1 de março de 2026');
  });

  it('não aceita BR nem Date (armazenamento é ISO puro)', () => {
    expect(dataPorExtenso('12/08/2026')).toBe('');
    expect(dataPorExtenso(new Date(2026, 0, 5))).toBe('');
  });

  it('devolve vazio para valor vazio, inválido ou fora do calendário', () => {
    expect(dataPorExtenso('')).toBe('');
    expect(dataPorExtenso(null)).toBe('');
    expect(dataPorExtenso('2026-02-29')).toBe('');
    expect(dataPorExtenso('não é data')).toBe('');
  });
});

describe('partes da data', () => {
  it('dia, mês e ano em dígitos', () => {
    expect(diaDe('2026-08-12')).toBe('12');
    expect(mesDe('2026-08-12')).toBe('08');
    expect(anoDe('2026-08-12')).toBe('2026');
    expect(diaDe('2026-03-01')).toBe('01');
  });

  it('por extenso', () => {
    expect(diaPorExtensoDe('2026-08-12')).toBe('doze');
    expect(mesPorExtensoDe('2026-08-12')).toBe('agosto');
    expect(anoPorExtensoDe('2026-08-12')).toBe('dois mil e vinte e seis');
  });

  it('entrada inválida devolve vazio', () => {
    expect(mesDe('12/08/2026')).toBe('');
    expect(anoDe('')).toBe('');
  });
});

describe('formatarDataParaExibicao', () => {
  it('mostra a data ISO em dd/mm/aaaa sem filtro', () => {
    expect(formatarDataParaExibicao('2026-11-25')).toBe('25/11/2026');
    expect(formatarDataParaExibicao('2026-03-01')).toBe('01/03/2026');
  });

  it('devolve o texto intacto quando não é data ISO válida', () => {
    expect(formatarDataParaExibicao('texto livre')).toBe('texto livre');
    expect(formatarDataParaExibicao('2026-02-29')).toBe('2026-02-29');
    expect(formatarDataParaExibicao('12/08/2026')).toBe('12/08/2026');
    expect(formatarDataParaExibicao(42)).toBe('42');
    expect(formatarDataParaExibicao(null)).toBe('');
  });
});

describe('aplicarAritmeticaData', () => {
  it('soma e subtrai dias seguindo o calendário', () => {
    expect(aplicarAritmeticaData('2026-11-25', 'dias', 10)).toBe('2026-12-05');
    expect(aplicarAritmeticaData('2026-03-01', 'dias', -1)).toBe('2026-02-28');
  });

  it('soma e subtrai meses com clamp no último dia', () => {
    expect(aplicarAritmeticaData('2026-01-31', 'meses', 1)).toBe('2026-02-28');
    expect(aplicarAritmeticaData('2026-03-31', 'meses', -1)).toBe('2026-02-28');
  });

  it('soma e subtrai anos com clamp em 29/02', () => {
    expect(aplicarAritmeticaData('2024-02-29', 'anos', 1)).toBe('2025-02-28');
    expect(aplicarAritmeticaData('2026-08-12', 'anos', -1)).toBe('2025-08-12');
  });

  it('entrada ou quantidade inválida devolve vazio', () => {
    expect(aplicarAritmeticaData('12/08/2026', 'dias', 1)).toBe('');
    expect(aplicarAritmeticaData('2026-08-12', 'dias', Number.NaN)).toBe('');
  });
});

// Tabelas transcritas do arquivo de referência do projeto para escrita de numerais e valores
// monetários por extenso (.reasonix/attachments/clipboard-20261004-062937.201357-000002.md):
// sem vírgula entre as classes numéricas, com " e " onde a estrutura do número exigir.
const NUMEROS_UNIDADES_A_CENTENAS: Array<[number, string]> = [
  [0, 'zero'], [1, 'um'], [2, 'dois'], [9, 'nove'], [10, 'dez'], [11, 'onze'], [20, 'vinte'],
  [21, 'vinte e um'], [99, 'noventa e nove'], [100, 'cem'], [101, 'cento e um'], [110, 'cento e dez'],
  [121, 'cento e vinte e um'], [200, 'duzentos'], [201, 'duzentos e um'],
  [234, 'duzentos e trinta e quatro'], [500, 'quinhentos'], [999, 'novecentos e noventa e nove'],
];

const NUMEROS_MILHAR: Array<[number, string]> = [
  [1000, 'mil'], [1001, 'mil e um'], [1010, 'mil e dez'], [1021, 'mil e vinte e um'], [1100, 'mil e cem'],
  [1101, 'mil cento e um'], [1110, 'mil cento e dez'], [1200, 'mil e duzentos'], [1201, 'mil duzentos e um'],
  [1234, 'mil duzentos e trinta e quatro'], [1500, 'mil e quinhentos'], [2000, 'dois mil'],
  [2001, 'dois mil e um'], [2010, 'dois mil e dez'], [2100, 'dois mil e cem'], [2101, 'dois mil cento e um'],
  [2200, 'dois mil e duzentos'], [2345, 'dois mil trezentos e quarenta e cinco'],
  [2500, 'dois mil e quinhentos'], [2501, 'dois mil quinhentos e um'],
  [9999, 'nove mil novecentos e noventa e nove'], [10000, 'dez mil'], [10001, 'dez mil e um'],
  [10100, 'dez mil e cem'], [10500, 'dez mil e quinhentos'],
  [12345, 'doze mil trezentos e quarenta e cinco'],
  [99999, 'noventa e nove mil novecentos e noventa e nove'], [100000, 'cem mil'], [100001, 'cem mil e um'],
  [100100, 'cem mil e cem'], [101000, 'cento e um mil'],
  [123456, 'cento e vinte e três mil quatrocentos e cinquenta e seis'],
  [999999, 'novecentos e noventa e nove mil novecentos e noventa e nove'],
];

const NUMEROS_MILHAO_E_ACIMA: Array<[number, string]> = [
  [1000000, 'um milhão'], [1000001, 'um milhão e um'], [1000100, 'um milhão e cem'],
  [1001000, 'um milhão e mil'], [1001001, 'um milhão e mil e um'],
  [1234000, 'um milhão duzentos e trinta e quatro mil'],
  [1234567, 'um milhão duzentos e trinta e quatro mil quinhentos e sessenta e sete'],
  [2000000, 'dois milhões'], [2000100, 'dois milhões e cem'], [2500000, 'dois milhões e quinhentos mil'],
  [9999999, 'nove milhões novecentos e noventa e nove mil novecentos e noventa e nove'],
  [100000000, 'cem milhões'], [1000000000, 'um bilhão'], [2000000000, 'dois bilhões'],
  [1234567890, 'um bilhão duzentos e trinta e quatro milhões quinhentos e sessenta e sete mil oitocentos e noventa'],
];

const TODOS_OS_NUMEROS = [...NUMEROS_UNIDADES_A_CENTENAS, ...NUMEROS_MILHAR, ...NUMEROS_MILHAO_E_ACIMA];

describe('numeroPorExtenso', () => {
  it('escreve unidades, dezenas e centenas', () => {
    for (const [entrada, esperado] of NUMEROS_UNIDADES_A_CENTENAS) {
      expect(numeroPorExtenso(entrada), `numeroPorExtenso(${entrada})`).toBe(esperado);
    }
  });

  it('escreve o milhar', () => {
    for (const [entrada, esperado] of NUMEROS_MILHAR) {
      expect(numeroPorExtenso(entrada), `numeroPorExtenso(${entrada})`).toBe(esperado);
    }
  });

  it('escreve milhão, milhões e bilhão', () => {
    for (const [entrada, esperado] of NUMEROS_MILHAO_E_ACIMA) {
      expect(numeroPorExtenso(entrada), `numeroPorExtenso(${entrada})`).toBe(esperado);
    }
  });

  it('não usa vírgula para separar classes numéricas (regressão principal do .md)', () => {
    for (const [entrada] of TODOS_OS_NUMEROS) {
      expect(numeroPorExtenso(entrada), `numeroPorExtenso(${entrada})`).not.toContain(',');
    }
    // os casos que antes saíam com vírgula
    expect(numeroPorExtenso(1234)).toBe('mil duzentos e trinta e quatro');
    expect(numeroPorExtenso(2234)).toBe('dois mil duzentos e trinta e quatro');
    expect(numeroPorExtenso(1234567)).toBe(
      'um milhão duzentos e trinta e quatro mil quinhentos e sessenta e sete'
    );
  });

  it('trata negativos', () => {
    expect(numeroPorExtenso(-5)).toBe('menos cinco');
  });

  it('escreve decimais na tabela de aceite do brief', () => {
    const casos: [string | number, string][] = [
      ['0,05', 'zero vírgula zero cinco'],
      ['0,5', 'zero vírgula cinco'],
      ['0,10', 'zero vírgula dez'],
      ['0,33', 'zero vírgula trinta e três'],
      ['1,25', 'um vírgula vinte e cinco'],
      ['12,5', 'doze vírgula cinco'],
      ['1.234,56', 'mil duzentos e trinta e quatro vírgula cinquenta e seis'],
      ['100,00', 'cem'],
      [42, 'quarenta e dois'],
      ['1.000.000', 'um milhão'],
      [-5, 'menos cinco'],
      ['', ''],
      ['abc', ''],
    ];
    for (const [entrada, esperado] of casos) {
      expect(numeroPorExtenso(entrada), `numeroPorExtenso(${JSON.stringify(entrada)})`).toBe(esperado);
    }
  });

  it('lê dígito a dígito quando o primeiro decimal é zero', () => {
    expect(numeroPorExtenso('0,005')).toBe('zero vírgula zero zero cinco');
    expect(numeroPorExtenso(0.05)).toBe('zero vírgula zero cinco');
  });

  it('preserva zeros à direita do texto e ignora decimais zerados', () => {
    expect(numeroPorExtenso('1,50')).toBe('um vírgula cinquenta');
    expect(numeroPorExtenso(1.5)).toBe('um vírgula cinco');
    // número 1.9 antes era truncado para "um"
    expect(numeroPorExtenso(1.9)).toBe('um vírgula nove');
    expect(numeroPorExtenso('0,00')).toBe('zero');
    expect(numeroPorExtenso('1.000,00')).toBe('mil');
  });

  it('aceita ponto decimal e símbolo de moeda na entrada', () => {
    expect(numeroPorExtenso('1234.56')).toBe('mil duzentos e trinta e quatro vírgula cinquenta e seis');
    expect(numeroPorExtenso(0.5)).toBe('zero vírgula cinco');
    expect(numeroPorExtenso('R$ 12,50')).toBe('doze vírgula cinquenta');
    expect(numeroPorExtenso('-1,25')).toBe('menos um vírgula vinte e cinco');
  });

  it('não deixa ruído de ponto flutuante vazar para o extenso', () => {
    expect(numeroPorExtenso(0.1 + 0.2)).toBe('zero vírgula três');
  });

  it('escreve trilhão e mantém números fora das tabelas', () => {
    expect(numeroPorExtenso(1000000000000)).toBe('um trilhão');
    expect(numeroPorExtenso(15)).toBe('quinze');
    expect(numeroPorExtenso(123)).toBe('cento e vinte e três');
  });

  it('usa a forma feminina quando numDois é falso', () => {
    expect(numeroPorExtenso(2, false)).toBe('duas');
    expect(numeroPorExtenso(2002, false)).toBe('duas mil e duas');
  });

  it('devolve vazio para valor vazio ou não numérico', () => {
    expect(numeroPorExtenso('')).toBe('');
    expect(numeroPorExtenso(null)).toBe('');
    expect(numeroPorExtenso('abc')).toBe('');
  });
});

describe('parseNumeroMoeda', () => {
  it('aceita número e texto com vírgula decimal', () => {
    expect(parseNumeroMoeda(10.5)).toBe(10.5);
    expect(parseNumeroMoeda('1.234,56')).toBe(1234.56);
    expect(parseNumeroMoeda('0,10')).toBe(0.1);
    expect(parseNumeroMoeda('11000,23')).toBe(11000.23);
    expect(parseNumeroMoeda(' 10 ')).toBe(10);
  });

  it('sem vírgula, trata o ponto como decimal', () => {
    expect(parseNumeroMoeda('1234.56')).toBe(1234.56);
    // "1.234" sem vírgula é lido como mil e duzentos e trinta e quatro milésimos
    expect(parseNumeroMoeda('1.234')).toBe(1.234);
  });

  it('ignora o símbolo da moeda (valor copiado do texto do documento)', () => {
    expect(parseNumeroMoeda('R$ 1.234,56')).toBe(1234.56);
    expect(parseNumeroMoeda('R$ 10,00')).toBe(10);
    expect(parseNumeroMoeda('R$ 10')).toBe(10);
  });

  it('devolve NaN para vazio ou não numérico', () => {
    expect(Number.isNaN(parseNumeroMoeda(''))).toBe(true);
    expect(Number.isNaN(parseNumeroMoeda(null))).toBe(true);
    expect(Number.isNaN(parseNumeroMoeda(undefined))).toBe(true);
    expect(Number.isNaN(parseNumeroMoeda('abc'))).toBe(true);
    expect(Number.isNaN(parseNumeroMoeda(Number.NaN))).toBe(true);
  });
});

const MOEDA_REAIS_E_CENTAVOS: Array<[number, string]> = [
  [0, 'zero reais'], [1, 'um real'], [2, 'dois reais'], [0.01, 'zero reais e um centavo'],
  [1.01, 'um real e um centavo'], [1.5, 'um real e cinquenta centavos'], [10, 'dez reais'],
  [10.1, 'dez reais e dez centavos'], [21.3, 'vinte e um reais e trinta centavos'], [100, 'cem reais'],
  [101.05, 'cento e um reais e cinco centavos'],
  [234.56, 'duzentos e trinta e quatro reais e cinquenta e seis centavos'],
  [999.99, 'novecentos e noventa e nove reais e noventa e nove centavos'],
];

const MOEDA_MILHARES: Array<[number, string]> = [
  [1000, 'mil reais'], [1001, 'mil e um reais'], [1010, 'mil e dez reais'], [1100, 'mil e cem reais'],
  [1234, 'mil duzentos e trinta e quatro reais'],
  [1234.56, 'mil duzentos e trinta e quatro reais e cinquenta e seis centavos'],
  [1500, 'mil e quinhentos reais'], [2500, 'dois mil e quinhentos reais'],
  [2501, 'dois mil quinhentos e um reais'],
  [9999.99, 'nove mil novecentos e noventa e nove reais e noventa e nove centavos'],
  [10000, 'dez mil reais'], [10001.01, 'dez mil e um reais e um centavo'],
  [10500, 'dez mil e quinhentos reais'],
  [12345.67, 'doze mil trezentos e quarenta e cinco reais e sessenta e sete centavos'],
  [100000, 'cem mil reais'], [100100.1, 'cem mil e cem reais e dez centavos'],
  [123456.78, 'cento e vinte e três mil quatrocentos e cinquenta e seis reais e setenta e oito centavos'],
];

const MOEDA_MILHOES: Array<[number, string]> = [
  [1000000, 'um milhão de reais'], [1000000.01, 'um milhão de reais e um centavo'],
  [1000001, 'um milhão e um reais'], [1200000, 'um milhão e duzentos mil reais'],
  [1234567.89, 'um milhão duzentos e trinta e quatro mil quinhentos e sessenta e sete reais e oitenta e nove centavos'],
  [2000000, 'dois milhões de reais'], [2500000, 'dois milhões e quinhentos mil reais'],
  [10000000, 'dez milhões de reais'],
];

const MOEDA_TEXTO_BRASILEIRO: Array<[string, string]> = [
  ['1,00', 'um real'], ['10,50', 'dez reais e cinquenta centavos'], ['1.000,00', 'mil reais'],
  ['1.001,01', 'mil e um reais e um centavo'],
  ['1.234,56', 'mil duzentos e trinta e quatro reais e cinquenta e seis centavos'],
  ['2.500,00', 'dois mil e quinhentos reais'],
  ['12.345,67', 'doze mil trezentos e quarenta e cinco reais e sessenta e sete centavos'],
  ['100.000,00', 'cem mil reais'],
  ['123.456,78', 'cento e vinte e três mil quatrocentos e cinquenta e seis reais e setenta e oito centavos'],
  ['1.000.000,00', 'um milhão de reais'],
  ['1.234.567,89', 'um milhão duzentos e trinta e quatro mil quinhentos e sessenta e sete reais e oitenta e nove centavos'],
];

const TODOS_OS_VALORES_DE_MOEDA: Array<[number, string]> = [
  ...MOEDA_REAIS_E_CENTAVOS,
  ...MOEDA_MILHARES,
  ...MOEDA_MILHOES,
];

describe('moedaPorExtenso', () => {
  it('escreve reais e centavos, com singular e plural', () => {
    for (const [entrada, esperado] of MOEDA_REAIS_E_CENTAVOS) {
      expect(moedaPorExtenso(entrada), `moedaPorExtenso(${entrada})`).toBe(esperado);
    }
  });

  it('escreve os milhares (casos críticos da vírgula)', () => {
    for (const [entrada, esperado] of MOEDA_MILHARES) {
      expect(moedaPorExtenso(entrada), `moedaPorExtenso(${entrada})`).toBe(esperado);
    }
  });

  it('escreve os milhões, usando "de reais" no milhão redondo', () => {
    for (const [entrada, esperado] of MOEDA_MILHOES) {
      expect(moedaPorExtenso(entrada), `moedaPorExtenso(${entrada})`).toBe(esperado);
    }
  });

  it('aceita o valor escrito no formato brasileiro', () => {
    for (const [entrada, esperado] of MOEDA_TEXTO_BRASILEIRO) {
      expect(moedaPorExtenso(entrada), `moedaPorExtenso("${entrada}")`).toBe(esperado);
    }
  });

  it('não usa vírgula no extenso do valor', () => {
    for (const [entrada] of TODOS_OS_VALORES_DE_MOEDA) {
      expect(moedaPorExtenso(entrada), `moedaPorExtenso(${entrada})`).not.toContain(',');
    }
    // o caso que antes saía com vírgula
    expect(moedaPorExtenso(1234.56)).toBe(
      'mil duzentos e trinta e quatro reais e cinquenta e seis centavos'
    );
    expect(moedaPorExtenso('1.234.567,89')).toBe(
      'um milhão duzentos e trinta e quatro mil quinhentos e sessenta e sete reais e oitenta e nove centavos'
    );
  });

  it('começa por "zero reais" quando não há reais inteiros', () => {
    expect(moedaPorExtenso(0.01)).toBe('zero reais e um centavo');
    expect(moedaPorExtenso(0.005)).toBe('zero reais e um centavo');
    expect(moedaPorExtenso('0,10')).toBe('zero reais e dez centavos');
  });

  it('aceita o valor com o prefixo R$ (copiado do texto do documento)', () => {
    expect(moedaPorExtenso('R$ 10,00')).toBe('dez reais');
    expect(moedaPorExtenso('R$ 1.234,56')).toBe(
      'mil duzentos e trinta e quatro reais e cinquenta e seis centavos'
    );
  });

  it('devolve vazio para valor vazio, inválido ou negativo', () => {
    expect(moedaPorExtenso('')).toBe('');
    expect(moedaPorExtenso(null)).toBe('');
    expect(moedaPorExtenso('abc')).toBe('');
    expect(moedaPorExtenso(-1)).toBe('');
  });
});

describe('converterParaRomano', () => {
  it('converte de 1 a 3999 com as subtrações', () => {
    expect(converterParaRomano(1)).toBe('I');
    expect(converterParaRomano(4)).toBe('IV');
    expect(converterParaRomano(12)).toBe('XII');
    expect(converterParaRomano(1990)).toBe('MCMXC');
    expect(converterParaRomano(3999)).toBe('MMMCMXCIX');
    expect(converterParaRomano('12')).toBe('XII');
  });

  it('trunca decimais', () => {
    expect(converterParaRomano(1.9)).toBe('I');
  });

  it('devolve vazio para zero, negativo ou não numérico', () => {
    expect(converterParaRomano(0)).toBe('');
    expect(converterParaRomano(-3)).toBe('');
    expect(converterParaRomano('abc')).toBe('');
    expect(converterParaRomano(null)).toBe('');
  });
});

describe('formatarHora (formato único)', () => {
  it('aceita HH:MM e HH:MM:SS', () => {
    expect(formatarHora('09:30')).toBe('09:30');
    expect(formatarHora('09:30:15')).toBe('09:30:15');
    expect(formatarHora('')).toBe('');
  });

  it('rejeita as grafias antigas e valores fora da faixa', () => {
    ['9:30', '9h30', '0930', '930', '9h', '25:00', '09:75', '09:30:75'].forEach(v =>
      expect(formatarHora(v)).toBe('')
    );
  });
});

describe('horaPorExtenso', () => {
  it('escreve horas, minutos e segundos por extenso', () => {
    expect(horaPorExtenso('09:00')).toBe('9 horas');
    expect(horaPorExtenso('09:30')).toBe('9 horas e 30 minutos');
    expect(horaPorExtenso('01:00')).toBe('1 hora');
    expect(horaPorExtenso('00:30')).toBe('30 minutos');
    expect(horaPorExtenso('00:00')).toBe('0 hora');
    expect(horaPorExtenso('09:30:15')).toBe('9 horas, 30 minutos e 15 segundos');
    expect(horaPorExtenso('')).toBe('');
  });

  it('formato fora do padrão devolve vazio', () => {
    expect(horaPorExtenso('9:30')).toBe('');
  });
});
