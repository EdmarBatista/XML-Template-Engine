// @vitest-environment jsdom
// Tag no valor preenchido: <secao> (numerada ou numerar="false") vira subitem do
// parágrafo e <b>/<i>/<u> viram formatação — na tela e nos dois exportadores.
// Os exportadores leem o DOM renderizado, então este teste cobre o caminho inteiro:
// parser do valor → renderer → document.xml (DOCX) e docDefinition (PDF).

import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { render } from '@testing-library/react';
import { DocumentViewer } from '../components/DocumentViewer';
import type { AstNode, FormStructure } from '../types';
import { exportarParaWord } from './wordExporter';
import { exportarParaPdf } from './pdfExporter';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

const VALOR_COM_TAGS = [
  '<secao><p>entrega e aceite do levantamento cadastral</p></secao>',
  '<secao numerar="false"><p>texto sem número</p></secao>',
  '<secao><p>versão <b>preliminar</b> e <i>final</i> com <u>ART</u></p></secao>',
].join('');

const estrutura: FormStructure = {
  grupos: [],
  campos: {
    periodo_faturamento: {
      id: 'periodo_faturamento',
      label: 'Período ou eventos de faturamento',
      tipo: 'textarea',
    },
  },
};

const conteudo: AstNode = {
  tipo: 'conteudo',
  filhos: [
    {
      tipo: 'secao',
      atributos: { titulo: 'RECEBIMENTO' },
      filhos: [
        {
          tipo: 'p',
          filhos: [{ tipo: 'texto', texto: 'Faturamento: {{periodo_faturamento}}.' }],
        },
      ],
    },
  ],
};

function montarDocumento(
  valor: string = VALOR_COM_TAGS,
  dadosExtra: Record<string, unknown> = {},
  campoFocadoDoc: { id: string; timestamp: number; origem?: string } | null = null
) {
  render(
    <div id="documento-visualizado">
      <DocumentViewer
        conteudo={conteudo}
        dados={{ periodo_faturamento: valor, ...dadosExtra }}
        estrutura={estrutura}
        ultimoCampoAlterado={null}
        versaoCampoAlterado={0}
        origemCampoAlterado={null}
        campoFocadoDoc={campoFocadoDoc}
        onFocusField={vi.fn()}
        onUpdateField={vi.fn()}
        numeracaoAtiva
        edicaoInline={false}
        irParaCampoAtivo={false}
        deslocarDocumento={false}
        variaveisVermelhasWord={false}
        zoom={100}
        modoA4
      />
    </div>
  );

  const documento = document.getElementById('documento-visualizado');
  if (!documento) throw new Error('#documento-visualizado não renderizado');
  return documento;
}

async function textoDoDocx(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const xml = await zip.file('word/document.xml')!.async('string');
  return (xml.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || [])
    .map(t => t.replace(/<[^>]+>/g, ''))
    .join('');
}

/** Run (w:r) que contém o texto informado — para conferir a formatação aplicada. */
function runComTexto(xml: string, termo: string): string {
  const runs = xml.match(/<w:r>[\s\S]*?<\/w:r>/g) || [];
  const encontrado = runs.find(r => r.includes(termo));
  if (!encontrado) throw new Error(`Run com "${termo}" não encontrado no document.xml`);
  return encontrado;
}

/** Parágrafo (w:p) que contém o texto informado. */
function paragrafoComTexto(xml: string, termo: string): string {
  const paragrafos = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || [];
  const encontrado = paragrafos.find(p => p.includes(termo));
  if (!encontrado) throw new Error(`Parágrafo com "${termo}" não encontrado no document.xml`);
  return encontrado;
}

afterEach(() => {
  document.body.innerHTML = '';
  delete (window as unknown as { pdfMake?: unknown }).pdfMake;
});

describe('valor de variável com tags — renderização', () => {
  it('quebra em subitens: numerado, sem número e numerado', () => {
    const documento = montarDocumento();
    const quebras = [...documento.querySelectorAll<HTMLElement>('[data-word-type="soft-paragraph-break"]')];

    // <secao> no valor = subitem do parágrafo (1.1.1, 1.1.2…); o sem número fica sem.
    expect(quebras).toHaveLength(3);
    expect(quebras.map(q => q.getAttribute('data-word-num'))).toEqual(['1.1.1.', '', '1.1.2.']);
  });

  it('formata negrito, itálico e sublinhado dentro do bloco', () => {
    const documento = montarDocumento();
    expect(documento.querySelector('strong')?.textContent).toBe('preliminar');
    expect(documento.querySelector('em')?.textContent).toBe('final');
    expect(documento.querySelector('u')?.textContent).toBe('ART');
  });

  it('não mostra as tags como texto na tela', () => {
    const documento = montarDocumento();
    expect(documento.textContent || '').not.toContain('<secao');
    expect(documento.textContent || '').not.toContain('<b>');
  });
});

describe('valor de variável com tags — exportação', () => {
  it('Word: mantém textos, formatação e as quebras de linha', async () => {
    const documento = montarDocumento();
    const blob = await exportarParaWord(documento, 'markup.docx');

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    const texto = await textoDoDocx(blob);
    expect(texto).toContain('entrega e aceite do levantamento cadastral');
    expect(texto).toContain('texto sem número');
    expect(texto).toContain('preliminar');
    expect(texto).not.toContain('<secao');

    expect(runComTexto(xml, 'preliminar')).toContain('<w:b/>');
    expect(runComTexto(xml, 'final')).toContain('<w:i/>');
    expect(runComTexto(xml, 'ART')).toContain('<w:u ');

    // Numeração por texto (padrão do exportador, `ativarNumeracaoDocumento: false`):
    // o bloco de <secao numerar="false"> sai sem run de número.
    const temRunDeNumero = (p: string) => /<w:t[^>]*>\d+(?:\.\d+)*\.\s*<\/w:t>/.test(p);
    expect(temRunDeNumero(paragrafoComTexto(xml, 'entrega e aceite do levantamento cadastral'))).toBe(true);
    expect(temRunDeNumero(paragrafoComTexto(xml, 'texto sem número'))).toBe(false);
    expect(temRunDeNumero(paragrafoComTexto(xml, 'preliminar'))).toBe(true);
  });

  it('Word com numeração nativa: numerar="false" não recebe numPr', async () => {
    const documento = montarDocumento();
    const blob = await exportarParaWord(documento, 'markup-numerado.docx', {
      ativarNumeracaoDocumento: true,
    });

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    // Com <secao> no valor, o parágrafo usa rótulos literais (subnúmero não existe no
    // numbering.xml) — nenhum chunk recebe numPr.
    const primeiro = paragrafoComTexto(xml, 'entrega e aceite do levantamento cadastral');
    expect(primeiro).not.toContain('<w:numPr');
    expect(primeiro).toContain('1.1.1.');
    expect(paragrafoComTexto(xml, 'texto sem número')).not.toContain('<w:numPr');
    expect(paragrafoComTexto(xml, 'preliminar')).toContain('1.1.2.');
  });

  it('PDF: mantém textos e os runs formatados', async () => {
    let docDefinition: unknown = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: unknown) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    const documento = montarDocumento();
    await exportarParaPdf(documento, 'markup.pdf');

    const json = JSON.stringify(docDefinition);
    expect(json).toContain('entrega e aceite do levantamento cadastral');
    expect(json).toContain('texto sem número');
    expect(json).toContain('preliminar');
    expect(json).toContain('"bold":true');
    expect(json).toContain('"italics":true');
    expect(json).toContain('"decoration":["underline"]');
    expect(json).not.toContain('<secao');
  });
});

describe('valor com tags — formatação estendida', () => {
  const VALOR_FORMATOS =
    '<secao><p><s>riscado</s> <mark>marca</mark> <sup>sup</sup> <sub>sub</sub> ' +
    '<cor cor="#dc2626">vermelho</cor></p></secao>';

  it('renderiza riscado, marca, sobrescrito, subscrito e cor', () => {
    const documento = montarDocumento(VALOR_FORMATOS);

    expect(documento.querySelector('s')?.textContent).toBe('riscado');
    expect(documento.querySelector('mark')?.textContent).toBe('marca');
    expect(documento.querySelector('sup')?.textContent).toBe('sup');
    expect(documento.querySelector('sub')?.textContent).toBe('sub');
    const colorido = documento.querySelector<HTMLElement>('[data-cor="#dc2626"]');
    expect(colorido?.textContent).toBe('vermelho');
    // A tela precisa pintar de fato (style), não só publicar data-cor para o export.
    expect(colorido?.style.color).toBe('rgb(220, 38, 38)');
  });

  it('Word: exporta strike, highlight, vertAlign e color', async () => {
    const documento = montarDocumento(VALOR_FORMATOS);
    const blob = await exportarParaWord(documento, 'formatos.docx');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    expect(runComTexto(xml, 'riscado')).toContain('<w:strike/>');
    expect(runComTexto(xml, 'marca')).toContain('<w:highlight w:val="yellow"/>');
    expect(runComTexto(xml, 'sup')).toContain('<w:vertAlign w:val="superscript"/>');
    expect(runComTexto(xml, 'sub')).toContain('<w:vertAlign w:val="subscript"/>');
    expect(runComTexto(xml, 'vermelho')).toContain('<w:color w:val="DC2626"/>');
  });

  it('PDF: exporta strike, marca, sup/sub e cor', async () => {
    let docDefinition: unknown = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: unknown) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    const documento = montarDocumento(VALOR_FORMATOS);
    await exportarParaPdf(documento, 'formatos.pdf');

    const json = JSON.stringify(docDefinition);
    expect(json).toContain('"decoration":["lineThrough"]');
    expect(json).toContain('"background":"yellow"');
    expect(json).toContain('"sup":true');
    expect(json).toContain('"sub":true');
    expect(json).toContain('"color":"#DC2626"');
  });
});

describe('valor com tags — <secao tipo="alpha">', () => {
  const VALOR_ALPHA =
    '<secao tipo="alpha"><p>primeiro</p></secao>' +
    '<secao tipo="alpha"><p>segundo</p></secao>' +
    '<secao tipo="alpha"><p>terceiro</p></secao>';

  it('rotula a), b) e marca o rótulo como literal', () => {
    const documento = montarDocumento(VALOR_ALPHA);
    const quebras = [...documento.querySelectorAll<HTMLElement>('[data-word-type="soft-paragraph-break"]')];

    expect(quebras).toHaveLength(3);
    expect(quebras.map(q => q.getAttribute('data-word-num'))).toEqual(['a)', 'b)', 'c)']);
    expect(quebras.every(q => q.getAttribute('data-word-num-literal') === 'true')).toBe(true);
  });

  it('Word com numeração nativa: usa o rótulo literal e não aplica numPr', async () => {
    const documento = montarDocumento(VALOR_ALPHA);
    const blob = await exportarParaWord(documento, 'alpha.docx', { ativarNumeracaoDocumento: true });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    const segundo = paragrafoComTexto(xml, 'segundo');
    expect(segundo).not.toContain('<w:numPr');
    expect(segundo).toContain('b)');
  });
});

describe('valor com tags — interpolação de outra variável', () => {
  it('mostra o valor resolvido na tela e no DOCX', async () => {
    const documento = montarDocumento('Faturamento em {{prazo}} dias', { prazo: 30 });
    expect(documento.textContent).toContain('Faturamento em 30 dias');
    expect(documento.textContent).not.toContain('{{prazo}}');

    const blob = await exportarParaWord(documento, 'interp.docx');
    const texto = await textoDoDocx(blob);
    expect(texto).toContain('Faturamento em 30 dias');
  });

  it('resolve dentro de bloco com markup', () => {
    const documento = montarDocumento(
      '<secao><p>entrega em {{prazo}} dias</p></secao><secao><p>{{nome}}</p></secao>',
      { prazo: 30, nome: 'Fulano' }
    );
    expect(documento.textContent).toContain('entrega em 30 dias');
    expect(documento.textContent).toContain('Fulano');
  });
});

describe('valor com tags — <secao> aninhada (subníveis)', () => {
  const VALOR_NINHO =
    '<secao><p>lead</p>' +
    '<secao><p>a</p></secao>' +
    '<secao><p>b</p></secao>' +
    '<secao><p>c</p><secao><p>c1</p></secao></secao>' +
    '</secao>';

  it('numera os itens e dá subnúmero + recuo ao aninhado', () => {
    const documento = montarDocumento(VALOR_NINHO);
    const quebras = [...documento.querySelectorAll<HTMLElement>('[data-word-type="soft-paragraph-break"]')];

    expect(quebras.map(q => q.getAttribute('data-word-num'))).toEqual([
      '1.1.1.', '1.1.1.1.', '1.1.1.2.', '1.1.1.3.', '1.1.1.3.1.',
    ]);

    // Item de <secao> fica um degrau abaixo do parágrafo (0,5 cm por nível).
    expect(quebras.map(q => q.getAttribute('data-word-indent-cm'))).toEqual(['0.5', '1', '1', '1', '1.5']);
    expect(quebras.every(q => q.getAttribute('data-word-num-literal') === 'true')).toBe(true);

    const recuado = [...documento.querySelectorAll<HTMLElement>('span[style*="margin-left"]')];
    expect(recuado.map(e => e.style.marginLeft)).toEqual(['0.5cm', '1cm', '1cm', '1cm', '1.5cm']);
    expect(recuado[0].textContent).toContain('lead');
  });

  it('Word: aplica recuo ao bloco aninhado e mantém o rótulo literal', async () => {
    const documento = montarDocumento(VALOR_NINHO);
    const blob = await exportarParaWord(documento, 'ninho.docx', { ativarNumeracaoDocumento: true });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    const indentDe = (p: string) => {
      const m = /<w:ind[^>]*w:left="(\d+)"/.exec(p);
      return m ? Number(m[1]) : 0;
    };

    // Base: o primeiro bloco do valor (sem recuo). O parágrafo do item "c" usa
    // numeração nativa, então o texto "1.4." não aparece nele — só no subnível.
    const base = paragrafoComTexto(xml, 'lead');
    const filho = paragrafoComTexto(xml, 'c1');

    expect(indentDe(base)).toBe(284); // 0,5 cm
    expect(indentDe(filho)).toBe(851); // 0,5 + 1,0 cm
    // Subnúmero não existe no numbering.xml: sai como texto, sem numPr.
    expect(base).not.toContain('<w:numPr');
    expect(filho).not.toContain('<w:numPr');
    expect(filho).toContain('1.1.1.3.1.');
  });

  it('PDF: divide o parágrafo e recua o bloco aninhado', async () => {
    let docDefinition: { content?: Array<{ text?: unknown; margin?: number[] }> } | null = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: typeof docDefinition) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    const documento = montarDocumento(VALOR_NINHO);
    await exportarParaPdf(documento, 'ninho.pdf');

    const itens = docDefinition?.content || [];
    const itemCom = (termo: string) =>
      itens.find(i => JSON.stringify(i.text).includes(termo));

    const pai = itemCom('lead');
    const filho = itemCom('c1');

    expect(pai, 'bloco do item pai não encontrado').toBeDefined();
    expect(filho, 'bloco do subnível não encontrado').toBeDefined();
    expect(filho!.margin![0]).toBeGreaterThan(pai!.margin![0]);

    // O subnúmero sai uma vez só (já foi duplicado no PDF).
    const ocorrencias = (JSON.stringify(docDefinition).match(/1\.1\.1\.3\.1\./g) || []).length;
    expect(ocorrencias).toBe(1);
  });
});

describe('valor com tags — quebras de linha', () => {
  // Igual ao XML normal: cada linha não-vazia vira uma linha do documento (numerada
  // pelo contexto) e linhas em branco são ignoradas.
  const VALOR =
    '<secao><p>(i) um</p></secao>\n\n(v) análise.\nA contratada.\n\nO cronograma físico.';

  it('cada linha vira um item numerado; linha vazia é ignorada', () => {
    const documento = montarDocumento(VALOR);
    const quebras = [...documento.querySelectorAll<HTMLElement>('[data-word-type="soft-paragraph-break"]')];

    expect(quebras.map(q => q.getAttribute('data-word-num'))).toEqual(['1.1.1.', '1.2.', '1.3.', '1.4.']);

    const texto = documento.textContent || '';
    expect(texto).toContain('(v) análise.');
    expect(texto).toContain('A contratada.');
    expect(texto).toContain('O cronograma físico.');
    // A quebra virou linha de verdade: nada de texto corrido com quebra embutida.
    expect(documento.textContent || '').not.toContain(String.fromCharCode(10));
  });

  it('Word: cada linha vira um parágrafo próprio, sem <w:br/> no meio', async () => {
    const documento = montarDocumento(VALOR);
    const blob = await exportarParaWord(documento, 'quebras.docx', {
      ativarNumeracaoDocumento: true,
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    expect(paragrafoComTexto(xml, 'A contratada.')).not.toContain('<w:br/>');
    expect(paragrafoComTexto(xml, 'O cronograma físico.')).not.toContain('<w:br/>');
    // O parágrafo usa rótulos literais (tem <secao>), então sem numPr.
    expect(paragrafoComTexto(xml, 'A contratada.')).not.toContain('<w:numPr');
    expect(paragrafoComTexto(xml, 'A contratada.')).toContain('1.3.');
  });
});

describe('valor com parágrafos separados por linha em branco', () => {
  it('numera cada parágrafo dentro de um único <p> (caso descricao_solucao)', () => {
    const valor =
      '<secao><p>Primeiro parágrafo.\n\nSegundo parágrafo.\n\nTerceiro parágrafo.</p></secao>';
    const documento = montarDocumento(valor);
    const quebras = [...documento.querySelectorAll<HTMLElement>('[data-word-type="soft-paragraph-break"]')];

    expect(quebras.map(q => q.getAttribute('data-word-num'))).toEqual(['1.1.1.', '1.1.2.', '1.1.3.']);
    const texto = documento.textContent || '';
    expect(texto).toContain('Primeiro parágrafo.');
    expect(texto).toContain('Segundo parágrafo.');
    expect(texto).toContain('Terceiro parágrafo.');
  });
});

describe('valor com <lista> e <item>', () => {
  const VALOR_LISTA = [
    'Decorrem de infração as condutas:',
    '<lista tipo="letra">',
    '  <item>der causa à inexecução parcial do contrato;</item>',
    '  <item>ensejar o retardamento da execução;</item>',
    '</lista>',
  ].join('\n');

  it('tela: itens com rótulo literal a./b., recuados 0,5 cm', () => {
    const documento = montarDocumento(VALOR_LISTA);
    const quebras = [...documento.querySelectorAll<HTMLElement>('[data-word-type="soft-paragraph-break"]')];

    expect(quebras.map(q => q.getAttribute('data-word-num'))).toEqual(['a.', 'b.']);
    expect(quebras.every(q => q.getAttribute('data-word-num-literal') === 'true')).toBe(true);
    expect(quebras.map(q => q.getAttribute('data-word-indent-cm'))).toEqual(['0.5', '0.5']);
    // As tags não vazam como texto.
    expect(documento.textContent || '').not.toContain('<lista');
    expect(documento.textContent || '').not.toContain('<item>');
  });

  it('Word: item recuado 0,5 cm, rótulo literal e espaçamento de parágrafo', async () => {
    const documento = montarDocumento(VALOR_LISTA);
    const blob = await exportarParaWord(documento, 'lista-valor.docx', {
      ativarNumeracaoDocumento: true,
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    const item = paragrafoComTexto(xml, 'der causa à inexecução parcial do contrato;');
    expect(item).toContain('<w:ind w:left="284"/>');
    // 2 pt antes / 4 pt depois — o ritmo do parágrafo (não 4/6, como era a lista).
    expect(item).toContain('w:before="40"');
    expect(item).toContain('w:after="80"');
    // Rótulo literal: nada de numeração nativa por cima.
    expect(item).not.toContain('<w:numPr');
    expect(item).toContain('a.');
    expect(paragrafoComTexto(xml, 'ensejar o retardamento da execução;')).toContain('b.');
  });

  it('PDF: item com a mesma margem de 0,5 cm (14,17 pt)', async () => {
    let docDefinition: { content?: Array<{ text?: unknown; margin?: number[] }> } | null = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: typeof docDefinition) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    const documento = montarDocumento(VALOR_LISTA);
    await exportarParaPdf(documento, 'lista-valor.pdf');

    const itens = (docDefinition?.content || []).filter(i =>
      JSON.stringify(i.text || '').includes('der causa à inexecução parcial')
    );
    expect(itens).toHaveLength(1);
    expect(itens[0].margin?.[0]).toBeCloseTo(14.17, 1);
  });
});

describe('ritmo do valor igual ao da <lista>', () => {
  const VALOR_CRONOGRAMA = [
    'O cronograma deverá abranger as etapas:',
    '<secao tipo="alpha">reunião inicial e análise da documentação disponibilizada;',
    'vistoria técnica e diagnóstico das Áreas 01 e 02;</secao>',
  ].join('\n');

  it('o marcador da quebra não desenha linha vazia entre os itens', () => {
    const documento = montarDocumento(VALOR_CRONOGRAMA);
    const quebras = [
      ...documento.querySelectorAll<HTMLElement>('[data-word-type="soft-paragraph-break"]'),
    ];

    // Cada item de bloco tem o seu marcador (o Word/PDF leem os data-word-*),
    // mas ele tem altura zero: o item seguinte já é um bloco.
    expect(quebras.length).toBeGreaterThan(0);
    quebras.forEach(q => {
      expect(q.style.display).toBe('block');
      expect(parseFloat(q.style.height || '0')).toBe(0);
      expect(parseFloat(q.style.lineHeight || '0')).toBe(0);
      expect(q.querySelector('br')).not.toBeNull();
    });
  });

  it('o destaque do campo pinta também os itens de bloco (verde visível)', () => {
    const documento = montarDocumento(VALOR_CRONOGRAMA, {}, {
      id: 'periodo_faturamento',
      timestamp: Date.now(),
      origem: 'painel',
    });

    const variavel = documento.querySelector<HTMLElement>('[data-vars="periodo_faturamento"]');
    expect(variavel?.className).toContain('emerald');

    // Os itens são `display:block` dentro de um span inline: sem a classe neles,
    // o fundo verde do span externo não apareceria atrás dos itens.
    const itens = [...(variavel?.querySelectorAll<HTMLElement>(':scope > span[style*="block"]') || [])].filter(
      el => el.getAttribute('data-word-type') !== 'soft-paragraph-break'
    );
    expect(itens.length).toBeGreaterThan(0);
    itens.forEach(item => expect(item.className).toContain('emerald'));
  });
});
