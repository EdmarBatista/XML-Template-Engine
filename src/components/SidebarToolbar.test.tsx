// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SidebarToolbar } from './SidebarToolbar';

afterEach(cleanup);

function montar(overrides: Partial<React.ComponentProps<typeof SidebarToolbar>> = {}) {
  const props: React.ComponentProps<typeof SidebarToolbar> = {
    currentXmlName: 'teste.xml',
    customTemplates: [],
    onRemoveCustomTemplate: vi.fn(),
    onSelectTemplate: vi.fn(),
    onUploadXml: vi.fn(),
    onUploadJson: vi.fn(),
    onUploadZip: vi.fn(),
    onSaveJson: vi.fn(),
    onSaveZip: vi.fn(),
    onExportWord: vi.fn(),
    onExportPdf: vi.fn(),
    onOpenModelModal: vi.fn(),
    onClearForm: vi.fn(),
    variaveisVermelhasWord: false,
    onToggleVariaveisVermelhas: vi.fn(),
    numeracaoAtiva: true,
    onToggleNumeracao: vi.fn(),
    edicaoInline: false,
    onToggleEdicaoInline: vi.fn(),
    irParaCampoAtivo: false,
    onToggleIrParaCampo: vi.fn(),
    irParaDocumentoAtivo: false,
    onToggleIrParaDocumento: vi.fn(),
    modoA4: true,
    onToggleModoA4: vi.fn(),
    darkMode: false,
    onToggleDarkMode: vi.fn(),
    ...overrides,
  };

  return { props, ...render(<SidebarToolbar {...props} />) };
}

describe('SidebarToolbar — exportação sem pendências', () => {
  it('chama Word, PDF e pacote diretamente', () => {
    const { props } = montar();

    fireEvent.click(screen.getByTitle('Exportar Documento Word (.docx)'));
    fireEvent.click(screen.getByTitle('Salvar Documento PDF (.pdf)'));
    fireEvent.click(screen.getByTitle('Baixar Pacote Completo (Modelo e Dados em .zip)'));

    expect(props.onExportWord).toHaveBeenCalledTimes(1);
    expect(props.onExportPdf).toHaveBeenCalledTimes(1);
    expect(props.onSaveZip).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Exportação bloqueada')).toBeNull();
  });
});

describe('SidebarToolbar — botão recolher sempre visível', () => {
  it('trunca o nome do XML e mantém o botão recolher encolhível/visível', () => {
    const nomeLongo =
      'TR_AGU_OBRAS_SERVICOS_PRESET_CENTRO_CONVIVENCIA_condicoes_execucao_atualizado_07-12-2026.xml';
    montar({ currentXmlName: nomeLongo, onToggleSidebar: vi.fn() });

    const seletor = screen.getByTitle(nomeLongo);
    const rotulo = seletor.querySelector('span');
    expect(rotulo?.className).toContain('truncate');
    expect(rotulo?.className).toContain('min-w-0');

    const botaoRecolher = screen.getByTitle(/^Recolher formulário/);
    expect(botaoRecolher.className).toContain('shrink-0');
  });

  it('mantém o botão recolher como filho do mesmo contêiner flexível do seletor', () => {
    montar({ onToggleSidebar: vi.fn() });

    const botaoRecolher = screen.getByTitle(/^Recolher formulário/);
    const linha = botaoRecolher.parentElement;
    expect(linha?.className).toContain('flex');
    expect(linha?.className).toContain('min-w-0');
    expect(linha?.contains(screen.getByTitle('teste.xml'))).toBe(true);
  });
});
