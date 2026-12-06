/**
 * ============================================================================
 * useKeyboardShortcuts (Gerenciador Global de Atalhos de Teclado)
 * ============================================================================
 *
 * Atribuições & Responsabilidades:
 * 1. Capturar eventos de teclado globais (`keydown`) com verificação segura
 *    de contexto (evita interceptar atalhos quando o usuário digita em inputs,
 *    textareas ou no editor de código CodeMirror).
 * 2. Atalhos suportados:
 *    - Ctrl+S / Cmd+S: Baixar preenchimento JSON (só na tela principal).
 *    - Ctrl+Z / Cmd+Z: Desfazer alteração no formulário (Undo).
 *    - Ctrl+Y / Cmd+Shift+Z: Refazer alteração no formulário (Redo).
 *    - Ctrl+M / Cmd+M: Abrir/fechar Painel de Variáveis e Modelo.
 *    - Esc: Fechar modais abertos.
 *
 * Ctrl+S NÃO é tratado aqui quando há um modal em primeiro plano (o dono do atalho passa
 * `modalAberto`) nem quando o foco está no editor de código (`.cm-editor`), que trata o
 * atalho com o próprio `onSave` — antes o atalho global vencia a corrida e baixava um JSON
 * em vez de salvar o modelo.
 */

import React from 'react';

export interface KeyboardShortcutsHandlers {
  onSaveJson?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onToggleModelModal?: () => void;
  onEscape?: () => void;
  /** Modal em primeiro plano: o Ctrl+S global fica com o modal (que salva o modelo). */
  modalAberto?: boolean;
  enabled?: boolean;
}

export function useKeyboardShortcuts({
  onSaveJson,
  onUndo,
  onRedo,
  onToggleModelModal,
  onEscape,
  modalAberto = false,
  enabled = true,
}: KeyboardShortcutsHandlers) {
  React.useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest('.cm-editor'));
      /**
       * Foco dentro do editor de código CodeMirror. Diferente de `isTyping`: o Ctrl+S
       * continua valendo com o foco em um input comum do formulário (o atalho é a ação de
       * salvar da tela), mas é do editor quando ele está em primeiro plano — ele tem o
       * próprio `onSave` e é dele a decisão de salvar XML ou JSON.
       */
      const noEditorDeCodigo = Boolean(target && (target.isContentEditable || target.closest('.cm-editor')));

      // Esc para fechar modais sempre funciona
      if (e.key === 'Escape') {
        if (onEscape) {
          onEscape();
        }
        return;
      }

      // Atalhos combinados com Ctrl / Cmd
      if (isCtrlOrCmd) {
        const key = e.key.toLowerCase();

        // Ctrl + S -> Salvar JSON (tela principal apenas: com modal/editor em foco o
        // evento é do componente, que sabe se salva XML ou JSON de dados)
        if (key === 's') {
          if (!onSaveJson) return;
          if (modalAberto || noEditorDeCodigo) return;
          e.preventDefault();
          onSaveJson();
          return;
        }

        // Ctrl + M -> Abrir/fechar Modal de Modelo
        if (key === 'm' && !isTyping) {
          if (onToggleModelModal) {
            e.preventDefault();
            onToggleModelModal();
          }
          return;
        }

        // Ctrl + Z -> Undo (quando não estiver digitando em input nativo)
        if (key === 'z' && !e.shiftKey && !isTyping) {
          if (onUndo) {
            e.preventDefault();
            onUndo();
          }
          return;
        }

        // Ctrl + Y ou Ctrl + Shift + Z -> Redo
        if ((key === 'y' || (key === 'z' && e.shiftKey)) && !isTyping) {
          if (onRedo) {
            e.preventDefault();
            onRedo();
          }
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    enabled,
    onSaveJson,
    onUndo,
    onRedo,
    onToggleModelModal,
    onEscape,
    modalAberto,
  ]);
}
