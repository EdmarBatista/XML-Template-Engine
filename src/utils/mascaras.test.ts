import { describe, expect, it } from 'vitest';
import {
  aplicarFiltroDocumento,
  aplicarMascaraCampo,
  exibirValorComMascara,
  normalizarValorCampo,
} from './mascaras';
import type { ValorCampo } from '../types';

describe('exibirValorComMascara — valor mostrado na tela', () => {
  it('mostra o mesmo número que o documento quando o valor está guardado como texto', () => {
    expect(exibirValorComMascara('100', 'moeda')).toBe('100,00');
    expect(exibirValorComMascara('123456', 'moeda')).toBe('123.456,00');
    expect(exibirValorComMascara('R$ 1.234,56', 'moeda')).toBe('1.234,56');
    expect(exibirValorComMascara(1234.56, 'moeda')).toBe('1.234,56');
    expect(exibirValorComMascara('1.234,56', 'moeda')).toBe('1.234,56');
  });

  it('não muda nada nas máscaras que apenas reformatam os dígitos', () => {
    expect(exibirValorComMascara('12345678901', 'cpf')).toBe('123.456.789-01');
    expect(exibirValorComMascara('12345678000199', 'cnpj')).toBe('12.345.678/0001-99');
    expect(exibirValorComMascara('70000000', 'cep')).toBe('70000-000');
    expect(exibirValorComMascara('61999998888', 'telefone')).toBe('(61) 99999-8888');
  });

  it('devolve vazio para valor vazio e o texto intacto para tipo sem máscara', () => {
    expect(exibirValorComMascara('', 'moeda')).toBe('');
    expect(exibirValorComMascara(null, 'moeda')).toBe('');
    expect(exibirValorComMascara('texto livre', 'texto')).toBe('texto livre');
  });
});

describe('aplicarMascaraCampo — valor exibido no campo', () => {
  it('formata CPF, CNPJ, CEP e telefone', () => {
    expect(aplicarMascaraCampo('12345678901', 'cpf')).toBe('123.456.789-01');
    expect(aplicarMascaraCampo('12345678000199', 'cnpj')).toBe('12.345.678/0001-99');
    expect(aplicarMascaraCampo('70000000', 'cep')).toBe('70000-000');
    expect(aplicarMascaraCampo('61999998888', 'telefone')).toBe('(61) 99999-8888');
  });

  it('formata moeda', () => {
    expect(aplicarMascaraCampo(1234.5, 'moeda')).toBe('1.234,50');
  });

  it('devolve o valor original quando não há tipo de máscara', () => {
    expect(aplicarMascaraCampo('texto livre', '')).toBe('texto livre');
    expect(aplicarMascaraCampo('texto livre', 'tipo-desconhecido')).toBe('texto livre');
  });

  it('nunca devolve nulo ou indefinido para um campo de texto', () => {
    expect(aplicarMascaraCampo(null, '')).toBe('');
    expect(aplicarMascaraCampo(undefined, 'tipo-desconhecido')).toBe('');
  });
});

describe('normalizarValorCampo — valor guardado no estado', () => {
  it('guarda apenas os dígitos de um documento', () => {
    expect(normalizarValorCampo('123.456.789-01', 'cpf')).toBe('12345678901');
    expect(normalizarValorCampo('70.000-000', 'cep')).toBe('70000000');
  });

  it('converte moeda para número, respeitando o separador brasileiro', () => {
    expect(normalizarValorCampo('1.234,56', 'moeda')).toBe(1234.56);
    expect(normalizarValorCampo('1234.56', 'moeda')).toBe(1234.56);
    expect(normalizarValorCampo(987.65, 'moeda')).toBe(987.65);
  });

  it('aceita o valor com o prefixo R$ (copiado do texto do documento)', () => {
    expect(normalizarValorCampo('R$ 1.234,56', 'moeda')).toBe(1234.56);
    expect(normalizarValorCampo('R$ 10', 'moeda')).toBe(10);
  });

  it('faz o campo da barra lateral e o documento mostrarem o mesmo número', () => {
    // Quem exibe valor com máscara usa `exibirValorComMascara` e o documento usa
    // `aplicarFiltroDocumento`. Os dois (e o extenso, que lê o valor como reais) precisam
    // concordar — antes, um valor em texto vindo de JSON divergia.
    const casos: ValorCampo[] = ['100', '123456', '1.234,56', 'R$ 1.234,56', 1234.56, '10,50', 0];

    for (const valor of casos) {
      const noCampo = exibirValorComMascara(valor, 'moeda');
      const noDocumento = aplicarFiltroDocumento(valor, 'moeda');

      expect(noCampo, `campo × documento para ${JSON.stringify(valor)}`).toBe(noDocumento);
      expect(noCampo, `campo vazio para ${JSON.stringify(valor)}`).not.toBe('');
      expect(
        aplicarFiltroDocumento(valor, 'moedaPorExtenso'),
        `extenso vazio para ${JSON.stringify(valor)}`
      ).not.toBe('');
    }

    // Os casos que antes divergiam: o campo lia o texto "100" como centavos (1,00) enquanto o
    // documento lia como reais (100,00).
    expect(exibirValorComMascara('100', 'moeda')).toBe('100,00');
    expect(exibirValorComMascara('123456', 'moeda')).toBe('123.456,00');
    expect(aplicarFiltroDocumento('123456', 'moedaPorExtenso')).toBe(
      'cento e vinte e três mil quatrocentos e cinquenta e seis reais'
    );
  });

  it('trata vazio como vazio, não como zero', () => {
    expect(normalizarValorCampo('', 'moeda')).toBe('');
    expect(normalizarValorCampo(null, 'cpf')).toBe('');
  });

  it('devolve o valor intacto quando o tipo não tem normalização', () => {
    expect(normalizarValorCampo('valor livre', 'texto')).toBe('valor livre');
  });
});

describe('aplicarFiltroDocumento — datas', () => {
  it('expõe as partes da data e os extensos', () => {
    expect(aplicarFiltroDocumento('2026-11-25', 'dia')).toBe('25');
    expect(aplicarFiltroDocumento('2026-11-25', 'mes')).toBe('11');
    expect(aplicarFiltroDocumento('2026-11-25', 'ano')).toBe('2026');
    expect(aplicarFiltroDocumento('2026-11-25', 'diaPorExtenso')).toBe('vinte e cinco');
    expect(aplicarFiltroDocumento('2026-11-25', 'mesPorExtenso')).toBe('novembro');
    expect(aplicarFiltroDocumento('2026-11-25', 'anoPorExtenso')).toBe('dois mil e vinte e seis');
    expect(aplicarFiltroDocumento('2026-11-25', 'dataPorExtenso')).toBe('25 de novembro de 2026');
  });

  it('soma e subtrai com argumento, seguindo o calendário', () => {
    expect(aplicarFiltroDocumento('2026-11-25', 'somarDias(10)')).toBe('2026-12-05');
    expect(aplicarFiltroDocumento('2026-11-25', 'somarMeses(1)')).toBe('2026-12-25');
    expect(aplicarFiltroDocumento('2026-11-25', 'somarAnos(1)')).toBe('2027-11-25');
    expect(aplicarFiltroDocumento('2026-11-25', 'subtrairDias(25)')).toBe('2026-10-31');
    expect(aplicarFiltroDocumento('2026-01-31', 'subtrairMeses(1)')).toBe('2025-12-31');
    expect(aplicarFiltroDocumento('2026-02-28', 'subtrairAnos(1)')).toBe('2025-02-28');
  });

  it('encadeia aritmética e formatação (data toda ou só o mês)', () => {
    expect(aplicarFiltroDocumento('2026-11-25', 'somarMeses(1) | mesPorExtenso')).toBe('dezembro');
    expect(aplicarFiltroDocumento('2026-11-25', 'somarMeses(1) | dataPorExtenso')).toBe(
      '25 de dezembro de 2026'
    );
    expect(aplicarFiltroDocumento('2026-11-25', 'somarDias(10) | mesPorExtenso')).toBe('dezembro');
    expect(aplicarFiltroDocumento('2026-11-25', 'subtrairMeses(11) | mesPorExtenso')).toBe('dezembro');
  });

  it('aceita espaços e maiúsculas no nome do filtro', () => {
    expect(aplicarFiltroDocumento('2026-11-25', ' SomarMeses( 1 ) | MesPorExtenso ')).toBe('dezembro');
  });

  it('entrada inválida devolve vazio em vez de quebrar', () => {
    expect(aplicarFiltroDocumento('2026-02-29', 'dia')).toBe('');
    expect(aplicarFiltroDocumento('12/08/2026', 'dataPorExtenso')).toBe('');
    expect(aplicarFiltroDocumento('2026-11-25', 'somarDias()')).toBe('');
    expect(aplicarFiltroDocumento('2026-11-25', 'somarMeses(abc)')).toBe('');
  });

  it('não existe mais o filtro | data: cai no valor cru (a data é formatada na exibição)', () => {
    expect(aplicarFiltroDocumento('2026-11-25', 'data')).toBe('2026-11-25');
  });
});
