// @vitest-environment jsdom
// Irmão de wordExporter.condicional-tabela.test.ts: o mesmo cenário (bloco <if>
// com título, parágrafos e duas tabelas) no exportador PDF. Aqui a verificação é
// feita na docDefinition entregue ao pdfMake, capturada por um mock de window.pdfMake.

import { afterEach, describe, expect, it } from 'vitest';
import { exportarParaPdf } from './pdfExporter';

type Token = { tipo: 'texto' | 'tabela'; texto: string };

const MARCADOR_TABELA = '«TABELA»';

/**
 * Percorre a docDefinition na ordem do documento, coletando os textos e
 * marcando cada nó de tabela — é a ordem que interessa para a regressão
 * (título, parágrafos e as duas tabelas na sequência original).
 */
function achatar(no: unknown, saida: Token[]): void {
  if (no == null) return;
  if (Array.isArray(no)) {
    no.forEach(item => achatar(item, saida));
    return;
  }
  if (typeof no === 'string') {
    saida.push({ tipo: 'texto', texto: no });
    return;
  }
  if (typeof no !== 'object') return;

  const obj = no as Record<string, unknown>;
  if (obj.table) {
    saida.push({ tipo: 'tabela', texto: MARCADOR_TABELA });
    // O conteúdo da tabela fica em `table.body` (matriz de linhas/células).
    achatar((obj.table as { body?: unknown }).body ?? obj.table, saida);
    return;
  }
  if (obj.text !== undefined) {
    achatar(obj.text, saida);
    return;
  }
  for (const chave of ['stack', 'columns', 'ul', 'ol']) {
    if (obj[chave] !== undefined) achatar(obj[chave], saida);
  }
}

/** Texto da docDefinition na ordem do documento, com cada tabela marcada. */
function textoDoPdf(docDefinition: unknown): string {
  const tokens: Token[] = [];
  achatar((docDefinition as { content?: unknown }).content, tokens);
  return tokens.map(t => t.texto).join('\n');
}

afterEach(() => {
  document.body.innerHTML = '';
  delete (window as unknown as { pdfMake?: unknown }).pdfMake;
});

describe('exportação PDF — bloco condicional com tabela', () => {
  it('preserva título, parágrafos e as duas tabelas', async () => {
    let docDefinition: any = null;
    (window as unknown as { pdfMake: unknown }).pdfMake = {
      createPdf: (doc: any) => {
        docDefinition = doc;
        return { download: () => Promise.resolve() };
      },
    };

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
    const el = document.getElementById('documento-visualizado') as HTMLElement;

    await exportarParaPdf(el, 'condicional-tabela.pdf');

    expect(docDefinition, 'docDefinition não capturada').not.toBeNull();
    const texto = textoDoPdf(docDefinition);

    for (const termo of ['TÍTULO DO BLOCO', 'TEXTO ANTES', 'TABELA 1', 'TEXTO DEPOIS', 'TABELA 2']) {
      expect(texto).toContain(termo);
    }

    // As duas tabelas continuam sendo tabelas (e não texto solto) e na ordem original.
    expect(texto.split(MARCADOR_TABELA).length - 1).toBe(2);
    expect(texto.indexOf('TEXTO ANTES')).toBeLessThan(texto.indexOf('TABELA 1'));
    expect(texto.indexOf('TABELA 1')).toBeLessThan(texto.indexOf('TEXTO DEPOIS'));
    expect(texto.indexOf('TEXTO DEPOIS')).toBeLessThan(texto.indexOf('TABELA 2'));
  });
});
