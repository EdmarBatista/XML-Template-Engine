// @vitest-environment jsdom
// Tabela sem <cabecalho> não tem cabeçalho: a 1ª linha é dado comum. Antes o Word e o
// PDF promoviam a 1ª linha a cabeçalho (negrito, fundo e repetição entre páginas).

import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { render } from '@testing-library/react';
import { DocumentViewer } from '../components/DocumentViewer';
import type { AstNode } from '../types';
import { exportarParaWord } from './wordExporter';
import { exportarParaPdf } from './pdfExporter';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

const estrutura = { grupos: [], campos: {} };

function celula(texto: string): AstNode {
  return { tipo: 'celula', filhos: [{ tipo: 'texto', texto }] };
}

function linha(...textos: string[]): AstNode {
  return { tipo: 'linha', filhos: textos.map(celula) };
}

function montar(tabela: AstNode) {
  render(
    <div id="documento-visualizado">
      <DocumentViewer
        conteudo={{ tipo: 'conteudo', filhos: [tabela] }}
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

afterEach(() => {
  document.body.innerHTML = '';
  delete (window as unknown as { pdfMake?: unknown }).pdfMake;
});

describe('tabela sem <cabecalho>', () => {
  const semCabecalho: AstNode = {
    tipo: 'tabela',
    filhos: [linha('A', 'B'), linha('C', 'D')],
  };

  it('Word: não marca a primeira linha como cabeçalho', async () => {
    const documento = montar(semCabecalho);
    const blob = await exportarParaWord(documento, 'sem-cabecalho.docx');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    // O docx sempre escreve o elemento; desligado vem `w:val="off"`.
    expect(xml).not.toMatch(/<w:tblHeader\s*\/>/);
    expect(xml).not.toContain('w:tblHeader w:val="on"');
  });

  it('PDF: não repete a primeira linha entre páginas', async () => {
    let docDefinition: { content?: Array<{ table?: { headerRows?: number } }> } | null = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: typeof docDefinition) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    const documento = montar(semCabecalho);
    await exportarParaPdf(documento, 'sem-cabecalho.pdf');

    const tabela = (docDefinition?.content || []).find(i => i.table)?.table;
    expect(tabela).toBeDefined();
    expect(tabela!.headerRows).toBeUndefined();
  });
});

describe('tabela com <cabecalho>', () => {
  const comCabecalho: AstNode = {
    tipo: 'tabela',
    filhos: [
      { tipo: 'cabecalho', filhos: [linha('Coluna 1', 'Coluna 2')] },
      linha('A', 'B'),
    ],
  };

  it('Word e PDF continuam repetindo o cabeçalho', async () => {
    let docDefinition: { content?: Array<{ table?: { headerRows?: number } }> } | null = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: typeof docDefinition) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

    const documento = montar(comCabecalho);
    const blob = await exportarParaWord(documento, 'com-cabecalho.docx');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toMatch(/<w:tblHeader\s*\/>/);

    // O mesmo documento não pode ser exportado duas vezes (o teste acima já consumiu a
    // prévia); renderizamos de novo para o PDF.
    document.body.innerHTML = '';
    const documentoPdf = montar(comCabecalho);
    await exportarParaPdf(documentoPdf, 'com-cabecalho.pdf');
    const tabela = (docDefinition?.content || []).find(i => i.table)?.table;
    expect(tabela?.headerRows).toBe(1);
  });
});
