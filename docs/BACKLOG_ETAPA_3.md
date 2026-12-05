# Backlog da Etapa 3 — propostas sem implementação

## Princípio e preservações

> Não modificar um mecanismo homologado por causa de um exemplo isolado. Investigar padrões recorrentes e preservar o funcionamento já aprovado.

Princípio definido pelo responsável. Base homologada: `b6fa2e9426fefdb1d62931d3beb888dd0be7a97d`. Este documento organiza trabalho futuro; não autoriza implementação, novas consultas ou mudanças. Consultar [arquitetura](ARQUITETURA_BIBLIOGRAFICA.md) e [homologação](HOMOLOGACAO_ETAPA_2.md) antes de propor alterações.

Manter título→seleção→ISBN no mesmo mecanismo da pesquisa direta. Avaliação futura deve ser compartilhada pelos dois fluxos, sem veto/consolidação exclusivos pela origem do identificador. Preservar fallback da candidata, contexto, cancelamento, registros e regras de conteúdo/imagens salvo decisão expressa.

## Problemas e observações comprovados, com alcance delimitado

| Evidência | Alcance comprovado | Investigação futura |
| --- | --- | --- |
| Três ISBNs 979 rejeitados pela BrasilAPI com HTTP 400 / ISBN inválido | Observação do operador nos três identificadores, inclusive fora do app. Contingência e comunicação homologadas. | Investigar recorrência/contrato do provedor; não concluir rejeição universal de 979 ou defeito do validador local. |
| Onze casos legados documentados | Falhas históricas conhecidas, fora das seleções finais, não corrigidas. | Rever causa/expectativa individualmente, separando contrato antigo, defeito e cenário desatualizado; não alterar testes só para aprovação. |
| pt atribuído no importador BrasilAPI | Comportamento comprovado no código; aviso de sugestão homologado. | Investigar idiomas presumidos de forma compartilhada, sem certificar idioma real pela origem. |
| Identificadores de query/fallback coexistem com os retornados | BrasilAPI atribui ISBN pesquisado; Curitiba pode usar código de barras ou query e AD_CDISBN. | Investigar confiabilidade/distinção das evidências, sem supor que todos os registros dessas fontes sejam de outra edição. |

Fontes: relato de homologação; src/services/brasilApi.ts:130–151; src/services/distribuidoraCuritiba.ts:237–275; histórico dos diagnósticos legados em RELATORIO_CODEX.md. Os onze casos não foram reexecutados neste encerramento.

## Limitações atuais, sem classificação automática como defeito

| Tema | Limitação observável | Proposta futura |
| --- | --- | --- |
| Avaliação bibliográfica | App não ativa política comum de compatibilidade; regras distribuídas nos provedores/helpers. | Avaliação compartilhada pelos dois fluxos, reutilizando componentes de compatibilidade/evidência já desenvolvidos após revisão. |
| Divergências individuais | Merges com prioridades/exceções por atributo, sem modelo completo de alternativas. | Tratar conflitos por atributo sem descartar automaticamente fonte inteira, preservando bloqueios relevantes de identidade. |
| Múltiplos registros da mesma fonte | Amazon já seleciona equivalentes ou sinaliza ambiguidade; sem consolidação geral de alternativas internas. | Investigar divergências/equivalência, especialmente Amazon, sem misturar registros indiscriminadamente. |
| Valores alternativos | Preservação/apresentação não é completa. | Definir contrato de alternativas e opções para revisão pelo operador. |
| Proveniência por atributo | Parcial e dependente de mapeador/merge; Curitiba pode substituir o objeto. | Definir origem por campo e separar retornado, atribuído e inferido antes de ampliar a interface. |
| Títulos e autores | Normalizadores conservadores; comparação sem política exclusiva de título no App. | Normalização avançada compartilhada, baseada em recorrência; evitar coincidência fraca e perda de volume/produto. |
| Idiomas presumidos | Sugestão e confirmação explícita sem modelo uniforme entre fontes. | Rever proveniência/conflitos por campo, preservando preferência Amazon published já implementada. |
| Novas fontes | Núcleo comum existe, sem registro genérico de provedores. | Arquitetura extensível de diagnóstico, identidade, contribuições, imagens/referências e prioridades aprovadas. |

## Hipóteses e investigações pendentes

Peso/dimensões e semântica dos eixos físicos exigem investigação própria. Há diferenças históricas entre candidata e consolidado e mapeamentos distintos: Curitiba usa comprimento→depth; Amazon usa item.length→depth e preserva grupos item/package. Isso não prova, isoladamente, que valores homologados, fontes ou todos os eixos estejam incorretos.

Investigar padrões recorrentes antes de corrigir. Não ordenar eixos por magnitude, ajustar medidas por aparência ou certificar valores sem verificação. Recuperar origem/unidade e distinguir item de embalagem. O Retorno do Rei sem medidas é ausência observada, não falha comprovada da integração; diferenças pertinentes de imagens em Perdido em Marte foram aceitas.

A hipótese de rejeição geral de 979 pela BrasilAPI permanece não demonstrada. Pesquisa futura do comportamento externo depende de autorização própria, sem alterar validação local apenas pelos três exemplos.

## Componentes disponíveis para avaliação futura

- titleEditionCompatibility.ts: avaliadores, normalização/evidência independente/contextual e fábrica de política preservados. evaluateCandidateIdentifiers permanece ativo somente para encaminhamento por ISBN.
- titleBibliographicEnrichment.ts: complementSelectedTitle preservado/inativo no App; captureTitleEdition ativo como snapshot. Eventual reutilização não pode restabelecer prioridade exclusiva da candidata sobre o fluxo homologado.
- bibliographicLookup.ts: sourcePolicy opcional sem uso operacional no App. Avaliar evolução conjunta dos dois caminhos.
- bibliographicEvaluation.ts: motor experimental sem integração como consolidador geral; helpers reutilizam partes. Reutilização parcial não autoriza ativação integral.

Arquivos/funções/intervalos estão em ARQUITETURA_BIBLIOGRAFICA.md. Código e testes preservados não significam aprovação automática para ativação.

## Critério para autorização futura

Cada proposta deve identificar evidência, alcance, comportamento homologado afetado, contrato mínimo e testes nos dois fluxos. Separar defeito demonstrado de limitação aceita, hipótese e melhoria. Opções de revisão/alternativas ao operador e extensão para novas fontes são propostas, não funcionalidades entregues na Etapa 2. Nenhum item foi implementado nesta atividade.
