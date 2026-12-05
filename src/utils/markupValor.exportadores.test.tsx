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

function montarDocumento() {
  render(
    <div id="documento-visualizado">
      <DocumentViewer
        conteudo={conteudo}
        dados={{ periodo_faturamento: VALOR_COM_TAGS }}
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

    expect(quebras).toHaveLength(2);
    // O bloco <secao numerar="false"> não consome número da hierarquia.
    expect(quebras[0].getAttribute('data-word-num')).toBe('');
    // Já o bloco <secao> seguinte recebe o próximo número.
    expect(quebras[1].getAttribute('data-word-num')).toMatch(/\d/);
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

    expect(paragrafoComTexto(xml, 'entrega e aceite do levantamento cadastral')).toContain('<w:numPr');
    expect(paragrafoComTexto(xml, 'texto sem número')).not.toContain('<w:numPr');
    expect(paragrafoComTexto(xml, 'preliminar')).toContain('<w:numPr');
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
