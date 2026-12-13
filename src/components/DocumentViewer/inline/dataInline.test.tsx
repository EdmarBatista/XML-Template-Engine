// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { processarTextoComVariaveis } from './textVariableProcessor';
import { DocumentTableCell } from './DocumentTableCell';
import type { FormStructure } from '../../../types';

afterEach(cleanup);

const estrutura: FormStructure = {
  grupos: [],
  campos: {
    data: { id: 'data', label: 'Data', tipo: 'date' },
    inicio: { id: 'inicio', label: 'Início', tipo: 'date' },
  },
};

function renderTexto(textoOriginal: string, dados: Record<string, unknown>, edicaoInline = true) {
  return render(
    <div>
      {processarTextoComVariaveis({
        textoOriginal,
        dados: dados as never,
        estrutura,
        destaquesAtivos: {},
        onFocusField: vi.fn(),
        onUpdateField: vi.fn(),
        edicaoInline,
        variaveisVermelhasWord: false,
        fontScale: 1,
      })}
    </div>
  );
}

describe('exibição automática da data (sem filtro)', () => {
  it('mostra dd/mm/aaaa com o valor ISO guardado', () => {
    const { container } = renderTexto('Data: {{data}}', { data: '2026-08-12' });
    expect(container.textContent).toBe('Data: 12/08/2026');
  });

  it('não estraga texto que não é data', () => {
    const { container } = renderTexto('Vigência: {{inicio}}', { inicio: 'trinta dias' });
    expect(container.textContent).toBe('Vigência: trinta dias');
  });

  it('filtro explícito continua mandando', () => {
    expect(renderTexto('{{data | dataPorExtenso}}', { data: '2026-08-12' }).container.textContent).toBe(
      '12 de agosto de 2026'
    );
    expect(renderTexto('{{data | dia}}', { data: '2026-08-12' }).container.textContent).toBe('12');
  });

  it('aritmética encadeada mostra data toda ou só o mês', () => {
    expect(
      renderTexto('{{data | somarMeses(1)}}', { data: '2026-11-25' }).container.textContent
    ).toBe('25/12/2026');
    expect(
      renderTexto('{{data | somarMeses(1) | mesPorExtenso}}', { data: '2026-11-25' }).container
        .textContent
    ).toBe('dezembro');
  });
});

describe('edição inline da data — variável no texto', () => {
  it('abre o seletor nativo com o valor ISO (não com o texto exibido)', () => {
    const { container } = renderTexto('{{data}}', { data: '2026-08-12' });

    fireEvent.doubleClick(container.querySelector('[data-vars="data"]')!);

    const input = container.querySelector<HTMLInputElement>('input[type="date"]');
    expect(input).not.toBeNull();
    expect(input!.value).toBe('2026-08-12');
  });

  it('grava ISO e uma única vez ao escolher a data', () => {
    const onUpdateField = vi.fn();
    const { container } = render(
      <div>
        {processarTextoComVariaveis({
          textoOriginal: '{{data}}',
          dados: { data: '2026-08-12' } as never,
          estrutura,
          destaquesAtivos: {},
          onFocusField: vi.fn(),
          onUpdateField,
          edicaoInline: true,
          variaveisVermelhasWord: false,
          fontScale: 1,
        })}
      </div>
    );

    fireEvent.doubleClick(container.querySelector('[data-vars="data"]')!);
    const input = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    fireEvent.change(input, { target: { value: '2026-12-25' } });
    fireEvent.blur(input);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith('data', '2026-12-25', 'inline');
  });
});

describe('edição inline da data — célula de tabela', () => {
  function renderCelula(valorBruto: string, onUpdateField = vi.fn()) {
    const utils = render(
      <table>
        <tbody>
          <tr>
            <DocumentTableCell
              valorBruto={valorBruto}
              listaNome="itens"
              rowIndex={0}
              colKey="col_data"
              colMeta={{ id: 'col_data', label: 'Data', tipo: 'date' }}
              dadosTabela={[{ col_data: valorBruto }]}
              onUpdateField={onUpdateField}
              edicaoInline
            >
              {valorBruto}
            </DocumentTableCell>
          </tr>
        </tbody>
      </table>
    );
    return { ...utils, onUpdateField };
  }

  it('abre o seletor com o valor ISO guardado', () => {
    const { container } = renderCelula('2026-08-12');
    fireEvent.doubleClick(container.querySelector('td')!);

    const input = container.querySelector<HTMLInputElement>('input[type="date"]');
    expect(input).not.toBeNull();
    expect(input!.value).toBe('2026-08-12');
  });

  it('grava ISO na linha certa, uma única vez', () => {
    const { container, onUpdateField } = renderCelula('2026-08-12');

    fireEvent.doubleClick(container.querySelector('td')!);
    const input = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    fireEvent.change(input, { target: { value: '2027-01-31' } });
    fireEvent.blur(input);

    expect(onUpdateField).toHaveBeenCalledTimes(1);
    expect(onUpdateField).toHaveBeenCalledWith(
      'itens',
      [{ col_data: '2027-01-31' }],
      'inline'
    );
  });

  it('sem edição inline o seletor não abre', () => {
    const { container } = render(
      <table>
        <tbody>
          <tr>
            <DocumentTableCell
              valorBruto="2026-08-12"
              listaNome="itens"
              rowIndex={0}
              colKey="col_data"
              colMeta={{ id: 'col_data', label: 'Data', tipo: 'date' }}
              edicaoInline={false}
            >
              12/08/2026
            </DocumentTableCell>
          </tr>
        </tbody>
      </table>
    );

    fireEvent.doubleClick(container.querySelector('td')!);
    expect(container.querySelector('input[type="date"]')).toBeNull();
  });
});
