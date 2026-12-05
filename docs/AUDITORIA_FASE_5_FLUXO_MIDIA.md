# Fase 5.1 — auditoria do ciclo de vida das imagens

## 1. Resumo executivo

**Constatação:** o envio de referências externas à Magazord já pode ocorrer com download/processamento temporário no backend, sem cópia dos binários no Supabase Storage. Fotografias locais confirmadas pelo operador são gravadas no bucket privado isbn-registration-images e continuam referenciadas pelo cadastro, prévias e eventualmente histórico/auditoria. Não foi encontrado um ciclo de limpeza de objetos desse bucket no código inspecionado.

**Recomendação futura:** caminho híbrido, preservando o mecanismo único de preparação/upload/associação Magazord. Reutilizar URLs externas aceitas e memória; manter Storage temporário quando necessário para fotos locais e recuperação, com inventário de ativos/vínculos, retenção definida e limpeza controlada. Antes de apagar, remover a dependência funcional do original nas telas históricas e proteger operações ativas, compartilhadas ou incertas.

**Não basta apagar após uploaded ou mesmo após linked:** o protocolo de associação usa media_id e dispensa novo download dos bytes, mas o cadastro/histórico pode continuar dependente da URL privada para exibir a foto. A mídia precisa estar confirmada, seu destino permanente identificado e os consumidores resolvidos, ou a indisponibilidade histórica deve ser explicitamente aceita pelo responsável. Não existe contrato atual de URL pública final da Magazord retornada pelo upload.

Não se implementou nada, não se consultou Storage ou Magazord, não se apagaram arquivos nem se alteraram políticas. Resultados abaixo distinguem comportamento existente, limite comprovado, risco condicionado e proposta futura.

## 2. Ambiente e método

Worktree C:\Desenvolv\isbn-magazord-investigacao; branch feature/magazord-homologacao-etapa3; HEAD b6fa2e9426fefdb1d62931d3beb888dd0be7a97d, igual à referência funcional homologada. Estado inicial: RELATORIO_CODEX.md modificado e quatro documentos novos não rastreados: ARQUITETURA_BIBLIOGRAFICA.md, HOMOLOGACAO_ETAPA_2.md, BACKLOG_ETAPA_3.md e AUDITORIA_PASSO_4_CADASTRO.md. Índice vazio. Todos preservados.

Inspeção estática do frontend, backend de mídia, helpers, SQL local e documentação histórica. A skill supabase:supabase já consultada nesta conversa orienta a leitura dos controles locais, sem qualquer chamada ao serviço. Não se executaram testes, builds ou consultas de configuração. Os códigos M01–M19 na seção 17 indicam arquivo, função e linhas do SHA inspecionado, não do futuro commit documental.

## 3. Arquitetura atual

```mermaid
flowchart TD
  F[Fontes bibliográficas e URLs manuais] --> U[URLs e metadados no BookInfo e rascunho]
  P[Foto local] --> V[Validar File e hash; prévia Blob em memória]
  V -->|Confirmação do operador| S[Storage privado: loja / usuário / hash]
  S --> R[Referência authenticated no rascunho]
  U --> SEL[Escolha de capa e adicionais]
  R --> SEL
  SEL --> SNAP[Referências em snapshots e sessão]
  SNAP --> MM[Preparar mídia de cadastro verified]
  MM --> DL[Download externo ou Storage autenticado]
  DL --> VAL[Validar bytes e gerar Base64 em memória]
  VAL --> J[Journal: upload_started]
  J --> UP[Banco de Mídias Magazord: media_id]
  UP --> LJ[Journal: uploaded e depois link_started]
  LJ --> LINK[Associar ao Filho por POST]
  LINK --> DONE[Journal: linked]
  S --> HIST[Prévia e auditoria ainda leem original]
  DONE --> KEEP[Não há limpeza automática do objeto Storage]
```

URLs/metadados não são os arquivos. Prévia de origem externa usa o navegador para carregar bytes da URL, podendo haver cache HTTP normal, sem persistência do binário pela aplicação. Fotos locais começam como File/Blob em memória; só a confirmação grava objeto persistente no Storage. No envio Magazord, o backend faz outro download, valida, monta Base64 e envia bytes; não fornece apenas uma URL para a Magazord buscar.

Não foi encontrado redimensionamento ou transcodificação no caminho inspecionado. createImageBitmap/Image.decode validam abertura no browser; validateMediaImage valida estrutura e dimensões; Base64 é codificação de transporte, não conversão do formato da imagem. CSS object-contain e escolha de uma variante de capa não alteram o binário original. M01–M07.

## 4. Inventário e fluxo por origem

| Origem | Obtenção e download | Conversão/redimensionamento | Permanência durante cadastro / Storage | Referência enviada e dependência posterior | Evidência |
| --- | --- | --- | --- | --- | --- |
| Amazon SP-API | Catálogo retorna links de imagens; catalogImages escolhe MAIN e adicionais. Complemento existente também pode obter referências pelo extrator. Browser carrega prévia; backend baixa no upload Magazord | Seleciona variante; sem transcodificação/redimensionamento nesse caminho | URLs em BookInfo/draft/snapshots; sem upload automático ao Storage | URL HTTPS admitida; link/status passam a usar journal/media_id, embora URL permaneça no fingerprint/request e UI | M01, M06–M08 |
| Google Books | mapVolumeFacts conserva capa em googleBooksReference; operador seleciona como principal/adicional. Browser carrega referência; backend pode baixar ao enviar | Normalização de URL/parâmetros, deduplicação; upgrade HTTP→HTTPS apenas para books.google.com no painel de mídia | URL/referência, sem Storage automático | URL Google validada; disponibilidade/licença continuam dependentes da origem até copiar à Magazord. Não prometer download de qualquer URL Google | M02, M06, M08 |
| Curitiba | Ficha traz capa/fotos; galeria lê índice público e devolve lista de URLs. Leitura do índice não é download de todas as fotos; prévia e backend mídia baixam quando usados | Normalização e seleção de URLs, sem processamento de pixels | URLs no draft; sem Storage automático | Host conteudo.livrariascuritiba.com.br e caminho estático de imagem restrito são aceitos pelo backend | M03, M06 |
| BrasilAPI | cover_url mapeado para coverUrl/thumbnailUrl; browser carrega se disponível | Nenhuma conversão local comprovada | URL, sem Storage automático | Só pode seguir direto se URL efetiva atender allowlist do backend mídia; nome da fonte não habilita domínio arbitrário | M04, M06 |
| URL manual | Operador insere URL no formulário ou painel de retomada; validação de referência e carregamento no browser | Sem conversão; validação local é mais ampla que transporte remoto | String no rascunho/lista/sessão; sem upload automático ao Storage | Backend aceita apenas origens/caminhos previstos. URL aceita localmente pode ser recusada no envio. Conversão para foto local é ação explícita, não fallback automático | M05–M06, M11 |
| Foto local no cadastro | Selecionar prepara File/hash e Blob; confirmar fotos chama uploadLocalBookImage. Upload repetido verifica objeto/hash se houver conflito | JPEG/PNG/WebP válidos <=5 MiB; não reduz tamanho nem remove metadados do arquivo | File/Blob antes da confirmação; objeto privado após confirmação; referência authenticated no draft | Backend baixa objeto da mesma loja e mesmo ator. Prévia posterior precisa do objeto; sem descarte automático | M05–M06, M10 |
| Foto local em retomada | MagazordExistingMedia escolhe JPEG, valida e confirma pelo mesmo uploadLocalBookImage | Restrição JPEG nessa UI de teste; sem conversão para JPEG | Seleção temporária e depois mesmo bucket privado | URL autenticada agregada à lista; não é upload Magazord até ação separada | M11 |
| Cadastro anterior / histórico | Retomada localiza registro verified no journal ISBN; não baixa catálogo de mídias do produto Magazord. Lista vem do draft, sessão ou nova seleção. Auditoria usa snapshots de referências | Sem conversão | Strings em sessionStorage, histórico local e metadata de operação; binários permanecem na origem | Lookup devolve registrationId/Pai/Filho, não lista de URLs nem binários antigos. Exibição de referência Storage antiga exige objeto original e acesso | M09, M11–M13 |

Após seleção por título com ISBN coerente, recuperação usa o mesmo fluxo bibliográfico homologado. Nenhuma proposta altera concatenação, prioridades ou escolha de edição. As origens acima descrevem imagens, não reabrem qualidade bibliográfica.

## 5. Utilização efetiva do Supabase Storage

### 5.1 Bucket, upload, nomes e deduplicação

No código e SQL locais de imagens, foi identificado isbn-registration-images como bucket utilizado. Não foi encontrado outro bucket de imagens nesses caminhos. Isso não é inventário do projeto remoto: buckets/policies de produção podem existir fora do repositório e não foram consultados.

uploadLocalBookImage verifica usuário ativo, UUIDs loja/usuário, sessão e origem fixa do projeto; envia File com upsert:false, MIME e cacheControl:3600. Caminho: `{storeId}/{userId}/{sha256-dos-bytes}.{jpg|png|webp}`. Não contém registrationId, ISBN, operação, cancelamento ou vencimento. O mesmo conteúdo do mesmo usuário/loja reutiliza objeto; conflitos 409 ou already exists só são aceitos após download e comparação do hash. Outro usuário/loja tem outro caminho.

O objeto pode anteceder qualquer criação comercial ou journal de mídia. Não existe cadastro de ciclo de vida/vínculo criado junto com o upload local. O hash deduplica conteúdo em um escopo, mas não informa que o arquivo ficou sem consumidores. M05, M10.

### 5.2 Acesso e referências

SQL local registration_images.sql define bucket privado, limite 5 MiB, MIME JPEG/PNG/WebP, leitura para membro ativo da loja e inserção no próprio usuário/pasta, com perfil/vínculo ativos. Não cria permissão UPDATE/DELETE para clientes. Predicados de revisão MFA acrescentam aal2 às políticas existentes; são artefatos locais, não prova do estado aplicado hoje. Não houve inspeção remota de RLS/grants.

A aplicação devolve referência `/storage/v1/object/authenticated/isbn-registration-images/...`, não URL pública nem URL assinada. openStoredBookImage baixa autenticado pelo SDK e cria Blob URL revogável para renderização. Backend mídia lê com credencial de servidor somente após autorização, exigindo pasta da loja e ator da operação. Acesso de leitura no browser por membro da loja não implica permissão de enviar foto privada de outro ator pelo backend. Não se propõe relaxar isolamento ou MFA. M05–M06, M10, M12.

### 5.3 Binários versus metadados persistidos

| Local | O que existe no código | Dependência |
| --- | --- | --- |
| Storage | Arquivo binário da foto local confirmada | Download para prévia, exibição e eventual upload Magazord |
| React/File/Blob | Arquivo ainda não enviado, URL de prévia e downloads privados temporários | Dura enquanto componente/memória, sem recuperação durável do File |
| Draft/sessionStorage | URLs e ordem; operação comercial congelada e lista de mídia congelada | Não armazena bytes; perder origem não é resolvido só com a URL |
| Histórico local | thumbnailUrl pode apontar para foto escolhida no cadastro simulado | Referência não contém cópia de imagem nem destino Magazord |
| operations.metadata.registrationSnapshot | URLs de principal/adicionais e campos do cadastro simulado, via createRegistrationSnapshot/recordOperation | RegistrationLookup/RegistrationImage ainda podem abrir Storage original |
| magazord_media_jobs | image_reference, ator, loja, registrationId, posição, fingerprint, stage, media_id e timestamps | Guarda metadados/resultado do envio, não os bytes nem URL permanente Magazord |

O snapshot de operação aqui comprovado é do caminho simulado do App; não presumir que toda criação real gere o mesmo snapshot. `recordOperation` grava metadata; não faz cópia do binário. Imutabilidade do evento histórico deve ser preservada em uma evolução de resolução de imagens. M07–M09, M12–M13.

## 6. Dependências e ponto de descarte

| Estado | Original necessário ao protocolo atual? | Dependências adicionais / descarte |
| --- | --- | --- |
| File pendente, sem upload Storage | Sim, para confirmar a foto; só existe localmente | Cancelar remove fila/prévia; não há objeto remoto a limpar |
| Foto no Storage, sem mídia iniciada | Sim para enviar à Magazord, além de prévia/histórico possíveis | Não apagar só porque não há journal: pode haver draft ativo ainda não registrado |
| prepared | Sim: upload buscará bytes antes de reservar envio | Repetição de preparação/falha anterior ao POST pode ser segura, mas depende da origem ainda existir |
| upload_started | Resultado incerto, sem ID confirmado persistido | Não reenviar, não limpar por prazo cego; original/metadados podem ser necessários à reconciliação manual |
| uploaded | Associação posterior não baixa original; usa media_id persistido | Isso não encerra relação, nem resolve prévias/snapshots. Não adotar uploaded como gatilho global de exclusão |
| link_started | Protocolo não usa bytes, mas associação é incerta | Manter bloqueio/hold até resolução. Não tratar como linked |
| linked | Backend não baixa novamente original ao retornar estado confirmado | Só considerar descarte se todos consumidores/vínculos resolvidos, destino permanente utilizável e retenção aprovada |

Distinção central: bytes deixam de ser necessários ao POST de associação quando media_id está persistido, mas isso não prova ausência de dependência no produto, UI ou histórico. O contrato do upload devolve ID validado; não há URL final da mídia para substituir automaticamente o original. Exibição permanente exige resolver esse contrato em autorização futura ou aceitar indicação de arquivo temporário descartado, sem inventar URL Magazord. M06–M09, M12–M13.

## 7. Integração implementada com Banco de Mídias Magazord

1. MagazordRealRegistration captura URLs/ordem, até 20, e preserva operação em sessionStorage antes de criar produto. Mídias só aparecem na cadeia com cadastro verified. MagazordExistingMedia retoma pelo journal do usuário/loja, sem novo GET de existência Pai/Filho na Magazord. M08, M11.
2. MagazordMedia congela lista/ordem em sessionStorage na primeira ação prepare. Cada posição usa UUID determinístico por registrationId/posição; servidor valida referência, fingerprint, ator/loja, vínculo verified e posição 0–19. O prepare consulta estado e devolve ID/stage, mas por si só não insere journal de mídia; a linha prepared surge no início de upload. M06, M08.
3. Para fonte externa, allowlist HTTPS/caminho/parâmetros e redirect:error; para Storage, objeto do projeto, loja e ator exatos. MIME/signature, bytes, estrutura de PNG/JPEG/WebP e máximo de pixels são verificados. Dados remotos arbitrários não viram URLs aceitas. M05–M07.
4. Download e montagem do JSON ocorrem antes de CAS prepared→upload_started. Falha na origem ou preparação antes dessa reserva não consome tentativa remota; pode ser tentada depois com a mesma referência se disponível. Limite 5 MiB, deadline coordenado de 28s, orçamento para resposta/persistência e payload Base64 limitado. Processamento mantém buffers/string em memória, sem arquivo temporário persistente criado pelo backend. M06–M07, M14.
5. POST ao Banco de Mídias usa tipo=6, plataforma=1, tipoMidia=1, midiaFile Base64 e nomeArquivo baseado em hash. Exige HTTP 201, envelope success e ID positivo válido; persiste media_id e uploaded por CAS. Só então upload é confirmado ao cliente. Resposta perdida/ilegível ou persistência incerta não autoriza novo POST. M06–M07.
6. Associação é POST ao caminho Pai/Filho com midiaId:[id]; não é PUT destrutivo. CAS uploaded→link_started antecede o POST, que exige 201 + success; linked só após persistência positiva. Não faz GET independente para validar visualmente associação, capa ou ordenação no painel. M06–M07.
7. Posição seguinte só inicia quando todas anteriores estiverem linked. A primeira imagem é tratada pela UI como capa na ordem escolhida; não existe campo explícito de capa/posição no payload de associação inspecionado. Ordem de chamada e texto da UI não comprovam a semântica final do painel Magazord. Homologação visual continua necessária, conforme documentação histórica. M06, M08, M15.
8. status lê journal, sem reenvio. upload_started/link_started permanecem bloqueados para revisão manual; não há ação de reconciliação automática que consulte Banco de Mídias e resolva um ID perdido. Retomar com outra URL na mesma posição já reservada falha por fingerprint, não cria nova tentativa para contornar incerteza. M06, M08.

SQL local do journal define unicidade por cadastro/posição e cadastro/fingerprint; vínculo ao cadastro verified e guardas de transição, sem permitir trocar metadados históricos. Essas garantias dependem do SQL aplicado no ambiente real; aplicação atual não foi consultada. Há proteção contra reenvio na mesma operação, não deduplicação global do mesmo arquivo em todos os produtos/posições. O fingerprint identifica contexto e URL, não hash dos bytes externos; a URL pode mudar conteúdo sem mudar a referência. Nome do upload usa hash dos bytes obtidos naquele momento. M06–M07, M09.

## 8. Limpeza existente e lacunas comprovadas

| Mecanismo | Existe? | Alcance real |
| --- | --- | --- |
| Revogar Blob URLs/fechar ImageBitmap/abortar downloads | Sim | Libera recursos locais de prévia em desmontagem, troca de acesso, remoção da fila ou seleção; não apaga objeto Storage |
| Remover imagem do rascunho/lista | Sim | Retira URL, muda principal/adicionais; não chama Storage.remove |
| Deduplicar por hash ao enviar foto local | Sim | Evita sobrescrita/cópia idêntica no mesmo escopo usuário/loja; não é retenção/limpeza |
| Expiração de URL assinada | Não usada nesses caminhos | Referência authenticated não expira como assinatura; isso não elimina objeto |
| TTL/retention de objetos e exclusão após linked | Não encontrado | Não há implementação demonstrada de limpeza do bucket |
| Exclusão em cancelar/abandonar/próximo livro | Não encontrada | Desmonta/limpa estado e prévias; arquivo confirmado continua remoto |
| Coleta de órfãos/worker/cron de fotos | Não encontrado no escopo | Nenhum processo de descarte de fotos identificado no código/SQL auditados |
| retention_days da infraestrutura | Existe como configuração de outro módulo | Não há vínculo encontrado com exclusão do bucket; não interpretar como política implementada de fotos |

Evidências: M05, M10–M14, M16–M19. Pesquisa estática não prova inexistência de tarefa administrativa fora do repositório; não foi consultada infraestrutura remota. SQL inicial de Storage não concede DELETE ao cliente. Ampliar políticas para permitir exclusão irrestrita pelo navegador não é recomendação desta auditoria.

## 9. Ciclo atual nos cenários A–L

| Cenário | Criação/uso/manutenção/descarte atuais | Risco / situação |
| --- | --- | --- |
| A — Pesquisa com imagem externa | Mantém URL; browser baixa para exibir; só upload mídia baixa binário no backend; sem cópia Storage | Dependência da disponibilidade externa até envio; nenhuma garantia de arquivamento do binário |
| B — Troca da capa | Reordena referências e marca seleção manual; não apaga fontes ou Storage | Antiga capa pode continuar adicional; descarte não pode ser inferido só da troca |
| C — Adicionais | URLs são agregadas/deduplicadas; fontes podem chegar por callbacks; mídia limita 20 | Objeto privado reutilizado pode ter vários consumidores; contagem local não basta para limpeza |
| D — Foto local | File/Blob em memória; confirmar gera/reutiliza objeto; referência entra no draft | Há janela entre upload Storage e vínculo comercial/journal. Sucesso remoto seguido de falha local pode deixar objeto sem vínculo |
| E — Remoção antes de concluir | File pendente: revoga Blob e retira fila. Foto já armazenada: remove URL do draft, mantém objeto | Não existe exclusão do Storage; não confundir remoção visual com destruição de arquivo |
| F — Cancelar/abandonar | Voltar de aba pode preservar draft; desmontar libera memória. Nova busca/reload/fechar pode perder seleção local | Objeto confirmado persiste. Mesmo sem journal pode existir trabalho ativo ou imagem em snapshot |
| G — Cadastro concluído | Produto verified não implica mídia enviada; imagem precisa upload + link próprios; linked não dispara limpeza | Sucesso do cadastro não é sucesso de todas as mídias nem remoção de dependência histórica |
| H — Falha no upload | Falha de origem/preparo mantém prepared. Após upload_started, resultado incerto bloqueia reenvio. Erro do upload Storage pode ocorrer com resultado remoto desconhecido | Reter e reconciliar; timeout de Promise.race local não comprova cancelamento/ausência do objeto |
| I — Uploaded sem associação | media_id armazenado permite link sem baixar original de novo; objeto continua no Storage | Não é conclusão; não disparar exclusão geral; outro consumidor pode necessitar foto |
| J — Incerto/reconciliação | upload_started/link_started preservados; UI orienta não reenviar e consultar responsável | Idade do arquivo não autoriza remover prova/fonte de operação incerta; não há reconciliador automático completo |
| K — Retomada | Mesma sessão/origem pode restaurar lista congelada; lookup por códigos recupera cadastro, não lista completa de imagens | Nova Preview/origem/aba pode exigir referências originais novamente; journal exige a mesma referência/fingerprint |
| L — Próximo livro | handleProcessNextBook limpa livro/draft, aborta callbacks, desmonta componentes; sessões/journals anteriores não são varridos | Objetos e metadados antigos continuam, sem GC; não usar mudança de tela como gatilho de apagar |

M05–M13, M16–M17. A dependência de referências congeladas e a ausência de vínculo antes de upload da mídia explicam por que idade ou ausência de journal sozinhas não identificam órfãos com segurança.

## 10. Riscos de acúmulo e exclusão prematura

**Comprovado no código:** fotos podem ser gravadas antes da operação comercial; caminho não inclui operação/retensão; não existe remoção remota nos eventos de UI; snapshots e journal guardam referências; nenhuma resolução para destino Magazord substitui a URL Storage. Isso permite acúmulo após abandono, exclusão visual, envio parcial e sucesso.

**Não quantificado:** número/tamanho de objetos atuais, custos, banda efetiva, órfãos existentes, aplicação das policies e limites efetivos da plataforma. Não consultar bucket impede estimativa real. Não afirmar que todo objeto atual seja órfão.

**Riscos condicionados de apagar:** destruir arquivo com draft ainda ativo; apagar imagem deduplicada usada em outra operação; perder fonte/prova de estado incerto; quebrar auditoria histórica; excluir foto de outro ator/loja; corrida entre seleção/envio e limpeza; marcar descarte concluído sem confirmação do Storage. Também não é seguro deletar apenas pelo nome hash, prefixo ou data.

**Limitação de origem externa:** URL não arquiva binário nem garante conteúdo imutável; indisponibilidade/expiração pode impedir primeiro envio. A alternativa sem Storage reduz custo intermediário, não elimina necessidade de URL estável, validação e tratamento de falhas.

## 11. Alternativas A, B e C

| Critério | A — memória/referência, sem armazenamento intermediário permanente | B — Storage temporário controlado | C — híbrido por origem |
| --- | --- | --- | --- |
| Reaproveitamento | Alto para externas: já existe | Alto para fotos locais: upload já existe; falta ciclo de vida | Mais alto: mantém caminhos atuais e mesmo backend de upload/link |
| Complexidade | Baixa para externas; para File local exige novo transporte autorizado de bytes e recuperação própria | Inventário/vínculos, retenção, coleta e tratamento de consumidores; não é só hook de delete | Mudanças focadas no ciclo de vida local e resolução histórica, com política comum |
| Armazenamento | Sem cópia intermediária persistente; Magazord destino | Ocupação proporcional a uploads e retenção; não custo zero | Só fotos/fontes que precisem staging ocupam Storage |
| Banda | Origem→backend→Magazord, além de prévias; Base64 no POST | Browser→Storage, leituras de prévia, Storage→backend→Magazord | Evita copiar todas as fontes; fotos mantêm custo de staging temporário |
| Memória/execução | Backend limitado a 5 MiB/arquivo, 16 milhões pixels e orçamento coordenado; múltiplos buffers/Base64 expandem pico | Não elimina download/Base64/validação no backend, mas conserva fonte entre tentativas seguras | Mesmos limites atuais, sem propor envio em lote de todos os arquivos |
| Segurança | Preservar allowlist, redirects bloqueados, autenticação/MFA e validação binária; File direto exigiria transporte equivalente | Privado, escopo por ator/loja, sem DELETE genérico pelo cliente; limpeza autorizada no servidor | Preserva guardas existentes, separa direito de remover temporário de usar journal |
| Falhas/recuperação | Externa depende de ainda estar disponível; File só em memória perde-se após reload | Fonte recuperável durante janela; não apagar pendentes/incertos | Recuperação local mantida sem armazenar permanentemente toda imagem externa |
| Experiência | Menos passos para externas; possível reseleção/reenvio de File se usado direto | Pode manter escolha após interrupção, se vínculo/lista forem duráveis | Mantém fotografias/galerias e seleção manual, com estado de retenção claro |
| Banco/infraestrutura | Externas dispensam alteração para o transporte atual; File direto exigiria contrato novo | Metadados de ciclo de vida e vínculos não existem e provavelmente exigem esquema aditivo; executor de limpeza a definir | Mesmo trabalho mínimo de lifecycle de B, sem novo motor de mídia/fonte |

Nenhuma alternativa exige voltar a uma política bibliográfica exclusiva de título. A não resolve sozinha a recuperação de fotos locais. B não deve impor cópia Storage a todas as fontes. C é recomendada por já corresponder ao transporte predominante implementado; a lacuna é governar temporários e consumidores, não substituir toda a arquitetura.

## 12. Proposta mínima sustentável e critérios de limpeza

```mermaid
flowchart TD
  E[URL externa admitida] --> T[Validação e envio temporário em memória existentes]
  L[Foto local] --> V[Validar File e hash existentes]
  V --> S[Staging privado com inventário, vínculos e retenção]
  S --> T
  T --> J[Journal upload e link existentes]
  J --> D{Todas as dependências resolvidas?}
  D -->|Pendente ou incerta| H[Hold com responsável e revisão]
  D -->|Confirmada e sem consumidor do original| R[Resolver histórico para destino permanente ou estado de descarte aceito]
  R --> Q[Elegibilidade de limpeza com revalidação atômica e carência]
  Q --> C[Exclusão autorizada do objeto temporário]
  C --> A[Confirmar descarte e manter metadados mínimos]
  H --> J
  X[Abandono ou remoção] --> Q
  Q -->|Vínculo ativo detectado| H
```

Diagrama proposto, não implementado. Para abandono/remoção, Q só permite apagar quando não há vínculo ativo/pendente/incerto e a retenção/carência autorizada venceu. O estado do journal e os eventos históricos não são reescritos para simular sucesso.

### Critérios futuros propostos

- **Conclusão:** todas as associações pertinentes linked, identificação permanente da mídia e consumidores que não dependam mais do objeto. Upload isolado não basta; sucesso de produto não basta.
- **Removida/cancelada:** registrar desligamento do vínculo, não apagar no onClick. Revalidar outros usos/drafts, operações e histórico antes da exclusão.
- **Abandono:** política de retenção configurada com responsável e prazo explícito; idade sem inventário não basta. Renovação/lease de trabalho ativo precisa impedir corrida com GC.
- **Pendente ou incerta:** hold impeditivo, reconciliação por processo autorizado, sem novo POST. Exceções precisam prazo de revisão e responsável para não se tornarem armazenamento indefinido disfarçado; expiração não deve destruir automaticamente evidência necessária.
- **Compartilhada:** objeto deduplicado só elegível após desligamento de todos vínculos relevantes, inclusive outra operação do mesmo ator/loja.
- **Descarte confirmado:** registrar intenção/reserva de limpeza, executar uma exclusão específica e confirmar estado; falha mantém item pendente, sem afirmar liberação de espaço. Reexecução segura/idempotente sem tocar mídias Magazord.
- **Histórico:** escolher contrato de resolução durável por ativo/legado, mantendo IDs/estado/hash quando adequado. Se a Magazord fornecer referência final comprovada, usar apenas a autorizada; caso contrário, apresentar metadados/indisponibilidade intencional aprovada. Não inventar URL final nem alterar snapshots imutáveis silenciosamente.

Há duas reservas distintas: journal impede reenvio remoto incerto; futura reserva de limpeza impede apagar enquanto o ativo volta a ser usado. Uma não substitui a outra. O fluxo mínimo deve controlar metadados de upload local desde antes/ao redor da gravação para lidar com sucesso Storage e falha de confirmação local. Para objetos legados sem inventário, propor apenas levantamento/dry-run posterior autorizado e quarentena de candidatos; não limpeza retroativa por heurística.

Nenhum prazo de retenção, schema definitivo, bucket novo, cron ou política DELETE foi definido/aplicado por esta auditoria. Não existe garantia de exibição histórica sem arquivo até o responsável aprovar a estratégia de resolução. Esse aceite é dependência real da implantação do descarte.

## 13. Arquivos possivelmente afetados em implementação futura

Lista de pontos de integração, não autorização nem promessa de que todos precisam mudar:

| Área | Arquivos/pontos existentes | Alteração mínima a avaliar |
| --- | --- | --- |
| Upload e referências privadas | src/utils/imageUrls.ts; ImagesSection.tsx; MagazordExistingMedia.tsx | Registrar ativo e vínculo/lease; confirmar upload, retirada/cancelamento sem exclusão imediata; conservar hash/escopo/formatos |
| Orquestração/captura | App.tsx; MagazordRealRegistration.tsx; MagazordMedia.tsx; src/services/magazordMedia.ts | Relacionar ativo a draft/operação/posição; resolução durável da lista para retomada; não alterar escolha/ordem ou reenvio incerto |
| Conclusão da mídia | server/magazordMedia.ts; shared/magazordMedia.ts | Vincular resultado ao ativo e registrar media_id já confirmado no lifecycle; eventualmente expor metadados mínimos autorizados. Não ampliar origem/ator nem transformar status em nova escrita |
| Exibição histórica | registrationSnapshot.ts; RegistrationLookup.tsx; RegistrationImage.tsx; SearchHistoryGroup.tsx | Resolver referência legada por registro durável de ativo/destino ou estado de descarte aprovado; manter evento histórico imutável |
| Inventário e exclusão | Novo módulo/contrato local de ativos temporários a definir; esquema aditivo e serviço de limpeza futuros, se aprovados | Objeto/hash/loja/ator, referências e leases, estados, retenção/holds, reserva de descarte e confirmação. Não editar migrations históricas para simular aplicação |
| Segurança/infraestrutura | Policies e backend de autorização existentes | Preservar privado/MFA/loja; definir executor restrito de limpeza. Não conceder DELETE amplo a authenticated ou expor chave administrativa ao cliente |
| Documentação/testes | Auditoria atual e testes específicos de imagens/mídia | Atualizar contrato e cobrir ciclo de vida/concorrência/regressão com mocks |

O transporte de upload/associação e suas guardas podem ser reutilizados. Não é necessário um motor paralelo de mídia, copiar toda imagem externa ao Storage, mudar consolidação, trocar autenticação/2FA ou remover o journal. A necessidade de banco novo é limitada aos metadados de lifecycle ausentes; nenhum DDL foi criado nesta atividade.

## 14. Implementação incremental proposta

1. **Aceite do contrato de retenção e histórico:** decidir prazo de temporários, tratamento de operações incertas, exibição após descarte e evidência mínima de destino permanente. Sem essa decisão, não ativar exclusão.
2. **Inventário/vínculos e retomada, sem apagar:** acompanhar novos uploads locais, deduplicação e operações/drafts; impedir que falha entre upload e confirmação deixe invisível o objeto. Resolver retomada sem depender somente do sessionStorage. Preparar esquema aditivo e revisão de autorização em etapa própria.
3. **Conclusão e resolução de consumidores:** aproveitar media_id/linked confirmados; resolver referências de auditoria/histórico sem reescrever eventos. Se URL final Magazord não estiver comprovada, manter metadados/indicação de descarte aprovada; não inventar rota pública.
4. **Elegibilidade em dry-run:** listar candidatos somente após inventário confiável, com motivos de retenção e holds; sem excluir. Verificar concorrência, uso compartilhado e legados separadamente. Um arquivo sem journal não deve ser automaticamente classificado órfão.
5. **Limpeza restrita de novos ativos:** após autorização, reserva e revalidação por objeto, retenção vencida, vínculos resolvidos e confirmação de exclusão. Falhas entram em fila segura. Não liberar/repetir upload/link remoto como efeito da limpeza.
6. **Abandono e legado:** estabelecer revisão de exceções e expiração segura de leases. Inventário real/limpeza de objetos antigos requerem autorização específica; não apagar fotos de histórico por migração cega.
7. **Automação proporcional:** somente depois de validada a política, escolher executor controlado/manual ou job existente quando suficiente; agendamento é decisão posterior, não obrigatório criar nova infraestrutura agora. Encerrar retenção indefinida por governança das exceções, sem apagar pendências de resultado incerto por relógio.

## 15. Critérios para futura homologação

Primeiro testes sintéticos; qualquer ensaio com Storage/Magazord exige autorização posterior, escopo de loja/operação e massa própria. Não usar ou desbloquear operações históricas incertas como teste.

| Critério | Evidência esperada na futura implementação |
| --- | --- |
| Regressão bibliográfica | ISBN e título continuam no mesmo fluxo; mesmas origens/galerias/imagens, sem mudança de concatenação |
| URLs externas | Amazon/Google/Curitiba aceitas usam memória, sem criar objeto Storage; BrasilAPI/manual são avaliadas pela origem real; URLs não admitidas não são baixadas pelo backend |
| Foto local | Só confirmação envia ao staging; vínculo existe mesmo se houver falha posterior; formatos/bytes/hash/loja/ator verificados, sem sobrescrita |
| Deduplicação/compartilhamento | Mesmo objeto em duas operações não é apagado ao concluir/remover uma delas; outro usuário/loja permanece isolado |
| Prévia/remoção | Cancelar File pendente revoga Blob, sem exclusão remota; remover foto armazenada desliga vínculo, sem apagar prematuramente |
| Sucesso em etapas | Produto verified sozinho não limpa; uploaded sozinho não limpa globalmente; linked só gera elegibilidade após consumidores resolvidos |
| Associação sem original | Fixture com media_id persistido consegue link/status sem buscar bytes; regra de lifecycle ainda preserva dependências não encerradas |
| Falhas antes do envio | Origem ausente/MIME/tamanho/estrutura/prazo recusados antes de upload_started, sem POST Magazord; ativo mantém recuperação conforme política |
| Resultado incerto | Resposta perdida de upload/link ou journal indisponível não apaga fonte, não repete POST e não transforma incerto em sucesso |
| Corrida GC x uso | Lease/reserva impedem excluir durante novo vínculo, prévia em uso necessária ou retomada; revalidação atômica documentada |
| Descarte real | Só objeto explicitamente elegível e escopado é removido; erro não marca deleted; repetição de limpeza é segura sem tocar mídia Magazord |
| Histórico | Auditoria e miniatura resolvem destino permanente ou estado de descarte aprovado; snapshot não é silenciosamente editado para apontar URL inventada |
| Retomada | Recarregar ou trocar URL de Preview não exige perder vínculo/lista; fonte necessária fica disponível e contexto incorreto é negado |
| Capa/ordem | Após futura autorização remota, painel confirma principal/adicionais e ordem. Ser a primeira chamada não é prova suficiente de capa |
| Consumo/segurança | Respeitar limites por arquivo e prazo, Base64/memória limitados, sem URL assinada persistida, chave no cliente ou DELETE amplo |
| Legado | Dry-run distingue objeto sem vínculo comprovado de objeto realmente elegível; pendentes/incertos em hold; sem limpeza retroativa automática |

## 16. Limitações e parecer

Não houve inventário remoto, contagem de objetos, leitura de arquivos/policies/grants reais, medição de custos, nova consulta à API Magazord, upload, associação, exclusão, reconciliação ou teste visual. Não se comprovou o estado atual de journals/migrations nem a disponibilidade de URL pública final da mídia. Documentação histórica pode conter etapas de planejamento superadas pelo código atual; evidências antigas não foram tratadas como homologação completa do novo lifecycle.

A correção de galeria/capa, custos quantitativos, novo limite de execução e licenças externas não foram investigados além do necessário para descrever dependências. Não é possível afirmar a quantidade de órfãos ou segurança de apagar qualquer objeto existente. Esses são dados ausentes, não motivos para executar operação remota nesta auditoria.

**Parecer:** o projeto já possui a base do fluxo híbrido e a Magazord como destino do envio. A eliminação de dependência permanente do Storage ainda não está implementada: faltam lifecycle de fotos, resolução histórica e descarte seguro. Recomenda-se evolução incremental e aditiva, preservando transporte/journal e funcionalidades homologadas; não substituir a arquitetura bibliográfica. Nenhum mecanismo proposto foi implementado ou ativado.

## 17. Evidências por arquivo, função e linhas

Referências do SHA b6fa2e9426fefdb1d62931d3beb888dd0be7a97d. Intervalos podem abranger helpers do mesmo fluxo; linhas SQL indicam artefato local, não execução/aplicação comprovada.

| ID | Arquivos e funções | Intervalos |
| --- | --- | --- |
| M01 | src/services/amazonOfficial.ts: catalogImages, complementAmazonImages, searchAmazonOfficial, complementWithAmazon | 154–175; 241–277; 330–349; 406–421 |
| M02 | shared/googleBooks.ts: googleBooksCoverUrl e mapVolumeFacts; src/utils/imageUrls.ts: googleBooksCoverOption; ImagesSection.tsx: selectGoogleCover | 18–37 e 83–115; 27–33; 190–198 |
| M03 | src/services/distribuidoraCuritiba.ts: mapProductDetail/mergeBookWithDistribuidora; src/services/curitibaGallery.ts: loadCuritibaGallery/append; server/curitibaGalleryReader.ts: readProductGallery | 225–298 e 323–331; 6–41; 3–40 |
| M04 | src/services/brasilApi.ts: searchBookByIsbnBrasilApi, mapeamento de capa | 130–152 |
| M05 | src/utils/imageUrls.ts: isImageReference/isRegistrationImageReference, imageReferences/imageIdentity, prepareLocalBookImage, uploadLocalBookImage, openStoredBookImage | 8–58; 62–141 |
| M06 | server/magazordMedia.ts: exactReference, uuidFor, db, binary, getImage, createMagazordMediaFunction | 19–41; 43–120; 123–296. Autorização/lookup 132–164; identidade/fingerprint/stage 165–207; download/upload/CAS 208–254; link/CAS 256–285 |
| M07 | shared/magazordMedia.ts: validatedMagazordMediaId/buildMagazordImageUpload/buildMagazordMediaRelation; server/magazordMediaImage.ts: validateMediaImage | 5–52; 1–109 |
| M08 | src/components/magazord/MagazordMedia.tsx: lista congelada/run/ações; MagazordRealRegistration.tsx: captura da operação e painel mídia | 7–87; 23–61 e 84–90 |
| M09 | supabase/migrations/20261120010000_magazord_media_journal.sql: tabela, unicidades, RLS/grants e triggers guard_media_insert/guard_media_progress | 4–69 |
| M10 | supabase/setup/registration_images.sql: bucket/policies; mfa_storage_insert_predicate.sql e mfa_storage_read_predicate.sql: predicados MFA; imageUrls.ts: upload | 4–29; 1–10 em cada predicado; 114–130 |
| M11 | src/components/magazord/MagazordExistingMedia.tsx: chooseLocal/confirmLocal/lookup/addImage/painel; src/services/magazordMedia.ts: lookupMagazordMedia | 12–142; 54–78 |
| M12 | src/utils/registrationSnapshot.ts: imageUrl/allowedFields/createRegistrationSnapshot/readRegistrationSnapshot; src/App.tsx: handleSuccessRegistration | 23–58; 648–687. src/services/operationsService.ts: recordOperation e metadata, 29–57 |
| M13 | src/components/dashboard/RegistrationLookup.tsx: leitura/exibição snapshot; RegistrationImage.tsx: download/release da imagem privada; SearchHistoryGroup.tsx: thumbnail | 21–101; 5–57; 96–105 |
| M14 | server/magazordMediaRuntime.ts: mediaRuntime/timedOut/safeRemoteCode | 1–29 |
| M15 | docs/MAGAZORD_IMAGENS_ETAPA6.md: contrato, implementação e pendências; RELATORIO_CODEX.md: correção upload e origem Curitiba | 21–75; relatório 1777–1876 e 2539–2554. Evidência histórica, sem leitura remota nesta fase |
| M16 | src/components/magazord/ImagesSection.tsx: efeitos de acesso/cleanup, choosePhotos/removePreview/confirmPhotos, handleSetMain/handleRemoveImage | 47–94; 102–142; 161–188 |
| M17 | src/App.tsx: callbacks de galeria e handleProcessNextBook; src/services/curitibaGallery.ts: appendCuritibaGalleryToDraft | 337–351 e 702–722; 36–41 |
| M18 | src/utils/infrastructure.ts: editableConfigKeys/validateConfigDraft (retention_days) | 3–26; configuração sem rotina de exclusão de fotos nesse módulo |
| M19 | src/services/magazordMedia.ts: MediaResult/magazordMedia/status; server/magazordMedia.ts: respostas e ausência de ação delete/cleanup na allowlist | 4–52; 146–147 e 181–191, 250–285. Contrato retorna operação/stage/posição/Filho, não URL final nem media_id ao cliente |

Buscas locais complementares por storage.from, storage.buckets, storage.objects, bucket_id, remove/delete, signed URLs, cleanup/TTL/retention e conversão de imagens delimitaram os caminhos acima. Não encontraram executor de limpeza de objetos nem outro bucket de imagens nos módulos auditados. Não se apresenta busca negativa como prova do estado de infraestrutura remota.
