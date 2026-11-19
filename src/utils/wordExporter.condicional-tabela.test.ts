// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { exportarParaWord } from './wordExporter';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

async function textoDoDocx(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const xml = await zip.file('word/document.xml')!.async('string');
  return (xml.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || [])
    .map(t => t.replace(/<[^>]+>/g, ''))
    .join('\n');
}

afterEach(() => { document.body.innerHTML = ''; });

describe('exportação Word — bloco condicional com tabela', () => {
  it('preserva título, parágrafos e as duas tabelas', async () => {
    document.body.innerHTML = `
      <div id="documento-visualizado">
        <div data-vars="x" data-word-conditional="true">
          <h2 data-word-type="subtitulo">TÍTULO DO BLOCO</h2>
          <div data-word-type="paragrafo">TEXTO ANTES</div>
          <div data-vars="t" data-word-type="tabela-container">
            <table><tbody><tr><td>TABELA 1</td></tr></tbody></table>
          </div>
          <div data-word-type="paragrafo">TEXTO DEPOIS</div>
          <div data-vars="t2" data-word-type="tabela-container">
            <table><tbody><tr><td>TABELA 2</td></tr></tbody></table>
          </div>
        </div>
      </div>`;
    const el = document.getElementById('documento-visualizado')!;
    const blob = await exportarParaWord(el, 'condicional-tabela.docx');
    const texto = await textoDoDocx(blob);
    for (const termo of ['TÍTULO DO BLOCO', 'TEXTO ANTES', 'TABELA 1', 'TEXTO DEPOIS', 'TABELA 2']) {
      expect(texto).toContain(termo);
    }
    expect(texto.indexOf('TEXTO DEPOIS')).toBeLessThan(texto.indexOf('TABELA 2'));
  });
});
