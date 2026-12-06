// @vitest-environment jsdom
// O hook escuta `keydown` em `window`; o teste dispara eventos reais no DOM.

import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

// Sem `globals: true` no vitest.config o cleanup automático do Testing Library não é
// registrado: sem isto o listener de `keydown` de um teste atendia o teste seguinte.
afterEach(() => cleanup());

function disparar(
  key: string,
  opcoes: KeyboardEventInit = {},
  alvo: EventTarget = document.body
): KeyboardEvent {
  const evento = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...opcoes,
  });
  alvo.dispatchEvent(evento);
  return evento;
}

function montarHook(handlers: Parameters<typeof useKeyboardShortcuts>[0]) {
  return renderHook(() => useKeyboardShortcuts(handlers));
}

describe('useKeyboardShortcuts — Ctrl+S', () => {
  it('salva o JSON na tela principal', () => {
    const onSaveJson = vi.fn();
    montarHook({ onSaveJson });

    const evento = disparar('s', { ctrlKey: true });

    expect(onSaveJson).toHaveBeenCalledTimes(1);
    expect(evento.defaultPrevented).toBe(true);
  });

  it('não dispara o download quando há modal em primeiro plano', () => {
    const onSaveJson = vi.fn();
    montarHook({ onSaveJson, modalAberto: true });

    const evento = disparar('s', { ctrlKey: true });

    expect(onSaveJson).not.toHaveBeenCalled();
    // sem preventDefault o dono do modal (listener próprio) trata o atalho
    expect(evento.defaultPrevented).toBe(false);
  });

  it('não dispara quando o foco está no editor CodeMirror (o editor salva)', () => {
    const onSaveJson = vi.fn();
    montarHook({ onSaveJson });

    const editor = document.createElement('div');
    editor.className = 'cm-editor';
    const conteudo = document.createElement('div');
    conteudo.setAttribute('contenteditable', 'true');
    editor.appendChild(conteudo);
    document.body.appendChild(editor);

    disparar('s', { ctrlKey: true }, conteudo);

    expect(onSaveJson).not.toHaveBeenCalled();
    document.body.removeChild(editor);
  });

  it('continua valendo com o foco em um input comum do formulário', () => {
    const onSaveJson = vi.fn();
    montarHook({ onSaveJson });

    const input = document.createElement('input');
    document.body.appendChild(input);

    disparar('s', { ctrlKey: true }, input);

    expect(onSaveJson).toHaveBeenCalledTimes(1);
    document.body.removeChild(input);
  });
});

describe('useKeyboardShortcuts — demais atalhos', () => {
  it('Esc chama o handler de fechamento', () => {
    const onEscape = vi.fn();
    montarHook({ onEscape });

    disparar('Escape');

    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('Ctrl+Z/Ctrl+Y fora de campo de digitação desfazem e refazem', () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    montarHook({ onUndo, onRedo });

    disparar('z', { ctrlKey: true });
    disparar('y', { ctrlKey: true });

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).toHaveBeenCalledTimes(1);
  });

  it('Ctrl+Z não intercepta o undo nativo de um input', () => {
    const onUndo = vi.fn();
    montarHook({ onUndo });

    const input = document.createElement('input');
    document.body.appendChild(input);
    disparar('z', { ctrlKey: true }, input);

    expect(onUndo).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });
});
