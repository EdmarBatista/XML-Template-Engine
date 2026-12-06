/**
 * ============================================================================
 * useFormHistory (Gerenciador de Estado, Histórico e Modificações do Formulário)
 * ============================================================================
 *
 * Atribuições & Responsabilidades:
 * 1. Manter o estado `dados: DadosDocumento` dos campos do documento ativo.
 * 2. Gerenciar histórico de Desfazer/Refazer (Undo/Redo) com pilha de snapshots.
 * 3. Indicar se o formulário possui alterações não salvas (`isDirty`).
 * 4. Fornecer atualizações pontuais (`updateField`) e em lote (`batchUpdateFields`).
 * 5. Gerenciar limpeza e redefinição dos campos do formulário.
 * 6. Integrar a emissão de destaques e rastreamento do último campo modificado.
 *
 * Dados, pilha e índice vivem em UM único estado de propósito: com eles separados, cada
 * `setDados` lia o índice do closure (desatualizado dentro do mesmo lote/tick) e a pilha
 * podia ficar menor que o índice — o primeiro undo então entregava `undefined` e o hook
 * estourava em `isDirty`. Com um estado só, cada atualização é função do estado anterior.
 *
 * Snapshots são comparados POR VALOR: um `setDados` que repete o estado atual não entra na
 * pilha (antes o undo ficava preso em entradas idênticas) e `isDirty` compara campo a campo,
 * inclusive dentro de listas de tabela — por isso o baseline guardado em `resetFormState`
 * é sempre uma cópia, e não a referência recebida.
 */

import type { DadosDocumento, ValorCampo } from '../types';

import React from 'react';

export interface FormHistoryOptions {
  initialData?: DadosDocumento;
  maxHistory?: number;
  onDataChange?: (data: DadosDocumento) => void;
}

interface EstadoFormulario {
  dados: DadosDocumento;
  /** Snapshots do mais antigo para o mais recente. */
  pilha: DadosDocumento[];
  /** Posição atual dentro da pilha (o que o undo devolve é `pilha[indice - 1]`). */
  indice: number;
}

/** Igualdade por valor, aceitando o aninhamento de campos de tabela (linhas/colunas). */
function valoresIguais(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((valor, i) => valoresIguais(valor, b[i]));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const chavesA = Object.keys(a as Record<string, unknown>);
    const chavesB = Object.keys(b as Record<string, unknown>);
    if (chavesA.length !== chavesB.length) return false;
    return chavesA.every(k =>
      valoresIguais((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
    );
  }
  return false;
}

/** Dois snapshots só são "o mesmo estado" se todos os campos têm o mesmo valor. */
function dadosIguais(a: DadosDocumento, b: DadosDocumento): boolean {
  const chavesA = Object.keys(a);
  const chavesB = Object.keys(b);
  if (chavesA.length !== chavesB.length) return false;
  return chavesA.every(k => valoresIguais(a[k], b[k]));
}

function clonarValor(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(clonarValor);
  if (valor instanceof Date) return new Date(valor.getTime());
  if (valor && typeof valor === 'object') {
    const copia: Record<string, unknown> = {};
    Object.keys(valor as Record<string, unknown>).forEach(k => {
      copia[k] = clonarValor((valor as Record<string, unknown>)[k]);
    });
    return copia;
  }
  return valor;
}

/**
 * Cópia do estado. O baseline precisa ser uma cópia: guardado por referência, qualquer
 * mutação in-place nos dados (edição de linha de tabela, push em array) alterava também o
 * baseline e `isDirty` mentia que não havia alteração.
 */
function clonarDados(dados: DadosDocumento): DadosDocumento {
  const copia: DadosDocumento = {};
  Object.keys(dados).forEach(k => {
    copia[k] = clonarValor(dados[k]);
  });
  return copia;
}

export function useFormHistory(options: FormHistoryOptions = {}) {
  const { initialData = {}, maxHistory = 50, onDataChange } = options;

  const [estado, setEstado] = React.useState<EstadoFormulario>(() => {
    const dadosIniciais = clonarDados(initialData);
    return {
      dados: dadosIniciais,
      pilha: [dadosIniciais],
      indice: 0,
    };
  });

  // Referência do estado original inicial para cálculo de isDirty (sempre uma cópia)
  const baselineDataRef = React.useRef<DadosDocumento>(clonarDados(initialData));

  // Metadados de rastreamento do último campo alterado
  const [ultimoCampoAlterado, setUltimoCampoAlterado] = React.useState<string | null>(null);
  const [versaoCampoAlterado, setVersaoCampoAlterado] = React.useState(0);
  const [origemCampoAlterado, setOrigemCampoAlterado] = React.useState<string | null>(null);

  // Sincroniza quando o baseline/initialData muda externamente (ex.: ao trocar de template)
  const resetFormState = React.useCallback((novoEstado: DadosDocumento) => {
    const copia = clonarDados(novoEstado ?? {});
    baselineDataRef.current = clonarDados(copia);
    setEstado({ dados: copia, pilha: [copia], indice: 0 });
    setUltimoCampoAlterado(null);
  }, []);

  // Setter compatível com React.Dispatch<React.SetStateAction<...>>
  const setDados = React.useCallback(
    (action: React.SetStateAction<DadosDocumento>) => {
      setEstado(prev => {
        const next = typeof action === 'function' ? action(prev.dados) : action;
        // Nada mudou de fato (ex.: um setDados que repete o valor atual, ou um handler
        // que dispara duas vezes): não empilha snapshot. Antes, cada chamada criava um
        // passo do histórico e o undo ficava "preso" em entradas idênticas.
        if (dadosIguais(prev.dados, next)) return prev;

        // Descarta o futuro (o que estava à frente do índice) e empurra o novo estado
        const corte = prev.pilha.slice(0, prev.indice + 1);
        const comNovo = [...corte, next];
        const pilha = comNovo.length > maxHistory ? comNovo.slice(comNovo.length - maxHistory) : comNovo;
        if (onDataChange) onDataChange(next);
        return { dados: next, pilha, indice: pilha.length - 1 };
      });
    },
    [maxHistory, onDataChange]
  );

  // Atualização pontual de campo único
  const updateField = React.useCallback(
    (id: string, value: ValorCampo, origem = 'painel') => {
      setDados(prev => ({ ...prev, [id]: value }));
      setUltimoCampoAlterado(id);
      setOrigemCampoAlterado(origem);
      setVersaoCampoAlterado(v => v + 1);
    },
    [setDados]
  );

  // Atualização em lote de múltiplos campos
  const batchUpdateFields = React.useCallback(
    (novosCampos: DadosDocumento, origem = 'lote') => {
      setDados(prev => ({ ...prev, ...novosCampos }));
      const chaves = Object.keys(novosCampos);
      if (chaves.length > 0) {
        setUltimoCampoAlterado(chaves[chaves.length - 1]);
      }
      setOrigemCampoAlterado(origem);
      setVersaoCampoAlterado(v => v + 1);
    },
    [setDados]
  );

  // Desfazer (Undo)
  const canUndo = estado.indice > 0;
  const undo = React.useCallback(() => {
    if (estado.indice === 0) return;
    const alvo = estado.pilha[estado.indice - 1];
    setEstado(prev => {
      if (prev.indice === 0) return prev;
      const indice = prev.indice - 1;
      return { dados: prev.pilha[indice], pilha: prev.pilha, indice };
    });
    setVersaoCampoAlterado(v => v + 1);
    setOrigemCampoAlterado('undo');
    if (onDataChange) onDataChange(alvo);
  }, [estado.indice, estado.pilha, onDataChange]);

  // Refazer (Redo)
  const canRedo = estado.indice < estado.pilha.length - 1;
  const redo = React.useCallback(() => {
    if (estado.indice >= estado.pilha.length - 1) return;
    const alvo = estado.pilha[estado.indice + 1];
    setEstado(prev => {
      if (prev.indice >= prev.pilha.length - 1) return prev;
      const indice = prev.indice + 1;
      return { dados: prev.pilha[indice], pilha: prev.pilha, indice };
    });
    setVersaoCampoAlterado(v => v + 1);
    setOrigemCampoAlterado('redo');
    if (onDataChange) onDataChange(alvo);
  }, [estado.indice, estado.pilha, onDataChange]);

  // Checagem de formulário modificado em relação ao baseline.
  // Comparação por valor (não por referência) e SEM memo: campos de tabela carregam
  // arrays/objetos, então `!==` acusava alteração a cada re-render — e, com memo, uma
  // mutação in-place (mesma referência de `dados`) nunca era reavaliada. O baseline é
  // sempre uma cópia, então a comparação por valor é a única leitura correta.
  const isDirty = !dadosIguais(estado.dados, baselineDataRef.current);

  return {
    dados: estado.dados,
    setDados,
    updateField,
    batchUpdateFields,
    undo,
    redo,
    canUndo,
    canRedo,
    isDirty,
    resetFormState,
    ultimoCampoAlterado,
    versaoCampoAlterado,
    origemCampoAlterado,
  };
}
