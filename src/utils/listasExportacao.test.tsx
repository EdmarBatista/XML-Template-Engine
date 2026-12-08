// @vitest-environment jsdom
// Listas no Word: (a) o sufixo do número precisa ser igual ao da tela/PDF ("1."),
// não "1)" nos tipos romano/letra; (b) o recuo da lista deve acompanhar a seção
// que a contém — uma lista dentro de uma seção aninhada fica mais recuada que a
// mesma lista na raiz, exatamente como no PDF (recuoSecao > 0 ? recuoSecao : 0,5cm).

import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { exportarParaWord } from './wordExporter';
import { DOCUMENT_THEME } from '../constants/documentTheme';
import { calcularRecuoHierarquicoCm, cmParaTwip } from './domDocumentExtractor';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

async function abrirArquivoWord(blob: Blob, caminho: string): Promise<string> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const arquivo = zip.file(caminho);
  if (!arquivo) throw new Error(`${caminho} não encontrado no .docx`);
  return arquivo.async('string');
}

async function abrirDocumentoWord(blob: Blob): Promise<string> {
  return abrirArquivoWord(blob, 'word/document.xml');
}

function paragrafoComTexto(xml: string, texto: string): string {
  const ocorrencia = xml.indexOf(texto);
  if (ocorrencia < 0) throw new Error(`Parágrafo "${texto}" não encontrado no document.xml`);
  const aberturas = [...xml.slice(0, ocorrencia).matchAll(/<w:p(?:\s[^>]*)?>/g)];
  const inicio = aberturas.length > 0 ? aberturas[aberturas.length - 1].index! : 0;
  const fim = xml.indexOf('</w:p>', ocorrencia);
  return xml.slice(inicio, fim + '</w:p>'.length);
}

function recuoWord(xml: string, texto: string): number {
  const paragrafo = paragrafoComTexto(xml, texto);
  const recuo = paragrafo.match(/<w:ind[^>]*w:left="(\d+)"/);
  return recuo ? Number(recuo[1]) : 0;
}

/** Lista na raiz e a mesma lista dentro de uma seção (nível 4 => conteúdo nível 5). */
function montarDocumentoComListas(): HTMLElement {
  document.body.innerHTML = `
    <div id="documento-visualizado">
      <ol data-word-type="lista"><li>Item raiz</li></ol>
      <div data-word-type="secao" data-word-level="4"
           data-word-numerar="true" data-word-numerar-efetivo="true" data-word-reiniciar="false">
        <div data-word-type="secao-conteudo">
          <ol data-word-type="lista"><li>Item na seção</li></ol>
        </div>
      </div>
    </div>`;
  return document.getElementById('documento-visualizado') as HTMLElement;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('listas no Word', () => {
  it('usa o mesmo sufixo "1." da tela/PDF (sem ")" nos tipos romano e letra)', async () => {
    const documento = montarDocumentoComListas();
    const blob = await exportarParaWord(documento, 'listas.docx');
    const numbering = await abrirArquivoWord(blob, 'word/numbering.xml');

    // Nenhum nível de lista pode terminar com ")" (era o caso de romano/letra).
    expect(numbering).not.toContain('%1)');
    // O template decimal padrão continua sendo "1.".
    expect(numbering).toContain('<w:lvlText w:val="%1."/>');
    // Os formatos romano e letra continuam definidos (só o sufixo mudou).
    expect(numbering).toContain('<w:numFmt w:val="upperRoman"/>');
    expect(numbering).toContain('<w:numFmt w:val="lowerLetter"/>');
  });

  it('a lista dentro de uma seção soma o recuo da seção (texto + 0,5 cm)', async () => {
    const documento = montarDocumentoComListas();
    const xml = await abrirDocumentoWord(await exportarParaWord(documento, 'listas.docx'));

    const recuoRaiz = recuoWord(xml, 'Item raiz');
    const recuoSecao = recuoWord(xml, 'Item na seção');

    // Raiz: texto (0 cm) + 0,5 cm.
    expect(recuoRaiz).toBe(cmParaTwip(DOCUMENT_THEME.margins.indentation.listIndentCm));
    // Dentro da seção o recuo da seção SOMA: nível 5 => 1,5 cm + 0,5 cm.
    expect(recuoSecao).toBe(
      cmParaTwip(
        calcularRecuoHierarquicoCm(5) + DOCUMENT_THEME.margins.indentation.listIndentCm
      )
    );
    expect(recuoSecao).toBeGreaterThan(recuoRaiz);
  });
});
