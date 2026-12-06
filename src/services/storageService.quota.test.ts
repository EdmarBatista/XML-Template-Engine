// @vitest-environment jsdom
// `saveFormDataForTemplate` grava em localStorage; o teste força falhas de escrita.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageService } from './storageService';

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  // O serviço avisa em DEV ao engolir um erro de LocalStorage — esperado aqui.
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

/** Simula a cota estourada: é o erro real do navegador quando o LocalStorage enche. */
function estourarCota(): void {
  const erro = new Error('The quota has been exceeded.');
  erro.name = 'QuotaExceededError';
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw erro;
  });
}

describe('saveFormDataForTemplate — reporte de sucesso', () => {
  it('devolve true quando grava de fato', () => {
    expect(StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Um' })).toBe(true);
    expect(StorageService.loadFormData('modelo-1')).toEqual({ nome: 'Um' });
  });

  it('devolve true também ao regravar o mesmo template', () => {
    StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Um' });
    expect(StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Dois' })).toBe(true);
    expect(StorageService.loadFormData('modelo-1')).toEqual({ nome: 'Dois' });
  });
});

describe('saveFormDataForTemplate — falha de cota/erro', () => {
  it('devolve false quando o LocalStorage recusa a escrita', () => {
    estourarCota();

    expect(StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Um' })).toBe(false);
  });

  it('não deixa a exceção escapar para o chamador', () => {
    estourarCota();

    expect(() => StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Um' })).not.toThrow();
  });

  it('não apaga os dados já salvos de outros templates quando a gravação falha', () => {
    StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Um' });

    estourarCota();
    StorageService.saveFormDataForTemplate('modelo-2', { nome: 'Dois' });

    expect(StorageService.loadFormData('modelo-1')).toEqual({ nome: 'Um' });
    expect(StorageService.loadFormData('modelo-2')).toEqual({});
  });

  it('volta a devolver true depois que o armazenamento volta a aceitar escritas', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    setItem.mockImplementationOnce(() => {
      throw new Error('cota temporária');
    });

    expect(StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Um' })).toBe(false);
    expect(StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Um' })).toBe(true);
    expect(StorageService.loadFormData('modelo-1')).toEqual({ nome: 'Um' });
  });
});

describe('clearFormDataForTemplate — usada ao excluir modelo', () => {
  it('limpa só o template pedido', () => {
    StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Um' });
    StorageService.saveFormDataForTemplate('modelo-2', { nome: 'Dois' });

    StorageService.clearFormDataForTemplate('modelo-1');

    expect(StorageService.loadFormData('modelo-1')).toEqual({});
    expect(StorageService.loadFormData('modelo-2')).toEqual({ nome: 'Dois' });
  });

  it('não explode quando a escrita falha', () => {
    StorageService.saveFormDataForTemplate('modelo-1', { nome: 'Um' });
    estourarCota();

    expect(() => StorageService.clearFormDataForTemplate('modelo-1')).not.toThrow();
  });
});
