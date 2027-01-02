/**
 * Regressão do fit-to-width da folha A4.
 *
 * A folha tem 210 mm de largura fixa; quando a sidebar é alargada ou a viewport
 * é estreita (celular) o texto era cortado à direita. O zoom efetivo passa a
 * ser o menor entre o zoom do usuário e o zoom que faz a folha caber.
 */

import { describe, expect, it } from 'vitest';
import {
  LARGURA_FOLHA_A4_PX,
  calcularZoomEfetivoA4,
  PX_POR_MM,
  LARGURA_FOLHA_A4_MM,
} from './zoomA4';

/** Largura que a folha ocupa na tela (px) para um dado zoom em %. */
const larguraRenderizada = (zoomEfetivo: number, larguraFolhaPx = LARGURA_FOLHA_A4_PX) =>
  (larguraFolhaPx * zoomEfetivo) / 100;

describe('calcularZoomEfetivoA4 — constantes', () => {
  it('a folha A4 tem 210 mm convertidos a 96 dpi (~793,7 px)', () => {
    expect(LARGURA_FOLHA_A4_MM).toBe(210);
    expect(PX_POR_MM).toBeCloseTo(3.7795, 3);
    expect(LARGURA_FOLHA_A4_PX).toBeCloseTo(793.7008, 3);
  });
});

describe('calcularZoomEfetivoA4 — mantém o zoom do usuário quando há espaço', () => {
  it('não amplia além do zoom pedido quando sobra largura', () => {
    // 1400 px de espaço: o fit seria 176%, mas o usuário pediu 100%.
    expect(calcularZoomEfetivoA4(100, 1400)).toBe(100);
  });

  it('mantém o zoom do usuário menor que o fit', () => {
    // fit = 1400 / 793,7 = 176% ; usuário pediu 50% -> fica em 50%.
    expect(calcularZoomEfetivoA4(50, 1400)).toBe(50);
  });

  it('mantém zoom reduzido (ex.: 60%) quando ele já cabe', () => {
    expect(calcularZoomEfetivoA4(60, 900)).toBe(60);
    expect(larguraRenderizada(60)).toBeLessThan(900);
  });

  it('devolve exatamente o zoom do usuário quando o fit coincide', () => {
    const larguraExata = larguraRenderizada(100);
    expect(calcularZoomEfetivoA4(100, larguraExata)).toBe(100);
  });
});

describe('calcularZoomEfetivoA4 — reduz para caber (fit-to-width)', () => {
  it('reduz quando a sidebar é alargada e a área útil encolhe', () => {
    // Sidebar larga: 900 px de container menos 2×32 px de padding (md:p-8).
    const larguraUtil = 900 - 64;
    const zoom = calcularZoomEfetivoA4(120, larguraUtil);

    expect(zoom).toBeLessThan(120);
    expect(zoom).toBeCloseTo(105.32, 2);
    // A folha não pode ultrapassar a largura útil (sem rolagem horizontal).
    expect(larguraRenderizada(zoom)).toBeLessThanOrEqual(larguraUtil);
  });

  it('reduz para a folha caber em container estreito (400 px)', () => {
    const zoom = calcularZoomEfetivoA4(100, 400);

    expect(zoom).toBeCloseTo(50.39, 2);
    expect(larguraRenderizada(zoom)).toBeLessThanOrEqual(400);
  });

  it('cabe em celular de 390 px de viewport (descontando p-4 = 32 px)', () => {
    const larguraUtil = 390 - 32;
    const zoom = calcularZoomEfetivoA4(100, larguraUtil);

    expect(zoom).toBeCloseTo(45.1, 1);
    expect(larguraRenderizada(zoom)).toBeLessThanOrEqual(larguraUtil);
  });

  it('nunca devolve zoom que ultrapasse a largura disponível, em várias larguras', () => {
    const larguras = [120, 200, 320, 358, 400, 600, 780, 793, 794, 900, 1234];
    for (const largura of larguras) {
      for (const zoomUsuario of [50, 100, 120, 200]) {
        const zoom = calcularZoomEfetivoA4(zoomUsuario, largura);
        expect(zoom).toBeLessThanOrEqual(zoomUsuario);
        if (larguraRenderizada(zoomUsuario) > largura) {
          expect(larguraRenderizada(zoom)).toBeLessThanOrEqual(largura);
        }
      }
    }
  });

  it('respeita uma largura de folha diferente da padrão', () => {
    // Folha de 1000 px em container de 500 px -> 50%.
    expect(calcularZoomEfetivoA4(100, 500, 1000)).toBe(50);
    // E o zoom do usuário continua sendo o teto.
    expect(calcularZoomEfetivoA4(40, 500, 1000)).toBe(40);
  });
});

describe('calcularZoomEfetivoA4 — entradas degeneradas não quebram', () => {
  it('largura 0 (jsdom / layout ainda não medido) mantém o zoom do usuário', () => {
    expect(calcularZoomEfetivoA4(100, 0)).toBe(100);
    expect(calcularZoomEfetivoA4(150, 0)).toBe(150);
  });

  it('largura negativa, NaN ou infinita mantém o zoom do usuário', () => {
    expect(calcularZoomEfetivoA4(100, -50)).toBe(100);
    expect(calcularZoomEfetivoA4(100, NaN)).toBe(100);
    expect(calcularZoomEfetivoA4(100, Infinity)).toBe(100);
  });

  it('largura de folha inválida mantém o zoom do usuário', () => {
    expect(calcularZoomEfetivoA4(100, 400, 0)).toBe(100);
    expect(calcularZoomEfetivoA4(100, 400, -1)).toBe(100);
    expect(calcularZoomEfetivoA4(100, 400, NaN)).toBe(100);
  });

  it('zoom do usuário inválido cai no padrão de 100%', () => {
    expect(calcularZoomEfetivoA4(0, 0)).toBe(100);
    expect(calcularZoomEfetivoA4(NaN, 0)).toBe(100);
    expect(calcularZoomEfetivoA4(-10, 0)).toBe(100);
    // Mesmo com fit disponível o teto inválido não vira 0 nem negativo.
    expect(calcularZoomEfetivoA4(0, 400)).toBe(50.39);
  });

  it('nunca devolve zero nem negativo mesmo em largura ínfima', () => {
    const zoom = calcularZoomEfetivoA4(100, 1);
    expect(zoom).toBeGreaterThan(0);
    expect(zoom).toBeCloseTo(0.12, 2);
  });
});
