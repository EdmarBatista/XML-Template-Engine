// Regressão: duas entradas com o mesmo nome ("TR_PPCI_UL_Contagem.xml") no seletor de
// templates. A identidade do modelo é id/conteúdo (dois homônimos com conteúdos
// diferentes são modelos distintos), então o seletor desambigua o NOME — sem apagar nada.

import { describe, expect, it } from 'vitest';
import {
  desambiguarNomesDeTemplates,
  indiceTemplatePorNome,
  nomeComSufixo,
  nomeDoModeloNoJson,
  nomeLivreNaLista,
  normalizarNomeTemplate,
} from './templates';
import type { TemplateItem } from '../types';

const tpl = (id: string, nome: string): TemplateItem =>
  ({ id, nome, xml: `<documento id="${id}"/>`, categoria: 'Personalizados' }) as TemplateItem;

describe('normalizarNomeTemplate', () => {
  it('ignora caixa, espaços e a extensão opcional', () => {
    expect(normalizarNomeTemplate('  TR_PPCI_UL_Contagem.XML ')).toBe('tr_ppci_ul_contagem.xml');
    expect(normalizarNomeTemplate('TR_PPCI_UL_Contagem')).toBe('tr_ppci_ul_contagem.xml');
    expect(normalizarNomeTemplate('')).toBe('');
  });
});

describe('indiceTemplatePorNome', () => {
  const lista = [tpl('a', 'Modelo A.xml'), tpl('b', 'TR_PPCI_UL_Contagem.xml')];

  it('acha pelo nome, sem depender do conteúdo', () => {
    expect(indiceTemplatePorNome(lista, 'tr_ppci_ul_contagem')).toBe(1);
    expect(indiceTemplatePorNome(lista, 'TR_PPCI_UL_Contagem.xml')).toBe(1);
  });

  it('devolve -1 quando não existe', () => {
    expect(indiceTemplatePorNome(lista, 'Outro.xml')).toBe(-1);
    expect(indiceTemplatePorNome(lista, '')).toBe(-1);
  });
});

describe('nomeComSufixo', () => {
  it('coloca o sufixo antes da extensão', () => {
    expect(nomeComSufixo('TR_PPCI.xml', 2)).toBe('TR_PPCI (2).xml');
    expect(nomeComSufixo('SemExtensao', 3)).toBe('SemExtensao (3).xml');
  });
});

describe('nomeLivreNaLista', () => {
  const lista = [tpl('a', 'TR_PPCI_UL_Contagem.xml'), tpl('b', 'Modelo A.xml')];

  it('mantém o nome quando está livre', () => {
    expect(nomeLivreNaLista(lista, 'Novo Modelo.xml')).toBe('Novo Modelo.xml');
  });

  it('sufixa quando o nome já existe (inclusive por caixa/extensão)', () => {
    expect(nomeLivreNaLista(lista, 'TR_PPCI_UL_Contagem.xml')).toBe('TR_PPCI_UL_Contagem (2).xml');
    expect(nomeLivreNaLista(lista, 'tr_ppci_ul_contagem')).toBe('tr_ppci_ul_contagem (2).xml');
  });

  it('pula para (3) quando (2) também está ocupado', () => {
    const ocupada = [...lista, tpl('c', 'TR_PPCI_UL_Contagem (2).xml')];
    expect(nomeLivreNaLista(ocupada, 'TR_PPCI_UL_Contagem.xml')).toBe(
      'TR_PPCI_UL_Contagem (3).xml'
    );
  });
});

describe('desambiguarNomesDeTemplates', () => {
  it('renomeia as duplicatas mantendo a primeira e sem apagar ninguém', () => {
    const lista = [
      tpl('novo', 'TR_PPCI_UL_Contagem.xml'),
      tpl('outro', 'Modelo A.xml'),
      tpl('antigo', 'tr_ppci_ul_contagem.xml'),
    ];

    const ajustada = desambiguarNomesDeTemplates(lista);

    expect(ajustada.map(t => t.nome)).toEqual([
      'TR_PPCI_UL_Contagem.xml',
      'Modelo A.xml',
      'tr_ppci_ul_contagem (2).xml',
    ]);
    // Os ids (e portanto os dados preenchidos de cada modelo) continuam intactos.
    expect(ajustada.map(t => t.id)).toEqual(['novo', 'outro', 'antigo']);
  });

  it('não mexe numa lista sem duplicatas', () => {
    const lista = [tpl('a', 'A.xml'), tpl('b', 'B.xml')];
    expect(desambiguarNomesDeTemplates(lista)).toEqual(lista);
  });

  it('duas duplicatas viram (2) e (3)', () => {
    const lista = [tpl('1', 'X.xml'), tpl('2', 'X.xml'), tpl('3', 'X.xml')];
    expect(desambiguarNomesDeTemplates(lista).map(t => t.nome)).toEqual([
      'X.xml',
      'X (2).xml',
      'X (3).xml',
    ]);
  });
});

describe('nomeDoModeloNoJson', () => {
  it('lê o campo xml do payload exportado', () => {
    expect(nomeDoModeloNoJson({ xml: ' TR_PPCI_UL_Contagem.xml ', dados: {} })).toBe(
      'TR_PPCI_UL_Contagem.xml'
    );
  });

  it('devolve vazio quando não há o campo (payload puro ou inválido)', () => {
    expect(nomeDoModeloNoJson({ objeto: 'x' })).toBe('');
    expect(nomeDoModeloNoJson({ xml: 42 })).toBe('');
    expect(nomeDoModeloNoJson('texto')).toBe('');
    expect(nomeDoModeloNoJson(null)).toBe('');
    expect(nomeDoModeloNoJson([{ xml: 'x.xml' }])).toBe('');
  });
});
