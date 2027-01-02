// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelModal, ModelModalProps } from './ModelModal';
import { IntermediateModel } from '../types';

afterEach(cleanup);

const modelo = {
  tipo: 'documento',
  xmlName: 'teste.xml',
  formulario: {
    grupos: [],
    campos: {
      nome: { id: 'nome', label: 'Nome', tipo: 'texto' },
      cpf: { id: 'cpf', label: 'CPF', tipo: 'texto' },
    },
  },
  dados: { nome: 'Ana', cpf: '123' },
  conteudo: { tipo: 'elemento', nome: 'documento', filhos: [] },
} as unknown as IntermediateModel;

function montar(overrides: Partial<ModelModalProps> = {}) {
  const props: ModelModalProps = {
    isOpen: true,
    onClose: vi.fn(),
    modelo,
    xmlName: 'teste.xml',
    onUpdateField: vi.fn(),
    // Aba de variáveis: é onde vive a barra de filtro "Filtrar por nome ou ID...".
    activeTab: 'vars-edit',
    ...overrides,
  };

  return { props, ...render(<ModelModal {...props} />) };
}

const PLACEHOLDER = 'Filtrar por nome ou ID...';

describe('ModelModal — botão de limpar o filtro de variáveis', () => {
  it('esconde o "x" quando o filtro está vazio', () => {
    montar();

    expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeTruthy();
    expect(screen.queryByLabelText('Limpar busca')).toBeNull();
  });

  it('mostra o "x" quando há texto no filtro', () => {
    montar();

    fireEvent.change(screen.getByPlaceholderText(PLACEHOLDER), { target: { value: 'cpf' } });

    const botao = screen.getByLabelText('Limpar busca');
    expect(botao.getAttribute('type')).toBe('button');
    expect(botao.getAttribute('title')).toBe('Limpar busca');
    // O filtro continua funcionando: só o campo "cpf" permanece listado.
    expect(screen.queryByText('{{cpf}}')).toBeTruthy();
    expect(screen.queryByText('{{nome}}')).toBeNull();
  });

  it('clicar no "x" limpa o valor do campo, restaura a lista e devolve o foco ao input', () => {
    montar();

    const input = screen.getByPlaceholderText(PLACEHOLDER) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'cpf' } });
    expect(input.value).toBe('cpf');

    fireEvent.mouseDown(screen.getByLabelText('Limpar busca'));
    fireEvent.click(screen.getByLabelText('Limpar busca'));

    expect(input.value).toBe('');
    expect(screen.queryByLabelText('Limpar busca')).toBeNull();
    expect(screen.queryByText('{{nome}}')).toBeTruthy();
    expect(document.activeElement).toBe(input);
  });
});
