// @vitest-environment jsdom
// Robustez do parser do formulário: grupos aninhados, ids duplicados,
// tags em maiúsculas, múltiplos <conteudo> e documentos concatenados.

import { describe, expect, it, vi } from 'vitest';
import { criarModeloIntermediario, parseXmlDocument } from './xmlParser';
import type { AstNode } from '../types';

function textoDoAst(node: AstNode | null | undefined): string {
  if (!node) return '';
  if (node.tipo === 'texto') return node.texto || '';
  return (node.filhos || []).map(textoDoAst).join('');
}

function modeloDe(xml: string) {
  return criarModeloIntermediario(parseXmlDocument(xml));
}

describe('extrairCampos — grupos aninhados', () => {
  it('funde os campos de <grupo> aninhados no grupo externo', () => {
    const modelo = modeloDe(
      '<documento><formulario>' +
        '<grupo titulo="A"><input id="x" /><grupo titulo="B"><input id="y" /></grupo></grupo>' +
        '</formulario><conteudo><p>c</p></conteudo></documento>'
    );

    const grupoA = modelo.formulario.grupos.find(g => g.titulo === 'A');
    expect(grupoA?.campos).toEqual(['x', 'y']);
    expect(modelo.formulario.campos.x).toBeTruthy();
    expect(modelo.formulario.campos.y).toBeTruthy();
  });
});

describe('extrairCampos — ids duplicados', () => {
  it('mantém a primeira definição, avisa e não duplica nos grupos', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const modelo = modeloDe(
      '<documento><formulario>' +
        '<input id="a" label="A1" /><input id="a" label="A2" />' +
        '</formulario><conteudo><p>c</p></conteudo></documento>'
    );

    expect(Object.keys(modelo.formulario.campos)).toEqual(['a']);
    expect(modelo.formulario.campos.a.label).toBe('A1');
    expect(modelo.formulario.grupos[0].campos).toEqual(['a']);
    expect(warn).toHaveBeenCalled();

    warn.mockRestore();
  });
});

describe('criarModeloIntermediario — tags em maiúsculas', () => {
  it('reconhece <FORMULARIO>, <CONTEUDO> e campos em caixa alta', () => {
    const modelo = modeloDe(
      '<DOCUMENTO><FORMULARIO><INPUT id="nome" /></FORMULARIO><CONTEUDO><P>Oi</P></CONTEUDO></DOCUMENTO>'
    );

    expect(modelo.formulario.campos.nome).toBeTruthy();
    expect(textoDoAst(modelo.conteudo)).toContain('Oi');
  });
});

describe('criarModeloIntermediario — múltiplos <conteudo>', () => {
  it('funde todos os <conteudo> de um mesmo <documento>', () => {
    const modelo = modeloDe(
      '<documento><formulario><input id="a" /></formulario>' +
        '<conteudo><p>parte um</p></conteudo>' +
        '<conteudo><p>parte dois</p></conteudo></documento>'
    );

    const texto = textoDoAst(modelo.conteudo);
    expect(texto).toContain('parte um');
    expect(texto).toContain('parte dois');
  });
});

describe('parseXmlDocument — documentos concatenados com atributos', () => {
  it('não perde campos quando <formulario> tem atributos', () => {
    const modelo = modeloDe(
      '<documento><formulario titulo="A"><input id="a" /></formulario><conteudo><p>um</p></conteudo></documento>' +
        '<documento><formulario titulo="B"><input id="b" /></formulario><conteudo><p>dois</p></conteudo></documento>'
    );

    expect(modelo.formulario.campos.a).toBeTruthy();
    expect(modelo.formulario.campos.b).toBeTruthy();

    const texto = textoDoAst(modelo.conteudo);
    expect(texto).toContain('um');
    expect(texto).toContain('dois');
  });
});
