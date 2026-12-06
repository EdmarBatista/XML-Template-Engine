// @vitest-environment jsdom
// O parser/formatter dependem de DOMParser, então este arquivo roda em jsdom.

import { describe, expect, it } from 'vitest';
import { criarModeloIntermediario, parseXmlDocument, sanitizarXmlParaParser } from './xmlParser';
import { formatarXmlString } from './xmlFormatter';
import type { AstNode } from '../types';

function textoDoAst(node: AstNode | null | undefined): string {
  if (!node) return '';
  if (node.tipo === 'texto') return node.texto || '';
  return (node.filhos || []).map(textoDoAst).join('');
}

describe('CDATA — o conteúdo literal não se perde', () => {
  it('trata CDATA como texto ao montar o AST', () => {
    const doc = parseXmlDocument(
      '<documento><conteudo><p><![CDATA[a & b < c]]></p></conteudo></documento>'
    );
    const modelo = criarModeloIntermediario(doc);
    expect(textoDoAst(modelo.conteudo)).toBe('a & b < c');
  });

  it('não aplica regras de entidades dentro de CDATA ao sanitizar', () => {
    const saida = sanitizarXmlParaParser('<p><![CDATA[a & b &nbsp;]]></p>');
    expect(saida).toContain('<![CDATA[a & b &nbsp;]]>');
  });

  it('não aplica regras de entidades dentro de comentários ao sanitizar', () => {
    const saida = sanitizarXmlParaParser('<p><!-- R&D &nbsp; --></p>');
    expect(saida).toContain('<!-- R&D &nbsp; -->');
  });

  it('mantém a seção CDATA na formatação e na ida e volta', () => {
    const original = '<documento><conteudo><p><![CDATA[x & y]]></p></conteudo></documento>';
    const formatado = formatarXmlString(original);
    expect(formatado).toContain('<![CDATA[x & y]]>');

    const doc = parseXmlDocument(formatado);
    const modelo = criarModeloIntermediario(doc);
    expect(textoDoAst(modelo.conteudo)).toBe('x & y');
  });
});
