// @vitest-environment jsdom
// Tabela com células mescladas (colspan/rowspan) precisa sair com a mesma grade no
// Word e no PDF. Antes o Word montava cada <td> como uma célula independente e
// perdia a mesclagem (sem w:gridSpan / w:vMerge), enquanto o PDF já respeitava.
// Este teste renderiza a tabela pelo DocumentViewer, exporta o .docx e lê o
// word/document.xml de volta para conferir a grade mesclada.

import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { render } from '@testing-library/react';
import { DocumentViewer } from '../components/DocumentViewer';
import type { AstNode } from '../types';
import { exportarParaWord } from './wordExporter';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

const estrutura = { grupos: [], campos: {} };

function celula(texto: string, atributos?: Record<string, string>): AstNode {
  return {
    tipo: 'celula',
    ...(atributos ? { atributos } : {}),
    filhos: [{ tipo: 'texto', texto }],
  };
}

function linha(...celulas: AstNode[]): AstNode {
  return { tipo: 'linha', filhos: celulas };
}

function montar(tabela: AstNode): HTMLElement {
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

async function abrirDocumentoWord(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const arquivo = zip.file('word/document.xml');
  if (!arquivo) throw new Error('word/document.xml ausente no .docx');
  return arquivo.async('string');
}

function linhasDaTabela(xml: string): string[] {
  const tabela = xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/);
  if (!tabela) throw new Error('nenhuma <w:tbl> no document.xml');
  return [...tabela[0].matchAll(/<w:tr>([\s\S]*?)<\/w:tr>/g)].map(m => m[1]);
}

function contarCelulas(linhaXml: string): number {
  return [...linhaXml.matchAll(/<w:tc>/g)].length;
}

afterEach(() => {
  document.body.innerHTML = '';
});

const tabelaMesclada: AstNode = {
  tipo: 'tabela',
  filhos: [
    // Linha 0: célula mesclada na horizontal (colspan=2) + uma célula comum.
    linha(celula('Horizontal', { colspan: '2' }), celula('C')),
    // Linha 1: célula mesclada na vertical (rowspan=2) + duas células comuns.
    linha(celula('Vertical', { rowspan: '2' }), celula('D'), celula('E')),
    // Linha 2: a primeira coluna está coberta pelo rowspan da linha 1.
    linha(celula('F'), celula('G')),
  ],
};

describe('tabela com células mescladas no Word', () => {
  it('emite w:gridSpan para o colspan', async () => {
    const documento = montar(tabelaMesclada);
    const xml = await abrirDocumentoWord(await exportarParaWord(documento, 'mesclada.docx'));

    expect(xml).toContain('<w:gridSpan w:val="2"/>');
    // O texto da célula mesclada continua na célula de origem.
    expect(xml).toContain('Horizontal');
  });

  it('emite w:vMerge restart/continue para o rowspan', async () => {
    const documento = montar(tabelaMesclada);
    const xml = await abrirDocumentoWord(await exportarParaWord(documento, 'mesclada.docx'));

    expect(xml).toContain('<w:vMerge w:val="restart"/>');
    expect(xml).toContain('<w:vMerge w:val="continue"/>');
    expect(xml).toContain('Vertical');
  });

  it('mantém a grade retangular com o número correto de células por linha', async () => {
    const documento = montar(tabelaMesclada);
    const xml = await abrirDocumentoWord(await exportarParaWord(documento, 'mesclada.docx'));
    const linhas = linhasDaTabela(xml);

    expect(linhas).toHaveLength(3);
    // Linha 0: Horizontal (ocupa 2 colunas) + C  -> 2 células físicas.
    expect(contarCelulas(linhas[0])).toBe(2);
    // Linha 1: Vertical + D + E.
    expect(contarCelulas(linhas[1])).toBe(3);
    // Linha 2: continuação do rowspan (coluna 0) + F + G.
    expect(contarCelulas(linhas[2])).toBe(3);

    // A continuação do rowspan vive na 3ª linha e não repete o texto.
    expect(linhas[2]).toContain('<w:vMerge w:val="continue"/>');
    const terceiraSemTextoVertical = linhas[2].includes('Vertical');
    expect(terceiraSemTextoVertical).toBe(false);
  });
});
