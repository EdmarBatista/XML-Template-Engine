// @vitest-environment jsdom
// Entrelinha do Word: o corpo do documento deve usar a MESMA entrelinha do PDF
// (typography.lineHeights.body = 1,35 => w:line="324"). Antes caía em 1,15
// (lineHeights.table), deixando o Word mais apertado que a tela e o PDF. As
// células de tabela continuam compactas (1,15 => w:line="276").

import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { exportarParaWord } from './wordExporter';
import { DOCUMENT_THEME } from '../constants/documentTheme';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

async function abrirDocumentoWord(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const arquivo = zip.file('word/document.xml');
  if (!arquivo) throw new Error('word/document.xml ausente no .docx');
  return arquivo.async('string');
}

function paragrafoComTexto(xml: string, texto: string): string {
  const ocorrencia = xml.indexOf(texto);
  if (ocorrencia < 0) throw new Error(`Parágrafo "${texto}" não encontrado no document.xml`);
  const aberturas = [...xml.slice(0, ocorrencia).matchAll(/<w:p(?:\s[^>]*)?>/g)];
  const inicio = aberturas.length > 0 ? aberturas[aberturas.length - 1].index! : 0;
  const fim = xml.indexOf('</w:p>', ocorrencia);
  return xml.slice(inicio, fim + '</w:p>'.length);
}

/** Valor de `w:line` (em twips de 240/linha) usado para comparar com a entrelinha. */
function entrelinhaWord(xml: string, texto: string): number | null {
  const paragrafo = paragrafoComTexto(xml, texto);
  const linha = paragrafo.match(/<w:spacing[^>]*w:line="(\d+)"/);
  if (!linha) return null;
  return Number(linha[1]) / 240;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('entrelinha do Word', () => {
  it('o corpo usa a entrelinha do corpo (1,35), não a de tabela (1,15)', async () => {
    document.body.innerHTML = `
      <div id="documento-visualizado">
        <p data-word-type="paragrafo" data-word-align="justificar">Parágrafo do corpo</p>
        <table><tr><td>Célula da tabela</td></tr></table>
      </div>`;
    const documento = document.getElementById('documento-visualizado') as HTMLElement;
    const xml = await abrirDocumentoWord(await exportarParaWord(documento, 'entrelinha.docx'));

    const corpo = entrelinhaWord(xml, 'Parágrafo do corpo');
    expect(corpo).toBeCloseTo(DOCUMENT_THEME.typography.lineHeights.body, 5);
    expect(corpo).toBeCloseTo(1.35, 5);
    // Valor bruto gravado no XML: 1,35 * 240 = 324.
    expect(paragrafoComTexto(xml, 'Parágrafo do corpo')).toContain('w:line="324"');

    // As células de tabela continuam com a entrelinha compacta do tema (1,15 -> 276).
    const celula = entrelinhaWord(xml, 'Célula da tabela');
    expect(celula).toBeCloseTo(DOCUMENT_THEME.typography.lineHeights.table, 5);
    expect(paragrafoComTexto(xml, 'Célula da tabela')).toContain('w:line="276"');
  });
});
