// @vitest-environment jsdom
// formatarXmlString usa DOMParser; validamos o XML gerado reparseando.

import { describe, expect, it } from 'vitest';
import { formatarXmlString } from './xmlFormatter';
import { criarModeloIntermediario, parseXmlDocument } from './xmlParser';
import type { AstNode } from '../types';

function textoDoAst(node: AstNode | null | undefined): string {
  if (!node) return '';
  if (node.tipo === 'texto') return node.texto || '';
  return (node.filhos || []).map(textoDoAst).join('');
}

describe('formatarXmlString — re-escapa texto e atributos (XML sempre bem formado)', () => {
  it('escapa & e < no texto e mantém round-trip', () => {
    const original = '<documento><conteudo><p>R&D e 1 &lt; 2</p></conteudo></documento>';
    const formatado = formatarXmlString(original);

    // O & literal precisa sair escapado, senão o XML fica malformado.
    expect(formatado).toContain('&amp;');
    expect(formatado).not.toContain('R&D ');

    expect(() => parseXmlDocument(formatado)).not.toThrow();
    const doc = parseXmlDocument(formatado);
    expect(textoDoAst(criarModeloIntermediario(doc).conteudo)).toContain('R&D e 1 < 2');
  });

  it('escapa & no atributo e mantém o valor na ida e volta', () => {
    const original =
      '<documento><conteudo><p><a href="http://x/?a=1&amp;b=2">l</a></p></conteudo></documento>';
    const formatado = formatarXmlString(original);

    expect(formatado).toContain('a=1&amp;b=2');

    const doc = parseXmlDocument(formatado);
    expect(doc.querySelector('a')?.getAttribute('href')).toBe('http://x/?a=1&b=2');
  });

  it('não dobra o escape de um & que já era entidade', () => {
    const original = '<documento><conteudo><p>a &amp; b</p></conteudo></documento>';
    const formatado = formatarXmlString(original);

    expect(() => parseXmlDocument(formatado)).not.toThrow();
    const doc = parseXmlDocument(formatado);
    expect(textoDoAst(criarModeloIntermediario(doc).conteudo)).toContain('a & b');
  });
});
