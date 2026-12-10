/**
 * ============================================================================
 * useDocumentExporters (Camada Unificada de Exportações e Downloads)
 * ============================================================================
 *
 * Atribuições & Responsabilidades:
 * 1. Geração e download de documentos Microsoft Word (.docx) formatados.
 * 2. Geração e download de arquivos PDF vetoriais (.pdf).
 * 3. Exportação do preenchimento estruturado de dados em formato JSON.
 * 4. Empacotamento e download do pacote ZIP completo (XML + JSON).
 * 5. Cópia limpa do texto integral do documento para a área de transferência.
 * 6. Tratamento unificado de mensagens e feedbacks visuais via useToast.
 */

import React from 'react';
import { exportarParaPdf } from '../utils/pdfExporter';
import { exportarParaWord } from '../utils/wordExporter';
import { FilePackageService } from '../services/filePackageService';
import { XmlPart, DadosDocumento } from '../types';
import { ToastTipo } from '../hooks/useToast';
import { motivoDoErro } from '../utils/erros';

interface UseDocumentExportersProps {
  xmlName: string;
  rawXml: string;
  xmlParts?: XmlPart[] | null;
  dados: DadosDocumento;
  numeracaoAtiva: boolean;
  variaveisVermelhasWord: boolean;
  showToast: (msg: string, tipo?: ToastTipo) => void;
}

export function useDocumentExporters({
  xmlName,
  rawXml,
  xmlParts,
  dados,
  numeracaoAtiva,
  variaveisVermelhasWord,
  showToast,
}: UseDocumentExportersProps) {
  const [copiado, setCopiado] = React.useState<boolean>(false);

  // Timer do "Copiado!" — guardado para não sobreviver ao componente (setState em
  // componente desmontado é no-op, mas o timer segue rodando e segura o closure).
  const copiadoTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const agendarFimDoAviso = React.useCallback(() => {
    if (copiadoTimerRef.current) clearTimeout(copiadoTimerRef.current);
    copiadoTimerRef.current = setTimeout(() => {
      copiadoTimerRef.current = null;
      setCopiado(false);
    }, 2500);
  }, []);

  React.useEffect(() => {
    return () => {
      if (copiadoTimerRef.current) {
        clearTimeout(copiadoTimerRef.current);
        copiadoTimerRef.current = null;
      }
    };
  }, []);

  // Exportar Word (.docx)
  const handleExportWord = React.useCallback(async () => {
    const docElement = document.getElementById('documento-visualizado') as HTMLElement | null;
    if (!docElement) {
      showToast(
        'Não foi possível localizar o documento na tela. Recarregue a página e tente novamente.',
        'erro'
      );
      return;
    }
    try {
      showToast('Gerando documento Word formatado...');
      await exportarParaWord(docElement, `${xmlName.replace(/\.xml$/i, '')}.docx`, {
        ativarNumeracaoDocumento: numeracaoAtiva,
        variaveisVermelhas: variaveisVermelhasWord,
      });
      showToast('Documento Word (.docx) gerado com sucesso!');
    } catch (err) {
      console.error('Falha ao exportar Word:', err instanceof Error ? err.stack : err);
      showToast(`Erro ao gerar o Word: ${motivoDoErro(err)}`, 'erro');
    }
  }, [xmlName, numeracaoAtiva, variaveisVermelhasWord, showToast]);

  // Exportar PDF (.pdf)
  const handleExportPdf = React.useCallback(async () => {
    const docElement = document.getElementById('documento-visualizado') as HTMLElement | null;
    if (!docElement) {
      showToast(
        'Não foi possível localizar o documento na tela. Recarregue a página e tente novamente.',
        'erro'
      );
      return;
    }
    try {
      showToast('Gerando arquivo PDF vetorial...');
      await exportarParaPdf(docElement, `${xmlName.replace(/\.xml$/i, '')}.pdf`, {
        ativarNumeracaoDocumento: numeracaoAtiva,
        variaveisVermelhas: variaveisVermelhasWord,
      });
      showToast('Arquivo PDF (.pdf) gerado com sucesso!');
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
      showToast(`Erro ao gerar o PDF: ${motivoDoErro(err)}`, 'erro');
    }
  }, [xmlName, numeracaoAtiva, variaveisVermelhasWord, showToast]);

  // Salvar JSON de preenchimento
  const handleSaveJson = React.useCallback(() => {
    try {
      FilePackageService.exportJsonData(xmlName, dados);
      showToast('Arquivo JSON baixado com sucesso!');
    } catch (err) {
      console.error('Erro ao gerar o JSON:', err);
      showToast(`Erro ao gerar o JSON: ${motivoDoErro(err)}`, 'erro');
    }
  }, [xmlName, dados, showToast]);

  // Salvar Pacote ZIP contendo XML + JSON juntos
  const handleSaveZip = React.useCallback(async () => {
    try {
      showToast('Empacotando modelo XML e preenchimento JSON...');
      await FilePackageService.exportZipPackage(xmlName, rawXml, dados, xmlParts);
      showToast('Pacote ZIP (XML + JSON) baixado com sucesso!');
    } catch (err) {
      console.error('Erro ao gerar pacote ZIP:', err);
      showToast(`Erro ao gerar o pacote ZIP: ${motivoDoErro(err)}`, 'erro');
    }
  }, [xmlName, rawXml, dados, xmlParts, showToast]);

  // Copiar todo o texto gerado
  const handleCopiarTexto = React.useCallback(async () => {
    const docElement = document.getElementById('documento-visualizado');
    if (!docElement) {
      showToast('O documento não está disponível para cópia. Recarregue a página.', 'erro');
      return;
    }
    const text = docElement.innerText;
    try {
      await navigator.clipboard.writeText(text);
      setCopiado(true);
      showToast('Texto do documento copiado para a área de transferência!');
      agendarFimDoAviso();
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      const copiou = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (!copiou) {
        // `execCommand` devolve false quando o navegador bloqueia: antes o app
        // anunciava "copiado" mesmo sem nada na área de transferência.
        showToast('Não foi possível copiar o texto. Selecione o conteúdo e copie manualmente.', 'erro');
        return;
      }
      setCopiado(true);
      showToast('Texto copiado com sucesso!');
      agendarFimDoAviso();
    }
  }, [showToast, agendarFimDoAviso]);

  return {
    copiado,
    handleExportWord,
    handleExportPdf,
    handleSaveJson,
    handleSaveZip,
    handleCopiarTexto,
  };
}
