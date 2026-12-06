// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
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
