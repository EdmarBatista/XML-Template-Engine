// @vitest-environment jsdom
// renderHook precisa de DOM; o hook em si é estado puro de React.

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFormHistory } from './useFormHistory';

describe('useFormHistory — snapshots deduplicados', () => {
  it('não empilha um snapshot quando o valor enviado é igual ao atual', () => {
    const { result } = renderHook(() => useFormHistory({ initialData: { nome: 'Ana' } }));

    act(() => result.current.updateField('nome', 'Ana'));

    expect(result.current.dados.nome).toBe('Ana');
    // sem entrada nova, não há o que desfazer (antes o undo ficava preso em snapshots iguais)
    expect(result.current.canUndo).toBe(false);
  });

  it('não empilha quando o setDados devolve um objeto novo com o mesmo conteúdo', () => {
    const { result } = renderHook(() => useFormHistory({ initialData: { nome: 'Ana' } }));

    act(() => result.current.setDados(prev => ({ ...prev })));

    expect(result.current.canUndo).toBe(false);
  });

  it('deduplica valores aninhados (linhas de tabela reescritas com o mesmo conteúdo)', () => {
    const inicial = { itens: [{ nome: 'A', valor: '1' }] };
    const { result } = renderHook(() => useFormHistory({ initialData: inicial }));

    // mesma tabela, objetos/arrays novos: por referência isso virava um passo do undo
    act(() => result.current.updateField('itens', [{ nome: 'A', valor: '1' }]));
    expect(result.current.canUndo).toBe(false);

    act(() => result.current.updateField('itens', [{ nome: 'A', valor: '2' }]));
    expect(result.current.canUndo).toBe(true);

    act(() => result.current.undo());
    expect(result.current.dados.itens).toEqual([{ nome: 'A', valor: '1' }]);
  });

  it('continua empilhando quando o valor realmente muda', () => {
    const { result } = renderHook(() => useFormHistory({ initialData: { nome: 'Ana' } }));

    act(() => result.current.updateField('nome', 'Bia'));
    act(() => result.current.updateField('nome', 'Caio'));

    act(() => result.current.undo());
    expect(result.current.dados.nome).toBe('Bia');
    act(() => result.current.undo());
    expect(result.current.dados.nome).toBe('Ana');
    expect(result.current.canUndo).toBe(false);
  });

  it('não avisa o dono quando nada mudou', () => {
    const chamadas: unknown[] = [];
    const { result } = renderHook(() =>
      useFormHistory({ initialData: { nome: 'Ana' }, onDataChange: dados => chamadas.push(dados) })
    );

    act(() => result.current.updateField('nome', 'Ana'));

    expect(chamadas).toHaveLength(0);
  });
});

describe('useFormHistory — baseline clonado (isDirty)', () => {
  it('resetFormState guarda uma cópia profunda do estado recebido', () => {
    const { result, rerender } = renderHook(() => useFormHistory({ initialData: { nome: 'Ana' } }));

    const modelo = { itens: [{ nome: 'A' }] };
    act(() => result.current.resetFormState(modelo));
    expect(result.current.isDirty).toBe(false);

    // mutação in-place no objeto que o App passou: se o baseline fosse a mesma
    // referência (clone raso), isso vazaria para o estado do hook.
    act(() => {
      modelo.itens[0].nome = 'Z';
    });
    rerender();

    expect(result.current.dados.itens[0].nome).toBe('A');
    expect(result.current.isDirty).toBe(false);
  });

  it('detecta alteração feita in-place nos dados do formulário', () => {
    const { result, rerender } = renderHook(() => useFormHistory({ initialData: { nome: 'Ana' } }));

    act(() => result.current.resetFormState({ itens: [{ nome: 'A' }] }));
    expect(result.current.isDirty).toBe(false);

    act(() => {
      result.current.dados.itens[0].nome = 'B';
    });
    rerender();

    expect(result.current.isDirty).toBe(true);
  });

  it('não acusa alteração quando os dados só foram reescritos com os mesmos valores', () => {
    const { result, rerender } = renderHook(() =>
      useFormHistory({ initialData: { itens: [{ nome: 'A' }] } })
    );
    expect(result.current.isDirty).toBe(false);

    act(() => result.current.setDados(prev => ({ ...prev, itens: [{ nome: 'A' }] })));
    rerender();

    expect(result.current.isDirty).toBe(false);
  });
});
