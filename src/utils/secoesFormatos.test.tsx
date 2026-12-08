// @vitest-environment jsdom
// Numeração com rótulo não-decimal (`tipo` em <secao> e nos blocos do valor).
// Cobre tela, Word e PDF: o rótulo é escrito pelo renderizador (i., I., a.), então
// o Word não pode aplicar numeração nativa por cima.

import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { render } from '@testing-library/react';
import { DocumentViewer } from '../components/DocumentViewer';
import type { AstNode, FormStructure } from '../types';
import { exportarParaWord } from './wordExporter';
import { exportarParaPdf } from './pdfExporter';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

const estrutura: FormStructure = { grupos: [], campos: {} };

function montar(conteudo: AstNode, dados: Record<string, unknown> = {}) {
  render(
    <div id="documento-visualizado">
      <DocumentViewer
        conteudo={conteudo}
        dados={dados}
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

function conteudoComSecao(tipo: string): AstNode {
  return {
    tipo: 'conteudo',
    filhos: [
      {
        tipo: 'secao',
        atributos: { titulo: 'ANEXO', tipo },
        filhos: [
          { tipo: 'p', filhos: [{ tipo: 'texto', texto: 'Primeiro parágrafo.' }] },
          { tipo: 'p', filhos: [{ tipo: 'texto', texto: 'Segundo parágrafo.' }] },
        ],
      },
    ],
  };
}

describe('<secao tipo="romano"> no XML normal', () => {
  it('rotula o título como i. e os parágrafos como i.1., i.2.', () => {
    const documento = montar(conteudoComSecao('romano'));

    const titulo = documento.querySelector<HTMLElement>('[data-word-type="secao-titulo"]');
    expect(titulo?.textContent).toContain('i.');
    expect(titulo?.getAttribute('data-word-num-literal')).toBeNull(); // marcado no container

    const paragrafos = [...documento.querySelectorAll<HTMLElement>('[data-word-type="paragrafo"]')];
    expect(paragrafos.map(p => p.textContent)).toEqual([
      expect.stringContaining('i.1.'),
      expect.stringContaining('i.2.'),
    ]);
  });

  it('romano-maiusculo usa I., II. e os filhos I.1., I.2.', () => {
    const conteudo: AstNode = {
      tipo: 'conteudo',
      filhos: [
        { tipo: 'secao', atributos: { titulo: 'ANEXO', tipo: 'romano-maiusculo' }, filhos: [] },
        { tipo: 'secao', atributos: { titulo: 'OUTRO', tipo: 'romano-maiusculo' }, filhos: [] },
      ],
    };
    const documento = montar(conteudo);
    const titulos = [...documento.querySelectorAll<HTMLElement>('[data-word-type="secao-titulo"]')];
    expect(titulos.map(t => t.textContent?.trim())).toEqual([
      expect.stringContaining('I.'),
      expect.stringContaining('II.'),
    ]);
  });

  it('alpha usa a., b., c.', () => {
    const conteudo: AstNode = {
      tipo: 'conteudo',
      filhos: [{ tipo: 'secao', atributos: { titulo: 'ANEXO', tipo: 'alpha' }, filhos: [] }],
    };
    const documento = montar(conteudo);
    const titulo = documento.querySelector<HTMLElement>('[data-word-type="secao-titulo"]');
    expect(titulo?.textContent).toContain('a.');
  });

  it('Word: usa o rótulo literal, sem numeração nativa por cima', async () => {
    const documento = montar(conteudoComSecao('romano-maiusculo'));
    const blob = await exportarParaWord(documento, 'romano.docx', { ativarNumeracaoDocumento: true });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    const titulo = paragrafoComTexto(xml, 'ANEXO');
    expect(titulo).toContain('I.');
    expect(titulo).not.toContain('<w:numPr');

    const parametro = paragrafoComTexto(xml, 'Primeiro parágrafo.');
    expect(parametro).toContain('I.1.');
    expect(parametro).not.toContain('<w:numPr');
  });

  it('PDF: mantém os rótulos romanos', async () => {
    let docDefinition: unknown = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: unknown) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    const documento = montar(conteudoComSecao('romano'));
    await exportarParaPdf(documento, 'romano.pdf');

    const json = JSON.stringify(docDefinition);
    expect(json).toContain('i.');
    expect(json).toContain('i.1.');
  });
});

describe('<secao tipo="romano"> dentro do valor digitado', () => {
  it('rotula i), ii) e I), II) sem consumir a numeração do documento', () => {
    const valor =
      '<secao><p>lead</p>' +
      '<secao tipo="romano"><p>um</p></secao>' +
      '<secao tipo="romano"><p>dois</p></secao>' +
      '<secao tipo="romano-maiusculo"><p>três</p></secao>' +
      '</secao>';

    const documento = montar(
      { tipo: 'conteudo', filhos: [{ tipo: 'secao', atributos: { titulo: 'R' }, filhos: [
        { tipo: 'p', filhos: [{ tipo: 'texto', texto: 'Lista: {{v}}.' }] },
      ] }] },
      { v: valor }
    );
    const quebras = [...documento.querySelectorAll<HTMLElement>('[data-word-type="soft-paragraph-break"]')];

    // O lead também é item de <secao> (subnúmero do parágrafo); os romanos têm rótulo local.
    expect(quebras.map(q => q.getAttribute('data-word-num'))).toEqual(['1.1.1.', 'i)', 'ii)', 'I)']);
    expect(quebras.every(q => q.getAttribute('data-word-num-literal') === 'true')).toBe(true);
  });
});
