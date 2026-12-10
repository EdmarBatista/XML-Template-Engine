// Semântica do JSON aplicado ao preenchimento: SUBSTITUI (não mescla).
// Regressão: apagar um campo do JSON não o removia do documento.

import { describe, expect, it } from 'vitest';
import { substituirDadosPeloJson } from './jsonDados';

describe('substituirDadosPeloJson', () => {
  it('campo ausente no JSON deixa de existir nos dados', () => {
    const atual = { objeto: 'antigo', prazo: '30 dias', valor: '100' };
    const novos = substituirDadosPeloJson({ objeto: 'novo', valor: '200' });

    expect(novos).toEqual({ objeto: 'novo', valor: '200' });
    expect('prazo' in novos).toBe(false);
    // O estado anterior não é mutado (o React depende da troca de referência).
    expect(atual).toEqual({ objeto: 'antigo', prazo: '30 dias', valor: '100' });
  });

  it('JSON vazio zera o preenchimento', () => {
    expect(substituirDadosPeloJson({})).toEqual({});
  });

  it('devolve uma referência nova, mesmo com os mesmos valores', () => {
    const atual = { a: '1' };
    const novos = substituirDadosPeloJson(atual);
    expect(novos).toEqual(atual);
    expect(novos).not.toBe(atual);
  });
});
