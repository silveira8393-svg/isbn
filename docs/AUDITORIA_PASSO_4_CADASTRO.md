# Passo 4.1 — auditoria técnica do cadastro

## 1. Resumo executivo e parecer

O módulo possui cadastro editável de NOVOS, USADOS e obras sem ISBN, revisão, validações, categorias reais, imagens e descrição comercial. O caminho bibliográfico homologado foi preservado. O cadastro é apto a uma homologação manual controlada de formulário/revisão, mas esta auditoria não certifica implantação comercial com escrita na Livraria Sul.

A criação real está deliberadamente limitada ao host de homologação, cria Pai/Filho inativos e usa diário de operações. Preço/estoque, mídias, características e SEO são etapas distintas, não campos enviados todos pelo mesmo POST. Produção está bloqueada por projeto. Não foi demonstrado defeito que impeça todo cadastro ou revisão local; liberação de produção, configuração por loja e homologação integrada continuam pendências de integração, sem autorização para removê-las nesta atividade.

Não existe geração automática comprovada do sequencial interno do exemplar USADO: o operador informa Código Pai e Código Filho. A interface chama esse código de sequencial, o que não equivale a um gerador. Há riscos operacionais delimitados na seção 9, especialmente rascunho em memória, validações locais menos restritivas que o contrato remoto e remoção de imagem adicional antes de galeria tardia.

## 2. Ambiente, método e preservação

- Worktree: C:\Desenvolv\isbn-magazord-investigacao.
- Branch: feature/magazord-homologacao-etapa3.
- HEAD inspecionado/referência funcional: b6fa2e9426fefdb1d62931d3beb888dd0be7a97d.
- Não há commit documental posterior no HEAD inspecionado.
- Estado inicial: RELATORIO_CODEX.md modificado e docs/ARQUITETURA_BIBLIOGRAFICA.md, docs/HOMOLOGACAO_ETAPA_2.md e docs/BACKLOG_ETAPA_3.md novos, não rastreados. Alterações preexistentes preservadas.
- Método: inspeção estática de código, contratos, documentação e testes existentes como evidência de cenários; nenhum teste executado e nenhuma consulta operacional externa.

Referências E01–E24 na seção 13 indicam arquivo, função e intervalos nesse SHA. Resultado de inspeção não equivale a execução/homologação atual. Classificações usadas: IMPLEMENTADO; HOMOLOGAÇÃO MANUAL NECESSÁRIA; BLOQUEADOR COMERCIAL; PENDÊNCIA DE INTEGRAÇÃO; EVOLUÇÃO FUTURA; NÃO COMPROVADO. Quando há dois aspectos, implementação e aceite são separados.

## 3. Inventário e diferenças de operação

| Funcionalidade | Classificação | Comportamento comprovado / alcance | Evidência |
| --- | --- | --- | --- |
| Cadastro a partir de ISBN/título | IMPLEMENTADO | ISBN coerente segue o mesmo handleSearch; ausência de ISBN/resultado preserva candidata para cadastro, sem inventar código bibliográfico. | E01 |
| Cadastro manual direto | IMPLEMENTADO | Livro manual-entry, rascunho inicial vazio e aba cadastro; ISBN não obrigatório. | E01, E02 |
| Condição NOVO/USADO | IMPLEMENTADO | Alternância conserva dados bibliográficos e códigos editados por condição; USADO limpa EAN comercial. | E02, E04 |
| Sequencial automático para USADO | NÃO COMPROVADO | Há campo manual e orientação de código interno, sem reserva/contador/gerador no fluxo inspecionado. UUID de operação e ID do simulador não são esse sequencial. | E02, E04, E15 |
| Conservação e modelos | IMPLEMENTADO | Texto livre, chips e seleção de modelo ativo opcional; modelo escolhido substitui notas com seu texto e guarda ID. Sem modelo disponível, notas livres continuam. | E06, E07 |
| Descrição com conservação em negrito | IMPLEMENTADO | USADO compõe conservação em strong, linha em branco e sinopse escapada no formato HTML; revisão apresenta strong. NOVO usa sinopse sem incluir conservação. | E02, E03, E13 |
| Preço/quantidade | HOMOLOGAÇÃO MANUAL NECESSÁRIA | Preço comercial do operador, sem importar preço externo; máscara brasileira. Quantidade inicial 1, editável; não há obrigação fixa de 1 para USADO. | E02, E05 |
| Categorias | PENDÊNCIA DE INTEGRAÇÃO | Seleção por ID/caminho real da loja, exigida inclusive na revisão simulada. Disponibilidade do catálogo no ambiente não foi consultada. | E03, E08 |
| Imagens do livro/exemplar | HOMOLOGAÇÃO MANUAL NECESSÁRIA | Principal, adicionais, substituição, exclusão, URLs e fotos locais. Fotos têm preparação e confirmação de upload distinta; ausência de imagem não bloqueia revisão. | E03, E09 |
| SEO e descrição resumida | IMPLEMENTADO | Sugestões locais distintas, editáveis/apagáveis, sem usar conservação; edições explícitas ficam protegidas de nova sugestão. | E10 |
| Título SEO independente | NÃO COMPROVADO | Não há campo dedicado titleSeo no formulário. produtoLoja.titulo recebe título do livro; etapa Meta Description não comprova atualização de titleSeo. | E10, E13, E19 |
| Simulador local | IMPLEMENTADO | createProduct armazena catálogo local por escopo; NOVO atualiza o NOVO da chave bibliográfica, USADO adiciona exemplar. Não publica produto/estoque na Magazord. | E03, E15 |
| Criação real Pai/Filho | PENDÊNCIA DE INTEGRAÇÃO | Ação separada, host exato de homologação, IDs e journal obrigatórios. Não é habilitação comercial em produção. | E12–E14 |
| Proteção contra duplicidade remota | IMPLEMENTADO | Validação de códigos, reservas, fingerprint/ator/loja, transições CAS antes dos POSTs; resultado incerto exige reconciliação sem repetir criação. | E14 |

### Comparação NOVO, USADO e SEM ISBN

SEM ISBN é situação de identificação, não terceira condição comercial: pode ser NOVO ou USADO.

| Aspecto | NOVO | USADO | Sem ISBN |
| --- | --- | --- | --- |
| Código Pai | Manual, etiqueta/agrupador | Manual | Manual |
| Código Filho | Sugerido pelo ISBN quando disponível; editável | Manual do exemplar; não gerado automaticamente | Manual, fora dos campos ISBN/EAN |
| ISBN bibliográfico | Preservado/editável | Preservado/editável | Campos podem permanecer vazios |
| EAN derivação | Válido quando informado; contrato real canonicaliza ISBN-10 válido | Omitido no payload comercial, mesmo conservando ISBN | Omitido se vazio, sem fabricar identificador |
| Descrição | Sinopse | Notas em negrito + sinopse no HTML | Mesma regra da condição escolhida |
| Conservação | Não incluída no compositor | Opcional no validador, edição livre/modelos | Disponível se USADO |
| Preço / estoque | Obrigatórios para revisão | Mesmos requisitos; quantidade não é forçada a 1 | Mesmos requisitos |
| Categorias / imagens / dados faltantes | Categoria real obrigatória; imagem opcional | Mesma regra; fotos do exemplar disponíveis | Mesma regra; título/códigos não podem faltar |

Evidências: E01–E09, E13. A aceitação de conservação vazia é comportamento atual, não aprovação comercial do responsável para vender exemplar sem descrição de estado.

## 4. Matriz de campos: formulário, obrigatoriedade e destino

A obrigatoriedade abaixo é a do cadastro/revisão local. O contrato remoto possui limites adicionais na seção 8. Avisos não impedem confirmação simulada; campos opcionais inválidos ainda podem ser recusados pelo backend.

| Campo | Inicialização / operador | Validação local | Destino comprovado | Evidência |
| --- | --- | --- | --- | --- |
| Condição | NOVO inicial; operador escolhe | Obrigatória: novo/usado | Contrato define EAN/descrição; simulador conserva condição | E02–E04, E13 |
| Código Pai / Filho | Pai vazio; Filho sugerido no NOVO com ISBN; manuais nos demais | Obrigatórios não vazios | parent.codigo / child.codigo; relação pelo caminho e derivação configurada | E02, E04, E13–E14 |
| ISBN-13 / ISBN-10 / EAN | Importados ou vazios; editáveis | Opcionais; se presentes, checksum/tamanho/coerência obrigatórios | EAN só NOVO; ISBN fica no rascunho/snapshot e etapa bibliográfica separada | E02, E04, E13, E18 |
| Título | Fonte/candidata ou manual | Obrigatório, texto real com letra/número | Pai/Filho nome e produtoLoja.titulo | E02, E11, E13 |
| Autoria / editora | Fontes ou operador; marca não é editora | Opcionais; ausência/texto suspeito gera aviso | Etapa de características posterior; não entram na criação inicial | E02, E08, E11, E18 |
| Ano / edição / idioma / formato / páginas | Fontes ou operador; normalizadores existentes | Opcionais; ano/edição/idioma/formato/páginas suspeitos geram aviso | Características posteriores; nenhum valor ausente é inventado | E02, E11, E18 |
| Peso / dimensões | Fontes ou operador; peso em g no rascunho | Opcionais; unidade/valores/faixas geram avisos | Filho: peso em kg, altura/largura/comprimento; só campos definidos | E02, E11, E13 |
| Sinopse | Fonte permitida/candidata ou livre | Opcional | Descrição composta em produtoLoja.descricao; não há sinopse remota autônoma nesta criação | E02, E06, E13 |
| Conservação | Vazia inicial; operador/modelo/chips para USADO | Opcional; não há bloqueio por ausência | Incluída na descrição HTML somente USADO | E02, E06–E07, E13 |
| Preço | Vazio, decisão do operador | Obrigatório, positivo, completo/representável | Simulador e etapa própria de preço; não no POST inicial de produto | E02, E03, E05, E16 |
| Quantidade | 1 inicial; operador edita | Inteiro seguro >=1 | Simulador e etapa própria de estoque após preço; não no POST inicial | E02, E05, E12, E17 |
| Categoria | Sem inferência; operador seleciona ID real da loja | Obrigatória; origem magazord, ID positivo e loja coerente | parent.categorias | E03, E08, E13 |
| Marca | Label livre vazio; ID numérico no painel real | Label não obrigatório local; ID requerido pelo contrato remoto | parent.marca usa ID, não label livre nem editora | E08, E12–E14 |
| Localização / Loja | Sebo Livraria Sul inicial, editável | Não obrigatória local | Label no simulador/revisão; não enviado no payload de criação. Loja ISBN vem da sessão; canal Magazord é ID separado | E02, E05, E12–E14 |
| Capa / adicionais | Fontes ou escolha manual/foto | Opcionais; referências inválidas bloqueiam; fotos pendentes impedem revisão | Referências capturadas, envio em etapa de mídia separada | E03, E09, E12, E20 |
| Descrição resumida | Sugestão automática editável/apagável | Sem erro obrigatório no validador geral | produtoLoja.descricaoResumida, se preenchida, limite remoto defensivo 1.000 | E10, E13 |
| Meta Description | Sugestão até 160, editável/apagável | Sem bloqueio geral de tamanho; etapa própria valida | Snapshot e etapa SEO separada; não no POST inicial | E10, E12, E19 |
| Título SEO dedicado | Não há campo independente comprovado | Não comprovada | Criação envia titulo; não confundir com titleSeo | E10, E13, E19 |
| NCM / origem / unidade / cBenef | 4901.99.00 / 0-Nacional / UN / SC800001 iniciais, seção fiscal | NCM pode vazio, se informado deve normalizar; origem/unidade validadas remotamente | NCM/origem/unidade no Pai; cBenef presente no draft/simulador, não na allowlist da criação real | E02, E13, E15 |

## 5. Regras e validações efetivamente implementadas

A revisão exige condição, códigos, título, categoria real, preço positivo e quantidade inteira >=1. ISBN não é obrigatório. Se informado, ISBN/EAN precisa ser válido e coerente com os outros identificadores. Código Filho igual ao ISBN de USADO gera aviso, não bloqueio. Bibliografia incompleta, sinopse ausente, conservação vazia e nenhuma imagem não bloqueiam por si só. Referência de imagem insegura e foto pendente, sim. Evidências: E02–E03.

Preço usa entrada por centavos, formatação/colagem brasileira e parser que rejeita interpretações parciais. Não assumir que digitar 12 represente R$12,00 na máscara: a digitação numérica é de centavos. A camada de envio de preço exige decimal completo e centavos representáveis. Quantidade 0, negativa, fracionária ou NaN bloqueia revisão; o painel real também limita a 100.000. E02, E05, E12, E16.

Autor/editora, idioma e formato vazios ou suspeitos geram avisos. Páginas não inteiras/fora de 1–20.000, peso fora de 30–30.000 g e eixos não positivos/>100 cm são avisos locais. O backend recusa medidas fornecidas não positivas/não finitas; ausência é omitida. Assim, revisão local aceita não significa payload remoto aceito. E02, E11, E13.

As ações de revisão/submissão usam refs contra clique duplo, fotos pendentes e upload ativo. Cadastro real iniciado bloqueia retorno/confirmar simulador naquele componente. Não existe promessa de exatamente uma gravação distribuída só pelo botão: a proteção remota depende do journal. Simulador tem semântica própria e não é prova da política remota. E03, E12, E14–E15.

## 6. Experiência operacional e preservação

Voltar à consulta apenas muda a aba e mantém o draft no App; voltar ao cadastro preserva edições enquanto a mesma instância existe. Nova pesquisa, novo cadastro manual ou Processar próximo livro substituem/limpam o rascunho. Não foi encontrado autosave geral do formulário: reload/fechamento pode perder um cadastro ainda não iniciado como operação real. O aviso beforeunload das imagens é limitado ao upload em andamento, não a todo texto editado. Classificação: HOMOLOGAÇÃO MANUAL NECESSÁRIA para navegação; EVOLUÇÃO FUTURA para recuperação geral de rascunho, salvo requisito comercial de persistência obrigatória. E01, E09, E24.

Depois de iniciar criação real, chave/input são guardados em sessionStorage por usuário/loja/códigos; o backend reserva códigos. Isso recupera uma operação parcial na mesma aba, mas não é autosave de todo o formulário nem acompanha outra origem Preview/aba encerrada. Não limpar chave nem trocar códigos para contornar resultado incerto. Classificação: IMPLEMENTADO; retomada operacional exige HOMOLOGAÇÃO MANUAL NECESSÁRIA. E12–E14.

Troca de condição conserva códigos por condição e edições bibliográficas; não gera sequencial. Troca explícita de modelo de conservação substitui notas: registrar esse efeito para o operador, não tratá-lo como concatenação automática. SEO editado, inclusive apagado, deixa de ser regenerado. Capas escolhidas manualmente recebem flag de proteção; imagens locais têm fila e confirmação separada. E02, E06–E10.

## 7. Situação da homologação anterior

A homologação recente da pesquisa e da mensagem BrasilAPI está registrada em docs/HOMOLOGACAO_ETAPA_2.md e no pedido do responsável. Isso comprova os fluxos bibliográficos observados, não uma homologação comercial integral de preço, estoque, características, mídia, SEO e publicação em produção.

Documentos existentes registram evidências históricas parciais: MAGAZORD_CATEGORIAS_FASE_2.md descreve leitura real de categorias e ressalva acesso pela Preview; MAGAZORD_PRODUTOS_FASE_3.md descreve reconhecimento Pai/Filho somente leitura. MAGAZORD_IMAGENS_ETAPA6.md contém planejamento seguido de implementação posterior e pendências de capa/ordem; não ler o primeiro estado histórico como retrato de todo código atual.

RELATORIO_CODEX.md registra criação Pai/Filho inicialmente local (1756–1775), pendência histórica de mídia em resultado incerto (1832–1839), continuação das características (2268–2359) e correção SEO após evidência real (2496–2537). Não foi consultado estado remoto desses registros. Não há evidência suficiente nesta auditoria para certificar que todas essas etapas estão concluídas e homologadas conjuntamente no deployment atual.

Classificação: NÃO COMPROVADO para aprovação comercial integrada; PENDÊNCIA DE INTEGRAÇÃO para comprovar ambiente, configuração, permissões e resultados de cada etapa. Testes existentes foram apenas inspecionados, não executados. Não transportar automaticamente resultados de outra etapa/commit para esta auditoria.

## 8. Preparação e transição para Magazord

### 8.1 Formulário → contrato → payload

ProductRegistrationForm valida e abre revisão; confirmação no simulador chama serviço local. A ação real é componente separado MagazordRealRegistration. registrationInput captura draft + ID de marca + canal e registrationPayload valida/reconstrói allowlist. Backend reconstrói novamente, valida loja/canal/derivação e referências e só depois processa criação. E03, E12–E14.

| Dado disponível | Validado onde | Incluído em qual payload/etapa | Aceite atual |
| --- | --- | --- | --- |
| Pai/Filho/título | Local não vazio; contrato códigos 1–25, caracteres permitidos, códigos diferentes; título 1–100 | Pai codigo/nome; Filho codigo/nome e agrupador via rota; derivação Único configurada no backend | IMPLEMENTADO; homologação integrada pendente |
| Categoria e marca | Categoria real da loja; IDs positivos; referências consultadas no backend | Pai categorias e marca | PENDÊNCIA DE INTEGRAÇÃO para acesso/configuração reais atuais |
| Loja operacional e canal | Sessão/loja ISBN distinta do canal numérico; vínculo obrigatório de backend | produtoLoja.loja e Filho lojas | IMPLEMENTADO; não inferir canal pelo texto Localização |
| EAN NOVO | ISBN válido/canônico; vazio permitido | Filho ean apenas NOVO, quando presente | IMPLEMENTADO; sem ISBN não é bloqueado por contrato |
| ISBN, autores, editora, ano, idioma, páginas, formato, edição | Snapshot bibliográfico; assertBibliographicValues tem limites/IDs próprios | Não no POST inicial; etapa posterior de características, com IDs de homologação 5–13 | PENDÊNCIA DE INTEGRAÇÃO; não usar IDs de laboratório como IDs de produção |
| Peso/eixos | Contrato positivos/finitos se fornecidos; peso convertido g→kg | Filho peso/altura/largura/comprimento | IMPLEMENTADO; correspondência física exige conferência |
| Descrição completa/resumida | Descrição <=30.000; resumida <=1.000 no contrato | produtoLoja.descricao/descricaoResumida | IMPLEMENTADO; layout comercial pendente, sobretudo strong/br |
| Preço | priceCents, tabela/identidade/diário | Não na criação; etapa preço após Pai/Filho verified, tabela Padrão 1 | PENDÊNCIA DE INTEGRAÇÃO |
| Estoque | Inteiro 1–100.000 no painel real; depósito configurado, diário | Etapa própria após preço confirmado | PENDÊNCIA DE INTEGRAÇÃO |
| Imagens | Referências capturadas até 20 no painel real; validação/download/upload/associação dedicados | Não no payload inicial; operações de mídia posteriores | PENDÊNCIA DE INTEGRAÇÃO; aceitação local de URL não garante aceitação remota |
| Meta Description | captureSeo diferencia ausente/null/vazio/texto; preparação e liberação específicas | Não no payload inicial; revisão/gravação de página SEO separada | PENDÊNCIA DE INTEGRAÇÃO; bloqueada por padrão |
| Título SEO / cBenef / localização livre | Não há mapeamento desses campos na allowlist inicial (titulo comercial é outro campo) | Não há entrega específica comprovada desses dados por criação | NÃO COMPROVADO; alinhar necessidade antes da implantação |

Evidências: E12–E20. Dados disponíveis no formulário não são automaticamente payload remoto. Campo opcional ausente é omitido onde há spread condicional; strings opcionais vazias como EAN não são fabricadas. Outros campos opcionais são validados na etapa própria: um dado que só gerou aviso local pode impedir sua gravação remota.

### 8.2 Segurança, duplicidade e cadeia automática

Criação exige host exato homologacaosilveiralab, sessão/autorização existentes, loja correspondente, IDs de canal/derivação configurados, códigos livres, journal e fingerprint. Não existe fallback para o tenant comercial de produção. Pai e Filho são criados inativos. Prévia real também faz leituras de catálogo/códigos; não é renderização inteiramente local. E12–E14.

Após verified, MagazordPrice monta e inicia processamento automaticamente; após preço confirmado, MagazordStock monta e inicia estoque automaticamente. Portanto, Confirmar criação real pode desencadear preço e estoque quando as guardas permitirem, sem novo clique independente para cada um. O roteiro deste passo não inclui essa ação. E16–E17.

Mídia e características possuem ações próprias e journal; SEO bloqueia escrita por padrão e exige liberação específica ligada à Preview/operação/página/fingerprint com validade curta. Não se verificaram flags, credenciais, migrações, permissões nem disponibilidade remotas. Estados *_started/incertos não devem ser reenviados; reconciliação é processo distinto. E14, E18–E20.

## 9. Bloqueadores comprovados e riscos delimitados

Não foi comprovado defeito que impossibilite cadastro/revisão de qualquer livro. A seguir estão limites e riscos verificáveis; não há autorização de correção.

| Item | Classificação | Evidência e efeito concreto | Consequência para decisão |
| --- | --- | --- | --- |
| Escrita em produção bloqueada | PENDÊNCIA DE INTEGRAÇÃO | Guardas de host de homologação recusam produção; Pai/Filho ficam inativos. E14, E16–E20 | Impede implantação real de escrita pelo mecanismo atual, intencionalmente. Não é bug a remover nesta auditoria; requer fase/autorização própria. |
| Sequencial interno automático | NÃO COMPROVADO | Campos/códigos manuais; nenhuma alocação sequencial no fluxo. E02, E04, E15 | Confirmar processo físico/controle da loja. Se geração automática for condição indispensável do cliente, torna-se requisito pendente, não implementação já entregue. |
| Dependência de categoria real | PENDÊNCIA DE INTEGRAÇÃO | Sem seleção real válida da loja, revisão/conclusão são bloqueadas, inclusive no simulador. E03, E08 | Conferir acesso/árvore na Preview antes de homologar conclusão. Não aceitar categoria artificial para contornar. |
| Rascunho em memória | HOMOLOGAÇÃO MANUAL NECESSÁRIA | Troca simples de aba preserva, reload/nova busca pode descartar; sem autosave geral. E01, E09, E24 | Orientar finalizar/revisar antes de nova pesquisa. Persistência geral é evolução salvo requisito contrário. |
| Validador local vs contrato real | HOMOLOGAÇÃO MANUAL NECESSÁRIA | Título >100/código >25 ou medidas <=0 podem chegar à revisão local; contrato remoto recusa. E02–E03, E13 | Mensagem específica deve orientar correção, sem envio parcial. Não confundir revisão local com aceitação remota. |
| Remoção isolada de adicional antes de galeria tardia | HOMOLOGAÇÃO MANUAL NECESSÁRIA | handleRemoveImage só seta imageSelectionManual ao remover principal; ramo adicional só remove da lista. appendCuritibaGalleryToDraft protege pelo flag e agrega galeria pendente. E09, E23 | Se flag ainda falso e galeria chegar depois com a mesma URL, adicional removida pode reaparecer. Condição demonstrável por inspeção, não reproduzida nesta atividade. Conferir após término de carregamento; não modificar bibliografia por isso. |
| Duplicidade do simulador não universal | IMPLEMENTADO (alcance limitado) | Guard manual-entry verifica código; createProduct tem upsert NOVO por chave e append USADO. Não equivale à exclusão remota global. E03, E15 | Validar colisões no roteiro; proteção comercial real é a do backend/journal, não o catálogo do navegador. |
| URL aceita localmente, recusada pela mídia remota | PENDÊNCIA DE INTEGRAÇÃO | Imagens do cadastro e transporte real têm contratos distintos, com hosts/bytes/tipo/limites. E09, E20 | Homologar formatos/origens em fase separada; não prometer qualquer URL/foto já publicada. |
| Dados faltantes ou metadado bibliográfico melhorável | EVOLUÇÃO FUTURA | Avisos/edição manual, prioridades já homologadas. E01–E02 | Não reabrir concatenação/normalização para bloquear entrega sem evidência indispensável. |

Nenhum item foi rotulado como BLOQUEADOR COMERCIAL por mera oportunidade de melhoria. A prontidão de implantação permanece condicionada às pendências acima, sobretudo ao ambiente permitido de escrita e aceite integrado. Não é declaração de ausência de qualquer defeito possível.

## 10. Pendências de homologação

1. Processo da loja para códigos Pai/Filho e controle sequencial do exemplar, inclusive sem ISBN.
2. Cadastro NOVO/USADO/manual com categoria real, marca distinta de editora e valores faltantes opcionais.
3. Máscara monetária em teclado/colagem/mobile, quantidade, medidas/unidades e mensagens de correção.
4. Conservação/modelos e negrito no review; HTML comercial final só pode ser confirmado remotamente em fase de escrita específica.
5. Escolha/remoção/substituição de imagens, fotos pendentes, respeito de seleção manual e carregamentos tardios.
6. Resumo comercial e Meta Description editados/apagados preservados; necessidade de título SEO dedicado ainda a alinhar.
7. Operação real completa, disponibilidade do journal/configuração, características, preço, estoque, mídia/capa/ordem e SEO: pendentes de autorização própria; não executar pelo roteiro sem escrita.
8. Preparação futura para produção da Livraria Sul, incluindo mapeamentos reais de categoria/marca/canal/derivação/depósito e liberação deliberada. Nenhuma configuração foi lida/alterada nesta auditoria.

## 11. Evoluções não essenciais nesta entrega

Autosave/recuperação geral de rascunhos; automação de sequencial caso aprovada; alinhamento antecipado das validações locais/remotas; melhoria de mensagens/estado de progresso entre subetapas; título SEO independente caso requerido; alternativas/proveniência e normalização bibliográfica avançadas já no backlog. Não são defeitos comerciais comprovados apenas por existirem como propostas. Não reabrir concatenação ou substituir mecanismo homologado.

## 12. Roteiro de homologação manual sem escrita Magazord

Roteiro para execução posterior pelo responsável na Preview homologada. Não foi executado nesta auditoria. Utilizar sessão/loja autorizadas e rascunhos sintéticos identificáveis. Categorias/modelos/imagens podem disparar leituras automáticas existentes; se não disponíveis, registrar teste inconclusivo, sem inventar catálogo ou alterar configuração. Preferir dados bibliográficos já carregados ou cadastro manual, sem exigir novas consultas às APIs para testar o formulário.

**Limite de ação:** não clicar Confirmar criação real, ações de envio de preço/estoque/mídia/características/SEO nem retomada de criação parcial. Consultar códigos e revisar payload real também acessa o backend e faz leituras Magazord: fica fora deste roteiro. Não confirmar upload de fotos (escrita em Storage) nem salvar modelos. A confirmação final no simulador pode gravar auditoria remota; este roteiro termina na revisão local e não exige esse clique. Nenhuma alteração de banco/tenant é necessária para os passos abaixo.

| Teste | Ação do operador | Resultado esperado | Critério de aprovação |
| --- | --- | --- | --- |
| T01 — NOVO com ISBN | Iniciar manual ou usar livro já carregado; NOVO, informar ISBN válido e conferir Pai/Filho | ISBN preservado; Filho sugerido enquanto não personalizado; Pai manual; preço vazio e quantidade inicial 1 | Identificador bibliográfico não usado como Pai; edições explícitas do Filho respeitadas |
| T02 — USADO | Alternar condição, preencher código da etiqueta/exemplar; voltar a NOVO e a USADO | ISBN mantido; EAN comercial vazio/desabilitado no USADO; códigos por condição e demais edições preservados | Não gerar/inventar sequencial; usar código manual definido pela loja |
| T03 — SEM ISBN | Manual, título e códigos internos; deixar ISBN/EAN vazios; completar campos obrigatórios e abrir revisão | Ausência de ISBN não impede revisão nem gera ISBN artificial | Códigos internos só nos campos Pai/Filho; revisão acessível com categoria real disponível |
| T04 — candidata sem ISBN | Se já houver candidata sem ISBN disponível por título, confirmar seleção | Dados disponíveis da candidata chegam ao cadastro, sem nova consulta ISBN | Título/referências pertinentes preservados; inexistência de ISBN não vira identificador inventado |
| T05 — bibliografia opcional | Apagar autor/editora/idioma/formato/sinopse e medidas; manter título e requisitos comerciais | Avisos em campos opcionais; revisão não bloqueada só por essas lacunas | Mensagens distinguem observação de erro obrigatório; não exigem informação inventada |
| T06 — ISBN inválido/conflitante | Alterar dígito ou informar par ISBN-10/13 de obras distintas e pedir revisão; depois corrigir | Erro no identificador e foco/orientação; revisão bloqueada até corrigir ou remover campo opcional | Não aceitar incoerência por ter algum outro campo ISBN válido |
| T07 — moeda e quantidade | Digitar 123456 na máscara, colar 1.234,56 e conferir; testar preço vazio/zero, quantidade 0/fracionária/vazia e corrigir para 1 | R$1.234,56 nos casos completos; erros para preço/quantidade inválidos | Mesmo valor no campo/revisão, sem interpretar parcialmente; quantidade inteira positiva |
| T08 — categoria/marca/loja | Selecionar categoria real pelo caminho; editar editora e label de marca/localização, abrir revisão | ID/caminho correto e vínculo à loja; editora não vira marca automaticamente | Não usar referência BrasilAPI/Amazon como ID de categoria. Sem catálogo real, marcar inconclusivo |
| T09 — conservação | USADO: escrever notas com acentos e quebras; selecionar modelo se disponível e ajustar texto | Modelo substitui notas quando explicitamente escolhido; revisão mostra conservação em negrito antes da sinopse | Sem duplicação involuntária de descrição; indisponibilidade do modelo não impede texto livre |
| T10 — medidas | Inserir valores conhecidos, conferir g/cm e precisão; testar zero/negativo apenas para observar aviso e depois limpar/corrigir | Avisos locais; não reordenar eixos ou acrescentar 1 cm | Valor editado persiste. Não confirmar remotamente dado que o backend recusaria |
| T11 — imagens | Com referências já disponíveis, escolher outra principal, remover adicional e observar após carregamento da galeria | Principal/adicionais coerentes, sem duplicatas; escolhas manuais conservadas | Se adicional removida reaparecer na condição descrita em seção 9, registrar ocorrência; não concluir preservação integral |
| T12 — foto pendente | Selecionar foto local permitida para prévia, tentar revisão; remover foto pendente sem confirmar upload | Fila identificada e revisão impedida enquanto pendente; após remover, liberar | Nenhum upload/Storage acionado; não perder as imagens já selecionadas |
| T13 — imagem ausente/inválida | Revisar sem fotos; em outro rascunho tentar URL insegura/sem formato aceito | Sem fotos permitido; referência inválida orienta remoção/substituição | Ausência não vira bloqueio; erro de referência não é ignorado |
| T14 — SEO/resumo | Editar e depois apagar Meta Description/resumo; mudar título/sinopse | Edições explícitas, inclusive apagar, são preservadas | Não regenerar silenciosamente; não incluir conservação no resumo/SEO |
| T15 — obrigatórios | Deixar Pai, Filho, título, categoria ou preço vazios, um por vez, e pedir revisão | Bloqueio com erro/foco e orientação de correção | Sem concluir operação nem exigir campos opcionais como correção |
| T16 — navegação | Editar campos e ir a Consultar/Histórico sem nova pesquisa; reabrir cadastro | Mesmo rascunho permanece na instância do App | Preço/texto/imagens/códigos editados mantidos; não confundir com garantia após reload |
| T17 — descarte controlado | Em rascunho sintético dispensável, iniciar novo cadastro manual ou nova consulta autorizada separadamente | Novo rascunho substitui anterior; não há autosave geral prometido | Operador compreende limite e não executa sobre trabalho real sem concluir/copiar dados |
| T18 — duplo clique/revisão | Clicar repetidamente em revisar, retornar à edição e revisar novamente | Uma revisão, sem criação de produto e sem submissão duplicada | Nenhuma ação real disparada; anti-duplicidade remota permanece pendência de fase própria |
| T19 — preparação real sem envio | Na revisão, conferir diferença entre painel real e botão do simulador, IDs de marca/canal solicitados e campos revisados | IDs não inferidos por label/localização; avisos claros sobre destino | Não clicar ações do painel real. Registrar limites 25/100 e lacunas opcionais conforme contrato estático |

Homologação de colisão de códigos no tenant, HTML no site comercial, preço/estoque publicados, mídias remotas, características e SEO exige roteiro posterior especificamente autorizado. Não usar produtos/operações parciais históricos como massa de teste, não resetar journals nem reenviar estados incertos.

## 13. Referências de código e documentação

Intervalos abaixo pertencem ao SHA b6fa2e9426fefdb1d62931d3beb888dd0be7a97d; não ao futuro commit documental. A numeração E identifica a evidência usada nas matrizes.

| ID | Arquivo | Função/componente e linhas |
| --- | --- | --- |
| E01 | src/App.tsx | completeTitleSelection 189–222; handleSearch 225–465; handleStartManualRegistration 483–501; handleConfirmTitleResult 503–513 |
| E02 | src/utils/draft.ts | registrationConditionUpdates/registrationIdentifierUpdates 22–47; normalizeWeightToGrams/createRegistrationDraft 53–160; parser/máscara de preço 163–222; validateRegistrationDraft 228–283; buildFinalDescription 294–328 |
| E03 | src/components/magazord/ProductRegistrationForm.tsx | validateDraft 75–82; requestReview/handleSubmit 126–190; revisão 298–319; seções 428–480 |
| E04 | src/components/magazord/ProductIdentitySection.tsx | ProductIdentitySection/handleConditionChange 25–46; campos Pai/Filho/EAN/ISBN e instruções 76–256 |
| E05 | src/components/magazord/CommercialSection.tsx | CommercialSection/updatePrice 16–27; campos preço/quantidade/localização 46–150 |
| E06 | src/components/magazord/SynopsisSection.tsx | SynopsisSection, handleSanitizeSynopsis/handleAppendChip/handleConditionNotesChange/handleSynopsisChange 27–81; conservação/modelo e preview 115–255 |
| E07 | src/components/magazord/UsedConditionTemplatePicker.tsx | UsedConditionTemplatePicker, seleção e indisponibilidade 4–29; não confundir com UsedBookConditionSection isolado |
| E08 | src/components/magazord/MagazordCategoryPicker.tsx; CategoryAndBrandSection.tsx; src/hooks/useMagazordCategories.ts | picker 7–46; CategoryAndBrandSection, categoria/marca/editora 21–120; hook load/useEffect 5–27 |
| E09 | src/components/magazord/ImagesSection.tsx; src/utils/imageUrls.ts | ImagesSection, contexto/cleanup 47–94; choosePhotos/confirmPhotos 102–142; handleSetMain/handleRemoveImage/selectGoogleCover/handleAddManualImage 161–221; prepareLocalBookImage/uploadLocalBookImage 92–131 |
| E10 | src/utils/metaDescription.ts; src/components/magazord/SeoSection.tsx | generateMetaDescription 82–112; generateShortDescription 115–125; updateDraftWithMetaDescription 128–137; SeoSection 8–31 |
| E11 | src/components/magazord/BibliographicSection.tsx; PhysicalAttributesSection.tsx | BibliographicSection, campos 1–270; PhysicalAttributesSection/handleDimensionChange e unidades 1–167 |
| E12 | src/components/magazord/MagazordRealRegistration.tsx | MagazordRealRegistration, snapshot/sessionStorage/act 18–69; painel e subetapas 70–101 |
| E13 | shared/magazordRegistration.ts | RegistrationInput/mensagens 6–39; registrationInput 41–54; registrationPayload 55–94 |
| E14 | server/magazordRegistration.ts; server/magazordRegistrationStore.ts | homologationChannel/homologationDerivation 21–43; createMagazordRegistrationFunction, autorização/payload 63–111; state/references/preview 153–186; reserve/advance/criação/reconciliação 187–241; createRegistrationStore/reserve/advance 13–52; supabase/setup/magazord_registration_journal.sql, tabelas/PK/trigger magazord_reserve_codes e guard de estágio 4–55 (aplicação remota não conferida) |
| E15 | src/services/magazordMockService.ts | createProduct 559–621, agrupamento/upsert NOVO e append USADO; não é integração remota |
| E16 | src/components/magazord/MagazordPrice.tsx; shared/magazordPrice.ts; server/magazordPriceOperation.ts | MagazordPrice/process/useEffect 7–80; priceCents 16–26; exercisePriceOperation/guard de ambiente e processamento 27–63 |
| E17 | src/components/magazord/MagazordStock.tsx; server/magazordStock.ts | MagazordStock/process/useEffect 5–41; backend create function/guard 74–85, journal e envio 97–147 |
| E18 | shared/magazordBibliographicFields.ts; src/components/magazord/MagazordAuthor.tsx | assertBibliographicValues/bibliographicPayload/captureBibliographicDraft 5–47; MagazordAuthor e ações de revisão bibliográfica 1–107 |
| E19 | src/components/magazord/MagazordSeo.tsx; shared/magazordSeo.ts; server/magazordSeoAuthorization.ts | MagazordSeo/act/ações 17–62; captureSeo/seoText 6–17; seoReleaseAllowed/assertSeoRelease 9–37 |
| E20 | src/components/magazord/MagazordRealRegistration.tsx; server/magazordMedia.ts; docs/MAGAZORD_IMAGENS_ETAPA6.md | referências capturadas 47–57 e painel 84–90; backend guard 134, preparo/reserva/upload/associação 174–280; histórico documental e pendências de ordem/capa |
| E21 | docs/MAGAZORD_CATEGORIAS_FASE_2.md; MAGAZORD_PRODUTOS_FASE_3.md; MAGAZORD_IMAGENS_ETAPA6.md; RELATORIO_CODEX.md | Documentação histórica, inclusive estágios posteriores que substituem premissas de planejamento; seções/linhas do relatório citadas na seção 7 |
| E22 | tests/manualRegistration.test.mjs; tests/magazordRegistrationValidation.test.mjs; tests/conditionTemplates.test.mjs | Cenários de composição HTML 102–119; manual/NOVO/USADO/sem ISBN/navegação/duplicidade 171–259; contrato real/mensagens/EAN 17–98; modelos 97–179. Apenas lidos, não executados |
| E23 | src/services/curitibaGallery.ts; src/App.tsx | appendCuritibaGalleryToDraft 36–41; callback assíncrono e proteção contexto/revisão/upload 337–351 |
| E24 | src/App.tsx; src/components/magazord/ImagesSection.tsx | estado de draft 124–126; updates/onBackToSearch 1011–1034; handleProcessNextBook 702–722; handleSearch limpa draft 262–270; beforeunload das imagens 83–94 |

## 14. Limitações da auditoria e conclusão

Inspeção estática proporcional ao cadastro: não houve navegação na Preview, nova investigação da API Magazord, leitura de dados remotos, consulta bibliográfica real, execução de testes/TypeScript/build ou conferência de configuração/credenciais. Não se atestam banco/journal/migrações ativos, IDs comerciais corretos, disponibilidade de categorias/modelos, licença de imagens ou renderização no site final. A skill supabase:supabase foi consultada apenas para orientar leitura dos controles locais; nenhuma chamada ao serviço foi feita.

Nenhum BLOQUEADOR COMERCIAL por defeito funcional geral foi comprovado nesta leitura. Há impedimento intencional para escrita em produção e pendências de integração, que tornam inadequada uma declaração de implantação comercial pronta. O módulo está preparado para a homologação manual de formulário/revisão descrita, com registro dos riscos e posterior aceite do responsável. Implementação de qualquer ajuste, testes externos ou habilitação de produção exigem avaliação/autorização próprias. Não foi iniciada nova funcionalidade nem reaberta a consolidação bibliográfica.
