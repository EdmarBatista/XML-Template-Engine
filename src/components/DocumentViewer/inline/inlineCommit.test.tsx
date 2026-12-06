// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentInlineVariable } from './DocumentInlineVariable';
import { DocumentInlineTableAccess } from './DocumentInlineTableAccess';

afterEach(cleanup);

/**
 * Regressão do commit duplicado na edição inline.
 *
 * Sintoma: clique-fora (mousedown/touchstart) gravava via `onUpdateField` e o
 * blur do input gravava de novo; radio/checkbox gravavam no change e regravavam
 * ao fechar. Resultado: DUAS entradas no histórico (Ctrl+Z).
 *
 * Correção: guarda `jaCommitadoRef` (uma gravação por sessão) + radio/checkbox
 * fecham o editor no `change`. Os eventos são disparados dentro de um único
 * `act` para reproduzir o navegador real (mousedown + blur antes do re-render).
 */
describe('DocumentInlineVariable — commit único', () => {
  it('texto: digitar + clique-fora + blur grava uma única vez', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <DocumentInlineVariable
        id="campo1"
        valorBruto="antigo"
        valorExibido="antigo"
        tooltip="Campo 1"
        isHighlighted={false}
        edicaoInline
        variaveisVermelhasWord={false}
        onFocusField={vi.fn()}
        onUpdateField={onUpdateField}
      />
    );

    fireEvent.doubleClick(container.querySelector('[data-vars="campo1"]')!);
    const input = container.querySelector<HTMLInputElement>('input')!;
    fireEvent.change(input, { target: { value: 'novo' } });

    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      document.body.dispatchEvent(new Event('touchstart', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('campo1', 'novo', 'inline');
  });

  it('texto: blur seguido de clique-fora não regrava', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <DocumentInlineVariable
        id="campo1"
        valorBruto="antigo"
        valorExibido="antigo"
        tooltip="Campo 1"
        isHighlighted={false}
        edicaoInline
        variaveisVermelhasWord={false}
        onFocusField={vi.fn()}
        onUpdateField={onUpdateField}
      />
    );

    fireEvent.doubleClick(container.querySelector('[data-vars="campo1"]')!);
    const input = container.querySelector<HTMLInputElement>('input')!;
    fireEvent.change(input, { target: { value: 'novo' } });
    fireEvent.blur(input);
    fireEvent.mouseDown(document.body);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('campo1', 'novo', 'inline');
  });

  it('radio: grava no change, fecha e não regrava ao fechar', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <DocumentInlineVariable
        id="r"
        valorBruto="A"
        valorExibido="A"
        tooltip="Radio"
        isHighlighted={false}
        edicaoInline
        variaveisVermelhasWord={false}
        campo={{ id: 'r', label: 'Radio', tipo: 'radio', opcoes: ['A', 'B'] }}
        onFocusField={vi.fn()}
        onUpdateField={onUpdateField}
      />
    );

    fireEvent.doubleClick(container.querySelector('[data-vars="r"]')!);
    const radios = container.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios.length).toBe(2);
    const opcaoB = Array.from(radios).find(r => r.value === 'B')!;
    fireEvent.click(opcaoB);

    expect(container.querySelector('input[type="radio"]')).toBeNull();
    fireEvent.mouseDown(document.body);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('r', 'B', 'inline');
  });

  it('checkbox: grava no change, fecha e não regrava ao fechar', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <DocumentInlineVariable
        id="c"
        valorBruto={false}
        valorExibido=""
        tooltip="Checkbox"
        isHighlighted={false}
        edicaoInline
        variaveisVermelhasWord={false}
        campo={{ id: 'c', label: 'Checkbox', tipo: 'checkbox' }}
        onFocusField={vi.fn()}
        onUpdateField={onUpdateField}
      />
    );

    fireEvent.doubleClick(container.querySelector('[data-vars="c"]')!);
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    fireEvent.click(checkbox);

    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    fireEvent.mouseDown(document.body);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('c', true, 'inline');
  });

  it('Esc cancela sem gravar', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <DocumentInlineVariable
        id="campo1"
        valorBruto="antigo"
        valorExibido="antigo"
        tooltip="Campo 1"
        isHighlighted={false}
        edicaoInline
        variaveisVermelhasWord={false}
        onFocusField={vi.fn()}
        onUpdateField={onUpdateField}
      />
    );

    fireEvent.doubleClick(container.querySelector('[data-vars="campo1"]')!);
    const input = container.querySelector<HTMLInputElement>('input')!;
    fireEvent.change(input, { target: { value: 'descartado' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onUpdateField).not.toHaveBeenCalled();
    expect(container.querySelector('input')).toBeNull();
  });
});

describe('DocumentInlineTableAccess — commit único', () => {
  const renderTexto = (onUpdateField: (id: string, v: unknown, o?: string) => void) =>
    render(
      <DocumentInlineTableAccess
        id="tabela"
        caminho="tabela.descricao[0]"
        valorBruto="antigo"
        valorExibido="antigo"
        tooltip="Tabela"
        isHighlighted={false}
        edicaoInline
        variaveisVermelhasWord={false}
        onFocusField={vi.fn()}
        onUpdateField={onUpdateField as never}
        tabelaAcesso={{ listaNome: 'tabela', coluna: 'descricao', indice: 0, listaAtual: [{ descricao: 'antigo' }] }}
        colMeta={{ id: 'descricao', label: 'Descrição', tipo: 'texto' }}
      />
    );

  it('texto: digitar + clique-fora + blur grava uma única vez', () => {
    const onUpdateField = vi.fn();
    const { container } = renderTexto(onUpdateField);

    fireEvent.doubleClick(container.querySelector('[data-vars="tabela"]')!);
    const input = container.querySelector<HTMLInputElement>('input')!;
    fireEvent.change(input, { target: { value: 'novo' } });

    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      document.body.dispatchEvent(new Event('touchstart', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('tabela', [{ descricao: 'novo' }], 'inline');
  });

  it('radio: grava no change, fecha e não regrava ao fechar', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <DocumentInlineTableAccess
        id="tabela"
        caminho="tabela.opcao[0]"
        valorBruto="A"
        valorExibido="A"
        tooltip="Tabela"
        isHighlighted={false}
        edicaoInline
        variaveisVermelhasWord={false}
        onFocusField={vi.fn()}
        onUpdateField={onUpdateField}
        tabelaAcesso={{ listaNome: 'tabela', coluna: 'opcao', indice: 0, listaAtual: [{ opcao: 'A' }] }}
        colMeta={{ id: 'opcao', label: 'Opção', tipo: 'radio', opcoes: ['A', 'B'] }}
      />
    );

    fireEvent.doubleClick(container.querySelector('[data-vars="tabela"]')!);
    const radios = container.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios.length).toBe(2);
    const opcaoB = Array.from(radios).find(r => r.value === 'B')!;
    fireEvent.click(opcaoB);

    expect(container.querySelector('input[type="radio"]')).toBeNull();
    fireEvent.mouseDown(document.body);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('tabela', [{ opcao: 'B' }], 'inline');
  });

  it('checkbox: grava no change, fecha e não regrava ao fechar', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <DocumentInlineTableAccess
        id="tabela"
        caminho="tabela.ativo[0]"
        valorBruto={false}
        valorExibido=""
        tooltip="Tabela"
        isHighlighted={false}
        edicaoInline
        variaveisVermelhasWord={false}
        onFocusField={vi.fn()}
        onUpdateField={onUpdateField}
        tabelaAcesso={{ listaNome: 'tabela', coluna: 'ativo', indice: 0, listaAtual: [{ ativo: false }] }}
        colMeta={{ id: 'ativo', label: 'Ativo', tipo: 'checkbox' }}
      />
    );

    fireEvent.doubleClick(container.querySelector('[data-vars="tabela"]')!);
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    fireEvent.click(checkbox);

    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    fireEvent.mouseDown(document.body);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('tabela', [{ ativo: true }], 'inline');
  });
});
