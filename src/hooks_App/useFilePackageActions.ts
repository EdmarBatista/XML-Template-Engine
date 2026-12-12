/**
 * ============================================================================
 * useFilePackageActions
 * ============================================================================
 *
 * Atribuições & Responsabilidades:
 * 1. Gerenciar interações de Drag & Drop de arquivos (XML, JSON, ZIP).
 * 2. Processar uploads de arquivos XML individuais, preenchimentos JSON e pacotes ZIP.
 *
 * A exportação (JSON/ZIP) é responsabilidade de useDocumentExporters; as cópias que
 * existiam aqui duplicavam aquele hook e foram removidas.
 */

import React from 'react';
import { FilePackageService } from '../services/filePackageService';
import { XmlPart, DadosDocumento } from '../types';
import { concatenarXmlsParticionados, extrairIndiceParteXml } from '../utils/xmlParser';

import { motivoDoErro } from '../utils/erros';
import { substituirDadosPeloJson } from '../utils/jsonDados';
import { nomeDoModeloNoJson, normalizarNomeTemplate } from '../utils/templates';
import type { ToastTipo } from '../hooks/useToast';
interface UseFilePackageActionsProps {
  setDados: React.Dispatch<React.SetStateAction<DadosDocumento>>;
  /** Nome do modelo aberto (para comparar com o `xml` citado no JSON). */
  xmlName: string;
  /** Abre o modelo citado no JSON e aplica o preenchimento nele. `false` = não existe. */
  aplicarJsonNoModeloIndicado: (nome: string, dados: DadosDocumento) => boolean;
  carregarXmlEJson: (
    novoXml: string,
    nomeArquivoXml: string,
    jsonPayload?: DadosDocumento,
    partesCarregadas?: XmlPart[]
  ) => void;
  adicionarTemplateSilencioso: (nome: string, xml: string) => void;
  onWordFileDropped?: (file: File) => void;
  showToast: (msg: string, tipo?: ToastTipo) => void;
}

export function useFilePackageActions({
  setDados,
  xmlName,
  aplicarJsonNoModeloIndicado,
  carregarXmlEJson,
  adicionarTemplateSilencioso,
  onWordFileDropped,
  showToast,
}: UseFilePackageActionsProps) {
  const [isDraggingFile, setIsDraggingFile] = React.useState(false);

  /**
   * Aplica um preenchimento JSON respeitando o campo `xml` do próprio arquivo.
   *
   * O JSON exportado traz `{ xml: "Modelo.xml", dados }`. Se ele aponta um modelo
   * diferente do aberto e esse modelo existe na lista, o app ABRE o modelo citado
   * e aplica lá; caso contrário, aplica no modelo aberto (comportamento anterior).
   */
  const aplicarJsonRecebido = React.useCallback(
    (jsonRecebido: unknown, mensagemNoModeloAberto: string): void => {
      const comDados = jsonRecebido as { dados?: unknown } | null;
      const payload =
        comDados && typeof comDados === 'object' && comDados.dados ? comDados.dados : jsonRecebido;

      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        showToast('O JSON deve ser um objeto de dados válido.', 'erro');
        return;
      }

      const indicado = nomeDoModeloNoJson(jsonRecebido);
      const apontaOutroModelo =
        indicado !== '' && normalizarNomeTemplate(indicado) !== normalizarNomeTemplate(xmlName);

      if (apontaOutroModelo && aplicarJsonNoModeloIndicado(indicado, payload as DadosDocumento)) {
        return;
      }

      if (apontaOutroModelo) {
        showToast(
          `O modelo "${indicado}" citado no JSON não está na lista — aplicando no modelo aberto.`,
          'erro'
        );
      }

      setDados(substituirDadosPeloJson(payload as DadosDocumento));
      showToast(mensagemNoModeloAberto);
    },
    [aplicarJsonNoModeloIndicado, xmlName, setDados, showToast]
  );

  // Processa arquivo ZIP contendo XML (único ou partes) e JSON
  const processarArquivoZip = React.useCallback(
    async (file: File) => {
      try {
        showToast('Lendo pacote ZIP...');
        const { xmlText, xmlFileName, jsonData, xmlParts: zipParts } =
          await FilePackageService.parseZipPackage(file);

        if (xmlText) {
          carregarXmlEJson(xmlText, xmlFileName, jsonData, zipParts);
          showToast(`Pacote ZIP "${file.name}" carregado com sucesso!`);
        } else if (jsonData) {
          aplicarJsonRecebido(jsonData, 'Preenchimento substituído pelo JSON do pacote.');
        }
      } catch (err) {
        console.error(err);
        showToast('Erro ao ler arquivo ZIP: ' + motivoDoErro(err), 'erro');
      }
    },
    [aplicarJsonRecebido, carregarXmlEJson, showToast]
  );

  // Processa lista de múltiplos arquivos XML e/ou JSON (Drop ou File Input)
  const processarMultiplosArquivos = React.useCallback(
    async (files: File[]) => {
      // 0. Caso haja arquivo Word (.docx)
      const docxFile = files.find(
        f => f.name.toLowerCase().endsWith('.docx') || f.type.includes('wordprocessingml')
      );
      if (docxFile) {
        if (onWordFileDropped) {
          onWordFileDropped(docxFile);
        }
        return;
      }

      // 1. Caso haja um arquivo ZIP
      const zipFile = files.find(
        f => f.name.toLowerCase().endsWith('.zip') || f.type.includes('zip')
      );
      if (zipFile) {
        await processarArquivoZip(zipFile);
        return;
      }

      const xmlFiles = files.filter(
        f => f.name.toLowerCase().endsWith('.xml') || f.type.includes('xml')
      );
      const jsonFile = files.find(
        f => f.name.toLowerCase().endsWith('.json') || f.type.includes('json')
      );

      let jsonData: DadosDocumento | null = null;
      if (jsonFile) {
        try {
          const jsonText = await jsonFile.text();
          jsonData = JSON.parse(jsonText);
        } catch (err) {
          console.warn('JSON inválido:', err);
          // O XML ao lado carrega normalmente; sem este aviso o usuário acha que
          // o preenchimento também entrou.
          showToast(`O JSON "${jsonFile.name}" foi ignorado: formato inválido.`, 'erro');
        }
      }

      // Se há arquivos XML
      if (xmlFiles.length > 0) {
        const infos = xmlFiles.map(f => ({
          file: f,
          info: extrairIndiceParteXml(f.name),
        }));

        const partFiles = infos.filter(i => i.info.isPart);

        // SOMENTE considera e unifica partes se houver pelo menos 2 arquivos com o padrão explícito [XX]
        if (partFiles.length >= 2) {
          // Agrupa apenas os arquivos que são partes
          const xmlContents = await Promise.all(
            partFiles.map(async item => {
              const text = await item.file.text();
              return {
                nome: item.file.name,
                xml: text,
                index: item.info.indice ?? 999,
                baseNome: item.info.baseNome,
              };
            })
          );

          xmlContents.sort((a, b) => {
            if (a.index !== b.index) return a.index - b.index;
            return a.nome.localeCompare(b.nome);
          });

          const partesFormatadas: XmlPart[] = xmlContents.map((c, idx) => ({
            nome: c.nome,
            xml: c.xml,
            index: c.index !== 999 ? c.index : idx + 1,
          }));

          const xmlConcatenado = concatenarXmlsParticionados(partesFormatadas);
          const baseName = xmlContents[0].baseNome || 'Documento';
          const nomeFinal = `${baseName}.xml`;

          carregarXmlEJson(xmlConcatenado, nomeFinal, jsonData, partesFormatadas);
          return;
        }

        // Se NÃO for conjunto de partes particionadas (ex: arrastou Exemplo.xml e Exemplo4_IFs.xml),
        // NÃO unifica! Abre o primeiro arquivo individualmente.
        const targetXml = xmlFiles[0];
        try {
          const xmlText = await targetXml.text();
          const info = extrairIndiceParteXml(targetXml.name);
          const partes: XmlPart[] | undefined = info.isPart
            ? [{ nome: targetXml.name, xml: xmlText, index: info.indice ?? 1 }]
            : undefined;

          carregarXmlEJson(xmlText, targetXml.name, jsonData, partes);
        } catch (err) {
          showToast('Erro ao ler arquivo XML: ' + motivoDoErro(err), 'erro');
        }
        return;
      }

      // Se for apenas arquivo JSON
      if (jsonData) {
        aplicarJsonRecebido(jsonData, 'Preenchimento substituído pelo JSON carregado.');
        return;
      }

      showToast('Solte arquivos válidos (.xml, .json, .docx ou pacote .zip).', 'erro');
    },
    [aplicarJsonRecebido, carregarXmlEJson, processarArquivoZip, showToast]
  );

  // Upload de arquivo XML (ou seleção múltipla)
  const handleUploadXml = React.useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target;
      const files = Array.from(input.files || []);
      if (files.length === 0) return;

      try {
        if (files.length === 1 && (files[0].name.toLowerCase().endsWith('.zip') || files[0].type.includes('zip'))) {
          await processarArquivoZip(files[0]);
          return;
        }

        await processarMultiplosArquivos(files);
      } finally {
        // Zera o input para que reimportar o MESMO arquivo dispare um novo `change`
        // (o navegador só emite `change` quando o valor do input muda).
        input.value = '';
      }
    },
    [processarArquivoZip, processarMultiplosArquivos]
  );

  // Upload de pacote ZIP
  const handleUploadZip = React.useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target;
      const file = input.files?.[0];
      if (!file) return;
      try {
        await processarArquivoZip(file);
      } finally {
        input.value = '';
      }
    },
    [processarArquivoZip]
  );

  // Upload de arquivo JSON com dados
  const handleUploadJson = React.useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const content = await FilePackageService.readFileAsText(file);
        const parsed = JSON.parse(content);
        if (parsed && typeof parsed === 'object') {
          aplicarJsonRecebido(parsed, 'Preenchimento substituído pelo JSON importado.');
        }
      } catch (err) {
        showToast(
          'Arquivo JSON inválido: ' + motivoDoErro(err) + ' — corrija a sintaxe e importe novamente.',
          'erro'
        );
      } finally {
        input.value = '';
      }
    },
    [setDados, showToast]
  );

  // Drag and Drop de múltiplos arquivos (.xml, .json ou pacote .zip)
  const handleDragOver = React.useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  }, []);

  const handleDragLeave = React.useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
  }, []);

  const handleDrop = React.useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setIsDraggingFile(false);
      const files: File[] = Array.from(e.dataTransfer.files || []);
      if (files.length === 0) return;
      await processarMultiplosArquivos(files);
    },
    [processarMultiplosArquivos]
  );

  return {
    isDraggingFile,
    handleUploadXml,
    handleUploadZip,
    handleUploadJson,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  };
}

