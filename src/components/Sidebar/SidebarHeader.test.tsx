// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SidebarHeader } from './SidebarHeader';

afterEach(cleanup);

function montar(overrides: Partial<React.ComponentProps<typeof SidebarHeader>> = {}) {
  const props: React.ComponentProps<typeof SidebarHeader> = {
    preenchidos: 1,
    totalCampos: 3,
    pct: 33,
    busca: '',
    onBuscaChange: vi.fn(),
    onExpandirRecolherTudo: vi.fn(),
    ...overrides,
  };

  return { props, ...render(<SidebarHeader {...props} />) };
}

describe('SidebarHeader — botão de limpar busca', () => {
  it('esconde o "x" quando o texto do filtro está vazio', () => {
    montar({ busca: '' });

    expect(screen.getByPlaceholderText('Filtrar campos ou variáveis...')).toBeTruthy();
    expect(screen.queryByLabelText('Limpar busca')).toBeNull();
  });

  it('mostra o "x" quando há texto no filtro', () => {
    montar({ busca: 'cpf' });

    const botao = screen.getByLabelText('Limpar busca');
    expect(botao.getAttribute('type')).toBe('button');
    expect(botao.getAttribute('title')).toBe('Limpar busca');
  });

  it('clicar no "x" limpa o filtro e devolve o foco ao input', () => {
    const { props } = montar({ busca: 'cpf' });

    const input = screen.getByPlaceholderText('Filtrar campos ou variáveis...');
    fireEvent.mouseDown(screen.getByLabelText('Limpar busca'));
    fireEvent.click(screen.getByLabelText('Limpar busca'));

    expect(props.onBuscaChange).toHaveBeenCalledWith('');
    expect(document.activeElement).toBe(input);
  });

  it('continua propagando a digitação pelo callback', () => {
    const { props } = montar({ busca: '' });

    fireEvent.change(screen.getByPlaceholderText('Filtrar campos ou variáveis...'), {
      target: { value: 'data' },
    });

    expect(props.onBuscaChange).toHaveBeenCalledWith('data');
  });

  it('não renderiza a busca quando não há campos', () => {
    montar({ totalCampos: 0, busca: 'cpf' });

    expect(screen.queryByPlaceholderText('Filtrar campos ou variáveis...')).toBeNull();
    expect(screen.queryByLabelText('Limpar busca')).toBeNull();
  });
});
