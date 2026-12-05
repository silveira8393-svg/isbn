# Fase 5.6 — ativação do fluxo sustentável de mídia

Atualização 5.7.1 (05/12/2026): a integração descrita aqui permanece; a política vigente de preparação/privacidade e as verificações nativas constam nas seções 9 e 17 de FASE_5_4_PROCESSAMENTO_LOCAL_IMAGENS.md. EXIF/XMP/ICC isolados não obrigam processamento; a remoção de metadados pessoais é opcional por seleção. As evidências/testes abaixo registram a entrega histórica da Fase 5.6.

## 1. Ambiente e escopo

Entrega local em 05/12/2026, worktree C:/Desenvolv/isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3. Início limpo, índice vazio, HEAD d60532f193ba78d0f4d9967fe1090f6649ffe203. Tags anotadas checkpoint-fase5-5-infraestrutura-midia e checkpoint-etapa2-bibliografia-homologada preservadas, respectivamente no HEAD e em b6fa2e9426fefdb1d62931d3beb888dd0be7a97d.

Consultados auditoria 5.1, contratos/documentos 5.3–5.5, relatório, componentes operacionais, histórico, snapshots, preparador, fila e adaptador Vite. As skills supabase:supabase e vercel:react-best-practices orientaram a revisão local de Storage/sessão e componentes. A restrição expressa do responsável a operações externas prevaleceu: nenhuma consulta ao serviço ou documentação remota, banco, API ou plataforma foi realizada.

A infraestrutura aprovada foi ativada na interface existente, sem nova tela de cadastro ou gerenciamento de produtos. Esta entrega não publica a aplicação nem inicia a homologação real da Fase 5.7.

## 2. Pontos de integração e intervalos

Intervalos do estado local desta entrega; não são referências ao checkpoint anterior.

| Arquivo / funções | Linhas | Alteração |
| --- | --- | --- |
| src/services/localPhotoSession.ts, createLocalPhotoSession | 1–42 | Dono transitório de Blobs/prévias, preparação serial, diagnóstico sem bytes, release/remove/clear e versão de sessão |
| src/hooks/useLocalPhotoSession.ts | 1–25 | Ciclo de vida, identificação de sessão em memória, invalidação, cleanup e aviso de saída com Blobs |
| src/services/operationalMedia.ts, captureMediaSelection | 1–17 | Congelamento de posições/metadados antes da criação; uma a vinte imagens |
| src/components/magazord/ImagesSection.tsx | 1–145, 148–171, 200, 284–299 | Seleção/preparo, confirmação em memória, fonte de prévia, capa/remoção e mensagem de progresso |
| src/components/magazord/ProductRegistrationForm.tsx | 1, 98, 315–317, 465–466 | Mantém a sessão entre seleção/revisão e compartilha-a com as operações reais |
| src/components/magazord/MagazordMedia.tsx | 1–105 | Fila operacional com confirmação única, progresso, cancelamento, reseleção, snapshots e diagnóstico |
| src/components/magazord/MagazordExistingMedia.tsx | 1–93 | Retomada usa ImagesSection e fila; bloqueia prévias pendentes, troca de contexto e alterações após congelamento |
| src/components/magazord/MagazordRealRegistration.tsx | 1–3, 21–70, 92–106 | Snapshot de mídia antes da criação, guarda de contexto e conclusão dependente de todas as posições linked |
| src/services/mediaQueue.ts | 17, 51, 66–68 | Adaptador restoredPhoto opcional, validando a referência preparada na restauração; journal permanece autoritativo |
| src/utils/imageUrls.ts | 1, 19–54, 106–109 | Referências locais canônicas nas listas; sem tratá-las como URL visual; exportação antiga de upload desativada |
| src/utils/draft.ts, validateRegistrationDraft | 232–233 | Imagem principal obrigatória para NOVO/USADO/sem ISBN; máximo de vinte posições |
| src/utils/registrationSnapshot.ts | 1, 26 | Conserva referência local como metadado, sem binário/URL temporária |
| src/components/dashboard/RegistrationImage.tsx | 1–7, 22–44 | Prévia local somente com sessão transitória; histórico informa indisponibilidade sem requisitar local-photo |
| src/components/SearchHistoryGroup.tsx | 1, 97 | Miniaturas somente para referências HTTP/HTTPS válidas |
| tests/sustainableMediaUi.test.mjs | 1–176 | 29 novos testes offline |
| RELATORIO_CODEX.md | seção 5.6 acrescentada ao final | Evidências, preservações e encerramento |

## 3. Fluxo efetivamente ativado

1. O operador seleciona várias fotos no mesmo ImagesSection habitual.
2. A sessão usa createLocalPhotoPreparer da 5.4, uma foto por vez. Original conforme permanece byte a byte; orientação, metadados, formato e adaptação seguem o módulo aprovado, sem alterar seus parâmetros.
3. A prévia usa Object URL do Blob preparado. Nome do arquivo fica somente na seleção visual; File/Blob e prévias não entram no RegistrationDraft.
4. Confirmar fotos selecionadas acrescenta referências local-photo:v1 às imagens do rascunho. Não escreve em Storage nem na Magazord. Capa, ordem e remoção continuam nos controles existentes.
5. A revisão compartilha a mesma sessão em memória. Prévia do cadastro real e confirmação da criação continuam ações distintas. Antes de iniciar a criação, preserva-se o snapshot de mídia e seus diagnósticos, sem bytes.
6. Após cadastro verificado, o painel de mídia existente oferece Confirmar envio das imagens selecionadas. Uma confirmação autoriza a sequência inteira, sem upload/link manual por posição.
7. A fila consulta prepare/status, envia um Blob por requisição binária quando necessário, associa e aguarda linked antes da próxima posição.
8. linked libera o Blob e a prévia internos da sessão e da fila. uploaded conserva a operação e não exige retransmissão para associar.

Cada foto local usa o próprio Blob em application/octet-stream no POST /api/magazord/price?media=1, com cabeçalhos de cadastro/operação/posição/referência/formato/hash definidos na 5.3. Não há Base64 no navegador→backend, multipart ou lote. O backend existente conserva hash/estrutura autoritativos, autenticação/MFA, vínculo de loja, fingerprint e CAS. A codificação Base64 exigida pelo contrato remoto permanece exclusivamente no pipeline servidor já aprovado.

URLs externas admitidas e referências Storage legadas continuam pelo caminho JSON e pelo pipeline existente. Não foi criado outro motor de mídia.

## 4. Caminhos Storage eliminados e legado

- ImagesSection: confirmPhotos não chama uploadLocalBookImage; confirma apenas a seleção preparada em memória.
- MagazordExistingMedia: removidos preparação JPEG exclusiva, envio ao bucket e botão de confirmação Storage. A retomada reutiliza o seletor completo JPEG/PNG/WebP e o mesmo painel de fila.
- imageUrls.uploadLocalBookImage: mantida a assinatura exportada para compatibilidade, mas a execução falha explicitamente antes de qualquer acesso ao serviço. O corpo com bucket.upload e o helper de prazo desse upload foram retirados. Assim, não resta um helper alternativo capaz de gravar fotos novas.

Busca local em src confirmou ausência de chamadas .upload( ao Storage e ausência de importação do upload antigo nos dois componentes. O teste usa um adaptador Storage que lança se for acessado, e confirma a exportação antiga desativada.

openStoredBookImage, reconhecimento do bucket privado, download autenticado e o suporte servidor às referências legadas permanecem. Nenhum objeto foi excluído; bucket, políticas, SQL/RLS e migrations não foram alterados. prepareLocalBookImage continua como helper legado sem uso nos novos componentes; a estratégia ativa é exclusivamente prepareLocalPhoto da 5.4.

## 5. Qualidade, limites e recursos

JPEG/PNG/WebP, teto decimal de 4.000.000 bytes transmitidos e 16.000.000 pixels, proporção, ausência de ampliação e tratamento de metadados/orientação permanecem os da 5.4. Não foram alterados preparador, codecs, constantes, validadores ou limites externos. Arquivos do computador não são modificados.

A sessão mantém apenas o Blob preparado, sua Object URL e metadados. A preparação é serial, mas várias fotos preparadas podem coexistir em memória; isso não é um limite global de memória do dispositivo. release após linked, remove antes da operação, troca de contexto e desmontagem revogam prévias e descartam referências internas. Na retomada, sair do alvo também descarta fotos acrescentadas ali que não pertenciam à seleção original do formulário.

A guarda beforeunload alerta enquanto há Blobs transitórios. Ela não garante preservação em fechamento forçado, falha de navegador ou perda de energia. APIs nativas de hash/codec mantêm as limitações de cancelamento descritas na 5.4.

## 6. Progresso e conclusão

Durante seleção, a interface informa preparação sequencial. A fila apresenta total, aguardando preparação/envio, posição em processamento, associações, falhas recuperáveis, incerteza e necessidade de nova seleção. Como as fotos já são preparadas na seleção, a fila normalmente inicia com zero preparações pendentes.

O estado partial é apresentado como Mídia parcialmente concluída. Cinco selecionadas e três linked não são conclusão integral. empty não é complete. Todos os livros, inclusive NOVO, USADO e sem ISBN, precisam de imagem principal antes da revisão/conclusão; mais de vinte imagens é erro, sem truncamento silencioso na criação real.

A criação de Pai/Filho continua sendo somente a confirmação dessa etapa. Continuar para outro livro na operação real depende de todas as posições selecionadas linked. Os resultados já confirmados de cadastro, preço, estoque, bibliografia e SEO não são reclassificados ou apagados pela fila. A mídia não certifica sozinha a conclusão de todas as demais etapas comerciais. O simulador mantém sua natureza de simulação e não fabrica confirmações reais de journal.

Prévias pendentes na retomada precisam ser confirmadas ou removidas antes do envio; não podem ser omitidas silenciosamente da seleção congelada. Após iniciar a fila, a seleção da retomada fica bloqueada.

## 7. Recuperação, sessão e segurança

- Metadados são preservados em sessionStorage no mecanismo já usado pela operação, sem File/Blob, Object URL, Base64 ou token. O novo snapshot de fila usa isbn-magazord-media:v2 e escopo validado por ator/loja/cadastro/Filho/perfil/ambiente.
- A seleção congelada da UI anterior (chave v1) é respeitada se não houver snapshot novo. Não é substituída pela seleção atual do formulário.
- restoredPhoto somente reaproveita um objeto preparado transitório com a mesma referência e metadados validados; não muda reserva, operação ou fingerprint. Consultar o journal continua obrigatório antes da escrita.
- uploaded retoma associação sem Blob; linked não repete upload ou associação. upload_started/link_started bloqueiam escrita e exigem conferência/reconciliação; nenhum bypass foi adicionado.
- Perda do Blob em prepared solicita nova seleção explícita pelo mecanismo 5.5. Primeiro consulta journal; o original e o hash transmitido após processamento precisam corresponder. Recompressão diferente exige revisão, sem criar outra operação para contornar a anterior.
- Cancelamento é local e sua mensagem não afirma cancelamento remoto. Resposta tardia não autoriza próxima escrita nem confirma linked.
- Identidade viva e geração protegem respostas de operações de mídia e lookup tardio. Troca de usuário/loja/perfil/ambiente/atividade/sessão invalida o contexto e libera recursos. O session_id do JWT é usado somente como identificação transitória de sessão; nenhuma decisão de autorização é transferida para essa leitura. Renovação de token ou evento SIGNED_IN para a mesma sessão não elimina fotos inadvertidamente. Tokens não são persistidos por este módulo nem registrados em logs.

Não existe recuperação universal se metadados e original forem perdidos ou se o encoder não reproduzir o conteúdo reservado. Persistência indisponível impede novas escritas e conserva o Blob em memória para revisão.

## 8. Histórico e diagnóstico

Snapshots preservam referências/hashes e campos operacionais, sem nova fotografia permanente para consulta histórica. RegistrationImage só usa prévia local quando recebe a sessão transitória do formulário. Sem ela, apresenta texto; local-photo nunca vira src/href de imagem. SearchHistoryGroup também recusa miniaturas que não sejam HTTP/HTTPS. A leitura de histórico Storage legado permanece compatível.

No painel de mídia já existente, um details de diagnóstico aparece somente no contexto development autorizado de homologação. Para cada posição local apresenta formato original/preparado, bytes originais/transmitidos, resoluções, preserved/processed, motivos, estado local/journal, linked e liberação do Blob. Dados vêm do preparador e das confirmações da fila; não há nova tela de gestão nem logs de binários ou informações pessoais. Operações sem diagnóstico anterior preservado informam a indisponibilidade, sem inventar dados.

## 9. Testes e validação

Node disponível 26.13.0; testes com preload tests/helpers/noNetwork.mjs. Esbuild em memória, hooks/DOM/sessão/serviços simulados, fixtures locais; nenhuma consulta real. Os 29 testes novos em sustainableMediaUi.test.mjs cobrem:

- Preparação serial, preparação 5.4 real com decoder mockado, prévias, confirmação, capa e remoção.
- Fluxo misto, um upload individual por posição e associação sequencial, liberação após linked e ausência de Storage.
- Progresso parcial de cinco/três, gate real de conclusão, NOVO/USADO/sem ISBN sem imagem e excesso de vinte posições.
- Falha de processamento/transmissão/persistência, uploaded sem Blob, prepared sem Blob e operações incertas.
- Cancelamento, resultados/lookup tardios, troca de contexto, identidade de sessão renovada ou substituída e descarte de preparação tardia.
- Seleção v1 congelada, prévias pendentes na retomada, referências legadas e histórico sem bytes.

Seleção final: sustainableMediaUi, mediaQueue, localPhotoTransport, prepareLocalPhoto, magazordMediaFlow, magazordMediaImage, magazordMedia, curitibaGallery, amazonGallery, googleBooksCovers, bibliographicLookup e titleBibliographicIntegration. Resultado: 411 executados, 411 aprovados, zero falhas/cancelados/ignorados (29 novos + 382 regressões). Não somar execuções intermediárias de 20, 27, 29 ou 402. Os 47 testes 5.5 exercitam cliente/handler reais com Auth/journal/Magazord simulados; os 43 da 5.4 e 51 do transporte 5.3 preservam limites/qualidade/contratos. As duas suítes bibliográficas e galerias verificam a regressão diretamente relacionada.

TypeScript final: node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit, exit 0, sem diagnósticos. Heap ampliado somente no processo, sem alteração permanente.

Build final: node node_modules/vite/bin/vite.js build --outDir dist/qa-stage56, exit 0; 2.086 módulos, 12,05 s. Saída ignorada. Avisos existentes de chunk acima de 500 kB e importação estática/dinâmica compartilhada permanecem. git diff --check aprovado, inclusive conferência dos arquivos novos sem staging.

Não foram executados suíte geral, testes de navegador real, testes remotos ou todas as suítes antigas de cadastro/Storage. Expectativas históricas de upload Storage, confirmação manual por imagem ou cadastro sem imagem não descrevem mais o novo comportamento; os novos testes cobrem os contratos atuais. Falhas preexistentes CRLF/LF de MFA/Storage, categoria ausente e demais legados registrados nas fases anteriores não foram corrigidos nem incluídos como falhas desta seleção. Não se afirma que a suíte geral esteja integralmente aprovada.

## 10. Limitação Vite e proposta sujeita a autorização

vite.config.ts:39–46 ainda lê no máximo 4.096 bytes, não encaminha os cabeçalhos binários de mídia e despacha characteristic ou price. A integração binária não pode ser homologada através desse adaptador tal como está. Testes usam o cliente/handler com transportes simulados; não comprovam esse middleware nem o runtime Vercel. Nenhuma modificação Vite/Vercel foi feita e nenhuma falha do runtime remoto foi inferida.

Proposta mínima para autorização posterior: tratar somente a rota/query de mídia nesse middleware, encaminhar ao handler já existente, conservar cabeçalhos controlados e leitura limitada pelo teto de transporte aprovado, preservar os outros despachos e não relaxar autenticação. Não aumentar globalmente o limite nem criar buffer ilimitado. Essa proposta não foi implementada nesta fase.

## 11. Roteiro de homologação futura — Fase 5.7

Somente após aprovação e publicação exclusiva na Preview autorizada:

1. Conferir commit/ambiente de homologação e autorizações. Confirmar que bucket/políticas não sofreram mudanças e que não aparecem novos POSTs Storage durante seleção/retomada.
2. Selecionar capa, contracapa com texto pequeno, lombada, conservação e alta resolução; misturar JPEG/PNG/WebP, transparência e EXIF 2–8. Comparar original/prévia preparada em orientação, legibilidade, cores, resolução e tamanho pelo diagnóstico.
3. Verificar seleção múltipla, remoção, principal/adicionais e mistura com Google/Amazon/Curitiba/URL admitida, em NOVO, USADO e sem ISBN. Confirmar bloqueio sem imagem e acima de vinte posições.
4. Após a confirmação comercial existente, autorizar mídia uma vez. Observar uma requisição binária por foto local, ordem dos uploads/associações, journal linked e liberação por posição; nenhuma confirmação manual por foto.
5. Interromper controladamente após três de cinco associações. Confirmar partial e bloqueio de conclusão. Consultar o journal antes de continuar; não reenviar uploaded/linked.
6. Com mocks/interrupções controladas autorizadas, validar prepared sem Blob, reseleção idêntica/diferente, upload_started/link_started, resposta perdida e storage de metadados indisponível. Não fabricar nova reserva como recuperação.
7. Trocar alvo/sessão/loja durante operações autorizadas e conferir que respostas tardias não migram para outro cadastro. Verificar que cancelamento local não promete cancelamento remoto.
8. Conferir histórico novo sem binários/prévia permanente e leitura do legado; medir recursos em dispositivos reais. Registrar journal/diagnóstico sanitizado, nunca bytes, Base64 ou tokens.

Esse roteiro é documental; nenhuma de suas operações reais foi executada.

## 12. Parecer e encerramento

Integração local pronta para avaliação do responsável e eventual publicação exclusiva na Preview após autorização. As evidências locais não certificam codecs/qualidade visual reais, memória/latência, cancelamento de plataforma, capa/ordem no site comercial ou runtime remoto. Esses pontos e o adaptador local permanecem limites explícitos.

HEAD/branch/tags mantidos, índice vazio; alterações somente locais desta fase e documentos. Preservados pesquisa/concatenação, backend/dispatcher, limites, fingerprint/CAS, SQL/RLS, produção, Preview e legado. Nenhum commit, push, deployment, operação externa, exclusão de arquivos/objetos ou modificação de credenciais/configuração permanente. Fase 5.7 não iniciada. Aguardar avaliação e autorização do responsável antes de publicar ou prosseguir.
