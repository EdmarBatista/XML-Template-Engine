// @vitest-environment jsdom
// Regressão do docx 9.21.0: a referência de numeração de cada seção com
// `reiniciar="true"` precisa existir no `numbering.config`, senão o Packer lança
// erro ao empacotar o .docx.
import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { exportarParaWord } from './wordExporter';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('exportação Word — seções com reiniciar além de 20', () => {
  it('gera o .docx com 25 reinícios sem referência de numeração inexistente', async () => {
    const secoes = Array.from({ length: 25 }, (_, i) => `
      <div data-word-type="secao" data-word-level="1" data-word-numerar="true"
           data-word-numerar-efetivo="true" data-word-reiniciar="true">
        <h3 data-word-type="secao-titulo" data-word-level="0" data-word-numerar="true">
          <span data-word-num="true">${i + 1}. </span>SEÇÃO ${i + 1}
        </h3>
        <div data-word-type="secao-conteudo">
          <div data-word-type="paragrafo" data-word-level="2" data-word-numerado="true">
            <span data-word-num="true">${i + 1}.1. </span>Texto da seção ${i + 1}
          </div>
        </div>
      </div>`).join('');

    document.body.innerHTML = `<div id="documento-visualizado">${secoes}</div>`;
    const el = document.getElementById('documento-visualizado')!;

    const blob = await exportarParaWord(el, 'reinicios.docx', {
      ativarNumeracaoDocumento: true,
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('Texto da seção 25');
  });
});
