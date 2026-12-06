import { describe, expect, it } from 'vitest';
import { avaliarExpressao } from './expressionEvaluator';

describe('avaliarExpressao — negação de grupo', () => {
  it('avalia !(expr)', () => {
    expect(avaliarExpressao('!(a == 1)', { a: '2' })).toBe(true);
    expect(avaliarExpressao('!(a == 1)', { a: '1' })).toBe(false);
  });

  it('avalia not (expr) e not expr', () => {
    expect(avaliarExpressao('not (a == 1)', { a: '2' })).toBe(true);
    expect(avaliarExpressao('not (a == 1)', { a: '1' })).toBe(false);
    expect(avaliarExpressao('not a', { a: false })).toBe(true);
    expect(avaliarExpressao('not a', { a: true })).toBe(false);
  });

  it('nega grupos com operadores internos', () => {
    expect(avaliarExpressao('!(a == 1 || b == 2)', { a: '1', b: '2' })).toBe(false);
    expect(avaliarExpressao('!(a == 1 || b == 2)', { a: '9', b: '9' })).toBe(true);
  });

  it('combina negação com &&', () => {
    expect(avaliarExpressao('!(a == 1) && b == 2', { a: '2', b: '2' })).toBe(true);
    expect(avaliarExpressao('!(a == 1) && b == 2', { a: '1', b: '2' })).toBe(false);
  });
});

describe('avaliarExpressao — variável à direita da comparação', () => {
  it('resolve o operando direito quando é um caminho existente em dados', () => {
    expect(avaliarExpressao('valor > limite', { valor: '250', limite: '100' })).toBe(true);
    expect(avaliarExpressao('valor > limite', { valor: '50', limite: '100' })).toBe(false);
    expect(avaliarExpressao('valor == limite', { valor: '7', limite: '7' })).toBe(true);
    expect(avaliarExpressao('valor >= limite', { valor: '10', limite: '10' })).toBe(true);
  });

  it('mantém literais funcionando (aspas, números e palavras soltas)', () => {
    expect(avaliarExpressao('valor > 100', { valor: '250' })).toBe(true);
    expect(avaliarExpressao("valor > '100'", { valor: '250' })).toBe(true);
    expect(avaliarExpressao('situacao == aprovado', { situacao: 'aprovado' })).toBe(true);
    expect(avaliarExpressao('situacao == aprovado', {})).toBe(false);
  });
});
