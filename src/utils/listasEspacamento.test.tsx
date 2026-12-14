// @vitest-environment jsdom
// Ritmo da <lista> do modelo: tem de ser o MESMO do parágrafo e dos subitens do
// valor (`<secao>`/`<lista>`), que é a referência do documento (item 7.24):
// fonte do corpo, itens em linhas consecutivas, recuo de 0,5 cm e 2 pt/4 pt de
// espaçamento por item (6 pt entre um item e o seguinte, 6 pt entre parágrafos).

import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { render } from '@testing-library/react';
import { DocumentViewer } from '../components/DocumentViewer';
import { DOCUMENT_THEME } from '../constants/documentTheme';
import { calcularRecuoHierarquicoCm, cmParaPt, cmParaTwip } from './domDocumentExtractor';
import { exportarParaWord } from './wordExporter';
import { exportarParaPdf } from './pdfExporter';
import type { AstNode } from '../types';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

const estrutura = { grupos: [], campos: {} };

const conteudo: AstNode = {
  tipo: 'conteudo',
  filhos: [
    {
      tipo: 'secao',
      atributos: { titulo: 'CONDUTAS' },
      filhos: [
        { tipo: 'p', filhos: [{ tipo: 'texto', texto: 'Decorrem de infração as condutas:' }] },
        {
          tipo: 'lista',
          atributos: { tipo: 'letra' },
          filhos: [
            { tipo: 'item', filhos: [{ tipo: 'texto', texto: 'der causa à inexecução parcial do contrato;' }] },
            { tipo: 'item', filhos: [{ tipo: 'texto', texto: 'der causa à inexecução total do contrato;' }] },
          ],
        } as AstNode,
        { tipo: 'p', filhos: [{ tipo: 'texto', texto: 'E ainda este parágrafo.' }] },
      ],
    },
  ],
};

function montar(): HTMLElement {
  render(
    <div id="documento-visualizado">
      <DocumentViewer
        conteudo={conteudo}
        dados={{}}
        estrutura={estrutura}
        ultimoCampoAlterado={null}
        versaoCampoAlterado={0}
        origemCampoAlterado={null}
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

function paragrafoComTexto(xml: string, termo: string): string {
  const paragrafos = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || [];
  const encontrado = paragrafos.find(p => p.includes(termo));
  if (!encontrado) throw new Error(`Parágrafo com "${termo}" não encontrado`);
  return encontrado;
}

afterEach(() => {
  document.body.innerHTML = '';
  delete (window as unknown as { pdfMake?: unknown }).pdfMake;
});

describe('espaçamento da <lista> do modelo', () => {
  it('tela: fonte e entrelinha do corpo, sem folga extra dentro da lista', () => {
    const documento = montar();
    const lista = documento.querySelector<HTMLElement>('ol, ul');
    expect(lista).not.toBeNull();

    // Fonte do corpo (1rem × fontScale) e entrelinha do parágrafo.
    expect(lista!.style.fontSize).toBe('1rem');
    expect(lista!.className).toContain('leading-relaxed');
    // Antes/depois como um parágrafo; nada de space-y entre itens.
    expect(lista!.className).toContain('my-2');
    expect(lista!.className).not.toContain('my-3');
    expect(lista!.className).not.toContain('space-y-');
    // Recuo de 0,5 cm, o mesmo do Word/PDF.
    // 0,5 cm de recuo + espaço do marcador: o marcador fica na coluna de 0,5 cm
    // e o texto depois dele (mesmo desenho do Word/PDF).
    const ind = DOCUMENT_THEME.margins.indentation;
    // 1,05 cm em px (96 dpi) = recuo de 0,5 cm + espaço do marcador. O jsdom
    // normaliza o calc() para px, então comparamos a medida.
    expect(parseFloat(lista!.style.paddingLeft.replace('calc(', ''))).toBeCloseTo(
      ((ind.listIndentCm + ind.listMarkerOffsetCm) / 2.54) * 96,
      1
    );

    // O item não acrescenta margem/padding vertical (o gap é só a entrelinha).
    const item = lista!.querySelector('li')!;
    expect(item.className).not.toMatch(/\bmy-0?\.?\d/);
    expect(item.className).not.toMatch(/\bpy-/);
  });

  it('Word: item com o espaçamento do parágrafo e recuo de 0,5 cm', async () => {
    const documento = montar();
    const blob = await exportarParaWord(documento, 'listas-espaco.docx', {
      ativarNumeracaoDocumento: true,
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    const item = paragrafoComTexto(xml, 'der causa à inexecução parcial do contrato;');
    const antes = DOCUMENT_THEME.spacing.list.beforePt * 20; // pt → twips
    const depois = DOCUMENT_THEME.spacing.list.afterPt * 20;

    expect(antes).toBe(40); // 2 pt
    expect(depois).toBe(80); // 4 pt — o mesmo par do parágrafo
    expect(item).toContain(`w:before="${antes}"`);
    expect(item).toContain(`w:after="${depois}"`);
    expect(item).toContain(`<w:ind w:left="${cmParaTwip(DOCUMENT_THEME.margins.indentation.listIndentCm)}"/>`);

    // A lista respira igual ao parágrafo seguinte.
    const paragrafo = paragrafoComTexto(xml, 'E ainda este parágrafo.');
    expect(paragrafo).toContain(`w:before="${antes}"`);
    expect(paragrafo).toContain(`w:after="${depois}"`);
  });

  it('PDF: margem [0,5 cm, 2 pt, 0, 4 pt] — a mesma do item de <secao> do valor', async () => {
    let docDefinition: { content?: Array<{ ol?: unknown; ul?: unknown; margin?: number[] }> } | null = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: typeof docDefinition) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    const documento = montar();
    await exportarParaPdf(documento, 'listas-espaco.pdf');

    const lista = (docDefinition?.content || []).find(i => Boolean(i.ol || i.ul));
    expect(lista).toBeDefined();
    const margem = lista!.margin || [];
    expect(margem[0]).toBeCloseTo(cmParaPt(DOCUMENT_THEME.margins.indentation.listIndentCm), 1);
    expect(margem[1]).toBe(DOCUMENT_THEME.spacing.list.beforePt);
    expect(margem[3]).toBe(DOCUMENT_THEME.spacing.list.afterPt);
  });
});

describe('recuo da lista: sempre texto + 0,5 cm', () => {
  // Lista dentro de uma seção que já tem recuo (nível 3): o recuo da seção SOMA.
  const conteudoAninhado: AstNode = {
    tipo: 'conteudo',
    filhos: [
      {
        tipo: 'secao',
        atributos: { titulo: 'NIVEL1' },
        filhos: [
          {
            tipo: 'secao',
            atributos: { titulo: 'NIVEL2' },
            filhos: [
              {
                tipo: 'secao',
                atributos: { titulo: 'NIVEL3' },
                filhos: [
                  { tipo: 'p', filhos: [{ tipo: 'texto', texto: 'Texto da seção nível 3.' }] },
                  {
                    tipo: 'lista',
                    atributos: { tipo: 'letra' },
                    filhos: [
                      { tipo: 'item', filhos: [{ tipo: 'texto', texto: 'item aninhado' }] },
                    ],
                  } as AstNode,
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  function montarCom(conteudo: AstNode): HTMLElement {
    render(
      <div id="documento-visualizado">
        <DocumentViewer
          conteudo={conteudo}
          dados={{}}
          estrutura={estrutura}
          ultimoCampoAlterado={null}
          versaoCampoAlterado={0}
          origemCampoAlterado={null}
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

  function montarAninhado(): HTMLElement {
    return montarCom(conteudoAninhado);
  }

  it('tela: a lista soma 0,5 cm ao recuo da seção (não desconta)', () => {
    const documento = montarAninhado();
    const lista = documento.querySelector<HTMLElement>('ol, ul');
    expect(lista).not.toBeNull();
    // O recuo absoluto da lista é o recuo do CONTEÚDO da seção (nível 4 = 1 cm)
    // mais 0,5 cm; o container já acumula 0,5 cm, então a tela desconta a base
    // via `--edm-secao-indent` e soma o restante — o mesmo cálculo do Word/PDF.
    const ind = DOCUMENT_THEME.margins.indentation;
    expect(lista!.style.paddingLeft).toBe(
      `calc(${calcularRecuoHierarquicoCm(4)}cm - var(--edm-secao-indent, 0cm) + ${ind.listIndentCm}cm + ${ind.listMarkerOffsetCm}cm)`
    );
    // Base publicada pela seção nível 3: 0,5 cm (o desconto que evita somar duas vezes).
    expect(
      lista!.closest('[data-word-type="secao-conteudo"]')?.getAttribute('data-word-indent-base-cm')
    ).toBe('0.5');
  });

  // Caso real do TR: 8.1.1 é um parágrafo de seção nível 2; a lista "a–h" fica
  // sob ele. O conteúdo da seção é nível 3 (0,5 cm) e a lista soma outros 0,5 cm.
  const conteudoNivel2: AstNode = {
    tipo: 'conteudo',
    filhos: [
      {
        tipo: 'secao',
        atributos: { titulo: 'INFRAÇÕES E SANÇÕES ADMINISTRATIVAS' },
        filhos: [
          {
            tipo: 'secao',
            filhos: [
              {
                tipo: 'p',
                filhos: [
                  {
                    tipo: 'texto',
                    texto: 'Comete infração administrativa, nos termos da Lei nº 14.133, o Contratado que:',
                  },
                ],
              },
              {
                tipo: 'lista',
                atributos: { tipo: 'letra' },
                filhos: [
                  {
                    tipo: 'item',
                    filhos: [{ tipo: 'texto', texto: 'der causa à inexecução parcial do contrato;' }],
                  },
                ],
              } as AstNode,
            ],
          },
        ],
      },
    ],
  };

  it('tela: lista sob item numerado (8.1.1) fica 0,5 cm além do parágrafo', () => {
    const documento = montarCom(conteudoNivel2);
    const lista = documento.querySelector<HTMLElement>('ol, ul')!;
    const ind = DOCUMENT_THEME.margins.indentation;

    // Conteúdo da seção nível 2 => nível 3 (0,5 cm). A base do container é 0,
    // então a expressão mantém o recuo do conteúdo e soma os 0,5 cm da lista.
    expect(lista.style.paddingLeft).toBe(
      `calc(${calcularRecuoHierarquicoCm(3)}cm - var(--edm-secao-indent, 0cm) + ${ind.listIndentCm}cm + ${ind.listMarkerOffsetCm}cm)`
    );
    expect(
      lista.closest('[data-word-type="secao-conteudo"]')?.getAttribute('data-word-indent-base-cm')
    ).toBe('0');

    // O parágrafo 8.1.1 fica a 0,5 cm; a lista (marcador) a 1,0 cm: +0,5 cm.
    const paragrafo = [...documento.querySelectorAll<HTMLElement>('[data-word-type="paragrafo"]')].find(
      el => (el.textContent || '').includes('Comete infração administrativa')
    );
    expect(paragrafo?.style.marginLeft).toBe(
      `calc(${calcularRecuoHierarquicoCm(3)}cm - var(--edm-secao-indent, 0cm))`
    );
  });

  it('Word: recuo do item = recuo da seção + 0,5 cm', async () => {
    const documento = montarAninhado();

    const blob = await exportarParaWord(documento, 'lista-aninhada.docx', {
      ativarNumeracaoDocumento: true,
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    const recuoDe = (termo: string) => {
      const p = paragrafoComTexto(xml, termo);
      return Number(/<w:ind[^>]*w:left="(\d+)"/.exec(p)?.[1] || 0);
    };
    const recuoParagrafo = recuoDe('Texto da seção nível 3.');
    const recuoItem = recuoDe('item aninhado');

    // A seção já recua; a lista SOMA 0,5 cm (283–284 twips) ao texto da seção.
    expect(recuoParagrafo).toBeGreaterThan(0);
    expect(recuoItem - recuoParagrafo).toBeGreaterThanOrEqual(283);
    expect(recuoItem - recuoParagrafo).toBeLessThanOrEqual(284);
  });

  it('PDF: margem do item = recuo da seção + 0,5 cm', async () => {
    const documento = montarAninhado();

    let docDefinition: {
      content?: Array<{ text?: unknown; ol?: unknown; ul?: unknown; margin?: number[] }>;
    } | null = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: typeof docDefinition) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    await exportarParaPdf(documento, 'lista-aninhada.pdf');

    const conteudoPdf = docDefinition?.content || [];
    const paragrafo = conteudoPdf.find(i =>
      JSON.stringify(i.text || '').includes('Texto da seção nível 3.')
    );
    const lista = conteudoPdf.find(i => Boolean(i.ol || i.ul));
    expect(paragrafo).toBeDefined();
    expect(lista).toBeDefined();

    // Diferença de 0,5 cm (14,17 pt) entre o texto da seção e o marcador da lista.
    expect((lista!.margin?.[0] || 0) - (paragrafo!.margin?.[0] || 0)).toBeCloseTo(
      cmParaPt(DOCUMENT_THEME.margins.indentation.listIndentCm),
      1
    );
  });
});

describe('marcador da lista em negrito (i., II., a., 1., •)', () => {
  const conteudoComListas: AstNode = {
    tipo: 'conteudo',
    filhos: [
      {
        tipo: 'secao',
        atributos: { titulo: 'ROMANOS' },
        filhos: [
          {
            tipo: 'lista',
            atributos: { tipo: 'romano' },
            filhos: [{ tipo: 'item', filhos: [{ tipo: 'texto', texto: 'item romano' }] }],
          } as AstNode,
          {
            tipo: 'lista',
            atributos: { tipo: 'letra' },
            filhos: [{ tipo: 'item', filhos: [{ tipo: 'texto', texto: 'item letra' }] }],
          } as AstNode,
          {
            tipo: 'lista',
            atributos: {},
            filhos: [{ tipo: 'item', filhos: [{ tipo: 'texto', texto: 'item bullet' }] }],
          } as AstNode,
        ],
      },
    ],
  };

  function montarComListas(): HTMLElement {
    render(
      <div id="documento-visualizado">
        <DocumentViewer
          conteudo={conteudoComListas}
          dados={{}}
          estrutura={estrutura}
          ultimoCampoAlterado={null}
          versaoCampoAlterado={0}
          origemCampoAlterado={null}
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

  it('tela: o CSS deixa o ::marker em negrito', async () => {
    const fs = await import('node:fs/promises');
    // Caminho relativo à raiz do projeto (o vitest roda com root = repositório).
    const css = await fs.readFile('src/index.css', 'utf8');
    expect(css).toContain("[data-word-type='lista'] > li::marker");
    expect(css).toMatch(/\[data-word-type='lista'\] > li::marker\s*\{[^}]*font-weight:\s*700/);
  });

  it('Word: os níveis de numeração saem com run em negrito', async () => {
    const documento = montarComListas();
    const blob = await exportarParaWord(documento, 'marcadores.docx', {
      ativarNumeracaoDocumento: true,
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const numbering = await zip.file('word/numbering.xml')!.async('string');
    const niveis = numbering.match(/<w:lvl [^>]*>[\s\S]*?<\/w:lvl>/g) || [];

    const negritoDoFormato = (formato: string) =>
      niveis.some(l => l.includes(`<w:numFmt w:val="${formato}"/>`) && l.includes('<w:b/>'));

    expect(negritoDoFormato('upperRoman')).toBe(true);
    expect(negritoDoFormato('lowerLetter')).toBe(true);
    expect(negritoDoFormato('decimal')).toBe(true);
    // O bullet também usa config própria (com `●` em negrito).
    expect(niveis.some(l => l.includes('<w:numFmt w:val="bullet"/>') && l.includes('●') && l.includes('<w:b/>'))).toBe(true);
  });

  it('PDF: a lista vai em negrito (marcador) e o item volta ao normal', async () => {
    let docDefinition: {
      content?: Array<{ ol?: unknown[]; ul?: unknown[]; bold?: boolean }>;
    } | null = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: typeof docDefinition) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    const documento = montarComListas();
    await exportarParaPdf(documento, 'marcadores.pdf');

    const listas = (docDefinition?.content || []).filter(i => Boolean(i.ol || i.ul));
    expect(listas.length).toBeGreaterThan(0);
    listas.forEach(lista => {
      // O pdfmake aplica o estilo da LISTA no marcador…
      expect(lista.bold).toBe(true);
      // …e o `bold: false` de cada item mantém o texto no peso normal.
      const itens = (lista.ol || lista.ul || []) as Array<{ bold?: boolean }>;
      expect(itens.length).toBeGreaterThan(0);
      itens.forEach(item => expect(item.bold).toBe(false));
    });
  });
});
