/**
 * ============================================================================
 * App.tsx (Orquestrador da Aplicação)
 * ============================================================================
 *
 * Arquitetura & Distribuição de Responsabilidades:
 *
 * 1. App.tsx (este arquivo):
 *    - Atua exclusivamente como orquestrador de alto nível e integrador de layout.
 *    - Conecta os hooks especializados de estado, visualizadores, formulário e modais.
 *    - Renderiza a estrutura visual split-screen, atalhos de teclado e os modais.
 *
 * 2. hooks_App (Hooks especializados do App):
 *    - A. useFormHistory: Gerenciamento do estado `dados`, histórico Undo/Redo e `isDirty`.
 *    - B. useDocumentEngine: Ciclo de vida dos templates, parsing XML -> AST e erros.
 *    - C. useDocumentExporters: Exportações (Word .docx, PDF .pdf, JSON, ZIP).
 *    - D. useModalsManager: Estados e controles declarativos de abertura de modais.
 *    - E. useKeyboardShortcuts: Atalhos de teclado (Ctrl+S, Ctrl+Z, Ctrl+Y, Ctrl+M, Esc).
 *    - F. useFilePackageActions: Drag & Drop e uploads de múltiplos arquivos (.xml, .json, .zip).
 *    - G. useSidebarResizer: Redimensionamento e limites do divisor lateral.
 *
 * 3. hooks Globais:
 *    - usePreferencias: Preferências persistentes de UI (zoom, modo A4, dark mode, etc.).
 *    - useCamposFoco: Sincronização de foco e scroll bidirecional formulário <-> documento.
 *    - useToast: Notificações visuais flutuantes.
 * ============================================================================
 */

import React from 'react';
import { AlertTriangle, RotateCcw, X, Trash2, FileCode, Check } from 'lucide-react';
import { DocumentViewer } from './components/DocumentViewer';
import { ModelModal } from './components/ModelModal';
import { ImportWordModal } from './components/ImportWordModal';
import { SidebarToolbar } from './components/SidebarToolbar';
import { Sidebar } from './components/Sidebar';
import { CodeMirrorEditor } from './components/CodeMirrorEditor';
import { useToast } from './hooks/useToast';
import { usePreferencias } from './hooks/usePreferencias';
import { useCamposFoco } from './hooks/useCamposFoco';
import {
  useFormHistory,
  useDocumentEngine,
  useDocumentExporters,
  useModalsManager,
  useKeyboardShortcuts,
  useFilePackageActions,
  useSidebarResizer,
} from './hooks_App';
import { DEFAULT_TEMPLATES, TemplateItem } from './data/defaultTemplates';
import { StorageService } from './services/storageService';
import { construirEstadoInicial, parseXmlDocument, criarModeloIntermediario } from './utils/xmlParser';
import { converterDocxParaModeloXml } from './docx/converter';
import { TEMPLATE_NOVO_DOCUMENTO } from './utils/xmlEditorCompletions';
import { motivoDoErro } from './utils/erros';
import { calcularPreviewModelo } from './utils/previewModelo';
import { substituirDadosPeloJson } from './utils/jsonDados';
import {
  AcaoFechamento,
  decidirFechamentoEscolhido,
  decidirFecharLadoALado,
  decidirSalvarLadoALado,
  precisaConfirmarFechamento,
  textoConfirmacaoFechamento,
} from './utils/edicaoLadoALado';
import type { DadosDocumento, XmlPart } from './types';
export default function App() {
  // Notificações visuais
  const { toastMessage, toastTipo, showToast } = useToast();

  // Estado inicial derivado do LocalStorage para o template atual
  const initialFormState = React.useMemo(() => {
    const defaultTemplateId = (() => {
      try {
        const savedId = StorageService.getLastTemplateId();
        if (savedId) return savedId;
        const customList = StorageService.loadCustomTemplates();
        if (customList.length > 0) return customList[0].id;
      } catch {}
      return DEFAULT_TEMPLATES[0].id;
    })();

    const saved = StorageService.loadFormData(defaultTemplateId);
    if (saved && Object.keys(saved).length > 0) {
      return saved;
    }
    const tpl = DEFAULT_TEMPLATES.find(t => t.id === defaultTemplateId);
    if (tpl?.json) {
      try {
        const parsed = JSON.parse(tpl.json);
        return parsed.dados ? parsed.dados : parsed;
      } catch {}
    }
    return {};
  }, []);

  // A. Hook de Histórico e Estado dos Dados do Formulário
  const {
    dados,
    setDados,
    updateField,
    undo,
    redo,
    canUndo,
    canRedo,
    isDirty,
    resetFormState,
    ultimoCampoAlterado,
    versaoCampoAlterado,
    origemCampoAlterado,
  } = useFormHistory({ initialData: initialFormState });

  // B. Hook de Ciclo de Vida do Modelo, Templates e Engine XML
  const {
    customTemplates,
    currentTemplate,
    rawXml,
    xmlName,
    xmlParts,
    modelo,
    xmlError,
    aplicarNovoXmlEJson,
    handleSelectTemplate,
    adicionarTemplateSilencioso,
    handleRemoveCustomTemplate,
    carregarXmlEJson,
    aplicarJsonNoModeloPorNome,
  } = useDocumentEngine({
    showToast,
    onNovoEstadoGerado: resetFormState,
  });

  const handleNewTemplate = () => {
    carregarXmlEJson('Novo Documento.xml', TEMPLATE_NOVO_DOCUMENTO, null, undefined);
    showToast('Novo modelo em branco criado.');
  };

  // Inicializa e sincroniza dados do template ativo no LocalStorage
  React.useEffect(() => {
    if (modelo) {
      const saved = StorageService.loadFormData(currentTemplate.id);
      if (saved && Object.keys(saved).length > 0) {
        resetFormState(saved);
      } else if (currentTemplate.json) {
        try {
          const parsed = JSON.parse(currentTemplate.json);
          const payload = parsed.dados ? parsed.dados : parsed;
          resetFormState(payload);
        } catch {
          const initial = construirEstadoInicial(modelo.formulario.campos);
          resetFormState(initial);
        }
      } else {
        const initial = construirEstadoInicial(modelo.formulario.campos);
        resetFormState(initial);
      }
    }
  }, [currentTemplate.id]);

  // Persiste dados no LocalStorage em tempo real quando alterados.
  // A gravação pode falhar (cota excedida, modo privado): o serviço devolve `false` e
  // avisamos UMA vez por sequência de falhas — antes o erro era engolido e a interface
  // seguia como se o preenchimento estivesse salvo.
  const avisoFalhaAoSalvarRef = React.useRef(false);
  React.useEffect(() => {
    if (!currentTemplate?.id || !dados) return;
    const salvou = StorageService.saveFormDataForTemplate(currentTemplate.id, dados);
    if (salvou) {
      avisoFalhaAoSalvarRef.current = false;
      return;
    }
    if (avisoFalhaAoSalvarRef.current) return;
    avisoFalhaAoSalvarRef.current = true;
    showToast(
      'Não foi possível salvar o preenchimento neste navegador (armazenamento local cheio ou indisponível). Libere espaço para não perder dados.',
      'erro'
    );
  }, [dados, currentTemplate?.id, showToast]);

  // Hook de Preferências Visuais
  const {
    sidebarWidth,
    setSidebarWidth,
    sidebarCollapsed,
    setSidebarCollapsed,
    toolbarLateral,
    setToolbarLateral,
    zoomA4,
    setZoomA4,
    zoomFluido,
    setZoomFluido,
    modoA4,
    setModoA4,
    variaveisVermelhasWord,
    setVariaveisVermelhasWord,
    darkMode,
    setDarkMode,
    numeracaoAtiva,
    setNumeracaoAtiva,
    irParaCampoAtivo,
    setIrParaCampoAtivo,
    irParaDocumentoAtivo,
    setIrParaDocumentoAtivo,
    edicaoInline,
    setEdicaoInline,
    isResizing,
    setIsResizing,
    activeModelModalTab,
    setActiveModelModalTab,
  } = usePreferencias();

  // Hook de Foco e Sincronização Bidirecional Formulário <-> Documento
  const {
    campoFocadoDoc,
    campoFocadoSidebar,
    handleFocusFieldFromSidebar,
    handleFocusFieldInSidebar,
  } = useCamposFoco({
    sidebarCollapsed,
    irParaCampoAtivo,
    setSidebarCollapsed,
  });

  // C. Hook de Camada Unificada de Exportações e Downloads
  const {
    copiado,
    handleExportWord,
    handleExportPdf,
    handleSaveJson,
    handleSaveZip,
    handleCopiarTexto,
  } = useDocumentExporters({
    xmlName,
    rawXml,
    xmlParts,
    dados,
    numeracaoAtiva,
    variaveisVermelhasWord,
    showToast,
  });

  // D. Hook de Gerenciamento de Modais
  const {
    isModelModalOpen,
    openModelModal,
    closeModelModal,
    toggleModelModal,
    closeAllModals,
  } = useModalsManager();

  const [wordFileToConvert, setWordFileToConvert] = React.useState<File | null>(null);
  const [isConvertingWord, setIsConvertingWord] = React.useState(false);

  const [isSideBySideEditing, setIsSideBySideEditing] = React.useState(false);
  const [sideBySideXmlCode, setSideBySideXmlCode] = React.useState('');
  const [backupOriginalXml, setBackupOriginalXml] = React.useState('');
  /**
   * Partes do modelo no momento em que a edição lado a lado abriu (null = documento único).
   * O editor lateral mostra o documento UNIFICADO (`concatenarXmlsParticionados`), então
   * ao salvar as partes antigas não descrevem mais o texto: elas precisam sair de cena
   * para `rawXml` e `xmlParts` não divergirem.
   */
  const [sideBySidePartesOriginais, setSideBySidePartesOriginais] = React.useState<XmlPart[] | null>(null);
  /** XML do editor lado a lado como estava no último salvamento: base do indicador "nada para salvar". */
  const [sideBySideXmlSalvo, setSideBySideXmlSalvo] = React.useState('');
  /**
   * O que o editor lado a lado edita. O XML do modelo veio primeiro; o JSON de dados
   * usa o mesmo painel e a mesma pré-visualização ao vivo, mas persiste nos `dados`
   * em vez de regravar o XML.
   */
  const [modoLadoALado, setModoLadoALado] = React.useState<'xml' | 'json-dados'>('xml');
  const [sideBySideJsonCode, setSideBySideJsonCode] = React.useState('');
  const [sideBySideJsonSalvo, setSideBySideJsonSalvo] = React.useState('');
  /** Diálogo "salvar ou descartar?" ao fechar o editor com alteração pendente. */
  const [confirmarFechamentoLadoALado, setConfirmarFechamentoLadoALado] = React.useState(false);
  const [xmlEditorWidth, setXmlEditorWidth] = React.useState(420);
  const [isResizingXml, setIsResizingXml] = React.useState(false);

  /** Há alteração não salva no editor lado a lado? Controla o destaque do botão Salvar. */
  const ladoALadoSujo =
    modoLadoALado === 'xml'
      ? sideBySideXmlCode !== sideBySideXmlSalvo
      : sideBySideJsonCode !== sideBySideJsonSalvo;

  /** JSON de dados do editor lado a lado → dados usados na pré-visualização. */
  const dadosDoEditorJson = React.useMemo<DadosDocumento | null>(() => {
    if (!isSideBySideEditing || modoLadoALado !== 'json-dados') return null;
    try {
      const parsed = JSON.parse(sideBySideJsonCode);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      // Aceita tanto o payload puro quanto o arquivo exportado ({ xml, dados }).
      const alvo = (parsed as { dados?: unknown }).dados;
      const dadosJson = alvo && typeof alvo === 'object' && !Array.isArray(alvo) ? alvo : parsed;
      return dadosJson as DadosDocumento;
    } catch {
      return null;
    }
  }, [isSideBySideEditing, modoLadoALado, sideBySideJsonCode]);

  /** Aplica o JSON do editor lateral aos dados do formulário (persistidos pelo efeito de dados). */
  const aplicarJsonLadoALado = React.useCallback((manterAberto = true): boolean => {
    try {
      const parsed = JSON.parse(sideBySideJsonCode);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        showToast('O JSON deve ser um objeto válido.', 'erro');
        return false;
      }
      const tinhaAlteracoes = sideBySideJsonCode !== sideBySideJsonSalvo;
      const alvo = (parsed as { dados?: unknown }).dados;
      const novos = (alvo && typeof alvo === 'object' && !Array.isArray(alvo) ? alvo : parsed) as DadosDocumento;
      // JSON aplicado SUBSTITUI o preenchimento: campo apagado do JSON
      // deixa de existir no documento (antes a mescla mantinha o valor antigo).
      setDados(substituirDadosPeloJson(novos));
      setSideBySideJsonSalvo(sideBySideJsonCode);
      // Sem alteração desde o último salvamento não há o que anunciar (mesma
      // regra do modo XML): o toast de "salvo" seria falso.
      const mensagem = decidirSalvarLadoALado(
        'json-dados',
        sideBySideJsonCode,
        tinhaAlteracoes,
        manterAberto
      ).mensagem;
      if (mensagem) showToast(mensagem);
      return true;
    } catch (err) {
      showToast('Erro de sintaxe no JSON: ' + motivoDoErro(err), 'erro');
      return false;
    }
  }, [sideBySideJsonCode, sideBySideJsonSalvo, setDados, showToast]);

  /**
   * Salva o editor lado a lado conforme o modo: JSON de dados nos `dados`, XML no modelo.
   * É o mesmo caminho do botão "Salvar" e do Ctrl+S (o editor recebe este `onSave`).
   */
  const salvarLadoALado = React.useCallback((manterAberto = true): boolean => {
    if (modoLadoALado === 'json-dados') {
      return aplicarJsonLadoALado(manterAberto);
    }

    if (!ladoALadoSujo) return true;

    let salvou: boolean;
    if (sideBySidePartesOriginais && sideBySidePartesOriginais.length > 0) {
      // Documento particionado editado como um todo: salva como documento único para
      // manter rawXml e xmlParts coerentes (sem partes velhas apontando para outro texto).
      salvou = aplicarNovoXmlEJson(sideBySideXmlCode, dados, xmlName, [], { silencioso: true });
      if (salvou) setSideBySidePartesOriginais(null);
    } else {
      salvou = aplicarNovoXmlEJson(sideBySideXmlCode, dados, xmlName, undefined, {
        silencioso: true,
      });
    }

    // XML inválido: `aplicarNovoXmlEJson` já avisou o erro; o editor continua aberto
    // com o texto do usuário (senão "Salvar e fechar" fecharia perdendo tudo).
    if (!salvou) return false;

    // O backup passa a ser o texto SALVO: sem isto, fechar o editor depois de
    // salvar reaplicava o XML de quando ele abriu e o trabalho salvo se perdia.
    const decisao = decidirSalvarLadoALado('xml', sideBySideXmlCode, true, manterAberto);
    if (decisao.novoBackupXml !== null) setBackupOriginalXml(decisao.novoBackupXml);

    setSideBySideXmlSalvo(sideBySideXmlCode);
    showToast(decisao.mensagem);
    return true;
  }, [
    modoLadoALado,
    aplicarJsonLadoALado,
    ladoALadoSujo,
    sideBySidePartesOriginais,
    aplicarNovoXmlEJson,
    sideBySideXmlCode,
    dados,
    xmlName,
    showToast,
  ]);

  /**
   * Fecha o editor lado a lado de fato, aplicando a escolha do diálogo:
   * `null` = nada pendente (fecha direto), `'descartar'` = volta ao último
   * salvamento (só no XML) e `'salvar'` = salva antes de fechar.
   *
   * Se o salvamento falhar (XML inválido), o editor continua aberto com o texto
   * do usuário — fechar ali perderia tudo sem aviso além do alerta de erro.
   */
  const fecharLadoALadoAgora = React.useCallback(
    (acao: AcaoFechamento | null) => {
      if (acao === 'salvar') {
        // `false` = está fechando: a mensagem não pode dizer que a edição
        // lado a lado continua aberta.
        if (!salvarLadoALado(false)) return;
      } else {
        const decisao =
          acao === 'descartar'
            ? decidirFechamentoEscolhido({
                modo: modoLadoALado,
                acao,
                temBackup: Boolean(backupOriginalXml),
              })
            : decidirFecharLadoALado({
                modo: modoLadoALado,
                sujo: false,
                temBackup: Boolean(backupOriginalXml),
              });

        if (decisao.restaurarBackup) {
          // Descarte: restaurar o backup não é "salvar" — o aviso é o do diálogo.
          aplicarNovoXmlEJson(
            backupOriginalXml,
            dados,
            xmlName,
            sideBySidePartesOriginais ?? [],
            { silencioso: true }
          );
        }
        if (decisao.mensagem) showToast(decisao.mensagem);
      }

      setConfirmarFechamentoLadoALado(false);
      setSideBySidePartesOriginais(null);
      setIsSideBySideEditing(false);
    },
    [
      salvarLadoALado,
      modoLadoALado,
      backupOriginalXml,
      aplicarNovoXmlEJson,
      dados,
      xmlName,
      sideBySidePartesOriginais,
      showToast,
    ]
  );

  /** Botão X (e Esc): com alteração pendente, pergunta "salvar ou descartar?". */
  const solicitarFechamentoLadoALado = React.useCallback(() => {
    if (precisaConfirmarFechamento(ladoALadoSujo)) {
      setConfirmarFechamentoLadoALado(true);
      return;
    }
    fecharLadoALadoAgora(null);
  }, [ladoALadoSujo, fecharLadoALadoAgora]);

  // E. Hook de Atalhos Globais de Teclado.
  // Com o editor lado a lado aberto, Ctrl+S salva o que está nele (XML ou JSON de dados)
  // em vez de baixar um JSON; com o Modal de Modelo aberto, o atalho é do modal.
  useKeyboardShortcuts({
    onSaveJson: isSideBySideEditing ? () => salvarLadoALado() : handleSaveJson,
    onUndo: undo,
    onRedo: redo,
    onToggleModelModal: toggleModelModal,
    onEscape: () => {
      // O diálogo de fechamento do editor lado a lado é o primeiro a fechar.
      if (confirmarFechamentoLadoALado) {
        setConfirmarFechamentoLadoALado(false);
        return;
      }
      closeAllModals();
    },
    modalAberto: isModelModalOpen,
  });

  const startResizingXml = React.useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingXml(true);
    const startX = e.clientX;
    const startWidth = xmlEditorWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const newWidth = Math.max(300, Math.min(startWidth + delta, 900));
      setXmlEditorWidth(newWidth);
    };

    const onMouseUp = () => {
      setIsResizingXml(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, [xmlEditorWidth]);

  const previewModelo = React.useMemo(
    () =>
      calcularPreviewModelo({
        isSideBySideEditing,
        modo: modoLadoALado,
        sideBySideXmlCode,
        modelo,
        xmlName,
        xmlParts,
      }),
    [isSideBySideEditing, modoLadoALado, sideBySideXmlCode, modelo, xmlName, xmlParts]
  );

  const handleConvertWord = async () => {
    if (!wordFileToConvert) return;
    setIsConvertingWord(true);
    try {
      const { xml, jsonInicial, nomeSugerido } = await converterDocxParaModeloXml(wordFileToConvert);

      carregarXmlEJson(xml, nomeSugerido, jsonInicial, undefined);
      showToast(`Modelo importado com sucesso: ${nomeSugerido}`);
      setWordFileToConvert(null);
      openModelModal(); // Abre o painel para edição imediata
    } catch (error) {
      console.error(error);
      showToast('Erro ao converter o documento Word: ' + motivoDoErro(error), 'erro');
    } finally {
      setIsConvertingWord(false);
    }
  };

  // F. Hook de Drag & Drop e Uploads de Pacotes de Arquivos
  const {
    isDraggingFile,
    handleUploadXml,
    handleUploadZip,
    handleUploadJson,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  } = useFilePackageActions({
    setDados,
    xmlName,
    carregarXmlEJson,
    adicionarTemplateSilencioso,
    // JSON traz `{ xml: "<modelo>.xml", dados }`: aplica no modelo citado.
    aplicarJsonNoModeloIndicado: aplicarJsonNoModeloPorNome,
    onWordFileDropped: (file: File) => setWordFileToConvert(file),
    showToast,
  });

  // G. Hook de Redimensionamento do Divisor
  const { startResizing } = useSidebarResizer({
    isResizing,
    setIsResizing,
    setSidebarWidth,
    isSideBySideEditing,
    xmlEditorWidth,
  });

  // Carregar string JSON pré-preenchida de um template
  const handleLoadJsonString = React.useCallback(
    (jsonStr: string) => {
      try {
        const parsed = JSON.parse(jsonStr);
        if (parsed && typeof parsed === 'object') {
          const payload = parsed.dados ? parsed.dados : parsed;
          resetFormState(payload);
          const salvou =
            !currentTemplate?.id ||
            StorageService.saveFormDataForTemplate(currentTemplate.id, payload);
          if (salvou) {
            showToast('Preenchimento do template carregado com sucesso!');
          } else {
            showToast(
              'Preenchimento aplicado na tela, mas NÃO foi salvo (armazenamento local cheio ou indisponível).',
              'erro'
            );
          }
        }
      } catch (err) {
        showToast('Erro ao carregar dados do template: ' + motivoDoErro(err), 'erro');
      }
    },
    [resetFormState, currentTemplate?.id, showToast]
  );

  // Estado do modal de confirmação de limpeza
  const [showClearConfirmModal, setShowClearConfirmModal] = React.useState(false);

  // Estado do modal de exclusão de template
  const [templateToDelete, setTemplateToDelete] = React.useState<TemplateItem | null>(null);

  // Solicitar limpeza de formulário
  const handleClearForm = React.useCallback(() => {
    if (!modelo) return;
    setShowClearConfirmModal(true);
  }, [modelo]);

  // Executar a limpeza confirmada
  const handleConfirmClear = React.useCallback(() => {
    if (!modelo) return;
    const initial = construirEstadoInicial(modelo.formulario.campos);
    resetFormState(initial);
    if (currentTemplate?.id) {
      StorageService.saveFormDataForTemplate(currentTemplate.id, initial);
    }
    setShowClearConfirmModal(false);
    showToast('Formulário limpo com sucesso.');
  }, [modelo, resetFormState, currentTemplate?.id, showToast]);

  // Handlers de controle do menu lateral
  const isTelaPequena = () => typeof window !== 'undefined' && window.innerWidth < 768;

  const handleToggleSidebar = () => {
    setSidebarCollapsed(collapsedAtual => {
      const proximo = !collapsedAtual;
      if (!proximo) setToolbarLateral(false);
      return proximo;
    });
  };

  const handleDoubleToggleSidebar = () => {
    if (isTelaPequena()) return;
    setSidebarCollapsed(false);
    setToolbarLateral(valor => !valor);
  };

  const handleRestaurarToolbarTopo = () => {
    setToolbarLateral(false);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex flex-col h-screen w-screen overflow-hidden bg-slate-100 dark:bg-slate-950 font-sans select-none"
    >
      {/* Notificação Toast */}
      {toastMessage && (
        <div
          className={`fixed bottom-6 right-6 z-50 max-w-md px-4 py-2.5 rounded-lg shadow-xl border text-xs font-medium flex items-start gap-2 break-words text-white animate-in fade-in slide-in-from-bottom-3 duration-200 ${
            toastTipo === 'erro'
              ? 'bg-rose-900/95 border-rose-600'
              : 'bg-slate-900 border-slate-700'
          }`}
        >
          <span
            className={`mt-1 shrink-0 w-2 h-2 rounded-full ${
              toastTipo === 'erro' ? 'bg-rose-400' : 'bg-emerald-400 animate-pulse'
            }`}
          />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Overlay Visual de Drag & Drop */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-blue-600/20 backdrop-blur-xs border-4 border-dashed border-blue-500 flex items-center justify-center pointer-events-none">
          <div className="bg-white p-6 rounded-2xl shadow-2xl border border-blue-200 text-center space-y-2 max-w-sm mx-4">
            <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mx-auto text-xl font-bold">
              +
            </div>
            <h3 className="text-base font-bold text-slate-800">Solte os arquivos aqui</h3>
            <p className="text-xs text-slate-500">
              Arraste Modelo, Dados, ambos juntos ou um Pacote ZIP para carregamento automático.
            </p>
          </div>
        </div>
      )}

      {/* Área de Trabalho Dividida (Split Screen) */}
      <div className="flex-1 flex overflow-hidden relative">
        {modelo ? (
          <>
            {/* 1. Editor XML Lateral (Far Left quando isSideBySideEditing está ativo) */}
            {isSideBySideEditing && (
              <>
                <div 
                  style={{ width: `${xmlEditorWidth}px` }}
                  className="flex flex-col h-full bg-slate-900 border-r border-slate-800 shrink-0 relative shadow-xl z-10"
                >
                  {/* Header do Editor Lateral */}
                  <div className="flex items-center justify-between px-4 py-3 bg-slate-950 border-b border-slate-800 text-xs text-purple-300">
                    <div className="flex items-center gap-2 truncate">
                      <FileCode className="w-4 h-4 text-purple-400 shrink-0" />
                      <span
                        className="font-mono font-semibold truncate"
                        title={modoLadoALado === 'xml' ? xmlName : `${xmlName.replace(/\.xml$/i, '')}_dados.json`}
                      >
                        {modoLadoALado === 'xml' ? xmlName : `${xmlName.replace(/\.xml$/i, '')}_dados.json`}
                      </span>
                      <span className="text-[10px] bg-purple-950 text-purple-300 px-1.5 py-0.5 rounded border border-purple-800/60 uppercase">Lado a Lado</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => salvarLadoALado()}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded font-medium shadow-xs transition ${
                          ladoALadoSujo
                            ? 'bg-purple-600 hover:bg-purple-500 text-white'
                            : 'bg-slate-800 border border-slate-700 text-slate-500 hover:bg-slate-800'
                        }`}
                        title={
                          ladoALadoSujo
                            ? 'Salvar alterações permanentemente'
                            : 'Nada para salvar: sem alterações desde o último salvamento'
                        }
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Salvar</span>
                      </button>
                      <button
                        type="button"
                        onClick={solicitarFechamentoLadoALado}
                        className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition"
                        title={
                          ladoALadoSujo
                            ? 'Fechar — pergunta se você quer salvar ou descartar'
                            : 'Fechar o editor lado a lado'
                        }
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Editor CodeMirror */}
                  <div className="flex-1 min-h-0 bg-slate-950 flex flex-col">
                    {modoLadoALado === 'xml' ? (
                      <CodeMirrorEditor
                        value={sideBySideXmlCode}
                        onChange={(code) => setSideBySideXmlCode(code)}
                        language="xml"
                        readOnly={false}
                        onSave={() => salvarLadoALado()}
                        placeholder="Edite o XML aqui..."
                      />
                    ) : (
                      <CodeMirrorEditor
                        value={sideBySideJsonCode}
                        onChange={(code) => setSideBySideJsonCode(code)}
                        language="json"
                        readOnly={false}
                        onSave={() => salvarLadoALado()}
                        placeholder='{\n  "campo": "valor"\n}'
                      />
                    )}
                  </div>
                </div>

                {/* Divisor Redimensionável para o Editor XML */}
                <div
                  onMouseDown={startResizingXml}
                  onDoubleClick={() => {
                    setXmlEditorWidth(420);
                    showToast('Largura do editor XML restaurada para 420px');
                  }}
                  className={`w-[6px] bg-transparent hover:bg-blue-500/20 cursor-col-resize shrink-0 transition-colors z-20 relative group ${
                    isResizingXml ? 'bg-blue-500/30' : ''
                  }`}
                  title="Arraste para redimensionar editor XML (Duplo clique para 420px)"
                >
                  <div
                    className={`w-[2px] h-full mx-auto transition-colors ${
                      isResizingXml
                        ? 'bg-blue-600'
                        : 'bg-slate-300 dark:bg-slate-700 group-hover:bg-blue-500'
                    }`}
                  />
                  <div className="absolute inset-y-0 left-0 -right-2" />
                </div>
              </>
            )}

            {/* 2. Sidebar (Barra de formulário / Middle) */}
            <Sidebar
              estrutura={previewModelo.formulario}
              dados={dados}
              onChange={updateField}
              onFieldFocus={handleFocusFieldFromSidebar}
              campoFocadoSidebar={campoFocadoSidebar}
              deslocarSidebar={irParaCampoAtivo}
              collapsed={sidebarCollapsed}
              onToggleCollapse={handleToggleSidebar}
              onDoubleToggleCollapse={handleDoubleToggleSidebar}
              toolbarLateral={toolbarLateral}
              onToggleToolbarLateral={handleRestaurarToolbarTopo}
              sidebarWidth={sidebarWidth}
              headerActions={
                <SidebarToolbar
                  customTemplates={customTemplates}
                  onRemoveCustomTemplate={setTemplateToDelete}
                  currentXmlName={xmlName}
                  onSelectTemplate={handleSelectTemplate}
                  onNewTemplate={handleNewTemplate}
                  onLoadJson={handleLoadJsonString}
                  onToggleSidebar={handleToggleSidebar}
                  onDoubleToggleSidebar={handleDoubleToggleSidebar}
                  onUploadXml={handleUploadXml}
                  onUploadJson={handleUploadJson}
                  onUploadZip={handleUploadZip}
                  onSaveJson={handleSaveJson}
                  onSaveZip={handleSaveZip}
                  onExportWord={handleExportWord}
                  onExportPdf={handleExportPdf}
                  
                  onOpenModelModal={openModelModal}
                  onClearForm={handleClearForm}
                  variaveisVermelhasWord={variaveisVermelhasWord}
                  onToggleVariaveisVermelhas={() => setVariaveisVermelhasWord(v => !v)}
                  numeracaoAtiva={numeracaoAtiva}
                  onToggleNumeracao={() => setNumeracaoAtiva(!numeracaoAtiva)}
                  edicaoInline={edicaoInline}
                  onToggleEdicaoInline={() => setEdicaoInline(!edicaoInline)}
                  irParaCampoAtivo={irParaCampoAtivo}
                  onToggleIrParaCampo={() => {
                    setIrParaCampoAtivo(prev => {
                      const next = !prev;
                      showToast(next ? 'Ir para o Campo: Ativado (←)' : 'Ir para o Campo: Desativado');
                      return next;
                    });
                  }}
                  irParaDocumentoAtivo={irParaDocumentoAtivo}
                  onToggleIrParaDocumento={() => {
                    setIrParaDocumentoAtivo(prev => {
                      const next = !prev;
                      showToast(next ? 'Ir para o Documento: Ativado (→)' : 'Ir para o Documento: Desativado');
                      return next;
                    });
                  }}
                  modoA4={modoA4}
                  onToggleModoA4={() => setModoA4(m => !m)}
                  darkMode={darkMode}
                  onToggleDarkMode={() => setDarkMode(m => !m)}
                  collapsed={toolbarLateral || sidebarCollapsed}
                  zoom={modoA4 ? zoomA4 : zoomFluido}
                  onZoomIn={() => {
                    if (modoA4) {
                      setZoomA4(z => Math.min(200, z + 10));
                    } else {
                      setZoomFluido(z => Math.min(200, z + 10));
                    }
                  }}
                  onZoomOut={() => {
                    if (modoA4) {
                      setZoomA4(z => Math.max(50, z - 10));
                    } else {
                      setZoomFluido(z => Math.max(50, z - 10));
                    }
                  }}
                  onResetZoom={() => {
                    if (modoA4) {
                      setZoomA4(100);
                      showToast('Zoom da página A4 restaurado para 100%');
                    } else {
                      setZoomFluido(100);
                      showToast('Tamanho da fonte restaurado para 100%');
                    }
                  }}
                  onCopiarTexto={handleCopiarTexto}
                  copiado={copiado}
                />
              }
            />

            {/* Divisor Redimensionável para a Sidebar */}
            {(!sidebarCollapsed || isSideBySideEditing) && (
              <div
                onMouseDown={startResizing}
                onDoubleClick={() => {
                  const defaultWidth = Math.round(window.innerWidth * 0.33);
                  setSidebarWidth(Math.max(280, Math.min(defaultWidth, 800)));
                  showToast('Largura da barra lateral restaurada para 33%');
                }}
                className={`w-[6px] bg-transparent hover:bg-blue-500/20 cursor-col-resize shrink-0 transition-colors z-20 relative group ${
                  isResizing ? 'bg-blue-500/30' : ''
                }`}
                title="Arraste para redimensionar (Duplo clique para restaurar 33%)"
              >
                <div
                  className={`w-[2px] h-full mx-auto transition-colors ${
                    isResizing
                      ? 'bg-blue-600'
                      : 'bg-slate-300 dark:bg-slate-700 group-hover:bg-blue-500'
                  }`}
                />
                <div className="absolute inset-y-0 left-0 -right-2" />
              </div>
            )}

            {/* Visualizador do Documento em Tempo Real */}
              <DocumentViewer
                conteudo={previewModelo.conteudo}
                dados={dadosDoEditorJson ?? dados}
                estrutura={previewModelo.formulario}
                ultimoCampoAlterado={ultimoCampoAlterado}
                versaoCampoAlterado={versaoCampoAlterado}
                origemCampoAlterado={origemCampoAlterado}
                campoFocadoDoc={campoFocadoDoc}
                onFocusField={handleFocusFieldInSidebar}
                onUpdateField={updateField}
                numeracaoAtiva={numeracaoAtiva}
                edicaoInline={edicaoInline}
                irParaCampoAtivo={irParaCampoAtivo}
                deslocarDocumento={irParaDocumentoAtivo}
                variaveisVermelhasWord={variaveisVermelhasWord}
                nomeDocumento={xmlName}
                zoom={modoA4 ? zoomA4 : zoomFluido}
                modoA4={modoA4}
                comentarios={previewModelo.comentarios}
              />
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {xmlError ? `Erro ao carregar template: ${xmlError}` : 'Erro ao carregar o template XML.'}
            </p>
            <p className="text-xs mt-1 text-slate-400">Abra o editor de código para verificar e corrigir a estrutura ou restaure um modelo padrão.</p>
            <div className="flex items-center gap-3 mt-4">
              <button
                type="button"
                onClick={openModelModal}
                className="px-4 py-2 bg-blue-600 text-white rounded-md text-xs font-semibold hover:bg-blue-500 transition shadow-xs"
              >
                Abrir Painel de Variáveis / Editor XML
              </button>
              <button
                type="button"
                onClick={() => handleSelectTemplate(DEFAULT_TEMPLATES[0])}
                className="px-4 py-2 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md text-xs font-semibold hover:bg-slate-300 dark:hover:bg-slate-700 transition"
              >
                Restaurar Modelo Padrão
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Variáveis e Inspetor de Modelo */}
      {modelo && (
          <ModelModal
            isOpen={isModelModalOpen}
            onClose={closeModelModal}
            modelo={{ ...modelo, dados }}
            rawXml={rawXml}
            xmlParts={xmlParts}
            xmlName={xmlName}
            onUpdateField={updateField}
            onUpdateMultipleFields={novosDados => {
              // Mesma regra do editor lado a lado: o JSON aplicado substitui.
              setDados(substituirDadosPeloJson(novosDados));
              showToast('Preenchimento substituído pelo JSON aplicado.');
            }}
            onApplyAll={aplicarNovoXmlEJson}
            onApplyXml={(novoXml, novoNome) => aplicarNovoXmlEJson(novoXml, dados, novoNome)}
            onStartSideBySide={(xmlContent, partes) => {
              // O modal manda o documento UNIFICADO: em modelo particionado o editor
              // lateral antigo recebia só `parts[0]` e salvava um fragmento por cima do
              // modelo inteiro. As partes originais ficam guardadas para o descarte.
              setBackupOriginalXml(rawXml);
              setSideBySidePartesOriginais(partes && partes.length > 0 ? partes : null);
              setSideBySideXmlCode(xmlContent);
              setSideBySideXmlSalvo(xmlContent);
              setModoLadoALado('xml');
              setIsSideBySideEditing(true);
              showToast(
                partes && partes.length > 0
                  ? `Modo de Edição lado a lado ativado (documento unificado de ${partes.length} partes).`
                  : 'Modo de Edição lado a lado ativado.'
              );
            }}
            onStartSideBySideJson={(jsonContent) => {
              setSideBySidePartesOriginais(null);
              setSideBySideJsonCode(jsonContent);
              setSideBySideJsonSalvo(jsonContent);
              setModoLadoALado('json-dados');
              setIsSideBySideEditing(true);
              showToast('Edição lado a lado do JSON de dados ativada.');
            }}
            activeTab={activeModelModalTab}
            onTabChange={aba => setActiveModelModalTab(aba)}
          />
      )}

      {/* Diálogo: fechar o editor lado a lado com alteração pendente */}
      {confirmarFechamentoLadoALado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl max-w-md w-full p-6 text-slate-800 dark:text-slate-100 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 rounded-lg shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Fechar o editor lado a lado?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Há alterações não salvas no{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {modoLadoALado === 'xml' ? 'XML do modelo' : 'JSON de dados'}
                  </span>
                  .{' '}
                  {textoConfirmacaoFechamento({
                    modo: modoLadoALado,
                    temBackup: Boolean(backupOriginalXml),
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmarFechamentoLadoALado(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded transition"
                title="Continuar editando (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmarFechamentoLadoALado(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition"
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={() => fecharLadoALadoAgora('descartar')}
                className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500 rounded-lg transition flex items-center gap-1.5 shadow-sm"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Descartar
              </button>
              <button
                type="button"
                onClick={() => fecharLadoALadoAgora('salvar')}
                className="px-3.5 py-2 text-xs font-medium text-white bg-purple-600 hover:bg-purple-500 rounded-lg transition flex items-center gap-1.5 shadow-sm"
              >
                <Check className="w-3.5 h-3.5" />
                Salvar e fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação para Limpar Formulário */}
      {showClearConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl max-w-md w-full p-6 text-slate-800 dark:text-slate-100 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 rounded-lg shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Limpar Formulário
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Tem certeza que deseja limpar todos os campos preenchidos do documento{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    "{xmlName}"
                  </span>
                  ? Essa ação irá resetar os valores salvos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowClearConfirmModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowClearConfirmModal(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500 rounded-lg transition flex items-center gap-1.5 shadow-sm"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar Formulário
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação para Excluir Template */}
      {templateToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl max-w-md w-full p-6 text-slate-800 dark:text-slate-100 space-y-5">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 rounded-lg shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Excluir Modelo
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  O que você deseja excluir do modelo{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    "{templateToDelete.nome}"
                  </span>
                  ?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplateToDelete(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {templateToDelete.json ? (
                <>
                  <button
                    onClick={() => {
                      handleRemoveCustomTemplate(templateToDelete, true, false);
                      setTemplateToDelete(null);
                    }}
                    className="w-full text-left px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition group"
                  >
                    <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-red-600 dark:group-hover:text-red-400 text-sm">
                      Apagar Modelo
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Remove o documento da lista, mas mantém os dados pré-preenchidos salvos para usar depois.
                    </div>
                  </button>
                  
                  <button
                    onClick={() => {
                      handleRemoveCustomTemplate(templateToDelete, false, true);
                      setTemplateToDelete(null);
                    }}
                    className="w-full text-left px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition group"
                  >
                    <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-red-600 dark:group-hover:text-red-400 text-sm">
                      Apagar Dados
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Mantém o modelo na lista, mas remove os dados preenchidos históricos.
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      handleRemoveCustomTemplate(templateToDelete, true, true);
                      setTemplateToDelete(null);
                    }}
                    className="w-full text-left px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition group"
                  >
                    <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-red-600 dark:group-hover:text-red-400 text-sm">
                      Apagar Tudo (Modelo e Dados)
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Remove o modelo da lista e deleta todos os dados associados.
                    </div>
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    handleRemoveCustomTemplate(templateToDelete, true, false);
                    setTemplateToDelete(null);
                  }}
                  className="w-full text-left px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition group flex items-center justify-between"
                >
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-red-600 dark:group-hover:text-red-400 text-sm">
                      Excluir Modelo
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Remove o modelo XML selecionado da sua lista.
                    </div>
                  </div>
                  <Trash2 className="w-5 h-5 text-slate-400 group-hover:text-red-500" />
                </button>
              )}
            </div>
            
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setTemplateToDelete(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      
      <ImportWordModal 
        file={wordFileToConvert}
        isOpen={!!wordFileToConvert}
        onClose={() => setWordFileToConvert(null)}
        onConfirm={handleConvertWord}
        isConverting={isConvertingWord}
      />
    </div>
  );
}
