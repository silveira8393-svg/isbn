# Plano de consolidação do ISBN

Data: 03/12/2026. Auditoria estática e plano incremental; nenhuma implementação autorizada por este documento.


## Status após a Etapa 2 — 03/12/2026

- Etapa 1 aprovada visualmente pelo usuário e publicada na Preview pelo commit a289be57b8319bfa19991c57ff1d00eed12d3358. Visual preservado nesta execução.
- Etapa 2 implementada localmente em feature/magazord-homologacao-etapa3 no worktree de investigação: inclusão somente dessa branch na política compartilhada Amazon título. Sem alteração de mapeamentos, controles de autorização ou comportamento de produção.
- Validação: 70 testes direcionados aprovados, TypeScript sem erros e build local em contexto Preview concluído. Arquivos/linhas/comandos e limites registrados no RELATORIO_CODEX.md, seção Etapa 2.
- Configuração real: presença dos nomes necessários em metadados Preview da Vercel, sem descriptografar valores. Nenhuma sessão autenticada AAL2 disponibilizada à execução; consultas reais ISBN/título pendentes. Presença de variáveis não comprova validade das credenciais nem disponibilidade Amazon.
- Entrega local pronta para revisão. Commit, push e deploy não realizados nesta etapa; publicação e consulta funcional autenticada na nova Preview exigem autorização posterior. Etapa 3 não iniciada.

As seções de auditoria abaixo registram a situação anterior aos incrementos; o bloqueio de branch descrito em 2.2 foi corrigido localmente na Etapa 2, mas ainda permanece na versão publicada até nova autorização.

## 1. Base examinada e inventário

Worktree C:/Desenvolv/isbn-magazord-investigacao, branch investigacao/magazord-caracteristicas, base 22b261841711b5e1e904c553643c80a0d458433e. A referência remota local de feature/magazord-homologacao-etapa3 aponta ao mesmo SHA. Conferir novamente o remoto antes de uma implementação/publicação futura.

Estado inicial limpo. A investigação aparece à frente do seu próprio upstream porque os últimos commits foram publicados diretamente na homologação; não corrigir essa diferença com reset ou limpeza.

A branch main local aponta para 85436ee1289adae4fbad329e0b8fdccf8cf2d75f, mas não foi identificada como o deployment de produção atualmente aprovado. Registrar o SHA/deployment aprovados por leitura autorizada antes de preparar release; não substituir produção a partir de uma referência local presumida.

**Evidência:** código, contratos, referências Git locais, testes e relatórios existentes. As homologações reais de cadastro, preço, estoque, características, SEO e imagens são informações confirmadas pelo usuário; não foram repetidas. Google Books tem implementação/testes e Preview publicada; o teste comercial posterior da capa não foi presumido concluído.

Sem consultas remotas, credenciais, banco ou usuários de Marcos. Sem testes, build, migrações, commit, push, merge, deploy, produto ou upload. Somente este plano e o acréscimo no relatório serão escritos.

| Capacidade | Implementação | Estado observado |
| --- | --- | --- |
| Shell e navegação | App, Header, index.css, visual14.css | Reutilizáveis; preservar menu, cabeçalho e contexto de loja |
| Pesquisa ISBN | App + BrasilAPI, Curitiba, Google, Amazon | Fontes já conectadas; disponibilidade de runtime não auditada |
| Pesquisa título/edição | TitleSearch + três fontes | Confirmação existente; Amazon com gate de branch comprovado |
| Cadastro manual/pré-preenchido | createRegistrationDraft, ProductRegistrationForm | Um formulário NOVO/USADO |
| Simulação | magazordMockService | Fluxo principal ainda usa catálogo/estoque locais |
| Leitura real | categories, products, hooks e seletores | Contratos por loja, sem categoria inferida das fontes |
| Escrita real | Registration, Price, Stock, Characteristics, Seo, Media | Operações de homologação presentes; produção não consolidada |
| Histórico/auditoria | useLocalHistory, useOperationAudit, registrationSnapshot | Distintos do diário comercial; preservar |
| Fotos locais | imageUrls, ImagesSection, ExistingMedia | Hoje dependem de Storage privado |
| Imagens externas | Referências validadas + backend Media | Uso direto sem cópia permanente no Storage |

## 2. Pesquisas: situação e bloqueio exato da Amazon

### 2.1 Integrações existentes

| Integração | Evidência | Situação |
| --- | --- | --- |
| BrasilAPI ISBN | [brasilApi.ts](src/services/brasilApi.ts), App | Ativa no código, GET por ISBN. Não há pesquisa por título dessa fonte; não criar uma artificialmente. |
| Curitiba ISBN | [distribuidoraCuritiba.ts](src/services/distribuidoraCuritiba.ts), curitibaGallery, curitibaProductLink | Pesquisa, enriquecimento e galeria conectados ao App. Imagens homologadas segundo o usuário; preservar edição/ordem. |
| Curitiba título | searchCuritibaByTitle + TitleSearch | Lista candidatas e usa loadDetail somente para a edição escolhida. |
| Google ISBN | [shared/googleBooks.ts](shared/googleBooks.ts), [cliente](src/services/googleBooks.ts), [função](server/googleBooksFunction.ts) | Complementa fatos ausentes com identidade exata e proveniência; runtime depende da configuração existente. |
| Google título | TitleSearch + mapGoogleBooksTitleResponse | Candidatas por volume e confirmação explícita. Capa fica como referência até seleção; descrição/sinopse não são incorporadas automaticamente. |
| Amazon SP-API ISBN | searchAmazonOfficial → /api/amazon/spapi/catalog?isbn | Já chamada pelo App. Identidade exata/ambiguidade tratadas; configuração e autorização reais não foram consultadas. |
| Amazon SP-API título | searchAmazonByTitle → mesma rota com title | Implementada, bloqueada na Preview atual pela política de rollout no build e servidor. |
| Imagens complementares Amazon | complementAmazonImages + amazonLabClient e laboratório existente | Caminho separado da SP-API. Seu sucesso não comprova SP-API disponível; não reconstruí-lo para contornar bloqueios. |

App aplica a sequência existente de mergeBookWithDistribuidora, complementWithAmazon, complementWithGoogleBooks e galerias/vínculos. Não trocar por união genérica de objetos: existem regras de identidade, fatos manuais e proveniência. TitleSearch mantém fonte/edição separadas, confirmação e descarte de respostas antigas.

### 2.2 Diagnóstico da Amazon na auditoria inicial (histórico)

**Bloqueio comprovado para título na Preview atual:**

1. [shared/amazonTitleEnvironment.ts](shared/amazonTitleEnvironment.ts), linhas 2–7, permite Preview apenas em feature/isbn-amazon-titulo-etapa2, feature/isbn-etapa3-bibliografia-referencias e release/isbn-v1.5.0-production.
2. feature/magazord-homologacao-etapa3 não está nessa lista.
3. [vite.config.ts](vite.config.ts) incorpora a decisão em ISBN_AMAZON_TITLE_PREVIEW.
4. [TitleSearch.tsx](src/components/TitleSearch.tsx), linha 20, usa esse gate para botão/chamada. [amazonTitle.ts cliente](src/services/amazonTitle.ts) repete a guarda.
5. [server/spapi/handler.ts](server/spapi/handler.ts) também rejeita título com title_environment_denied.
6. Alterar apenas enabled:false na lista visual sources não resolve: o render usa amazonEnabled calculado.

A política admite produção quando VERCEL_ENV e NODE_ENV são production; não afirmar que Amazon título está desabilitada em todos os ambientes.

**ISBN não usa esse gate de título:** searchAmazonOfficial já é chamada. Respostas não OK/configuração/sessão são resumidas como unavailable pelo cliente. Não há evidência local suficiente para afirmar que credenciais estejam ausentes ou vencidas.

Pré-condições a verificar posteriormente, sem alterar:
- [server/spapi/core.ts](server/spapi/core.ts), catalogConfiguration, exige AMAZON_SPAPI_ENABLED, origem permitida e configuração LWA/refresh válida. Registrar apenas presença e códigos sanitizados, nunca segredos.
- A credencial privada pertence à loja técnica PRIVATE_STORE_ID; não transferir sua propriedade à loja do cliente nem rodar provisionamento como suposta reativação.
- [server/spapi/store.ts](server/spapi/store.ts), authorizeCatalog, exige loja operacional selecionada distinta da técnica, vínculo ativo developer/admin/operator e loja ativa. Preserva Auth e AAL2.
- Manter marketplace brasileiro e projeção de catálogo; não incluir ofertas/estoque Amazon nesta consolidação.

**Incremento mínimo futuro:** liberar exclusivamente a Preview autorizada na política compartilhada; testar build/cliente/handler juntos e os estados da fonte. Depois, uma consulta funcional autorizada por ISBN e título confirma o runtime. Se ISBN continuar indisponível, diferenciar os códigos existentes de configuração, origem, acesso, rate limit e provedor. Sem reconstruir OAuth, girar tokens, mudar credenciais ou relaxar autorização.

## 3. Cadastro, regras e arquivos a preservar

| Área | Regra existente |
| --- | --- |
| NOVO | ISBN/EAN pode preencher código derivado enquanto acompanha a origem; preservar overrides manuais e distinção entre novo cadastro/reutilização existente. |
| USADO | ISBN bibliográfico mantido, sem EAN comercial na derivação; Filho manual separado do ISBN, Pai identifica etiqueta/exemplar. |
| Identidade | Pai/Filho distintos; trocar condição preserva fatos e códigos por condição; sem inventar ISBN para cadastro manual. |
| Categoria | Árvore/ID reais por loja, categoryStoreId, cache e recarga controlados. Categoria Google/Amazon não vira ID Magazord. |
| Marca/canal | Marca não é Editora, canal numérico não é UUID da loja. Backend confere vínculo de canal/derivação; seção real ainda pede IDs técnicos. |
| Bibliografia | Nove campos e medidas revisáveis; fotografia persistida vinculada a cadastro verificado/loja/ator. |
| Descrição | SynopsisSection + UsedConditionTemplatePicker + buildFinalDescription já compõem conservação e sinopse sanitizada; preservar edição manual/parágrafos. Não montar outro editor a partir do UsedBookConditionSection legado. |
| Comercial | Preço positivo, quantidade inteira; fluxos reais são primeiro preço/entrada inicial, não atualização comercial genérica. |
| Imagens | Principal/adicionais, deduplicação, ordem e seleção manual; Google com aviso e escolha explícita, Curitiba/local preservados. |

Fontes: [draft.ts](src/utils/draft.ts), [magazordRegistration.ts compartilhado](shared/magazordRegistration.ts), [ProductRegistrationForm](src/components/magazord/ProductRegistrationForm.tsx), [campos bibliográficos](shared/magazordBibliographicFields.ts).

**Preservar e reutilizar:**
- App, Header, UserSwitcher, UserContext, index.css e visual14.css.
- TitleSearch, BookDetailsCard, BookImageGallery, BookSourceLinks, EditionReferenceLinks, serviços das fontes e normalização/proveniência.
- ProductRegistrationForm e seções BibliographicSection, ProductIdentitySection, CategoryAndBrandSection/MagazordCategoryPicker, CommercialSection, PhysicalAttributesSection, ImagesSection, SynopsisSection/UsedConditionTemplatePicker, SeoSection e AdvancedFiscalSection.
- MagazordProductLookup, useMagazordCategories e APIs de leitura.
- MagazordRealRegistration, Price, Stock, Author (nome legado do fluxo conjunto), Seo, Media e ExistingMedia, com serviços/contratos/backend atuais.
- registrationSnapshot, useLocalHistory, useOperationAudit e diários específicos. Auditoria de tela não substitui diário comercial.
- Propostas SQL bibliográficas/diagnóstico e diários de cadastro/preço/estoque/SEO/mídia: preservar dados, índices, triggers e unicidade. Arquivo SQL presente não prova implantação remota.

Não criar formulário paralelo ou novo aplicativo. Um coordenador visual pode usar os estados/ações existentes, sem novo backend concorrente.

## 4. Integração Magazord: garantias e limites

| Operação | Garantia existente | Limite a preservar/exibir |
| --- | --- | --- |
| Pai/Filho | Host homologação, categoria/marca/canal validados, registros criados inativos. Diário: prepared → parent_started → parent_confirmed → child_started → verified, com intenção antes da escrita e confirmação de códigos/relação. | Continuar com a mesma operação permite leitura/reconciliação e avanço seguro; não trocar UUID para contornar estado incerto. Inativo não significa publicado no site. |
| Preço | Primeiro preço no Filho, tabela Padrão ID 1; CAS price_started antes do único POST; aceite e leitura do valor exato. | Tentativa já iniciada reconcilia por leitura sem repetir POST. Tabela 1 não é ID universal do cliente. |
| Estoque | Cadastro/preço verificados, depósito vinculado no backend, CAS stock_started antes de entrada inicial; HTTP 200, sucesso e ID de movimentação persistido. | stock_started fica incerto; reconcile não resolve esse estado por GET de movimentação/saldo. Não prometer confirmação independente de saldo. |
| Características | Dados persistidos/revisados, nove campos elegíveis num PUT ao Pai, catálogo/tipo/categoria e características existentes validados. Tentativa única e diagnóstico persistente; GET Pai/Filho separados. | IDs 5–13 pertencem ao laboratório. HTTP aceito, valor observado e confirmação são estados distintos. LVP021/LVP022/LVP025/LVP026 continuam permanentemente bloqueados. |
| SEO | SKU/canal → candidata única → detalhe com mesma página/loja; revisão imutável, tentativa única e leitura posterior. Liberação combina configuração específica e recibo com fingerprint/SHA/deployment/prazo. | Null/ausente só são compatíveis antes; confirmação exige texto esperado. Política atual é Preview específica; não substituir aprovação individual por flag genérica. |
| Mídia | Upload ao Banco de Mídias e associação ao Filho separados. UUID por cadastro/posição, unicidade, fingerprint, CAS upload_started/link_started antes dos POSTs. Posições anteriores precisam estar linked. | Upload exige 201 + ID persistido; link exige 201 + JSON success persistido. Sem GET automático posterior da associação. Incerto bloqueia escrita; conferir painel/reconciliar sob autorização própria, sem reset/troca de posição. |

Evidências: server/magazordRegistration.ts e Store, magazordPriceOperation.ts, magazordStock.ts, magazordCharacteristics.ts, magazordSeoAuthorization/Operation/Transport.ts e magazordMedia.ts; contratos e migrações correspondentes.

Não existe transação distribuída ISBN/Magazord. A proteção é bloqueio de reenvio das tentativas registradas, não promessa absoluta de execução exatamente uma vez no provedor. Perda de resposta pode ocorrer após escrita efetiva.

Cadastro/preço/estoque/mídia têm guarda de host de homologação; características também exigem Preview/branch; SEO exige liberação específica e identidade de deployment. Resolver URL para algumas leituras de produção não habilita essas escritas. Não remover guardas como ajuste visual.

## 5. Pendências comprovadas e lacunas de evidência

| Pendência | Evidência | Incremento mínimo proposto |
| --- | --- | --- |
| Aviso global simulado coexistindo com ações reais | magazordPresentation fixo em simulated, exibido pelo App; revisão com MagazordRealRegistration separado | Contexto por ambiente/ação e estados independentes; não trocar constante para real e presumir integração feita |
| Amazon título bloqueada na Preview | Política compartilhada, build/cliente/handler | Rollout somente da branch autorizada, mantendo Auth/AAL2 |
| Causas técnicas Amazon ISBN resumidas | searchAmazonOfficial transforma respostas não OK em unavailable | Após observação autorizada, apresentar códigos sanitizados já existentes; não expor resposta bruta |
| IDs técnicos exigidos do operador | Marca/canal no MagazordRealRegistration | Apresentação com nome/ID comprovado por loja, sem inferir a partir da editora |
| Pós-cadastro fragmentado | Componentes independentes preço/estoque/características/SEO/mídia | Agrupamento visual e próxima ação segura, usando os transportes existentes |
| Imagens não reaparecem automaticamente em nova origem | ExistingMedia lookup devolve cadastro, selected é React, frozen usa sessionStorage | Retomada com referências/posições exatas; manter reinformação explícita até incremento próprio |
| Retomada vinculada a ator | Lookup/diários filtram actor_id e loja | Não retirar vínculo; passagem entre operadores exige decisão própria |
| Foto local permanente | uploadLocalBookImage e consumidores | Caminho transitório opcional preservando referências antigas |
| Evidência de confirmação desigual | Estoque/mídia não têm GET equivalente ao de preço/SEO | Textos e estados compatíveis com a evidência, sem selo genérico de confirmação |
| Dispatcher local diferente da Preview | vite.config.ts envia characteristic ao handler específico e demais consultas price ao preço; api/magazord/price.ts separa stock/media/seo | Mocks e Preview para esses fluxos; equiparar local somente se necessário ao incremento aprovado |
| Teste SEO legado inconsistente | magazordSeoLookup.test.mjs chama createMagazordSeoLookup, ausente no export atual; falha já registrada | Manutenção pontual antes do gate final, sem reinvestigar SEO; não declarar suite global verde pelos 138 testes de capas |

Não se comprovou defeito de credenciais, RLS, 2FA, perda de dados ou necessidade de reescrever transporte. Não foi consultado schema remoto, disponibilidade de provedores ou deployment de produção. O teste real da capa da edição reservada também não foi executado.

## 6. Interface definitiva sobre os componentes atuais

Preservar Header/App/CSS: menu lateral, cabeçalho superior, contexto de loja, área central branca e formulário vertical com rolagem do documento. visual14.css já define sidebar fixa e coluna vertical; index.css o importa. Isso prova a estrutura implementada, não equivalência visual perfeita com uma tela aprovada: não houve navegador/screenshot nesta auditoria.

Ajustar somente espaçamento, hierarquia, mensagens e responsividade. Não criar shell alternativo nem reestilizar globalmente telas aprovadas. Rolagem de menu extenso ou modal não deve causar outra rolagem permanente dentro do formulário.

Percurso:
1. **Consultar:** ISBN/título no mesmo espaço, estado por fonte e seleção de edição; fonte indisponível não deve bloquear as outras.
2. **Cadastrar:** um ProductRegistrationForm para NOVO/USADO/manual. Ordem: edição/bibliografia → condição/identificadores → categoria/marca → comercial → medidas → imagens → conservação/descrição → SEO → fiscal. Sem inputs duplicados na retomada.
3. **Revisar:** valores, imagens, destino e regras NOVO/USADO. IDs conferíveis em detalhes; payload bruto fica na área técnica, não como tarefa cotidiana de Marcos.
4. **Executar:** cadastro → preço → estoque; características/SEO/mídia somente quando seus pré-requisitos e aprovações permitirem. Operação iniciada congela dados.
5. **Acompanhar/retomar:** quadro por produto com cada etapa, evidência e ação segura. Incerto não vira erro com botão genérico Repetir.

Mostrar loja operacional e destino legível: Simulação, Magazord homologação ou Magazord produção conforme capacidade validada. Simulação é local; homologação é escrita real no laboratório; produção só deve aparecer disponível após preparação e liberação próprias. Nenhum seletor visual concede acesso.

Não introduzir Executar tudo disparando transportes. Centralizar visualização e impedir duplo acionamento, preservando confirmações específicas de SEO, características e mídia e seus locks/fingerprints/diários.

## 7. Fotos locais sem Storage permanente: proposta futura

### 7.1 Pontos atuais

- [imageUrls.ts](src/utils/imageUrls.ts): prepareLocalBookImage valida/decodifica no navegador; uploadLocalBookImage grava no bucket privado isbn-registration-images por loja/usuário/hash com upsert false; duplicidade é conferida por hash. openStoredBookImage lê e cria blob URL temporária.
- [ImagesSection](src/components/magazord/ImagesSection.tsx): fila/prévia/confirmação local e leitura de fotos privadas selecionadas.
- [ExistingMedia](src/components/magazord/MagazordExistingMedia.tsx): seleção JPEG na retomada também grava no Storage.
- [RegistrationImage](src/components/dashboard/RegistrationImage.tsx): leitura privada na revisão/histórico.
- [Backend Media](server/magazordMedia.ts): lê objeto privado após conferir loja/usuário, antes de reservar upload Magazord.
- [registration_images.sql](supabase/setup/registration_images.sql): proposta de bucket privado/limites/políticas, sem comparação com remoto nesta auditoria.
- Rascunhos/snapshots/diários guardam referência; não passar a guardar bytes ou Base64.

### 7.2 Evolução planejada

1. Manter todos os arquivos, acessos e referências privadas antigas. Não limpar bucket ou migrar diários. Google/Curitiba permanecem no caminho direto homologado.
2. Definir origem local versionada por hash SHA-256, MIME, extensão, tamanho e posição, vinculada a cadastro/loja/ator. Não colocar blob:, data: ou caminho do computador no campo legado de URL.
3. File/Blob fica em memória no navegador, prévia por object URL revogável. Após fechar/recarregar, solicitar o mesmo arquivo e conferir hash; não prometer recuperação de bytes não persistidos.
4. Propor entrada binária/multipart autenticada no backend ISBN existente, validação dos mesmos controles e preparação do payload Magazord em memória. Sem credenciais no navegador, proxy de URL arbitrária ou Storage oculto de passagem.
5. Verificar limites vigentes de ingress, memória, Base64 e duração da hospedagem antes de implementar. O limite atual é 5 MiB por foto; não presumir que caiba no novo caminho. Reduzir/transformar arquivo ou qualidade exige decisão explícita.
6. Validar bytes/hash antes do CAS de início; manter identidade por cadastro/posição. upload_started/link_started/linked não permite novo envio, mesmo após escolher outro arquivo. uploaded usa media_id persistido para vincular sem arquivo original.
7. Preparação não envia foto à Magazord. Upload/associação continuam confirmações distintas. Falha de persistência/resposta mantém bloqueio.
8. Se precisar evoluir diário, propor migração aditiva/versionada e validar em PostgreSQL isolado com registros legados. Não alterar RLS/Auth/permissões atuais; qualquer necessidade comprovada deve ser apresentada separadamente.

Aceite: foto local nova não chama Storage; bytes/Base64 nunca entram em banco/histórico/log; hash e retomada são verificados; imagens antigas continuam legíveis; ordem/unicidade permanecem; resposta perdida não causa reenvio; memória e object URLs são liberadas. Não há tarefa de apagar fotos antigas.

## 8. Etapas pequenas e dependências

Cada linha é um incremento separado, sujeito a autorização. Não acumular todas as etapas em uma grande alteração.

| Etapa | Escopo | Dependência | Evidência de conclusão |
| --- | --- | --- | --- |
| 1. Contexto/acabamento visual | Header/App/CSS existentes: shell aprovado, área branca, rolagem única e distinção loja/ambiente. Nenhuma escrita nova | Aprovação desta etapa e referência visual exata | Revisão desktop/tablet com Marcos, teclado, rascunho preservado ao trocar aba; nenhum transporte/diário alterado |
| 2. Fontes e Amazon | Rollout restrito da Preview na política compartilhada, estados de fontes coerentes; reutilizar SP-API | 1 e pré-condições existentes satisfeitas, sem mexer em credenciais/2FA | Testes de build/cliente/handler e uma consulta autorizada ISBN/título; fontes independentes |
| 3. Cadastro único organizado | Ordem/rótulos de seções, NOVO/USADO, categoria, marca, capa e conservação; sem nova regra comercial | 1; preservar 2 | Mesmo rascunho chega à revisão sem alterar indevidamente ISBN/EAN/códigos/categoria/imagens |
| 4. Progresso/retomada | Coordenador visual reutiliza Registration/Price/Stock/Author/Seo/Media, exibindo evidência por etapa | 3 e contratos atuais | Mocks não duplicam ação; confirmado não é reenviado; incerto respeita bloqueios próprios |
| 5. Preparação da loja real | Inventariar capacidades/contratos e IDs de categoria, marca, canal, derivação, depósito, tabela, características e SEO; propor adaptação restrita | 2–4 e autorização para leituras externas | Mapa da loja comprovado; nenhuma liberação por simples troca de URL |
| 6a. Contrato de foto transitória | Metadados/hash/estado em memória e eventual proposta SQL aditiva | 3–4 e decisão sobre retomada/limites | Testes de origem/hash e SQL isolado, sem mudança remota |
| 6b. Transporte local em memória | Ingress limitado, validação e payload existente, preservando diário | 6a e verificação dos limites de hospedagem | Testes de bytes/MIME/dimensões/hash/falhas, zero Storage para novas fotos |
| 6c. Seleção de foto transitória | Mesma interface principal/adicionais nos dois pontos atuais; leitura legada mantida | 6b | Reescolha por hash após reload, ordem estável, nenhum reenvio incerto |
| 7. Candidata consolidada | Validação conjunta dos incrementos aprovados e manutenção pontual de testes legados | 1–5; 6 só pode ficar para depois se Marcos aceitar explicitamente a dependência temporária atual | Checklist da seção 10 com evidências; se incluir 6, provar ausência de persistência de fotos novas |
| 8. Proposta de publicação | Apresentar SHA, diff, migrações necessárias, operações externas e plano de retorno | 7 | Aprovação separada; sem promoção/alias/migração implícitos |

**Primeira implementação recomendada: Etapa 1.** Limite: contexto e acabamento visual sobre os componentes existentes. Não inclui reativar Amazon, trocar o simulador, mudar permissões ou implementar fotos transitórias.

## 9. Testes de regressão, riscos e decisões

### 9.1 Matriz de testes futuros

Os arquivos abaixo já existem e devem ser reutilizados; não são resultados de uma execução nesta auditoria.

| Incremento | Testes e cenários |
| --- | --- |
| Shell/contexto | dashboardNavigation.test.mjs, history.test.mjs, operations.test.mjs; desktop/tablet/mobile, foco, rascunho e uma rolagem de formulário |
| Amazon | amazonTitle.test.mjs, spapiOfficial.test.mjs, spapiIntegrated.test.mjs, spapiProvision.test.mjs; branches, gate build/servidor, loja técnica/operacional, AAL2, ambiguidade e rate limit. Provisionamento somente em mocks |
| Fontes/edição | googleBooks.test.mjs, titleSearch.test.mjs, curitibaGallery.test.mjs, curitibaProductLink.test.mjs; resposta atrasada, falha parcial, ISBN10/13, fatos manuais, edição exata |
| Cadastro | manualRegistration.test.mjs, conditionTemplates.test.mjs, magazordCategories.test.mjs, magazordRegistrationValidation.test.mjs; NOVO/USADO, EAN vazio no usado, códigos distintos, categoria por loja, conservação/sanitização |
| Operações | magazordRegistration*.test.mjs, magazordPrice*.test.mjs, magazordStock.test.mjs, magazordIsolation.test.mjs; intenção antes do transporte, CAS, timeout e persistência antes/depois de escrita, reload/duplo clique |
| Características/SEO | magazordCharacteristicsFlow/Client.test.mjs, magazordBibliographic*.test.mjs, magazordAuthorReusableSql.test.mjs, magazordSeoPreparation.test.mjs; históricos, payload conjunto, Pai/Filho, recibo específico e null/ausência sem falso sucesso |
| Imagens | googleBooksCovers.test.mjs, magazordMediaFlow.test.mjs, magazordMediaImage.test.mjs; Curitiba, arquivos privados, URL segura, seleção/posição e resultado incerto. Acrescentar testes de ingress/memória/hash/zero Storage somente para etapa 6 |
| Banco | Testes SQL específicos em PostgreSQL/PGlite isolado se houver contrato/migração nova; unicidade, imutabilidade, transições e legado, sem SQL remoto implícito |

TypeScript e testes diretamente afetados em cada incremento; uma passagem integrada das rotas/estados alterados antes da candidata, usando mocks/rede bloqueada para escritas. Não repetir suite completa a cada ajuste cosmético. Homologação real exige operação/produto explicitamente autorizado e nunca replay de diário antigo.

Os 138 testes de capas aprovados anteriormente não comprovam todas as suites ou disponibilidade atual de credenciais. Não foram repetidos para elaborar este plano.

### 9.2 Decisões e riscos

| Tema | Tratamento |
| --- | --- |
| Referência visual | Confirmar a tela aprovada com Marcos; shell existente como base, sem prometer equivalência visual sem inspeção em navegador |
| Produção aprovada | Identificar SHA/deployment por leitura autorizada, preservar aliases e artefato de retorno |
| SP-API | Separar propriedade técnica da credencial e loja operacional; não transferir segredos nem mudar Auth/AAL2 |
| Loja real | IDs do laboratório não são universais; preparar contratos antes de qualquer liberação |
| Operador/retomada | actor_id faz parte do diário; passagem de trabalho requer decisão própria, sem relaxar controles |
| Resultado parcial | Pai pode existir antes do Filho e mídia antes do vínculo; mostrar etapa exata e não reiniciar cadastro |
| Fotos transitórias | Fechar a aba perde bytes; decidir ergonomia de reescolha e limites antes de retirar persistência de fotos novas |
| Direitos/URLs | Google continua com escolha e aviso; expiração/qualidade/disponibilidade dependem da fonte, sem cache permanente oculto |
| Confirmação | Estoque/mídia não têm GET equivalente a preço/SEO; mensagens e conferência administrativa devem refletir isso |
| SQL/dados antigos | Não resetar/reaplicar propostas/apagar fotos. Schema remoto não auditado; eventual diferença exige revisão própria |

## 10. Critérios de aceite para liberar uma candidata à produção

A candidata pode ser preparada em Preview. Cumprir o checklist não autoriza publicar ou escrever em produção.

- [ ] Produção aprovada identificada e intacta; branch/registros de homologação e demais worktrees preservados.
- [ ] Marcos aprova menu lateral, cabeçalho, contexto de loja, área central branca e formulário vertical com rolagem única.
- [ ] ISBN/título reutilizam as fontes e seleção de edição; Amazon título disponível na Preview autorizada, com consulta funcional permitida demonstrando SP-API sem segredos expostos.
- [ ] NOVO/USADO, ISBN/EAN, códigos manuais, categoria por loja, marca, conservação, medidas e imagens preservam regras; sem formulário paralelo ou união silenciosa de edições.
- [ ] Simulação é claramente distinta de escrita real; sucesso local nunca é apresentado como publicação Magazord.
- [ ] Backend continua autoridade de acesso/identidade; credenciais, RLS, autenticação e 2FA não foram alterados na consolidação.
- [ ] Operações reais respeitam pré-requisitos e confirmações; nenhum histórico é reiniciado e estados incertos não permitem repetição.
- [ ] Características/SEO preservam leituras e permissões específicas; preço/estoque/mídia descrevem corretamente suas evidências.
- [ ] Histórico/auditoria e IDs permitem retomada da mesma operação; limitações de usuário e origem são explicadas.
- [ ] Mapa/contratos da loja real comprovados e revisados; sem IDs presumidos do laboratório ou produção habilitada por constante/URL.
- [ ] Na candidata com fotos transitórias: zero persistência de bytes em Storage/DB/logs, limites/hash/ordem verificados, memória descartada e legado legível. Se etapa posterior, Marcos aceita explicitamente a dependência temporária de Storage.
- [ ] TypeScript e testes pertinentes aprovados; discrepâncias de testes legados resolvidas ou apresentadas com justificativa/aceite, sem declarar suite global verde indevidamente.
- [ ] Homologação funcional executada só sob autorização própria; códigos reservados não são criados automaticamente para cumprir checklist.
- [ ] Diff, SHA, migrações eventualmente necessárias, evidências, limitações e plano de retorno apresentados antes da aprovação final.
- [ ] Publicação, aliases, migração e operações reais recebem autorização específica. Nenhuma decorre deste documento.

**Encaminhamento:** aguardar autorização para implementar somente a Etapa 1. Nesta entrega o aplicativo permanece sem alterações.
