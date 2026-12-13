// Núcleo de datas: armazenamento ISO, validação de calendário e aritmética.
// Regra de calendário (bissexto, 30/31 dias) e clamp de mês são o coração aqui.

import { describe, expect, it } from 'vitest';
import {
  ANO_MAXIMO,
  ANO_MINIMO,
  dataParaIso,
  diasNoMes,
  ehBissexto,
  formatarDataBr,
  formatarDataPorExtenso,
  nomeMes,
  parseDataIso,
  somarAnos,
  somarDias,
  somarMeses,
  validarDataIso,
} from './datas';

describe('parseDataIso (estrito)', () => {
  it('aceita data ISO válida', () => {
    expect(parseDataIso('2026-08-12')).toEqual({ ano: 2026, mes: 8, dia: 12 });
    expect(parseDataIso(' 2024-02-29 ')).toEqual({ ano: 2024, mes: 2, dia: 29 });
  });

  it('rejeita formato diferente de aaaa-mm-dd', () => {
    expect(parseDataIso('12/08/2026')).toBeNull();
    expect(parseDataIso('2026-8-12')).toBeNull();
    expect(parseDataIso('2026-08-12T10:00')).toBeNull();
    expect(parseDataIso(20260812)).toBeNull();
  });

  it('rejeita datas que não existem no calendário', () => {
    expect(parseDataIso('2026-13-01')).toBeNull(); // mês
    expect(parseDataIso('2026-00-10')).toBeNull(); // mês
    expect(parseDataIso('2026-04-31')).toBeNull(); // abril tem 30
    expect(parseDataIso('2026-02-29')).toBeNull(); // 2026 não é bissexto
    expect(parseDataIso('2100-02-29')).toBeNull(); // século não bissexto
    expect(parseDataIso('2026-01-00')).toBeNull(); // dia
  });

  it('respeita a faixa de anos', () => {
    expect(parseDataIso('1899-12-31')).toBeNull();
    expect(parseDataIso(`${ANO_MINIMO}-01-01`)).not.toBeNull();
    expect(parseDataIso(`${ANO_MAXIMO}-12-31`)).not.toBeNull();
    expect(parseDataIso('2101-01-01')).toBeNull();
  });
});

describe('calendário', () => {
  it('bissexto: divisível por 4, exceto séculos não divisíveis por 400', () => {
    expect(ehBissexto(2024)).toBe(true);
    expect(ehBissexto(2026)).toBe(false);
    expect(ehBissexto(2000)).toBe(true);
    expect(ehBissexto(2100)).toBe(false);
  });

  it('dias por mês', () => {
    expect(diasNoMes(2026, 2)).toBe(28);
    expect(diasNoMes(2024, 2)).toBe(29);
    expect(diasNoMes(2026, 4)).toBe(30);
    expect(diasNoMes(2026, 12)).toBe(31);
    expect(diasNoMes(2026, 13)).toBe(0);
  });

  it('nomes dos meses', () => {
    expect(nomeMes(1)).toBe('janeiro');
    expect(nomeMes(8)).toBe('agosto');
    expect(nomeMes(12)).toBe('dezembro');
  });
});

describe('formatação', () => {
  const data = { ano: 2026, mes: 8, dia: 12 };

  it('dd/mm/aaaa e aaaa-mm-dd', () => {
    expect(formatarDataBr(data)).toBe('12/08/2026');
    expect(dataParaIso(data)).toBe('2026-08-12');
    expect(formatarDataBr(null)).toBe('');
  });

  it('por extenso', () => {
    expect(formatarDataPorExtenso({ ano: 2026, mes: 3, dia: 1 })).toBe('1 de março de 2026');
    expect(formatarDataPorExtenso(null)).toBe('');
  });
});

describe('aritmética de dias', () => {
  it('25/11 + 10 dias vira 05/12 (segue o calendário)', () => {
    expect(somarDias({ ano: 2026, mes: 11, dia: 25 }, 10)).toEqual({
      ano: 2026,
      mes: 12,
      dia: 5,
    });
  });

  it('atravessa o ano', () => {
    expect(somarDias({ ano: 2026, mes: 12, dia: 31 }, 1)).toEqual({ ano: 2027, mes: 1, dia: 1 });
  });

  it('respeita fevereiro bissexto', () => {
    expect(somarDias({ ano: 2024, mes: 2, dia: 28 }, 1)).toEqual({ ano: 2024, mes: 2, dia: 29 });
    expect(somarDias({ ano: 2026, mes: 2, dia: 28 }, 1)).toEqual({ ano: 2026, mes: 3, dia: 1 });
  });

  it('aceita negativo', () => {
    expect(somarDias({ ano: 2026, mes: 3, dia: 1 }, -1)).toEqual({ ano: 2026, mes: 2, dia: 28 });
  });
});

describe('aritmética de meses (clamp no último dia)', () => {
  it('31/01 + 1 mês = 28/02 (29/02 em bissexto)', () => {
    expect(somarMeses({ ano: 2026, mes: 1, dia: 31 }, 1)).toEqual({ ano: 2026, mes: 2, dia: 28 });
    expect(somarMeses({ ano: 2024, mes: 1, dia: 31 }, 1)).toEqual({ ano: 2024, mes: 2, dia: 29 });
  });

  it('31/03 - 1 mês = 28/02', () => {
    expect(somarMeses({ ano: 2026, mes: 3, dia: 31 }, -1)).toEqual({ ano: 2026, mes: 2, dia: 28 });
  });

  it('12/08 + 1 mês = 12/09 e atravessa o ano', () => {
    expect(somarMeses({ ano: 2026, mes: 8, dia: 12 }, 1)).toEqual({ ano: 2026, mes: 9, dia: 12 });
    expect(somarMeses({ ano: 2026, mes: 12, dia: 15 }, 1)).toEqual({ ano: 2027, mes: 1, dia: 15 });
  });
});

describe('aritmética de anos (clamp em 29/02)', () => {
  it('29/02/2024 + 1 ano = 28/02/2025', () => {
    expect(somarAnos({ ano: 2024, mes: 2, dia: 29 }, 1)).toEqual({ ano: 2025, mes: 2, dia: 28 });
  });

  it('12/08/2026 + 1 ano = 12/08/2027 e aceita negativo', () => {
    expect(somarAnos({ ano: 2026, mes: 8, dia: 12 }, 1)).toEqual({ ano: 2027, mes: 8, dia: 12 });
    expect(somarAnos({ ano: 2026, mes: 8, dia: 12 }, -1)).toEqual({ ano: 2025, mes: 8, dia: 12 });
  });
});

describe('validarDataIso', () => {
  it('vazio é válido (campo opcional)', () => {
    expect(validarDataIso('')).toEqual({ valido: true });
  });

  it('explica o motivo quando inválida', () => {
    expect(validarDataIso('12/08/2026').msg).toContain('AAAA-MM-DD');
    expect(validarDataIso('2026-13-01').msg).toContain('Mês inválido');
    expect(validarDataIso('2026-04-31').msg).toContain('Dia inválido para abril');
    expect(validarDataIso('1899-01-01').msg).toContain('Ano deve estar entre');
  });

  it('aplica min e max', () => {
    expect(validarDataIso('2026-01-01', { min: '2026-02-01' }).valido).toBe(false);
    expect(validarDataIso('2026-03-01', { min: '2026-02-01', max: '2026-12-31' }).valido).toBe(true);
    expect(validarDataIso('2027-01-01', { max: '2026-12-31' }).msg).toContain('máximo');
  });
});
