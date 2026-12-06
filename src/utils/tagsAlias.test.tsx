// @vitest-environment jsdom
// Renderiza o preview React e verifica que os aliases inline não perdem texto.

import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DocumentViewer } from '../components/DocumentViewer';
import { criarModeloIntermediario, parseXmlDocument } from './xmlParser';

function montar(xml: string) {
  const doc = parseXmlDocument(xml);
  const modelo = criarModeloIntermediario(doc);
  return render(
    <DocumentViewer
      conteudo={modelo.conteudo}
      dados={modelo.dados}
      estrutura={modelo.formulario}
      ultimoCampoAlterado={null}
      versaoCampoAlterado={0}
      origemCampoAlterado={null}
      onFocusField={vi.fn()}
      onUpdateField={vi.fn()}
      numeracaoAtiva={false}
      edicaoInline={false}
      irParaCampoAtivo={false}
      deslocarDocumento={false}
      variaveisVermelhasWord={false}
      zoom={100}
      modoA4
    />
  );
}

describe('Tags inline (aliases e sub/sobrescrito) mantêm o texto', () => {
  const xml =
    '<documento><conteudo><p>' +
    '<strong>Forte</strong> e <em>Itálico</em> ' +
    '<sup>2</sup><sub>1</sub> ' +
    '<del>Riscado</del> e <b>Negrito</b> e <i>Enfase</i>' +
    '</p></conteudo></documento>';

  it('preserva todo o texto do parágrafo', () => {
    const { container } = montar(xml);
    const texto = container.textContent || '';
    expect(texto).toContain('Forte');
    expect(texto).toContain('Itálico');
    expect(texto).toContain('Riscado');
    expect(texto).toContain('Negrito');
    expect(texto).toContain('Enfase');
    expect(texto).toContain('2');
    expect(texto).toContain('1');
  });

  it('emite as tags/formatos corretos para cada alias', () => {
    const { container } = montar(xml);

    expect(container.querySelector('strong')?.textContent).toBe('Forte');
    expect(container.querySelector('em')?.textContent).toBe('Itálico');
    // del é normalizado para <s> (line-through)
    expect(container.querySelector('s')?.textContent).toBe('Riscado');

    const sup = container.querySelector('sup');
    const sub = container.querySelector('sub');
    expect(sup?.textContent).toBe('2');
    expect(sub?.textContent).toBe('1');
    expect(sup?.className).toContain('align-super');
    expect(sub?.className).toContain('align-sub');
  });
});
