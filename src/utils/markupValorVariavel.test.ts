import { describe, expect, it } from 'vitest';
import {
  analisarNiveisDosBlocos,
  contarQuebrasNumeradas,
  parsearValorMarkup,
  resolverVariaveisEmValor,
  rotuloAlfabetico,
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

  it('br quebra a linha como no XML normal (nova linha numerada)', () => {
    const blocos = parsearValorMarkup('linha 1<br>linha 2')!;
    expect(blocos).toHaveLength(2);
    expect(blocos.every(b => b.numerado)).toBe(true);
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
  it('itens de <secao> não consomem a numeração do documento', () => {
    // Eles recebem subnúmero derivado do número do parágrafo (3.1.1, 3.1.2…).
    const valor =
      '<secao><p>um</p></secao><secao><p>dois</p></secao><secao numerar="false"><p>sem número</p></secao><secao><p>três</p></secao>';
    expect(contarQuebrasNumeradas(valor)).toBe(0);
  });

  it('só as linhas SEM <secao> consomem número (irmãs do parágrafo)', () => {
    const valor = 'linha 1\nlinha 2\n<secao><p>item</p></secao>';
    expect(contarQuebrasNumeradas(valor)).toBe(1);
  });

  it('mantém o comportamento antigo para texto com quebras de linha', () => {
    expect(contarQuebrasNumeradas('linha 1\nlinha 2\nlinha 3')).toBe(2);
    expect(contarQuebrasNumeradas('linha 1\n\nlinha 3')).toBe(1);
    expect(contarQuebrasNumeradas('sem quebra')).toBe(0);
    expect(contarQuebrasNumeradas('')).toBe(0);
    expect(contarQuebrasNumeradas(null)).toBe(0);
  });
});

describe('markup do valor da variável — formatação estendida', () => {
  it('reconhece riscado, marca-texto, cor, sobrescrito e subscrito', () => {
    const blocos = parsearValorMarkup(
      '<secao><p><s>riscado</s> <mark>marca</mark> <sup>sup</sup> <sub>sub</sub> ' +
        '<cor cor="#dc2626">vermelho</cor></p></secao>'
    )!;
    const runs = blocos[0].runs;

    expect(runs.find(r => r.texto === 'riscado')?.riscado).toBe(true);
    expect(runs.find(r => r.texto === 'marca')?.marcado).toBe(true);
    expect(runs.find(r => r.texto === 'sup')?.sobrescrito).toBe(true);
    expect(runs.find(r => r.texto === 'sub')?.subscrito).toBe(true);
    expect(runs.find(r => r.texto === 'vermelho')?.cor).toBe('#dc2626');
  });

  it('aceita <del> como riscado e <cor color> como alias', () => {
    const blocos = parsearValorMarkup('<del>fora</del> <cor color="blue">azul</cor>')!;
    expect(blocos[0].runs.find(r => r.texto === 'fora')?.riscado).toBe(true);
    expect(blocos[0].runs.find(r => r.texto === 'azul')?.cor).toBe('blue');
  });
});

describe('markup do valor da variável — <secao tipo="alpha">', () => {
  it('marca o bloco como alfabético e reserva os rótulos locais', () => {
    const blocos = parsearValorMarkup(
      '<secao tipo="alpha"><p>um</p></secao><secao tipo="alpha"><p>dois</p></secao>'
    )!;
    expect(blocos.map(b => b.tipo)).toEqual(['alpha', 'alpha']);
    expect(blocos.every(b => b.numerado)).toBe(true);
    expect(rotuloAlfabetico(0)).toBe('a)');
    expect(rotuloAlfabetico(25)).toBe('z)');
    expect(rotuloAlfabetico(26)).toBe('aa)');
  });

  it('itens com rótulo local também não consomem a numeração do documento', () => {
    const valor =
      '<secao tipo="alpha"><p>um</p></secao><secao tipo="alpha"><p>dois</p></secao><secao><p>três</p></secao>';
    expect(contarQuebrasNumeradas(valor)).toBe(0);
  });

  it('aceita tipo romano e romano-maiusculo', () => {
    const blocos = parsearValorMarkup(
      '<secao tipo="romano"><p>um</p></secao><secao tipo="romano-maiusculo"><p>dois</p></secao>'
    )!;
    expect(blocos.map(b => b.tipo)).toEqual(['romano', 'romano-maiusculo']);
    // Rótulo local não consome a numeração do documento.
    const valor =
      '<secao><p>lead</p><secao tipo="romano"><p>um</p></secao><secao tipo="romano-maiusculo"><p>dois</p></secao></secao>';
    expect(contarQuebrasNumeradas(valor)).toBe(0);
  });

  it('aceita as variantes letras/alfabetico', () => {
    expect(parsearValorMarkup('<secao tipo="letras"><p>x</p></secao>')![0].tipo).toBe('alpha');
    expect(parsearValorMarkup('<secao tipo="alfabetico"><p>x</p></secao>')![0].tipo).toBe('alpha');
    expect(parsearValorMarkup('<secao><p>x</p></secao>')![0].tipo).toBe('numero');
  });
});

describe('markup do valor da variável — interpolação de outra variável', () => {
  const escopo = {
    prazo: 30,
    valor: 1234.5,
    nome: 'Fulano',
    outro_campo: '{{prazo}} dias',
    ciclo: '{{ciclo}}',
  };

  it('resolve a variável e aplica filtro', () => {
    expect(resolverVariaveisEmValor('prazo de {{prazo}} dias', escopo)).toBe('prazo de 30 dias');
    expect(resolverVariaveisEmValor('{{valor | moeda}}', escopo)).toContain('1.234,50');
  });

  it('resolve encadeamento com limite de profundidade', () => {
    expect(resolverVariaveisEmValor('{{outro_campo}}', escopo)).toBe('30 dias');
  });

  it('mantém a variável literal quando não existe ou está vazia', () => {
    expect(resolverVariaveisEmValor('{{inexistente}}', escopo)).toBe('{{inexistente}}');
    expect(resolverVariaveisEmValor('{{vazio}}', { vazio: '' })).toBe('{{vazio}}');
  });

  it('não entra em laço em autorreferência', () => {
    const resultado = resolverVariaveisEmValor('{{ciclo}}', escopo);
    expect(resultado).toContain('{{ciclo}}');
  });

  it('texto sem interpolação passa intacto', () => {
    expect(resolverVariaveisEmValor('sem variável', escopo)).toBe('sem variável');
    expect(resolverVariaveisEmValor('<secao><p>x</p></secao>', escopo)).toBe('<secao><p>x</p></secao>');
  });
});

describe('markup do valor da variável — <secao> aninhada (subníveis)', () => {
  it('registra a profundidade de cada bloco', () => {
    const blocos = parsearValorMarkup(
      '<secao><p>lead</p><secao><p>a</p></secao><p>b</p><secao><p>c</p><secao><p>d</p></secao></secao></secao>'
    )!;
    expect(blocos.map(b => b.nivel)).toEqual([1, 2, 1, 2, 3]);
  });

  it('registra a profundidade e não consome número do documento', () => {
    const valor =
      '<secao><p>lead</p><secao><p>a</p></secao><p>b</p><secao><p>c</p></secao></secao>';
    const blocos = parsearValorMarkup(valor)!;
    expect(blocos.map(b => b.nivel)).toEqual([1, 2, 1, 2]);
    expect(contarQuebrasNumeradas(valor)).toBe(0);
  });

  it('numerar="false" em um nível desliga a numeração dos descendentes', () => {
    const blocos = parsearValorMarkup(
      '<secao numerar="false"><secao><p>a</p></secao><p>b</p></secao>'
    )!;
    expect(blocos.every(b => !b.numerado)).toBe(true);
  });

  it('exige a sintaxe exata em numerar: erro de digitação não desliga a numeração', () => {
    expect(parsearValorMarkup('<secao numerar="false"><p>x</p></secao>')![0].numerado).toBe(false);
    // "falsae"/"falso" não são valores válidos: continuam numerando, como qualquer
    // atributo digitado errado deve denunciar o engano em vez de mascará-lo.
    expect(parsearValorMarkup('<secao numerar="falsae"><p>x</p></secao>')![0].numerado).toBe(true);
    expect(parsearValorMarkup('<secao numerar="falso"><p>x</p></secao>')![0].numerado).toBe(true);
    expect(parsearValorMarkup('<secao numerar="true"><p>x</p></secao>')![0].numerado).toBe(true);
  });

  it('analisarNiveisDosBlocos conta só as linhas sem <secao>', () => {
    const blocos = parsearValorMarkup('lead\n<secao><p>a</p></secao>\ntexto solto')!;
    // "lead" é a primeira linha (inline); "texto solto" é a irmã que consome número.
    expect(analisarNiveisDosBlocos(blocos)).toEqual({ nivelBase: 1, consumidores: 1 });
  });
});


describe('markup do valor da variável — quebras de linha', () => {
  // Mesma regra do `dividirEmLinhas` do XML normal: cada linha vira um bloco
  // (numerado pelo contexto) e linhas vazias são descartadas.
  it('quebra simples separa as linhas', () => {
    const blocos = parsearValorMarkup('<p>linha 1\nlinha 2</p>')!;
    expect(blocos).toHaveLength(2);
    expect(blocos.map(b => b.runs.map(r => r.texto).join(''))).toEqual(['linha 1', 'linha 2']);
    expect(blocos.every(b => b.numerado)).toBe(true);
  });

  it('linhas vazias são ignoradas', () => {
    const blocos = parsearValorMarkup('<p>um\n\n\ndois</p>')!;
    expect(blocos.map(b => b.runs.map(r => r.texto).join(''))).toEqual(['um', 'dois']);
  });

  it('<br> separa como uma quebra de linha', () => {
    const blocos = parsearValorMarkup('<p>antes<br>depois</p>')!;
    expect(blocos.map(b => b.runs.map(r => r.texto).join(''))).toEqual(['antes', 'depois']);
  });

  it('remove a indentação que sobrou no começo da nova linha', () => {
    const blocos = parsearValorMarkup('<p>a\n    b</p>')!;
    expect(blocos.map(b => b.runs.map(r => r.texto).join(''))).toEqual(['a', 'b']);
  });
});

describe('markup do valor da variável — <lista> e <item>', () => {
  const valor = `<lista tipo="letra">
    <item>der causa à inexecução parcial do contrato;</item>
    <item>der causa à inexecução total do contrato;</item>
  </lista>`;

  it('cada <item> vira um bloco recuado, com rótulo local alpha', () => {
    const blocos = parsearValorMarkup(valor)!;
    expect(blocos.map(b => b.runs.map(r => r.texto).join(''))).toEqual([
      'der causa à inexecução parcial do contrato;',
      'der causa à inexecução total do contrato;',
    ]);
    expect(blocos.every(b => b.lista && b.emSecao && b.tipo === 'alpha' && b.nivel === 1)).toBe(true);
    // Lista numerada: sem marcador literal (o rótulo a./b. é contado no render).
    expect(blocos.every(b => b.marcador === undefined)).toBe(true);
  });

  it('lista sem tipo usa marcador de bolinha', () => {
    const blocos = parsearValorMarkup('<lista><item>um</item><item>dois</item></lista>')!;
    expect(blocos.map(b => b.marcador)).toEqual(['•', '•']);
    expect(blocos.every(b => b.lista && b.tipo === 'numero')).toBe(true);
  });

  it('lista numerada="true" numera 1., 2. (tipo numero, sem bolinha)', () => {
    const blocos = parsearValorMarkup('<lista numerada="true"><item>um</item></lista>')!;
    expect(blocos[0].tipo).toBe('numero');
    expect(blocos[0].marcador).toBeUndefined();
  });

  it('aceita romano e romano_maiusculo', () => {
    expect(parsearValorMarkup('<lista tipo="romano"><item>um</item></lista>')![0].tipo).toBe('romano');
    expect(parsearValorMarkup('<lista tipo="romano_maiusculo"><item>um</item></lista>')![0].tipo).toBe(
      'romano-maiusculo'
    );
  });

  it('itens de lista não consomem a numeração do documento', () => {
    expect(contarQuebrasNumeradas(valor)).toBe(0);
    // Já a linha irmã depois da lista continua consumindo um número.
    expect(contarQuebrasNumeradas(`${valor}\nlinha irmã`)).toBe(1);
  });

  it('lista aninhada acrescenta um nível de recuo', () => {
    const blocos = parsearValorMarkup(
      '<lista tipo="letra"><item>um<lista tipo="romano"><item>um.a</item></lista></item></lista>'
    )!;
    expect(blocos.map(b => b.nivel)).toEqual([1, 2]);
  });

  it('texto ao redor da lista continua sendo bloco normal', () => {
    const blocos = parsearValorMarkup(`antes ${valor} depois`)!;
    expect(blocos[0].lista).toBeUndefined();
    expect(blocos[0].emSecao).toBe(false);
    expect(blocos[blocos.length - 1].runs[0].texto).toBe('depois');
  });
});
