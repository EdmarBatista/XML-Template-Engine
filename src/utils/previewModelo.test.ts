// @vitest-environment jsdom
// Regressão: no modo JSON (Dados) da edição lado a lado o código XML do painel está
// vazio. Interpretá-lo zerava o formulário e a barra lateral exibia
// "Nenhum campo configurado".

import { describe, expect, it } from 'vitest';
import { criarModeloIntermediario, parseXmlDocument } from './xmlParser';
import { calcularPreviewModelo } from './previewModelo';

const XML_BASE = `<documento>
  <formulario>
    <grupo titulo="Dados">
      <input id="nome" label="Nome"/>
    </grupo>
  </formulario>
  <conteudo>
    <p>Olá, {{nome}}.</p>
  </conteudo>
</documento>`;

const modeloBase = criarModeloIntermediario(parseXmlDocument(XML_BASE), 'modelo.xml');

describe('calcularPreviewModelo — edição lado a lado', () => {
  it('modo JSON mantém o modelo atual mesmo com o XML do painel vazio', () => {
    const resultado = calcularPreviewModelo({
      isSideBySideEditing: true,
      modo: 'json-dados',
      sideBySideXmlCode: '',
      modelo: modeloBase,
      xmlName: 'modelo.xml',
    });

    expect(resultado).toBe(modeloBase);
    expect(Object.keys(resultado!.formulario.campos)).toEqual(['nome']);
  });

  it('modo XML com código vazio mantém o modelo atual', () => {
    const resultado = calcularPreviewModelo({
      isSideBySideEditing: true,
      modo: 'xml',
      sideBySideXmlCode: '   ',
      modelo: modeloBase,
      xmlName: 'modelo.xml',
    });
    expect(resultado).toBe(modeloBase);
  });

  it('modo XML com código válido devolve a prévia recompilada', () => {
    const xmlNovo = XML_BASE.replace('id="nome" label="Nome"', 'id="nome" label="Nome"')
      .replace('<p>Olá, {{nome}}.</p>', '<p>Outro texto, {{nome}}.</p>');

    const resultado = calcularPreviewModelo({
      isSideBySideEditing: true,
      modo: 'xml',
      sideBySideXmlCode: xmlNovo,
      modelo: modeloBase,
      xmlName: 'modelo.xml',
    });

    expect(resultado).not.toBe(modeloBase);
    expect(Object.keys(resultado!.formulario.campos)).toEqual(['nome']);
  });

  it('fora da edição lado a lado devolve o modelo atual', () => {
    const resultado = calcularPreviewModelo({
      isSideBySideEditing: false,
      modo: 'xml',
      sideBySideXmlCode: '<documento><conteudo><p>x</p></conteudo></documento>',
      modelo: modeloBase,
      xmlName: 'modelo.xml',
    });
    expect(resultado).toBe(modeloBase);
  });
});
