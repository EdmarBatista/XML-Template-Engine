/**
 * Núcleo de datas do projeto.
 *
 * REGRA DE ARMAZENAMENTO: a data é guardada em **ISO** (`aaaa-mm-dd`) — é o que o
 * `<input type="date">` emite, o que ordena cronologicamente como texto e o que não
 * tem ambiguidade entre formatos. A exibição em `dd/mm/aaaa` é feita na renderização
 * (formatarDataBr), nunca no valor salvo.
 *
 * Toda a aritmética é feita em componentes (ano/mês/dia), sem `new Date('aaaa-mm-dd')`
 * — essa forma é interpretada como UTC e pode devolver o dia anterior no fuso local.
 * `Date.UTC` só é usado como contador de dias, onde o fuso não importa.
 */

export interface DataCivil {
  ano: number;
  mes: number;
  dia: number;
}

/** Faixa de anos aceita (evita 0000 e digitação absurda). */
export const ANO_MINIMO = 1900;
export const ANO_MAXIMO = 2100;

export const MESES_PT = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

export function ehBissexto(ano: number): boolean {
  return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
}

/** Dias do mês (1–12) considerando o ano bissexto. */
export function diasNoMes(ano: number, mes: number): number {
  switch (mes) {
    case 2:
      return ehBissexto(ano) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    case 1:
    case 3:
    case 5:
    case 7:
    case 8:
    case 10:
    case 12:
      return 31;
    default:
      return 0;
  }
}

/** Nome do mês em português, minúsculo (`8` → `agosto`). */
export function nomeMes(mes: number): string {
  return MESES_PT[mes - 1] ?? '';
}

/**
 * Lê uma data **estrita** no formato ISO (`aaaa-mm-dd`).
 *
 * Devolve `null` quando o texto não está no formato, quando a data não existe no
 * calendário (31/04, 29/02 em ano comum) ou quando o ano está fora de 1900–2100.
 */
export function parseDataIso(valor: unknown): DataCivil | null {
  if (typeof valor !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor.trim());
  if (!match) return null;

  const ano = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);

  if (ano < ANO_MINIMO || ano > ANO_MAXIMO) return null;
  if (mes < 1 || mes > 12) return null;
  if (dia < 1 || dia > diasNoMes(ano, mes)) return null;

  return { ano, mes, dia };
}

/** `{ ano, mes, dia }` → `aaaa-mm-dd`. */
export function dataParaIso(data: DataCivil): string {
  return `${String(data.ano).padStart(4, '0')}-${String(data.mes).padStart(2, '0')}-${String(
    data.dia
  ).padStart(2, '0')}`;
}

/** `{ ano, mes, dia }` → `dd/mm/aaaa`. */
export function formatarDataBr(data: DataCivil | null): string {
  if (!data) return '';
  return `${String(data.dia).padStart(2, '0')}/${String(data.mes).padStart(2, '0')}/${String(
    data.ano
  ).padStart(4, '0')}`;
}

/** `2026-08-12` → `12 de agosto de 2026`. */
export function formatarDataPorExtenso(data: DataCivil | null): string {
  if (!data) return '';
  return `${data.dia} de ${nomeMes(data.mes)} de ${data.ano}`;
}

/** Soma (ou subtrai, com `n` negativo) dias, seguindo o calendário. */
export function somarDias(data: DataCivil, n: number): DataCivil {
  const base = new Date(Date.UTC(data.ano, data.mes - 1, data.dia));
  base.setUTCDate(base.getUTCDate() + n);
  return {
    ano: base.getUTCFullYear(),
    mes: base.getUTCMonth() + 1,
    dia: base.getUTCDate(),
  };
}

/**
 * Soma (ou subtrai) meses com **clamp no último dia válido** do mês destino
 * (mesmo comportamento do `EDATE` do Excel): 31/01 + 1 mês = 28/02 (29/02 em ano
 * bissexto); 31/03 − 1 mês = 28/02.
 */
export function somarMeses(data: DataCivil, n: number): DataCivil {
  const indice = data.ano * 12 + (data.mes - 1) + n;
  const ano = Math.floor(indice / 12);
  const mes = (indice % 12 + 12) % 12 + 1;
  const dia = Math.min(data.dia, diasNoMes(ano, mes));
  return { ano, mes, dia };
}

/** Soma (ou subtrai) anos, com clamp para 29/02 em ano não bissexto. */
export function somarAnos(data: DataCivil, n: number): DataCivil {
  const ano = data.ano + n;
  const dia = Math.min(data.dia, diasNoMes(ano, data.mes));
  return { ano, mes: data.mes, dia };
}

export interface ResultadoValidacaoData {
  valido: boolean;
  msg?: string;
}

/**
 * Validação de calendário de uma data ISO, com faixa opcional (`min`/`max` do schema).
 *
 * Campo vazio é válido (o formulário trata campos como opcionais); a obrigatoriedade
 * não faz parte desta função.
 */
export function validarDataIso(
  valor: unknown,
  opcoes: { min?: string; max?: string } = {}
): ResultadoValidacaoData {
  const texto = String(valor ?? '').trim();
  if (!texto) return { valido: true };

  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    return { valido: false, msg: 'Data inválida: use o formato AAAA-MM-DD' };
  }

  const data = parseDataIso(texto);
  if (!data) {
    const [anoBruto, mesBruto, diaBruto] = texto.split('-');
    const ano = Number(anoBruto);
    const mes = Number(mesBruto);
    const dia = Number(diaBruto);

    if (ano < ANO_MINIMO || ano > ANO_MAXIMO) {
      return { valido: false, msg: `Ano deve estar entre ${ANO_MINIMO} e ${ANO_MAXIMO}` };
    }
    if (mes < 1 || mes > 12) {
      return { valido: false, msg: 'Mês inválido: deve ser de 1 a 12' };
    }
    return {
      valido: false,
      msg: `Dia inválido para ${nomeMes(mes)} de ${ano} (máximo ${diasNoMes(ano, mes)})`,
    };
  }

  const min = parseDataIso(opcoes.min);
  if (min && texto < dataParaIso(min)) {
    return { valido: false, msg: `Data anterior ao mínimo permitido (${formatarDataBr(min)})` };
  }

  const max = parseDataIso(opcoes.max);
  if (max && texto > dataParaIso(max)) {
    return { valido: false, msg: `Data posterior ao máximo permitido (${formatarDataBr(max)})` };
  }

  return { valido: true };
}
