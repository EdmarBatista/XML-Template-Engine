// @vitest-environment jsdom
// Regressões da auditoria: comentários do Word eram lidos e descartados, conteúdo
// depois de </conteudo> sumia do modelo, e aspas tipográficas em atributo quebravam
// o documento inteiro.

import { describe, expect, it } from 'vitest';
import { criarModeloIntermediario, parseXmlDocument } from './xmlParser';

function modelo(xml: string) {
  return criarModeloIntermediario(parseXmlDocument(xml), 'modelo.xml');
}

describe('modelo intermediário — comentários do Word', () => {
  it('preserva <comentarios> no modelo', () => {
    const m = modelo(
      '<documento><formulario><input id="a"/></formulario><conteudo><p>a</p></conteudo>' +
        '<comentarios><comentario id="c1"><trecho>a</trecho><texto>revisar</texto></comentario></comentarios></documento>'
    );

    expect(m.comentarios).toEqual([{ id: 'c1', trecho: 'a', texto: 'revisar' }]);
  });
});

describe('modelo intermediário — conteúdo fora de <conteudo>', () => {
  it('inclui os parágrafos que ficaram depois do fechamento', () => {
    const m = modelo(
      '<documento><formulario></formulario><conteudo><p>dentro</p></conteudo><p>fora</p></documento>'
    );

    const textos = JSON.stringify(m.conteudo);
    expect(textos).toContain('dentro');
    expect(textos).toContain('fora');
  });
});

describe('entidades tipográficas em atributo', () => {
  it('não quebram o parse e preservam as aspas no valor', () => {
    const m = modelo(
      '<documento><formulario></formulario><conteudo>' +
        '<p titulo="diz &ldquo;oi&rdquo; e &lsquo;tchau&rsquo;">x</p></conteudo></documento>'
    );

    const p = (m.conteudo.filhos || []).find(n => n.tipo === 'p');
    expect(p?.atributos?.titulo).toBe('diz \u201Coi\u201D e \u2018tchau\u2019');
  });
});
