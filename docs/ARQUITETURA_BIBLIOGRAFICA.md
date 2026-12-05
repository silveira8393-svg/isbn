# Arquitetura bibliográfica — encerramento da Etapa 2

## Referência e diretrizes permanentes

Commit homologado: `b6fa2e9426fefdb1d62931d3beb888dd0be7a97d`; branch `feature/magazord-homologacao-etapa3`. Aprovação funcional do responsável em 04/12/2026. Preview `dpl_JBkBGXWsRMAufrfDAKpqURoekrae`, READY, [URL homologada](https://isbn-3uxikpv8w-silveira8393-svgs-projects.vercel.app).

Todas as referências arquivo/função/linhas deste documento pertencem ao commit acima, acessível na [árvore imutável](https://github.com/silveira8393-svg/isbn/tree/b6fa2e9426fefdb1d62931d3beb888dd0be7a97d). Não são intervalos de um futuro commit documental.

Alterações futuras devem consultar esta arquitetura e [a homologação](HOMOLOGACAO_ETAPA_2.md), preservando os comportamentos aprovados salvo decisão expressa do responsável. Pesquisa por título e pesquisa direta por ISBN devem continuar usando o mesmo mecanismo bibliográfico. Não reintroduzir políticas exclusivas de consolidação em função da origem do ISBN. As propostas estão no [backlog](BACKLOG_ETAPA_3.md), sem implementação autorizada por este encerramento.

## Fluxos operacionais

```mermaid
flowchart TD
  D[ISBN digitado ou scanner] --> H[handleSearch]
  T[Pesquisa por título] --> S[Seleção e confirmação da edição]
  S --> V{ISBN válido e coerente?}
  V -->|Sim: ISBN canônico| H
  V -->|Não| C[Cadastro com dados disponíveis da candidata]
  H --> N[lookupBibliography: mesmo mecanismo e opções]
  N --> R{Resultado enriquecido disponível?}
  R -->|Sim| B[Cadastro com resultado ISBN]
  R -->|Não: origem título| F[Preservar candidata para revisão manual]
  R -->|Não: origem ISBN direto| M[Identificador e cadastro manual disponíveis]
```

Título localiza a edição; não define prioridade bibliográfica. `handleConfirmTitleResult` captura a candidata e encaminha `handleSearch(canonical, selected)` quando há ISBN válido/coerente. A seleção não restringe fontes, não substitui valores consolidados e não completa lacunas de um resultado ISBN utilizável. Sem resultado ou em exceção anterior à conclusão, a candidata é o fallback integral. Origem altera conclusão, mensagem e registros, não a consulta/consolidação.

Evidências: `src/App.tsx`, `handleConfirmTitleResult`, 503–513; `handleSearch`, 225–292 e 354–465.

### Localização, seleção e confirmação

`TitleSearch` consulta Google Books e Curitiba, com Amazon condicionada aos controles existentes de build/ambiente e usuário. BrasilAPI não é buscador por título desse componente. Candidatas são mantidas por fonte/chave e exibidas para seleção e confirmação, sem consolidação entre candidatas. Curitiba pode carregar a ficha antes da confirmação. O diálogo confirma uma cópia do livro; o App captura snapshot separado e congelado.

Evidências: `src/components/TitleSearch.tsx`, `TitleSearch`, `selectEdition`, `search`, 8–115 e diálogo 164–199; `src/utils/titleBibliographicEnrichment.ts`, `captureTitleEdition`, 9–16. Esses controles não autorizam disponibilizar Amazon por título em outros ambientes.

### Identificadores e prefixos

`cleanIsbn` remove espaços/hífens e aplica maiúsculas. `isValidIsbnFormat` verifica apenas estrutura, sem dígito de controle. `canonicalBookIsbn` verifica dígitos de controle, aceita ISBN-13 com 978 ou 979 e converte ISBN-10 válido para equivalente ISBN-13 iniciado por 978. Não converte 979 para ISBN-10.

`evaluateCandidateIdentifiers` examina ISBN-10, ISBN-13, EAN e identificadores ISBN originais. Identificador inválido impede elegibilidade; múltiplos canônicos distintos geram conflito. Apenas eligible fornece canonicalIsbn. Ausentes, inválidos ou conflitantes encaminham a candidata ao cadastro, sem consulta ISBN e sem inventar identificador. Os valores originais continuam sujeitos à revisão no formulário.

Na entrada direta, o handler limpa o código e impede entrada vazia; validações completas também dependem dos componentes/provedores. Não há validador uniforme em todos os transportes. Amazon servidor possui normalizeIsbn; Google usa canonicalBookIsbn; importadores BrasilAPI/Curitiba limpam a entrada. Rejeição remota de 979 não se torna rejeição local do prefixo.

Evidências: `src/utils/isbn.ts`, `cleanIsbn`, `canonicalBookIsbn`, `isValidIsbnFormat`, 9–34; `src/utils/titleEditionCompatibility.ts`, `evaluateCandidateIdentifiers`, 81–102; `src/App.tsx`, `handleSearch`, 225–232; `server/spapi/catalog.ts`, `normalizeIsbn`, 5–12; `src/services/googleBooks.ts`, `searchGoogleBooks`, 28–44; `src/services/brasilApi.ts`, `searchBookByIsbnBrasilApi`, 45–66; `src/services/distribuidoraCuritiba.ts`, `searchBookByIsbnDistribuidoraCuritiba`, 138–180.

## Núcleo compartilhado

```mermaid
flowchart TD
  H[handleSearch] --> N[lookupBibliography]
  N --> A[Iniciar Amazon SP-API]
  N --> G[Iniciar Google Books]
  N --> B[Aguardar BrasilAPI]
  B --> C[Aguardar Curitiba]
  C --> P[Base BrasilAPI e merge Curitiba]
  C --> Q[Iniciar galeria e link Curitiba]
  A --> X[complementWithAmazon]
  P --> X
  G --> Y[complementWithGoogleBooks]
  X --> Y
  Y --> I[complementAmazonImages existente]
  I --> L[attachBookSourceLinks]
  L --> R[Resultado e diagnósticos]
  Q --> U[Aplicação assíncrona protegida no livro e rascunho]
```

`lookupBibliography` recebe ISBN limpo, ator e callbacks. Amazon e Google começam antes da espera da BrasilAPI; Curitiba inicia depois da BrasilAPI. Ordem de chegada não altera a sequência de merge. A base é BrasilAPI, enriquecida por Curitiba quando disponível; depois Amazon e Google. `complementImages` corresponde a `complementAmazonImages` no App. Referências são anexadas ao final. Galeria/link Curitiba são iniciados pelo callback e não bloqueiam o resultado principal.

Evidências: `src/services/bibliographicLookup.ts`, `BibliographicLookupOptions`, 10–19; `lookupBibliography`, 25–124; `src/App.tsx`, `handleSearch`, opções/callbacks 275–291.

| Fonte | Participação comprovada | Arquivo, função e linhas |
| --- | --- | --- |
| BrasilAPI | Consulta ISBN; título/subtítulo, autores, editora, ano/data, páginas, assuntos, sinopse e capa. Atribui ISBN pesquisado e language pt; não mapeia peso/dimensões do payload para o livro. | src/services/brasilApi.ts, searchBookByIsbnBrasilApi, 122–165 |
| Curitiba | Palavra-chave ISBN, ficha/campos dinâmicos, medidas, edição, formato, idioma, sinopse, fotos e referência. ISBN pode vir do código de barras ou fallback da query; AD_CDISBN vai para isbn10. | src/services/distribuidoraCuritiba.ts, searchBookByIsbnDistribuidoraCuritiba/mapProductDetail, 138–298 |
| Amazon SP-API | Catálogo autenticado, marketplace e identidade verificados. Um registro ou seleção de registros equivalentes; ambiguidades para revisão. Fatos, referências e imagens, sem importar sinopse/HTML/ofertas. | src/services/amazonOfficial.ts, selectEquivalentAmazonRecord, 92–152; searchAmazonOfficial, 279–354 |
| Google Books | Quarta fonte para omissões; exige ISBN exato e referência vinculada. Descrição/capa como referências para revisão de direitos, não conteúdo comercial automático. | shared/googleBooks.ts, mapGoogleBooksResponse/mapVolumeFacts, 56–115; src/services/googleBooks.ts, searchGoogleBooks/complementWithGoogleBooks, 28–77 |

## Prioridades efetivas por atributo

Não existe ranking universal independente do campo. As regras abaixo descrevem merges atuais; não certificam veracidade física/editorial dos valores.

| Atributo | Regra efetiva | Evidência: arquivo, função, linhas |
| --- | --- | --- |
| Título, autores, editora, ano, páginas, idioma | BrasilAPI mantém valor não vazio; Curitiba preenche lacunas. O teste Curitiba considera string/array não vazios, sem regra geral de placeholders. Amazon só completa campos explicitamente listados; deriva ano apenas quando forneceu a data. Google completa campos listados ainda ausentes. | src/services/distribuidoraCuritiba.ts, mergeBookWithDistribuidora/isMeaningful, 312–346; src/services/amazonOfficial.ts, complementWithAmazon, 356–384; src/services/googleBooks.ts, complementWithGoogleBooks, 53–76 |
| Subtítulo | Curitiba completa lacuna; Amazon oficial não o inclui no laço; Google completa lacuna. | Mesmos merges acima: Curitiba 314–321, Amazon 367–379, Google 59–66 |
| Edição, formato, origem, referência, ISBN-10 | Curitiba sobrescreve valores correspondentes da base com valores significativos. Amazon só completa edição/formato/ISBNs ausentes. Google não fornece edição/formato nesse complemento. | Curitiba, mergeBookWithDistribuidora, 333–336; Amazon, complementWithAmazon, 367–384; Google, complementWithGoogleBooks, 59–66, nos arquivos acima |
| ISBN da consulta | Núcleo reaplica identificador consultado no resultado primário, por comprimento. Isso não substitui validação/contratos das fontes. | src/services/bibliographicLookup.ts, lookupBibliography, 71–82 |
| Peso, largura, altura, profundidade/unidades | Curitiba sobrescreve valores significativos da base. Amazon oficial completa peso não positivo/ausente em g e eixos não positivos/ausentes com compatibilidade cm. Google não fornece medidas. | src/services/distribuidoraCuritiba.ts, mergeBookWithDistribuidora, 333–336; src/services/amazonOfficial.ts, complementWithAmazon, 385–395; src/services/googleBooks.ts, complementWithGoogleBooks, 59–66 |
| Sinopse/descrição | BrasilAPI fornece ambas; Curitiba completa lacunas. Amazon oficial não importa sinopse; Google mantém referência/indicação da descrição. Complemento Amazon existente pode completar fatos sob critérios próprios, abaixo. | src/services/brasilApi.ts, mapeamento de searchBookByIsbnBrasilApi, 130–152; src/services/distribuidoraCuritiba.ts, mergeBookWithDistribuidora, 314–321; shared/googleBooks.ts, mapVolumeFacts, 103–110; src/services/amazonOfficial.ts, complementLaboratoryFields, 177–237 |
| Capa/imagens | Capa prioritária válida é preservada; Curitiba/Amazon agregam referências sem duplicatas. Galeria Curitiba pode completar depois. Capa Google permanece opção de revisão. | src/services/distribuidoraCuritiba.ts, mergeBookWithDistribuidora, 323–331; src/services/amazonOfficial.ts, complementWithAmazon, 406–421; src/utils/imageUrls.ts, googleBooksCoverOption/imageReferences, 27–44 |

Amazon avisa diante de formato físico/digital divergente e preserva o formato prioritário; sua data não contradiz ano prioritário. Google protege proveniência manual e coerência ano/data; trata "Título não cadastrado" como lacuna. Isso não implica avaliação uniforme de todo campo/fonte. Proveniência atual é parcial: Curitiba também pode substituir o objeto de proveniência no merge (333–335). Evidências nos merges citados.

### Complemento Amazon existente, além do catálogo

Apesar do nome, `complementAmazonImages` pode preencher fatos via `complementLaboratoryFields`. Reutiliza extrator HTTP existente: exige usuário permitido, identidade canônica, correspondência e identificadores confirmados. Sem ASIN aceito, exige canônico 978; com ASIN coerente esse teste não impede 979. É condição desse complemento, não invalidação geral de 979.

Não substitui campos avaliados como válidos; exige qualidade válida, sem revisão humana e com origens. Considera edição divergente, ano/data, unidades e valores ambíguos. Peso preenchido deve estar em g e eixos em cm. Pode adicionar avisos, fatos admitidos e imagens; não incorpora sinopse/HTML comerciais; falha mantém o livro anterior, sem tentativas de contornar bloqueios.

Evidências: `src/services/amazonOfficial.ts`, `complementLaboratoryFields`, 177–237; `complementAmazonImages`, 241–277. Há reutilização pontual de `evaluateBook`; isso não ativa `consolidateBooks` como consolidador geral (`src/utils/bibliographicEvaluation.ts`, `evaluateBook`, 39–109; `consolidateBooks`, a partir de 113).

## Normalização, idioma e medidas

O rascunho aplica trim em título/subtítulo/editora/autores, escolhe ano ou extrai da data, normaliza idioma/formato conhecidos e sanitiza sinopse/descrição. Sinopse usa book.synopsis || book.description; sanitizeSynopsis remove scripts/estilos/tags, decodifica entidades e organiza parágrafos. Não é verificação editorial ou de licença.

Idioma BrasilAPI é sugerido como pt no importador, sem confirmação independente. Validação do formulário avisa quando reconhece esse cenário por origem/proveniência. Amazon servidor prefere published, depois valor sem type; original/translated sozinhos não confirmam idioma da edição. Cliente/normalizadores traduzem códigos conhecidos e preservam desconhecidos. Não há regra geral nova para decidir o idioma verdadeiro.

Curitiba mapeia peso como kg e largura/altura/comprimento para width/height/depth em cm. Amazon conserva grupos item/package em amazonPhysical, mas os campos de cadastro vêm do grupo item: width, height e length→depth, convertidos para g/cm. O cadastro converte kg para g e arredonda; eixos numéricos são preservados/arredondados, sem ordenação por magnitude ou acréscimos de centímetros. A semântica real dos eixos não foi certificada.

Evidências: `src/utils/draft.ts`, `normalizeWeightToGrams/createRegistrationDraft`, 53–160; `validateRegistrationDraft`, 257–260; `src/utils/sanitizer.ts`, `sanitizeSynopsis`, 13–72; `src/utils/bibliographicNormalization.ts`, `roundPhysicalMeasurement/normalizeCoverFormat/normalizeLanguage`, 1–57; `shared/amazonBibliography.ts`, `amazonAuthorName/amazonCoverFormat`, 4–20; `server/spapi/catalog.ts`, `searchCatalog` (idioma), 94–97; `src/services/amazonOfficial.ts`, `amazonLanguage/amazonPhysicalFields`, 18–70; `src/services/distribuidoraCuritiba.ts`, `mapProductDetail`, 237–259. Datas Amazon/Google usam `shared/publicationDate.ts`, `normalizePublicationDate/publicationYear`, 2–15.

## Imagens e referências externas

O cadastro deduplica capa/miniatura/adicionais e conserva referências de edição. bookSourceLinks aceita apenas fontes/URLs/ISBNs coerentes, sem inventar página de produto BrasilAPI. attachBookSourceLinks reúne referências das respostas individuais. Curitiba possui recuperação complementar de página quando não há link, sob suas guardas. Referências de edição podem sobreviver sem ISBN por contrato próprio; links de produto ISBN exigem identidade canônica.

Galeria Curitiba é limitada/validada pelo serviço. appendCuritibaGalleryToDraft respeita seleção manual. No App, respostas tardias só atualizam contexto/edição vigentes; imagens são adiadas durante upload/revisão. Mesmas funções no caminho título→ISBN. Consultas reais diferentes podem produzir conjuntos pertinentes distintos; quantidade idêntica não é requisito de homologação.

Evidências: `src/utils/draft.ts`, `createRegistrationDraft`, 79–111; `src/utils/bookSourceLinks.ts`, `validSourceLink/bookSourceLinks/attachBookSourceLinks/curitibaProductLinks`, 7–65; `src/utils/editionReferences.ts`, `validEditionReference/editionReferences`, 5–48; `src/services/curitibaProductLink.ts`, `loadCuritibaProductLink/appendCuritibaProductLinks`, 7–29; `src/services/curitibaGallery.ts`, `loadCuritibaGallery/appendCuritibaGallery/appendCuritibaGalleryToDraft`, 6–41; `src/App.tsx`, callbacks de `handleSearch`, 323–351.

## Falhas, contingência e cadastro sem ISBN

O núcleo mantém diagnósticos/estados por fonte. BrasilAPI 404 representa não localizado; erro técnico é distinto. technicalFailure reúne falhas BrasilAPI/Curitiba/Amazon e Google quando não há resultado enriquecido. O painel descreve aquela consulta, não saúde geral do provedor. Amazon ambígua não seleciona automaticamente registro; o complemento de imagens é evitado nesse caso.

Contribuições disponíveis são preservadas em falhas parciais. Na origem título, ausência de enrichedBook ou exceção anterior à conclusão preserva candidata e abre cadastro para revisão; cancelamento/contexto invalidado não aplica fallback tardio. No direto, sem resultado pode existir livro-base do identificador estruturalmente válido e orientação manual. Cadastro manual pode ser iniciado explicitamente, sem criar ISBN. Validações e códigos próprios de NOVO/USADO continuam no rascunho/formulário.

Evidências: `src/services/bibliographicLookup.ts`, `lookupBibliography`, 85–121; `src/utils/researchSources.ts`, `researchOutcome`, 14–27; `src/App.tsx`, `handleSearch` (mensagens/livro-base), 292–322, conclusão título 354–357, exceções 445–465; `handleStartManualRegistration/handleConfirmTitleResult`, 483–513; `src/utils/draft.ts`, `registrationConditionUpdates`, 22–30, `validateRegistrationDraft`, 228–292.

### Rejeição específica BrasilAPI

HTTP 400 com JSON cujo message é exatamente "ISBN inválido" ativa apenas diagnostic.isbnRejected: true. Outro 400, corpo ausente/ilegível/null ou mensagem diferente mantém tratamento anterior. Código HTTP e mensagem técnica genérica permanecem; corpo bruto não é propagado. Não há detecção por prefixo nem bloqueio local.

Com dados de outras fontes: "A BrasilAPI não aceitou o ISBN pesquisado. Os dados disponíveis nas demais fontes foram preservados." Sem resultado dessas fontes: "A BrasilAPI não aceitou o ISBN pesquisado. Nenhuma das demais fontes retornou dados bibliográficos." Direto mantém orientação manual; título distingue preservação da candidata. Falhas simultâneas continuam informadas; cabeçalho parcial permanece quando aplicável.

Evidências: `src/services/brasilApi.ts`, `BrasilApiSearchResult`, 27–38, `searchBookByIsbnBrasilApi` (HTTP não OK), 98–119; `src/services/bibliographicLookup.ts`, projeção do resultado, 107–110; `src/App.tsx`, `brasilIsbnRejectionMessage`, 58–62, `completeTitleSelection` (mensagem), 214–222, `handleSearch` (mensagens), 296–308.

## Histórico, auditoria e proteção assíncrona

Título cria histórico pesquisa_titulo e, quando há ISBN de consulta, auditoria isbn_search com flow=title_search, lookupByIsbn=true e diagnósticos de transporte. Não cria segundo pesquisa_isbn nem nova checagem simulada para a mesma confirmação. Sem ISBN, mantém histórico da seleção sem inventar auditoria ISBN. Direto conserva pesquisa_isbn, falhas e checagem simulada existentes. Registros de conclusão não certificam cada metadado como verdadeiro.

Histórico local é separado por usuário/loja. Hook de auditoria utiliza UUID e payload congelado para reenvios, outbox local e filtro de ator/loja ativos; não se inspecionou nem alterou persistência remota nesta etapa documental.

Lock compartilhado evita concorrência entre confirmação título e ISBN direto; geração, AbortController e comparações de usuário/loja/perfil/atividade/ambiente invalidam respostas antigas. Desmontagem/troca de contexto aborta/incrementa geração; navegação durante consulta título também invalida. Release título vincula-se à própria geração; titleCompleted evita fallback duplicado. Esses controles impedem aplicação tardia, sem prometer interromper todos os requests iniciados: transportes têm sinais/timeouts distintos.

Evidências: `src/App.tsx`, `completeTitleSelection`, 189–222; `handleSearch` (histórico/auditoria direto), 359–465; `src/hooks/useLocalHistory.ts`, `useLocalHistory/localHistoryKey`, 4–46; `src/hooks/useOperationAudit.ts`, `useOperationAudit`, 9–87; `src/App.tsx`, refs/cleanup, 85–101, `handleSearch` (lock/contexto/release), 225–260, `Header.onTabChange`, 836–843; `src/components/TitleSearch.tsx`, gerações/cancelSelection/selectEdition/search, 37–115.

## Componentes preservados e extensão futura

| Componente | Estado no commit homologado |
| --- | --- |
| titleEditionCompatibility.ts | evaluateTitleEditionCompatibility, evaluateLookupEditionCompatibility e createTitleEditionPolicy preservados/testados, sem política exclusiva aplicada pelo App. Exceção ativa: evaluateCandidateIdentifiers, somente para identificadores da candidata. |
| titleBibliographicEnrichment.ts | complementSelectedTitle e titleEditionCandidate preservados, mas não chamados pelo App operacional. captureTitleEdition permanece ativo para snapshot; não consolida atributos. |
| sourcePolicy | Opção opt-in do núcleo: avalia respostas individuais, remove campos restringidos, controla efeitos e pode devolver sourceEvaluations. App não a fornece em nenhum caminho operacional. |
| bibliographicEvaluation.ts | Não é consolidador geral ativo; helpers existentes reutilizam partes. Não confundir reutilização pontual com integração do motor experimental completo. |

Evidências: `src/App.tsx`, imports 43–48 e opções lookup 282–291; `src/utils/titleEditionCompatibility.ts`, avaliadores/fábrica, 135–256; `src/utils/titleBibliographicEnrichment.ts`, `captureTitleEdition/complementSelectedTitle`, 9–71; `src/services/bibliographicLookup.ts`, `BibliographicLookupOptions/selectSource`, 10–41; `src/services/amazonOfficial.ts`, `complementLaboratoryFields`, 177–237.

Nova fonte deve entrar no núcleo comum, com contrato de resultado/diagnóstico, estados e prioridades explicitamente decididos, imagens/referências seguras e testes nos dois caminhos. Pontos existentes: BibliographicLookupOptions/lookupBibliography (src/services/bibliographicLookup.ts:10–124), ResearchSource/ResearchState (src/utils/researchSources.ts:4–27), BookInfo (src/types.ts:19–78), createRegistrationDraft (src/utils/draft.ts:66–160) e attachBookSourceLinks (src/utils/bookSourceLinks.ts:49–55). Não existe registro genérico de plugins de fontes; a integração ainda exige mudanças coordenadas e autorização. Nada disso foi implementado neste encerramento.

## Limites da comprovação

Inspeção estática e evidências históricas não confirmam disponibilidade futura, correção física de medidas, licença de conteúdo ou exatidão de todos os metadados. Homologação manual é a relatada pelo operador, sem novas consultas reais ou reconstrução de payloads. Prioridades incluem exceções dos helpers existentes; não simplificar para ranking universal. Consultar backlog antes de classificar limitação como defeito comprovado.
