import { describe, expect, it } from 'vitest';
import {
  contarQuebrasNumeradas,
  parsearValorMarkup,
  valorTemMarkup,
} from './markupValorVariavel';

describe('markup do valor da variável — detecção', () => {
  it('texto puro não é markup', () => {
    expect(valorTemMarkup('a) entrega; b) aceite')).toBe(false);
    expect(parsearValorMarkup('texto\ncom quebra')).toBeNull();
  });

  it('não confunde comparação com tag', () => {
    expect(valorTemMarkup('prazo < 10 dias')).toBe(false);
    expect(parsearValorMarkup('prazo < 10 dias')).toBeNull();
  });

  it('reconhece as tags aceitas', () => {
    expect(valorTemMarkup('<secao><p>item</p></secao>')).toBe(true);
    expect(valorTemMarkup('texto <b>forte</b>')).toBe(true);
    expect(valorTemMarkup('<u>sublinhado</u>')).toBe(true);
  });
});

describe('markup do valor da variável — blocos', () => {
  it('secao vira bloco numerado e numerar="false" vira bloco sem número', () => {
    const blocos = parsearValorMarkup(
      '<secao><p>Primeiro</p></secao><secao numerar="false"><p>Sem número</p></secao>'
    );

    expect(blocos).toHaveLength(2);
    expect(blocos![0].numerado).toBe(true);
    expect(blocos![0].runs.map(r => r.texto).join('')).toBe('Primeiro');
    expect(blocos![1].numerado).toBe(false);
    expect(blocos![1].runs.map(r => r.texto).join('')).toBe('Sem número');
  });

  it('aplica negrito, itálico e sublinhado em runs', () => {
    const blocos = parsearValorMarkup('<secao><p>a <b>B</b> <i>I</i> <u>U</u></p></secao>')!;
    const runs = blocos[0].runs;

    expect(runs.find(r => r.texto === 'B')?.negrito).toBe(true);
    expect(runs.find(r => r.texto === 'I')?.italico).toBe(true);
    expect(runs.find(r => r.texto === 'U')?.sublinhado).toBe(true);
    expect(runs[0].negrito).toBeUndefined();
  });

  it('mantém o estilo aninhado (negrito + itálico)', () => {
    const blocos = parsearValorMarkup('<b>negrito <i>e itálico</i></b>')!;
    const run = blocos[0].runs.find(r => r.texto.includes('e itálico'))!;
    expect(run.negrito).toBe(true);
    expect(run.italico).toBe(true);
  });

  it('br quebra a linha sem consumir número', () => {
    const blocos = parsearValorMarkup('linha 1<br>linha 2')!;
    expect(blocos).toHaveLength(2);
    expect(blocos[1].numerado).toBe(false);
  });

  it('tag desconhecida continua sendo texto literal', () => {
    const blocos = parsearValorMarkup('<secao><p>ver <foo>bar</foo></p></secao>')!;
    expect(blocos[0].runs.map(r => r.texto).join('')).toBe('ver <foo>bar</foo>');
  });

  it('aceita entidades escapadas', () => {
    const blocos = parsearValorMarkup('<secao><p>5 &lt; 10 &amp; 20</p></secao>')!;
    expect(blocos[0].runs.map(r => r.texto).join('')).toBe('5 < 10 & 20');
  });
});

describe('markup do valor da variável — contagem das quebras numeradas', () => {
  it('conta só os blocos numerados depois do primeiro', () => {
    // 1º bloco fica na linha do parágrafo; os demais é que consomem número.
    const valor =
      '<secao><p>um</p></secao><secao><p>dois</p></secao><secao numerar="false"><p>sem número</p></secao><secao><p>três</p></secao>';
    expect(contarQuebrasNumeradas(valor)).toBe(2);
  });

  it('mantém o comportamento antigo para texto com quebras de linha', () => {
    expect(contarQuebrasNumeradas('linha 1\nlinha 2\nlinha 3')).toBe(2);
    expect(contarQuebrasNumeradas('linha 1\n\nlinha 3')).toBe(1);
    expect(contarQuebrasNumeradas('sem quebra')).toBe(0);
    expect(contarQuebrasNumeradas('')).toBe(0);
    expect(contarQuebrasNumeradas(null)).toBe(0);
  });
});
