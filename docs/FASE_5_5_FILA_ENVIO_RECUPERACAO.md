# Fase 5.5 — fila sequencial e recuperação de operações de mídia

## Ambiente e retomada

Conclusão local em 05/12/2026. Worktree C:/Desenvolv/isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD b6fa2e9426fefdb1d62931d3beb888dd0be7a97d; índice vazio no início e no encerramento. Alterações anteriores das fases 5.3/5.4 e documentos históricos preservados.

A retomada encontrou a implementação e os testes da 5.5 gravados, mas este documento ausente e o RELATORIO_CODEX.md encerrado na 5.4. Foram inspecionados código, estado Git, logs temporários e transcrição local da execução interrompida. Nesta retomada foram alterados somente os dois documentos solicitados; não houve reimplementação ou repetição dos testes/build.

## Arquitetura e escopo entregue

Infraestrutura isolada: createMediaQueue não é importado nem instanciado por componentes. A fila prepara fotos, conserva Blobs transitórios e orquestra o cliente existente magazordMedia. O cliente envia o Blob ao mesmo handler binário da 5.3; associação, status e referências externas/Storage continuam pelo contrato JSON existente. O pipeline servidor continua único, com validação, journal, reserva/CAS, upload e associação ao Filho.

| Arquivo | Responsabilidade |
| --- | --- |
| src/services/mediaQueue.ts (1–189) | Tipos, contexto, ordem, progresso, snapshots, preparação, execução e recuperação |
| src/services/magazordMedia.ts (1–75) | Opções photo/signal/isCurrent, corpo binário, respostas e erros controlados |
| tests/mediaQueue.test.mjs (1–310) | 47 casos finais, cliente e handler reais com serviços simulados |
| Este documento e RELATORIO_CODEX.md | Evidências, contratos, limitações e encerramento |

As alterações já presentes em server/magazordMedia.ts, server/magazordMediaImage.ts, shared/localPhotoTransport.ts, shared/mediaImageLimits.ts, server/localPhotoTransport.ts e módulos prepareLocalPhoto/localPhotoBrowser/localPhotoStructure pertencem às fases anteriores e foram preservadas. Componentes, App, dispatcher, SQL/RLS, dependências, configuração e lookupMagazordMedia não receberam mudanças nesta fase.

## Contrato do cliente

magazordMedia mantém os argumentos anteriores e acrescenta options com photo, signal e isCurrent. photo exige action upload, referência local canônica, hashes/formato/MIME/tamanho declarados coerentes e operationId UUID. POST /api/magazord/price?media=1 usa application/octet-stream com o próprio Blob e cabeçalhos x-isbn-media-registration-id, x-isbn-media-operation-id, x-isbn-media-position, x-isbn-media-reference, x-isbn-media-format e x-isbn-media-sha256. Não há Base64 navegador→backend, multipart, lotes ou fragmentação.

Sem photo, o corpo continua JSON. O servidor verifica hash transmitido e estrutura efetiva; metadados cliente não substituem essa validação. Sessão/ator são conferidos antes do despacho, Authorization e x-isbn-store-id preservados; MFA, perfil, loja, origem e ambiente continuam sob autorização do backend. signal combina cancelamento com o timeout existente de 30 segundos. isCurrent e identidade são conferidos após obter sessão e após respostas; resposta obsoleta é descartada. MediaRequestError permite distinguir códigos pré-POST conhecidos de resultados incertos sem expor corpo bruto.

## Contrato da fila e ordem

createMediaQueue recebe context (registrationId, childCode, user, sessionKey opcional), getContext obrigatório, items ou saved, adaptadores prepare/request e callbacks onProgress/onRelease/saveSnapshot. Métodos: prepare, run, reselect, cancel, dispose, getProgress, getPrepared e getSnapshot.

Aceita até 20 itens com IDs únicos. A posição é fixada pela lista inicial: principal primeiro e adicionais na sequência. Referências HTTPS existentes são encaminhadas ao backend; HTTP de books.google.com é normalizado para HTTPS. A allowlist autoritativa continua no servidor. Uma foto local exige file ou photo preparado, exclusivamente. Metadados/resoluções/referência são validados e congelados.

prepare e run preparam as fotos uma a uma; run termina a preparação de toda a lista antes de qualquer escrita remota. Em seguida, para cada posição: prepare se faltar operationId, status, upload se seguro e necessário, link, e somente após linked segue para a próxima. Não há execução concorrente na mesma instância. O CAS servidor continua protegendo instâncias distintas; bloqueio cliente não substitui essa proteção.

## Recuperação guiada pelo journal

| Estado confirmado por consulta | Conduta |
| --- | --- |
| not_started / prepared | Pode enviar a referência/Blob reservado, após preservar metadados; sem Blob local, exige reseleção |
| upload_started | Resultado incerto; bloqueia reenvio e sequência |
| uploaded | Associa sem preparar/retransmitir bytes |
| link_started | Resultado incerto; bloqueia nova associação e sequência |
| linked | Não repete upload/associação; libera referência interna ao Blob/File local e segue |

Cada execução explícita consulta o estado antes de escrever. Snapshots não são confirmação atual do journal. Respostas com operação, Filho, posição ou estágio incompatíveis são recusadas; regressão de estágio após início remoto impede reenvio. Falhas conhecidas anteriores ao POST podem ser recuperáveis; falha de rede, resposta inválida ou cancelamento durante escrita exigem consulta antes de qualquer nova tentativa. Não existe retry automático de POST incerto nem reconciliação implementada nesta fase.

## Metadados, perda do Blob e reseleção

getSnapshot exporta versão, escopo, IDs, ordem, referências, operationId, lastKnownStage e metadados da foto (hashes original/transmitido, formato/MIME, tamanhos e resoluções). Não inclui Blob/File, bytes, Base64 ou token. saveSnapshot é um callback opcional aguardado antes de escritas; sua falha impede a escrita e conserva o Blob. Não há persistência automática, localStorage/IndexedDB novo ou integração com histórico/sessão da UI. Sem callback, cabe ao consumidor preservar o snapshot.

O escopo inclui cadastro, Filho, ator, loja, perfil e ambiente; a identidade viva acrescenta atividade e sessionKey. Snapshot de outro escopo ou combinado com nova lista é recusado. Consumidores devem conservar a ordem e fornecer contexto/sessão atuais.

reselect consulta o journal primeiro. Se uploaded/linked, dispensa bytes. Se seguro e faltarem bytes, calcula o hash do original selecionado e exige igualdade; prepara novamente e exige a mesma referência e hash transmitido. Original diferente ou recompressão diferente não substitui a reserva e requer revisão. O hash original é verificado pelo cliente nesta reseleção; o backend da 5.3 verifica os bytes transmitidos, não o original ausente.

Recuperação depende de metadados preservados e reprocessamento idêntico. Perder metadados/Blob ou mudar encoder/navegador não tem solução universal automática. Não há promessa de reconstrução a partir somente do journal.

## Cancelamento, contexto e recursos

cancel invalida a geração e aborta o trabalho local. dispose também elimina referências internas aos arquivos. Troca de usuário, loja, cadastro, sessão, perfil, ambiente ou atividade impede aplicação de respostas tardias e próximas escritas, descarta Blobs internos e suprime progresso obsoleto. Cancelamento local não prova cancelamento remoto; a retomada consulta o journal.

Blobs preparados ficam disponíveis para tentativa segura e são liberados internamente somente após linked, ou descarte do gerenciador/contexto. onRelease permite ao futuro consumidor liberar recursos próprios; exceção no callback não repete operações remotas. Não se garante liberação de referências mantidas por chamadores. A preparação é serial, mas todos os Blobs preparados podem coexistir em memória antes do primeiro envio; não houve medição em dispositivo real. Recursos nativos de codec continuam sob as regras/limites da 5.4.

## Progresso e conclusão parcial

getProgress/onProgress expõem total, waitingPreparation, prepared, transmitting (posição ou null), awaitingAssociation, associated, recoverableFailures, uncertain, needsSelection, busy e detalhes por item. prepared conta Blobs locais retidos; não significa total de referências externas prontas nem confirmação remota. waitingPreparation conta arquivos ainda não preparados; os demais estados são apresentados nos itens.

mediaStatus é empty sem itens, pending sem associações, partial com parte associada e complete somente quando todos os itens estão linked. Cinco selecionados e três associados permanecem partial, mesmo que o produto já tenha sido criado. Lista vazia não é complete. Esse indicador é de mídia: não certifica conclusão comercial global. Não foi conectado ao gate do formulário nesta fase.

## Evidências reaproveitadas e contagem correta

Logs locais em %TEMP%: isbn-stage55-new-tests.log, isbn-stage55-tests.log, isbn-stage55-build.log e isbn-stage55-tsc-initial.log. Comandos/edições também foram localizados na transcrição local de revisão da execução anterior. Datas e conteúdos atuais foram comparados à sequência registrada: após o resultado intermediário de 45 casos, houve limpeza de espaços/estado e acréscimo de dois testes, seguido da seleção final. Não houve edição posterior desses arquivos nesta retomada. Hashes SHA-256 atuais constam abaixo para rastreabilidade; os logs anteriores não contêm manifesto de hashes, portanto não se afirma uma prova criptográfica retroativa.

- Intermediária: 45 testes novos aprovados, sem falhas. Não é a contagem final.
- Final: mediaQueue.test.mjs contém 47 testes aprovados (posições 160–206 do TAP), incluindo integração preparador 5.4 → cliente binário → handler real → associação e os dois casos adicionais de falha pré-POST e hash forjado.
- Seleção final completa: mediaQueue, localPhotoTransport, prepareLocalPhoto, magazordMediaFlow, magazordMediaImage, magazordMedia, magazordIsolation e mfaSecurityGaps: 284 executados, 283 aprovados, uma falha, zero cancelados/ignorados. São 47 novos aprovados e 236 aprovações de regressão; não somar a execução intermediária.
- Única falha: tests/mfaSecurityGaps.test.mjs:152, static Storage contract, comparação CRLF/LF. Teste e os três insumos supabase/setup/mfa_storage_baseline.json, mfa_storage_read_predicate.sql e mfa_storage_insert_predicate.sql continuam sem diff perante HEAD; falha preexistente já registrada na 5.3. Não foi corrigida.

Execução anterior usou Node 24.23.0 local e preload tests/helpers/noNetwork.mjs; Auth, journal, fontes e Magazord simulados. A integração exercita código cliente/servidor real com fixtures, e codecs/Canvas são mocks; não comprova qualidade/orientação visual nem serviços reais. Suíte geral e demais legados não foram executados nesta retomada.

Build anterior comprovado pelo log e saída ignorada dist/qa-stage55: Vite, 2.078 módulos, concluído em 13,55 s. Permanecem avisos de chunk acima de 500 kB e importação estática/dinâmica compartilhada. O build antecedeu apenas limpeza semântica neutra de espaços/flag interna sem uso e adição dos dois testes finais; a seleção final recompilou os módulos exercitados. Não se afirma um novo build depois dessas edições. Como não houve alteração funcional posterior no cliente, o build foi reaproveitado. Build frontend não homologa o módulo inativo nem o runtime remoto.

A primeira execução TypeScript falhou por heap (~2 GiB), comprovada no log inicial. Logs tsc/tsc-final vazios não comprovavam término nem aprovação. Nesta retomada, node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit, Node 26.13.0 disponível no ambiente, concluiu com exit 0 e sem diagnósticos. O aumento vale apenas para o processo; nenhum arquivo/configuração permanente foi alterado.

SHA-256 dos principais arquivos preservados:

| Arquivo | SHA-256 |
| --- | --- |
| src/services/mediaQueue.ts | c0cb61c996e299327c2d4c66f241d19a143b2a1fe5012f9060b605abcb9232e3 |
| src/services/magazordMedia.ts | 65ae4e78b30f5d9182cffb8b17a5b20078bc5746ce4cbb29f7a5631ab621f544 |
| tests/mediaQueue.test.mjs | 5d048e03c4548d83820624f64a1714f990b271c72c21e7f6f368ead638c8cf1a |

## Limitações e encerramento

O adaptador Vite mantém a limitação documentada na 5.3 (leitura de 4.096 bytes e despacho sem mídia binária). Os testes conectam fetch simulado ao handler, sem comprovar esse middleware ou a plataforma remota. Nenhum contorno/configuração foi aplicado.

Permanecem pendentes ativação autorizada no painel existente, integração de contexto/sessão/persistência de metadados/prévias/limpeza e gate de conclusão, além de homologação visual em navegador, codecs reais, memória, latência/cancelamento da plataforma e upload/ordem/capa reais. Estas dependências não fazem parte da conclusão local da infraestrutura 5.5 e não foram iniciadas.

git diff --check aprovado; arquivos novos também conferidos sem staging. Índice vazio e HEAD/branch preservados. Nenhum código/teste preexistente foi alterado nesta retomada. Nenhuma operação externa, Supabase/Magazord, migração, alteração permanente de configuração, commit, push, deployment ou mudança em produção/Preview.

Fase 5.5 concluída tecnicamente e documentalmente no escopo local, com a falha preexistente e limitações acima explícitas. Fase 5.6 não iniciada. Aguardar avaliação da Skynet e autorização do responsável para prosseguir.
