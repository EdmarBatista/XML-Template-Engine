/**
 * ============================================================================
 * useDocumentEngine (Gerenciador de Templates, Engine XML e Parsing de AST)
 * ============================================================================
 *
 * Atribuições & Responsabilidades:
 * 1. Carregar lista de templates nativos e customizados (LocalStorage via StorageService).
 * 2. Realizar o parsing do XML para AST (`IntermediateModel` / `xmlAst`).
 * 3. Capturar e sinalizar erros de sintaxe XML (`xmlError`).
 * 4. Alternância entre modelos (templates padrão e personalizados).
 * 5. Persistência e compilação de novos templates via editor ou upload.
 * 6. Suporte à inserção silenciosa de arquivos XML secundários.
 *
 * Sobre a lista de customizados: o template alvo é sempre decidido FORA e ANTES dos
 * `setState`. Reatribuir `targetTemplate` dentro do updater de `setCustomTemplates`
 * (como era feito) só funcionava porque o React executava o updater de forma síncrona;
 * em StrictMode/lotes adiados o consumidor lia o valor antigo e o template ativo ficava
 * órfão (id apontando para um modelo que não entrou na lista). Por isso existe
 * `templatesRef`: um espelho síncrono da lista, usado para calcular a próxima lista e o
 * alvo, e `commitTemplates`, que grava no estado e no LocalStorage de uma vez.
 */

import React from 'react';
import { DEFAULT_TEMPLATES, TemplateItem } from '../data/defaultTemplates';
import { StorageService } from '../services/storageService';
import { IntermediateModel, XmlPart, DadosDocumento } from '../types';
import { ToastTipo } from '../hooks/useToast';
import { construirEstadoInicial, criarModeloIntermediario, parseXmlDocument } from '../utils/xmlParser';

import { motivoDoErro } from '../utils/erros';
import {
  desambiguarNomesDeTemplates,
  indiceTemplatePorNome,
  nomeLivreNaLista,
} from '../utils/templates';
interface UseDocumentEngineProps {
  showToast: (msg: string, tipo?: ToastTipo) => void;
  onNovoEstadoGerado?: (novoEstado: DadosDocumento) => void;
}

// Ids de template customizado: o contador evita colisão quando dois imports caem no
// mesmo milissegundo (tests paralelos e duplo clique davam o mesmo `custom-<ts>`).
let contadorIdsTemplate = 0;
function novoIdTemplate(): string {
  contadorIdsTemplate += 1;
  return `custom-${Date.now()}-${contadorIdsTemplate}`;
}

export function useDocumentEngine({ showToast, onNovoEstadoGerado }: UseDocumentEngineProps) {
  // Lista de templates customizados
  const [customTemplates, setCustomTemplates] = React.useState<TemplateItem[]>(() =>
    StorageService.loadCustomTemplates()
  );

  // Espelho síncrono da lista (o updater de setState não devolve o valor calculado)
  const templatesRef = React.useRef<TemplateItem[]>(customTemplates);

  // Grava a lista no estado e no LocalStorage — sempre fora de um updater de estado
  const commitTemplates = React.useCallback((next: TemplateItem[]) => {
    // Dois templates com o mesmo nome deixariam o seletor com entradas idênticas;
    // a desambiguação renomeia as duplicatas ("(2)") sem apagar nenhum modelo.
    const saneada = desambiguarNomesDeTemplates(next);
    templatesRef.current = saneada;
    setCustomTemplates(saneada);
    StorageService.saveCustomTemplates(saneada);
  }, []);

  // Template atualmente selecionado
  const [currentTemplate, setCurrentTemplate] = React.useState<TemplateItem>(() => {
    try {
      const savedId = StorageService.getLastTemplateId();
      const customList = StorageService.loadCustomTemplates();

      if (savedId) {
        const foundCustom = customList.find(t => t.id === savedId);
        if (foundCustom) {
          try {
            parseXmlDocument(foundCustom.xml);
            return foundCustom;
          } catch {}
        }

        const foundDefault = DEFAULT_TEMPLATES.find(t => t.id === savedId);
        if (foundDefault) return foundDefault;
      }

      if (customList.length > 0) {
        for (const t of customList) {
          try {
            parseXmlDocument(t.xml);
            return t;
          } catch {}
        }
      }
    } catch {}
    return DEFAULT_TEMPLATES[0];
  });

  const [rawXml, setRawXml] = React.useState<string>(() => currentTemplate.xml);
  const [xmlName, setXmlName] = React.useState<string>(() => currentTemplate.nome);
  const [xmlParts, setXmlParts] = React.useState<XmlPart[] | null>(() => currentTemplate.xmlParts || null);
  const [xmlError, setXmlError] = React.useState<string | null>(null);

  // Modelo intermediário compilado (AST + Estrutura de Formulário)
  const [modelo, setModelo] = React.useState<IntermediateModel | null>(() => {
    try {
      const doc = parseXmlDocument(currentTemplate.xml);
      return criarModeloIntermediario(doc, currentTemplate.nome, currentTemplate.xmlParts);
    } catch (e) {
      console.warn('Erro ao compilar template inicial, revertendo para template padrão:', e);
      try {
        const fallbackDoc = parseXmlDocument(DEFAULT_TEMPLATES[0].xml);
        return criarModeloIntermediario(fallbackDoc, DEFAULT_TEMPLATES[0].nome);
      } catch {
        return null;
      }
    }
  });

  // Troca de Template
  const handleSelectTemplate = React.useCallback(
    (template: TemplateItem) => {
      try {
        const doc = parseXmlDocument(template.xml);
        const novoModelo = criarModeloIntermediario(doc, template.nome, template.xmlParts);

        setCurrentTemplate(template);
        setRawXml(template.xml);
        setXmlName(template.nome);
        setXmlParts(template.xmlParts || null);
        setModelo(novoModelo);
        setXmlError(null);

        const novoEstado = construirEstadoInicial(novoModelo.formulario.campos);
        try {
          const savedForTemplate = StorageService.loadFormData(template.id);
          if (savedForTemplate && Object.keys(savedForTemplate).length > 0) {
            Object.keys(novoEstado).forEach(k => {
              if (savedForTemplate[k] !== undefined) {
                novoEstado[k] = savedForTemplate[k];
              }
            });
          } else if (template.json) {
            try {
              const parsed = JSON.parse(template.json);
              const payload = parsed.dados ? parsed.dados : parsed;
              Object.assign(novoEstado, payload);
            } catch {}
          }
        } catch {}

        if (onNovoEstadoGerado) {
          onNovoEstadoGerado(novoEstado);
        }
        StorageService.setLastTemplateId(template.id);
        showToast(`Modelo "${template.nome}" selecionado.`);
      } catch (err) {
        setXmlError(motivoDoErro(err));
        // A tela de erro já mostra `xmlError`: aqui basta o toast, sem alerta
        // bloqueante duplicando a mesma informação.
        showToast('Não foi possível abrir o modelo: ' + motivoDoErro(err), 'erro');
      }
    },
    [onNovoEstadoGerado, showToast]
  );

  // Aplica novo XML e dados vindos do editor de código
  const aplicarNovoXmlEJson = React.useCallback(
    (
      novoXml: string,
      novosDados: DadosDocumento,
      novoNome?: string,
      novasXmlParts?: XmlPart[],
      /**
       * `true` = quem chamou assume o aviso (ex.: editor lado a lado, que mostra
       * "XML salvo…" ou "Edição descartada…"). Sem isso, o descarte anunciava
       * "Modelo e dados … salvos com sucesso!" — um falso sucesso.
       */
      opcoes: { silencioso?: boolean } = {}
    ): boolean => {
      try {
        let nomeFinal = novoNome && novoNome.trim() ? novoNome.trim() : xmlName;
        if (!nomeFinal.toLowerCase().endsWith('.xml')) {
          nomeFinal += '.xml';
        }

        const partsFinal = novasXmlParts !== undefined ? novasXmlParts : xmlParts;
        const partesParaSalvar = partsFinal && partsFinal.length > 0 ? partsFinal : undefined;

        const doc = parseXmlDocument(novoXml);
        const novoModelo = criarModeloIntermediario(doc, nomeFinal, partesParaSalvar);

        // Constrói novo estado filtrando e mesclando com os novos dados recebidos
        const novoEstado = construirEstadoInicial(novoModelo.formulario.campos);
        if (novosDados) {
          Object.keys(novosDados).forEach(k => {
            if (k in novoEstado) {
              novoEstado[k] = novosDados[k];
            }
          });
        }
        const jsonStrNovo = JSON.stringify(novoEstado, null, 2);
        StorageService.saveJsonHistory(nomeFinal, jsonStrNovo);

        // Alvo calculado de forma síncrona, antes de qualquer setState
        const lista = templatesRef.current;
        const isDefault = DEFAULT_TEMPLATES.some(t => t.id === currentTemplate.id);
        const indexAtual = lista.findIndex(t => t.id === currentTemplate.id);
        // Modelo nativo editado (ou template fora da lista): se já existe um
        // customizado com este nome, ele é ATUALIZADO — antes cada salvamento
        // acumulava outra "Cópia personalizada de ..." na lista.
        const indexAlvo =
          !isDefault && indexAtual >= 0 ? indexAtual : indiceTemplatePorNome(lista, nomeFinal);

        let targetTemplate: TemplateItem;
        let proximaLista: TemplateItem[];

        if (indexAlvo >= 0) {
          targetTemplate = {
            ...lista[indexAlvo],
            nome: nomeFinal,
            xml: novoXml,
            json: jsonStrNovo ?? lista[indexAlvo].json,
            xmlParts: partesParaSalvar,
          };
          proximaLista = lista.map((t, i) => (i === indexAlvo ? targetTemplate : t));
        } else {
          // Modelo nativo editado (ou customizado ainda não persistido): vira cópia própria
          targetTemplate = {
            id: novoIdTemplate(),
            // Cópia de nativo não pode repetir o nome de um customizado existente.
            nome: nomeLivreNaLista(lista, nomeFinal),
            descricao: isDefault
              ? `Cópia personalizada de ${currentTemplate.nome}`
              : 'Modelo personalizado',
            categoria: 'Personalizados',
            xml: novoXml,
            json: jsonStrNovo ?? currentTemplate.json,
            xmlParts: partesParaSalvar,
          };
          proximaLista = [targetTemplate, ...lista];
        }

        commitTemplates(proximaLista);
        StorageService.setLastTemplateId(targetTemplate.id);

        setCurrentTemplate(targetTemplate);
        setRawXml(novoXml);
        setXmlName(nomeFinal);
        setXmlParts(partesParaSalvar ?? null);
        setModelo(novoModelo);
        setXmlError(null);

        if (onNovoEstadoGerado) {
          onNovoEstadoGerado(novoEstado);
        }

        if (!opcoes.silencioso) {
          showToast(`Modelo e dados de "${nomeFinal}" salvos com sucesso!`);
        }
        return true;
      } catch (err) {
        setXmlError(motivoDoErro(err));
        showToast(
          'Erro ao compilar o modelo XML: ' +
            motivoDoErro(err) +
            ' — verifique a estrutura/tags e tente novamente.',
          'erro'
        );
        // `false` = nada foi aplicado: quem chama (ex.: "Salvar e fechar" do editor
        // lado a lado) não pode seguir como se o salvamento tivesse dado certo.
        return false;
      }
    },
    [commitTemplates, currentTemplate, xmlName, xmlParts, onNovoEstadoGerado, showToast]
  );

  // Carrega arquivo XML e opcionalmente preenchimento JSON e partes XML
  const carregarXmlEJson = React.useCallback(
    (novoXml: string, nomeArquivoXml: string, jsonPayload?: DadosDocumento, partesCarregadas?: XmlPart[]) => {
      try {
        let nomeLimpo = (nomeArquivoXml || '').trim() || 'Modelo Personalizado.xml';
        if (nomeLimpo.includes('<') || nomeLimpo.includes('\n') || nomeLimpo.length > 80) {
          nomeLimpo = 'Modelo Personalizado.xml';
        }
        if (!nomeLimpo.toLowerCase().endsWith('.xml')) {
          nomeLimpo += '.xml';
        }

        const doc = parseXmlDocument(novoXml);
        const partesFinal = partesCarregadas && partesCarregadas.length > 0 ? partesCarregadas : undefined;
        const novoModelo = criarModeloIntermediario(doc, nomeLimpo, partesFinal);

        let jsonPayloadStr = jsonPayload ? JSON.stringify(jsonPayload.dados ? jsonPayload.dados : jsonPayload, null, 2) : undefined;

        if (jsonPayloadStr) {
          StorageService.saveJsonHistory(nomeLimpo, jsonPayloadStr);
        } else {
          // If no json provided, try to load from history
          const historico = StorageService.loadJsonHistory(nomeLimpo);
          if (historico) {
            jsonPayloadStr = historico;
          }
        }

        // 1) Alvo decidido de forma síncrona (id ou conteúdo), ANTES dos setState
        const lista = templatesRef.current;
        // Identidade do import = NOME do arquivo (o mesmo texto da lista). É o
        // comportamento original: reimportar o mesmo pacote atualiza o modelo.
        const indexExistente = indiceTemplatePorNome(lista, nomeLimpo);
        // Atualização mantém o nome importado; criação NUNCA repete um nome já usado
        // (o `targetTemplate` abaixo espalha `base`, então o nome desambiguado tem
        // de ser calculado aqui — antes `nome: nomeLimpo` o sobrescrevia e a lista
        // ficava com dois nomes iguais até o commit renomear o template antigo).
        const nomeDoAlvo =
          indexExistente >= 0 ? nomeLimpo : nomeLivreNaLista(lista, nomeLimpo);
        const base: TemplateItem =
          indexExistente >= 0
            ? lista[indexExistente]
            : {
                id: novoIdTemplate(),
                nome: nomeDoAlvo,
                descricao: 'Modelo personalizado importado',
                categoria: 'Personalizados',
                xml: novoXml,
              };

        const targetTemplate: TemplateItem = {
          ...base,
          nome: nomeDoAlvo,
          xml: novoXml,
          json: jsonPayloadStr ?? base.json,
          xmlParts: partesFinal ?? base.xmlParts,
          descricao: partesFinal
            ? `Modelo particionado em ${partesFinal.length} seções`
            : base.descricao || 'Modelo personalizado importado',
        };

        const proximaLista =
          indexExistente >= 0
            ? lista.map((t, i) => (i === indexExistente ? targetTemplate : t))
            : [targetTemplate, ...lista];

        // 2) Persistência fora do updater de estado
        commitTemplates(proximaLista);
        StorageService.setLastTemplateId(targetTemplate.id);

        // 3) Estados do modelo
        setCurrentTemplate(targetTemplate);
        setRawXml(novoXml);
        setXmlName(nomeLimpo);
        setXmlParts(partesFinal ?? null);
        setModelo(novoModelo);
        setXmlError(null);

        // 4) Dados do formulário
        const novoEstado = construirEstadoInicial(novoModelo.formulario.campos);
        if (jsonPayload) {
          const dadosExtraidos = jsonPayload.dados ? jsonPayload.dados : jsonPayload;
          if (typeof dadosExtraidos === 'object' && dadosExtraidos !== null) {
            Object.keys(dadosExtraidos).forEach(k => {
              if (k in novoEstado) {
                novoEstado[k] = dadosExtraidos[k];
              }
            });
          }
        } else {
          try {
            const savedForTemplate = StorageService.loadFormData(targetTemplate.id);
            if (savedForTemplate) {
              Object.keys(novoEstado).forEach(k => {
                if (savedForTemplate[k] !== undefined) {
                  novoEstado[k] = savedForTemplate[k];
                }
              });
            }
          } catch {}
        }

        if (onNovoEstadoGerado) {
          onNovoEstadoGerado(novoEstado);
        }

        // 5) Gravação dos dados: se o LocalStorage recusar (cota/privado), o usuário
        // precisa saber — a UI dizia "carregado com sucesso" mesmo sem ter salvado.
        const dadosSalvos = StorageService.saveFormDataForTemplate(targetTemplate.id, novoEstado);

        if (partesFinal) {
          showToast(`Documento particionado em ${partesFinal.length} partes ("${nomeLimpo}") carregado com sucesso!`);
        } else if (jsonPayload) {
          showToast(`Modelo "${nomeLimpo}" e dados JSON carregados juntos com sucesso!`);
        } else {
          showToast(`Modelo "${nomeLimpo}" carregado com sucesso!`);
        }

        if (!dadosSalvos) {
          showToast(
            `Modelo "${nomeLimpo}" carregado, mas o preenchimento NÃO foi salvo: armazenamento local cheio ou indisponível.`,
            'erro'
          );
        }
      } catch (err) {
        setXmlError(motivoDoErro(err));
        showToast(
          'Erro ao processar o modelo XML: ' +
            motivoDoErro(err) +
            ' — verifique se o XML está bem formado.',
          'erro'
        );
      }
    },
    [commitTemplates, onNovoEstadoGerado, showToast]
  );

  // Adiciona arquivos XML adicionais silenciosamente aos templates customizados
  const adicionarTemplateSilencioso = React.useCallback(
    (nome: string, xml: string) => {
      try {
        parseXmlDocument(xml);
        let nomeLimpo = nome.trim() || 'Modelo.xml';
        if (!nomeLimpo.toLowerCase().endsWith('.xml')) {
          nomeLimpo += '.xml';
        }

        const lista = templatesRef.current;
        const indexExistente = indiceTemplatePorNome(lista, nomeLimpo);
        const proximaLista =
          indexExistente >= 0
            ? lista.map((t, i) => (i === indexExistente ? { ...t, xml, nome: nomeLimpo } : t))
            : [
                {
                  id: novoIdTemplate(),
                  // Mesmo tratamento da importação: nome repetido entra como "(2)".
                  nome: nomeLivreNaLista(lista, nomeLimpo),
                  descricao: 'Modelo personalizado importado',
                  categoria: 'Personalizados',
                  xml,
                } as TemplateItem,
                ...lista,
              ];

        commitTemplates(proximaLista);
      } catch (e) {
        console.warn('Erro ao validar arquivo XML adicional:', e);
      }
    },
    [commitTemplates]
  );

  // Remover Template Customizado e/ou Dados
  const handleRemoveCustomTemplate = React.useCallback(
    (t: TemplateItem, removeXml: boolean, removeJson: boolean) => {
      // Os dados de um modelo vivem em DOIS registros: o mapa por id (`saved_form_data`)
      // e o histórico JSON por nome de arquivo. Apagar um sem o outro fazia o modelo
      // "ressuscitar" preenchido ao ser selecionado de novo — os dois saem juntos.
      if (removeJson) {
        StorageService.removeJsonHistory(t.nome);
        StorageService.clearFormDataForTemplate(t.id);
      }

      const lista = templatesRef.current;
      const proximaLista = removeXml
        ? lista.filter(item => item.id !== t.id)
        : removeJson
          ? lista.map(item => (item.id === t.id ? { ...item, json: undefined } : item))
          : lista;

      commitTemplates(proximaLista);

      const eraTemplateAtivo = currentTemplate.id === t.id;

      if (removeXml && eraTemplateAtivo) {
        handleSelectTemplate(proximaLista.length > 0 ? proximaLista[0] : DEFAULT_TEMPLATES[0]);
      } else if (!removeXml && removeJson && eraTemplateAtivo) {
        setCurrentTemplate(prevTpl => ({ ...prevTpl, json: undefined }));
      }

      showToast(
        removeXml && removeJson
          ? 'Modelo e dados removidos.'
          : removeXml
          ? 'Modelo removido.'
          : 'Dados do modelo removidos.'
      );
    },
    [commitTemplates, currentTemplate.id, handleSelectTemplate, showToast]
  );

  /**
   * Aplica um preenchimento JSON no modelo indicado pelo PRÓPRIO JSON (`xml`).
   *
   * O JSON exportado traz `{ xml: "<nome>.xml", dados }`. Até aqui esse nome era
   * ignorado e o preenchimento caía sempre no modelo aberto. Agora, quando o nome
   * citado existe na lista de customizados, o modelo é aberto e recebe os dados.
   *
   * Devolve `false` quando o modelo citado não está na lista (quem chamou decide o
   * fallback) ou quando o XML dele não compila.
   */
  const aplicarJsonNoModeloPorNome = React.useCallback(
    (nomeArquivo: string, dadosJson: DadosDocumento): boolean => {
      const lista = templatesRef.current;
      const index = indiceTemplatePorNome(lista, nomeArquivo);
      if (index < 0) return false;

      const alvo = lista[index];

      try {
        const doc = parseXmlDocument(alvo.xml);
        const modeloAlvo = criarModeloIntermediario(doc, alvo.nome, alvo.xmlParts);

        const novoEstado = construirEstadoInicial(modeloAlvo.formulario.campos);
        Object.keys(dadosJson).forEach(k => {
          if (k in novoEstado) novoEstado[k] = dadosJson[k];
        });

        setCurrentTemplate(alvo);
        setRawXml(alvo.xml);
        setXmlName(alvo.nome);
        setXmlParts(alvo.xmlParts ?? null);
        setModelo(modeloAlvo);
        setXmlError(null);
        StorageService.setLastTemplateId(alvo.id);

        if (onNovoEstadoGerado) onNovoEstadoGerado(novoEstado);
        StorageService.saveFormDataForTemplate(alvo.id, novoEstado);

        showToast(`Preenchimento aplicado em "${alvo.nome}" (modelo aberto a partir do JSON).`);
        return true;
      } catch (err) {
        setXmlError(motivoDoErro(err));
        showToast(
          `Não foi possível abrir o modelo "${alvo.nome}" citado no JSON: ` + motivoDoErro(err),
          'erro'
        );
        return false;
      }
    },
    [onNovoEstadoGerado, showToast]
  );

  return {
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
  };
}
