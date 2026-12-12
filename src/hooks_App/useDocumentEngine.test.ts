// @vitest-environment jsdom
// Hook de estado: precisa de renderHook (DOM), mas o LocalStorage é totalmente mockado —
// o que interessa aqui é a ORDEM/COERÊNCIA das decisões do hook, não a persistência real.

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({
  loadCustomTemplates: vi.fn<() => unknown[]>(),
  saveCustomTemplates: vi.fn(),
  getLastTemplateId: vi.fn<() => string | null>(),
  setLastTemplateId: vi.fn(),
  loadFormData: vi.fn<() => Record<string, unknown>>(),
  saveFormDataForTemplate: vi.fn<() => boolean>(),
  clearFormDataForTemplate: vi.fn(),
  loadJsonHistory: vi.fn<() => string | undefined>(),
  saveJsonHistory: vi.fn(),
  removeJsonHistory: vi.fn(),
}));

vi.mock('../services/storageService', () => ({ StorageService: storage }));

import { useDocumentEngine } from './useDocumentEngine';
import { DEFAULT_TEMPLATES } from '../data/defaultTemplates';
import { concatenarXmlsParticionados } from '../utils/xmlParser';
import type { TemplateItem } from '../data/defaultTemplates';

/** Documento mínimo aceito pelo parser (sem campos de formulário). */
const documento = (texto: string) =>
  `<documento><formulario></formulario><conteudo><p>${texto}</p></conteudo></documento>`;

function renderEngine() {
  const showToast = vi.fn();
  const onNovoEstadoGerado = vi.fn();
  const view = renderHook(() => useDocumentEngine({ showToast, onNovoEstadoGerado }));
  return { ...view, showToast, onNovoEstadoGerado };
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.loadCustomTemplates.mockReturnValue([]);
  storage.getLastTemplateId.mockReturnValue(null);
  storage.loadFormData.mockReturnValue({});
  storage.loadJsonHistory.mockReturnValue(undefined);
  storage.saveFormDataForTemplate.mockReturnValue(true);
});

describe('useDocumentEngine — template ativo coerente com a lista', () => {
  it('importar o mesmo nome duas vezes atualiza o modelo e mantém o id (chave dos dados)', () => {
    const { result } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo A.xml', { nome: 'Ana' }));
    const idPrimeiro = result.current.currentTemplate.id;

    expect(result.current.customTemplates).toHaveLength(1);
    // o template ativo é EXATAMENTE o que entrou na lista (antes ficava órfão)
    expect(result.current.customTemplates[0].id).toBe(idPrimeiro);

    // Identidade do import = NOME (caixa/extensão não contam): atualiza o mesmo modelo
    act(() => result.current.carregarXmlEJson(documento('Um editado'), 'modelo a.XML'));

    expect(result.current.customTemplates).toHaveLength(1);
    expect(result.current.currentTemplate.id).toBe(idPrimeiro);
    expect(result.current.customTemplates[0].xml).toBe(documento('Um editado'));
    expect(storage.saveFormDataForTemplate).toHaveBeenLastCalledWith(idPrimeiro, expect.any(Object));
  });

  it('o mesmo XML com outro nome é um modelo novo (identidade é o nome)', () => {
    const { result } = renderEngine();
    const xml = documento('Um');

    act(() => result.current.carregarXmlEJson(xml, 'Modelo A.xml'));
    act(() => result.current.carregarXmlEJson(xml, 'Modelo B.xml'));

    expect(result.current.customTemplates).toHaveLength(2);
    expect(result.current.customTemplates.map(t => t.nome)).toEqual(
      expect.arrayContaining(['Modelo A.xml', 'Modelo B.xml'])
    );
  });

  it('mantém o id ao salvar o XML editado (aplicarNovoXmlEJson)', () => {
    const { result } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo.xml'));
    const id = result.current.currentTemplate.id;

    const editado = documento('Dois');
    act(() => result.current.aplicarNovoXmlEJson(editado, {}, 'Modelo.xml'));

    expect(result.current.customTemplates).toHaveLength(1);
    expect(result.current.currentTemplate.id).toBe(id);
    expect(result.current.rawXml).toBe(editado);
    expect(result.current.customTemplates[0].xml).toBe(editado);
    expect(storage.setLastTemplateId).toHaveBeenLastCalledWith(id);
  });

  it('homônimo com conteúdo diferente ATUALIZA o modelo (regra original restaurada)', () => {
    // Do início até 67d2244 a identidade era o NOME: reimportar o mesmo pacote
    // depois de editá-lo substituía o XML salvo, mantendo id e dados. A auditoria
    // trocou por conteúdo (id/conteúdo) e isso criava um segundo modelo homônimo.
    const { result } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo.xml'));
    const idOriginal = result.current.currentTemplate.id;

    act(() => result.current.carregarXmlEJson(documento('Dois'), 'Modelo.xml'));

    expect(result.current.customTemplates).toHaveLength(1);
    expect(result.current.customTemplates[0].id).toBe(idOriginal);
    expect(result.current.customTemplates[0].xml).toBe(documento('Dois'));
  });

  it('adicionarTemplateSilencioso também casa por nome (atualiza o homônimo)', () => {
    const { result } = renderEngine();

    act(() => result.current.adicionarTemplateSilencioso('Extra.xml', documento('Extra')));
    act(() => result.current.adicionarTemplateSilencioso('Extra.xml', documento('Extra v2')));

    expect(result.current.customTemplates).toHaveLength(1);
    expect(result.current.customTemplates[0].nome).toBe('Extra.xml');
    expect(result.current.customTemplates[0].xml).toBe(documento('Extra v2'));
  });
});

describe('useDocumentEngine — modelo particionado', () => {
  it('guarda as partes junto do XML unificado e as descarta quando o texto vira documento único', () => {
    const { result } = renderEngine();
    const partes = [
      { nome: 'Parte 1.xml', xml: documento('Um'), index: 1 },
      { nome: 'Parte 2.xml', xml: documento('Dois'), index: 2 },
    ];
    const unificado = concatenarXmlsParticionados(partes);

    act(() => result.current.carregarXmlEJson(unificado, 'Partes.xml', undefined, partes));

    expect(result.current.xmlParts).toHaveLength(2);
    expect(result.current.rawXml).toBe(unificado);
    expect(result.current.currentTemplate.xmlParts).toHaveLength(2);

    // edição lado a lado salva o documento unificado: as partes velhas saem de cena
    const editado = documento('Um e dois editados');
    act(() => result.current.aplicarNovoXmlEJson(editado, {}, 'Partes.xml', []));

    expect(result.current.rawXml).toBe(editado);
    expect(result.current.xmlParts).toBeNull();
    expect(result.current.customTemplates[0].xmlParts).toBeUndefined();
    expect(result.current.customTemplates[0].xml).toBe(editado);
  });
});

describe('useDocumentEngine — exclusão de modelo', () => {
  it('apaga XML + dados + histórico JSON do modelo e não deixa template ativo órfão', () => {
    const { result } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo A.xml', { nome: 'Ana' }));
    const alvo = result.current.customTemplates[0] as TemplateItem;

    act(() => result.current.handleRemoveCustomTemplate(alvo, true, true));

    expect(storage.clearFormDataForTemplate).toHaveBeenCalledWith(alvo.id);
    expect(storage.removeJsonHistory).toHaveBeenCalledWith(alvo.nome);
    expect(result.current.customTemplates).toHaveLength(0);
    // volta para um modelo válido em vez de apontar para o que foi apagado
    expect(result.current.currentTemplate.id).toBe(DEFAULT_TEMPLATES[0].id);
  });

  it('"apagar modelo" mantém os dados preenchidos (não limpa o registro por id)', () => {
    const { result } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo A.xml', { nome: 'Ana' }));
    const alvo = result.current.customTemplates[0] as TemplateItem;
    storage.clearFormDataForTemplate.mockClear();

    act(() => result.current.handleRemoveCustomTemplate(alvo, true, false));

    expect(storage.clearFormDataForTemplate).not.toHaveBeenCalled();
    expect(result.current.customTemplates).toHaveLength(0);
  });

  it('"apagar dados" mantém o modelo na lista e zera o JSON dele', () => {
    const { result } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo A.xml', { nome: 'Ana' }));
    const alvo = result.current.customTemplates[0] as TemplateItem;

    act(() => result.current.handleRemoveCustomTemplate(alvo, false, true));

    expect(result.current.customTemplates).toHaveLength(1);
    expect(result.current.customTemplates[0].id).toBe(alvo.id);
    expect(result.current.customTemplates[0].json).toBeUndefined();
  });
});

describe('useDocumentEngine — falha de gravação dos dados', () => {
  it('avisa por toast de erro quando o LocalStorage recusa o preenchimento', () => {
    const { result, showToast } = renderEngine();
    storage.saveFormDataForTemplate.mockReturnValue(false);

    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo A.xml', { nome: 'Ana' }));

    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('NÃO foi salvo'), 'erro');
  });

  it('não avisa erro quando a gravação funciona', () => {
    const { result, showToast } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo A.xml', { nome: 'Ana' }));

    const chamadasComErro = showToast.mock.calls.filter(c => c[1] === 'erro');
    expect(chamadasComErro).toHaveLength(0);
  });
});

describe('useDocumentEngine — reimportar o mesmo pacote', () => {
  it('reimportar depois de editar ATUALIZA o modelo existente (nome e id preservados)', () => {
    const { result } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Um'), 'TR_PPCI.xml'));
    const idOriginal = result.current.currentTemplate.id;

    act(() => result.current.carregarXmlEJson(documento('Dois'), 'TR_PPCI.xml'));

    // Comportamento original (do início até 67d2244): o nome identifica o modelo,
    // então reimportar o pacote atualizado substitui o XML salvo em vez de duplicar.
    expect(result.current.customTemplates).toHaveLength(1);
    expect(result.current.customTemplates[0].id).toBe(idOriginal);
    expect(result.current.customTemplates[0].nome).toBe('TR_PPCI.xml');
    expect(result.current.customTemplates[0].xml).toBe(documento('Dois'));
    expect(result.current.currentTemplate.id).toBe(idOriginal);
  });

  it('a cópia de um modelo nativo também não repete o nome de um customizado', () => {
    const { result } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Custom'), 'Cópia personalizada de Modelo.xml'));
    act(() =>
      result.current.aplicarNovoXmlEJson(documento('Editado'), {}, 'Cópia personalizada de Modelo.xml')
    );

    const nomes = result.current.customTemplates.map(t => t.nome.toLowerCase());
    expect(new Set(nomes).size).toBe(nomes.length);
  });
});

describe('useDocumentEngine — JSON indica o modelo (campo xml)', () => {
  it('abre o modelo citado e aplica o preenchimento nele', () => {
    const { result } = renderEngine();

    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo A.xml'));
    act(() => result.current.carregarXmlEJson(documento('Dois'), 'Modelo B.xml'));
    const alvoB = result.current.customTemplates.find(t => t.nome === 'Modelo B.xml')!;

    // Volta para o A: a aplicação pelo nome precisa TROCAR o modelo aberto.
    const alvoA = result.current.customTemplates.find(t => t.nome === 'Modelo A.xml')!;
    act(() => result.current.handleSelectTemplate(alvoA));
    expect(result.current.xmlName).toBe('Modelo A.xml');

    let aplicou = false;
    act(() => {
      aplicou = result.current.aplicarJsonNoModeloPorNome('Modelo B.xml', { nome: 'Ana' });
    });

    expect(aplicou).toBe(true);
    expect(result.current.xmlName).toBe('Modelo B.xml');
    expect(result.current.currentTemplate.id).toBe(alvoB.id);
    expect(storage.saveFormDataForTemplate).toHaveBeenLastCalledWith(alvoB.id, expect.any(Object));
  });

  it('devolve false quando o modelo citado não existe (o chamador decide o fallback)', () => {
    const { result } = renderEngine();
    act(() => result.current.carregarXmlEJson(documento('Um'), 'Modelo A.xml'));

    let aplicou = true;
    act(() => {
      aplicou = result.current.aplicarJsonNoModeloPorNome('Inexistente.xml', { nome: 'Ana' });
    });

    expect(aplicou).toBe(false);
    expect(result.current.xmlName).toBe('Modelo A.xml');
  });
});
