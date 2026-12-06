// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentTableCell } from './DocumentTableCell';

afterEach(cleanup);

describe('DocumentTableCell — texto longo em tabela', () => {
  const texto = 'Execução da reforma da edificação anexa destinada à implantação da área de convivência, compreendendo serviços, projetos executivos, memoriais descritivos, especificações técnicas e cronograma físico-financeiro. '.repeat(4);

  it('quebra o texto na célula em vez de cortá-lo', () => {
    const { container } = render(
      <table>
        <tbody>
          <tr>
            <DocumentTableCell
              valorBruto={texto}
              listaNome="itens_contratacao"
              rowIndex={0}
              colKey="especificacao"
              colMeta={{ id: 'especificacao', label: 'Especificação', tipo: 'textarea' }}
              onUpdateField={vi.fn()}
              edicaoInline
            >
              <span>{texto}</span>
            </DocumentTableCell>
          </tr>
        </tbody>
      </table>
    );

    const celula = container.querySelector('td');
    expect(celula?.className).toContain('align-top');
    // `break-word`, não `anywhere`: `overflow-wrap:anywhere` zera a largura mínima da célula e,
    // no layout automático da tabela, esmaga as colunas curtas (cabeçalhos quebrando letra a
    // letra: "CA / STE / R") enquanto a coluna de texto longo engole a largura restante.
    // `break-word` continua quebrando palavras compridas que não cabem na linha.
    expect(celula?.className).toContain('[overflow-wrap:break-word]');
    expect(celula?.className).not.toContain('[overflow-wrap:anywhere]');
    expect(celula?.className).toContain('whitespace-normal');
    // Em células, a caixa de destaque da variável não pode ter extensão vertical:
    // com line-height compacto ela invade a linha seguinte em alguns zooms do preview HTML.
    expect(celula?.className).toContain('[&_[data-vars]]:py-0');
    expect(celula?.className).toContain('[&_[data-vars]]:border-y-0');
  });

  it('aumenta a área de edição conforme o conteúdo', () => {
    const { container } = render(
      <table>
        <tbody>
          <tr>
            <DocumentTableCell
              valorBruto={texto}
              listaNome="itens_contratacao"
              rowIndex={0}
              colKey="especificacao"
              colMeta={{ id: 'especificacao', label: 'Especificação', tipo: 'textarea' }}
              onUpdateField={vi.fn()}
              edicaoInline
            >
              <span>{texto}</span>
            </DocumentTableCell>
          </tr>
        </tbody>
      </table>
    );

    fireEvent.doubleClick(container.querySelector('td')!);
    const textarea = container.querySelector('textarea');
    expect(textarea).not.toBeNull();
    expect(Number(textarea!.getAttribute('rows'))).toBeGreaterThan(2);
  });
});

describe('DocumentTableCell — edição inline de horário', () => {
  it('mantém o editor aberto e grava hora e minutos no blur', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <table>
        <tbody>
          <tr>
            <DocumentTableCell
              valorBruto="08:00"
              listaNome="itens"
              rowIndex={0}
              colKey="hora"
              colMeta={{ id: 'hora', label: 'Hora', tipo: 'hora' }}
              onUpdateField={onUpdateField}
              edicaoInline
            />
          </tr>
        </tbody>
      </table>
    );

    const celula = container.querySelector('td');
    if (!celula) throw new Error('Célula não renderizada');
    fireEvent.doubleClick(celula);

    const input = container.querySelector<HTMLInputElement>('input[type="time"]');
    if (!input) throw new Error('Editor de horário não abriu');

    fireEvent.change(input, { target: { value: '08:00' } });
    expect(container.querySelector('input[type="time"]')).not.toBeNull();
    expect(onUpdateField).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '08:45' } });
    expect(onUpdateField).not.toHaveBeenCalled();

    fireEvent.blur(input);
    expect(onUpdateField).toHaveBeenCalledWith(
      'itens',
      [{ hora: '08:45' }],
      'inline'
    );
  });
});

/**
 * Regressão do commit duplicado: clique-fora (mousedown/touchstart) grava e o
 * blur do input gravava de novo, gerando DUAS entradas no histórico (Ctrl+Z).
 * A guarda `jaCommitadoRef` garante UMA gravação por sessão. Os eventos são
 * disparados dentro de um único `act` para reproduzir o navegador real, onde
 * mousedown e blur ocorrem antes do React re-renderizar/fechar o editor.
 */
describe('DocumentTableCell — commit único (não duplica histórico)', () => {
  const renderCelulaTexto = (onUpdateField: (id: string, v: unknown, o?: string) => void) =>
    render(
      <table>
        <tbody>
          <tr>
            <DocumentTableCell
              valorBruto="antigo"
              listaNome="itens"
              rowIndex={0}
              colKey="descricao"
              colMeta={{ id: 'descricao', label: 'Descrição', tipo: 'texto' }}
              onUpdateField={onUpdateField as never}
              edicaoInline
            >
              <span>antigo</span>
            </DocumentTableCell>
          </tr>
        </tbody>
      </table>
    );

  it('digitar + clique-fora + blur grava uma única vez (com o valor final)', () => {
    const onUpdateField = vi.fn();
    const { container } = renderCelulaTexto(onUpdateField);

    fireEvent.doubleClick(container.querySelector('td')!);
    const input = container.querySelector<HTMLInputElement>('td input')!;
    fireEvent.change(input, { target: { value: 'novo' } });

    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      document.body.dispatchEvent(new Event('touchstart', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('itens', [{ descricao: 'novo' }], 'inline');
  });

  it('blur seguido de clique-fora não regrava', () => {
    const onUpdateField = vi.fn();
    const { container } = renderCelulaTexto(onUpdateField);

    fireEvent.doubleClick(container.querySelector('td')!);
    const input = container.querySelector<HTMLInputElement>('td input')!;
    fireEvent.change(input, { target: { value: 'novo' } });

    fireEvent.blur(input);
    fireEvent.mouseDown(document.body);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('itens', [{ descricao: 'novo' }], 'inline');
  });

  // Prova de não-vacuidade: cada evento de clique-fora, sozinho, dispara um
  // commit. Sem a guarda, mousedown + touchstart no mesmo clique gravaria 2x.
  it('clique-fora via mousedown (sem blur) salva uma vez', () => {
    const onUpdateField = vi.fn();
    const { container } = renderCelulaTexto(onUpdateField);

    fireEvent.doubleClick(container.querySelector('td')!);
    const input = container.querySelector<HTMLInputElement>('td input')!;
    fireEvent.change(input, { target: { value: 'novo' } });

    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('itens', [{ descricao: 'novo' }], 'inline');
  });

  it('clique-fora via touchstart (sem blur) salva uma vez', () => {
    const onUpdateField = vi.fn();
    const { container } = renderCelulaTexto(onUpdateField);

    fireEvent.doubleClick(container.querySelector('td')!);
    const input = container.querySelector<HTMLInputElement>('td input')!;
    fireEvent.change(input, { target: { value: 'novo' } });

    act(() => {
      document.body.dispatchEvent(new Event('touchstart', { bubbles: true }));
    });

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('itens', [{ descricao: 'novo' }], 'inline');
  });

  it('radio grava no change, fecha e não regrava ao fechar', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <table>
        <tbody>
          <tr>
            <DocumentTableCell
              valorBruto="A"
              listaNome="itens"
              rowIndex={0}
              colKey="opcao"
              colMeta={{ id: 'opcao', label: 'Opção', tipo: 'radio', opcoes: ['A', 'B'] }}
              onUpdateField={onUpdateField}
              edicaoInline
            />
          </tr>
        </tbody>
      </table>
    );

    fireEvent.doubleClick(container.querySelector('td')!);
    const radios = container.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios.length).toBe(2);
    const opcaoB = Array.from(radios).find(r => r.value === 'B')!;
    fireEvent.click(opcaoB);

    // O editor fecha no próprio change e o fechamento (clique-fora) não regrava.
    expect(container.querySelector('input[type="radio"]')).toBeNull();
    fireEvent.mouseDown(document.body);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('itens', [{ opcao: 'B' }], 'inline');
  });

  it('checkbox grava no change, fecha e não regrava ao fechar', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <table>
        <tbody>
          <tr>
            <DocumentTableCell
              valorBruto={false}
              listaNome="itens"
              rowIndex={0}
              colKey="ativo"
              colMeta={{ id: 'ativo', label: 'Ativo', tipo: 'checkbox' }}
              onUpdateField={onUpdateField}
              edicaoInline
            />
          </tr>
        </tbody>
      </table>
    );

    fireEvent.doubleClick(container.querySelector('td')!);
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    fireEvent.click(checkbox);

    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    fireEvent.mouseDown(document.body);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('itens', [{ ativo: true }], 'inline');
  });
});

describe('DocumentTableCell — cancelar e limpeza de timer', () => {
  it('Esc cancela: não grava e a edição seguinte parte do valor original', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <table>
        <tbody>
          <tr>
            <DocumentTableCell
              valorBruto="original"
              listaNome="itens"
              rowIndex={0}
              colKey="descricao"
              colMeta={{ id: 'descricao', label: 'Descrição', tipo: 'texto' }}
              onUpdateField={onUpdateField}
              edicaoInline
            >
              <span>original</span>
            </DocumentTableCell>
          </tr>
        </tbody>
      </table>
    );

    fireEvent.doubleClick(container.querySelector('td')!);
    const input = container.querySelector<HTMLInputElement>('td input')!;
    fireEvent.change(input, { target: { value: 'descartado' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onUpdateField).not.toHaveBeenCalled();
    // Editor fechado; ao reabrir, o valor restaurado é o original (não o descartado).
    expect(container.querySelector('td input')).toBeNull();
    fireEvent.doubleClick(container.querySelector('td')!);
    const reaberto = container.querySelector<HTMLInputElement>('td input')!;
    expect(reaberto.value).toBe('original');
  });

  it('limpa o timer do clique único no unmount (não foca após remover)', () => {
    vi.useFakeTimers();
    try {
      const onFocusField = vi.fn();
      const { container, unmount } = render(
        <table>
          <tbody>
            <tr>
              <DocumentTableCell
                valorBruto="x"
                listaNome="itens"
                rowIndex={0}
                colKey="descricao"
                colMeta={{ id: 'descricao', label: 'Descrição', tipo: 'texto' }}
                onUpdateField={vi.fn()}
                onFocusField={onFocusField}
                edicaoInline
              >
                <span>x</span>
              </DocumentTableCell>
            </tr>
          </tbody>
        </table>
      );

      fireEvent.click(container.querySelector('td')!);
      unmount();
      vi.runAllTimers();

      expect(onFocusField).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
