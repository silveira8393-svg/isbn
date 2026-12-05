# Fase 5.3 — transporte binário de fotografias locais

## 1. Estado inicial

Worktree `C:\Desenvolv\isbn-magazord-investigacao`, branch `feature/magazord-homologacao-etapa3`, HEAD `b6fa2e9426fefdb1d62931d3beb888dd0be7a97d`. Índice vazio. O relatório já estava modificado; cinco documentos não rastreados já existiam: ARQUITETURA_BIBLIOGRAFICA, HOMOLOGACAO_ETAPA_2, BACKLOG_ETAPA_3, AUDITORIA_PASSO_4_CADASTRO e AUDITORIA_FASE_5_FLUXO_MIDIA. Foram preservados. Nenhum commit, publicação ou operação remota foi autorizado nesta subetapa.

## 2. Inspeção técnica

A rota efetiva é `POST /api/magazord/price?media=1`, despachada por `api/magazord/price.ts:1–21`. Usa o contrato `fetch(Request)` e módulos Node (`Buffer`, crypto e zlib), sem configuração Edge. `maxDuration` permanece 30 segundos. O handler antes aceitava apenas JSON, com leitura limitada a 8.192 bytes após autenticação. O caminho de download externo/Storage, validador estrutural, payload e journal descritos na auditoria foram confirmados no código.

A referência histórica MAGAZORD_IMAGENS_ETAPA6 contém planejamento e implementação posteriores no mesmo arquivo; as afirmações iniciais de ausência de backend/journal não descrevem o HEAD atual. Não foi recebida uma nova avaliação TARS nesta atividade nem foram presumidas observações de seu ZIP como fatos atuais.

Diferença importante para desenvolvimento: o adaptador de `vite.config.ts:39–48` limita corpo a 4.096 bytes e não despacha `?media=1` ao handler de mídia. Não foi alterado, nem utilizado como comprovação deste transporte. Os testes chamam o handler real; um teste adicional percorre o dispatcher Vercel com dependências substituídas pelo handler sintético. Não é uma execução do runtime remoto.

O SQL local permite referência textual de 1–2.048 caracteres e torna os campos de identidade imutáveis. Não exige URL HTTPS no banco. Portanto, a referência local cabe no esquema existente. Não foram criadas migrations, tabela ou política; não foi verificado se o SQL está aplicado remotamente.

## 3. Decisões e alterações

Uma entrada binária converge para o pipeline existente. Não existe segundo upload Magazord, novo endpoint público, armazenamento intermediário, processamento de imagem ou integração operacional no frontend. O caminho legado continua ativo.

| Arquivo / função | Linhas | Alteração |
| --- | --- | --- |
| `shared/localPhotoTransport.ts`, constante e `parseLocalPhotoReference` | 1–9 | Limite decimal e referência estrita com duas identidades e formato |
| `server/localPhotoTransport.ts`, `LocalPhotoError`, `localPhotoMetadata`, `readLocalPhoto` | 1–65 | Metadados, leitura limitada/cancelável, hash e validação estrutural |
| `server/magazordMedia.ts`, `exactReference` e `createMagazordMediaFunction` | 1–2, 27, 147–153, 173–179, 198–206, 227, 308–312 | Entrada opcional, contexto local, validação antes de inserir, convergência e cancelamento do corpo |
| `tests/localPhotoTransport.test.mjs`, fixture e testes | 1–222 | 51 casos sintéticos e transporte pelo dispatcher |
| Este documento | documento completo | Contrato e evidências |
| `RELATORIO_CODEX.md` | seção Fase 5.3 acrescentada ao final | Registro da entrega, preservando o histórico |

Intervalos correspondem ao estado local desta entrega. Nenhum arquivo de frontend, configuração, SQL, validador estrutural ou construtor do payload foi alterado.

## 4. Contrato HTTP

`POST /api/magazord/price?media=1`, mesma origem quando `Origin` estiver presente; `sec-fetch-site: cross-site` é negado. Requer `Authorization: Bearer ...` e `x-isbn-store-id` existentes.

Novas fotografias: `Content-Type: application/octet-stream` exatamente, sem parâmetros e sem `Content-Encoding`. O corpo contém apenas os bytes de uma fotografia. A ação é implicitamente `upload`; não há campo action dentro do corpo nem JSON/multipart/Base64 de entrada. Parâmetros extras na URL são recusados pelo dispatcher/handler existente.

As ações JSON `lookup`, `prepare`, `upload`, `status` e `link` preservam campos, respostas e limites anteriores para referências externas e Storage. Para referência local, `prepare` calcula a operação sem inserir linha e `status`/`link` continuam JSON, sem bytes. `upload` local ainda não concluído requer binário; JSON não cria uma linha local vazia. Para obter operationId, o futuro cliente primeiro chama `prepare` com registrationId/position/reference e guarda a resposta.

## 5. Metadados obrigatórios

| Cabeçalho | Regra |
| --- | --- |
| `x-isbn-media-registration-id` | UUID do cadastro verified do mesmo ator/loja |
| `x-isbn-media-operation-id` | UUID determinístico devolvido por prepare, comparado ao esperado |
| `x-isbn-media-position` | Decimal canônico 0–19, sem sinal/zero inicial |
| `x-isbn-media-reference` | Referência local canônica abaixo |
| `x-isbn-media-format` | `jpg`, `png` ou `webp`, igual ao formato da referência |
| `x-isbn-media-sha256` | 64 hexadecimais minúsculos, igual ao hash transmitido da referência |

Outros cabeçalhos no namespace `x-isbn-media-` são recusados. Ausência, valores combinados/duplicados que não satisfaçam as regras e referências não canônicas são recusados. Cabeçalhos HTTP normais de transporte/autorização permanecem possíveis; não são metadados arbitrários aceitos no journal.

## 6. Limites e recursos

Novas fotos locais: máximo **4.000.000 bytes**, decimal, inclusive. Externas/Storage: **5.242.880 bytes**, os 5 MiB anteriores. JSON de controle permanece 8.192 bytes. Os formatos e o teto estrutural de 16.000.000 pixels não foram ampliados.

Content-Length, quando presente, deve ser inteiro decimal seguro, não negativo, sem formatação ambígua e dentro do limite. O total efetivamente lido também é limitado, mesmo sem cabeçalho, e deve coincidir com o declarado. Corpo vazio, truncado, stream com erro ou imagem com lixo final são recusados. O reader é cancelado/liberado; corpos binários dispensados por erro ou estado já resolvido também são cancelados.

A leitura usa o orçamento existente de fonte de até 8 segundos, reservando 10 segundos do orçamento geral; respeita também cancelamento da Request. Permanecem 28 segundos totais, guarda de 13 segundos antes de preparar/reservar envio, até 12 segundos no POST com 5 segundos reservados e prazos existentes de journal/persistência. Não se aumentaram timeouts, memória ou limites da plataforma, nem se utilizou recurso beta.

Os bytes e buffers temporários, cópia para validação, Base64 (~5.333.336 caracteres para 4.000.000 bytes) e JSON coexistem parcialmente em memória. O limite limita o trabalho por foto, não prova um pico exato de memória. O teste de tamanho máximo não é benchmark de produção. Não há configuração de memória explicitada no repositório nem inspeção de configuração remota. O Base64 existe somente na construção do envio Magazord já implementada.

## 7. Validações

A ordem é: método/rota/origem/ambiente/configuração/loja; autenticação/MFA/perfil/vínculos; metadados; cadastro verified e contexto; operação/fingerprint/estado; leitura binária com limites; hash transmitido; formato/assinatura/estrutura/resolução. Só então uma nova linha prepared pode ser criada. Falha de bytes não deixa nova reserva no journal e não provoca POST Magazord.

`application/octet-stream` é o MIME do transporte, não uma declaração de MIME da imagem. O formato declarado deve corresponder à assinatura/estrutura detectada pelo validador existente; PNG declarado com bytes JPEG é recusado. Nenhuma transcodificação, remoção de EXIF ou readequação de fotos é feita no servidor nesta fase.

O controle sequencial continua anterior à criação da linha: a posição N exige todas as anteriores linked. Para referência nova, bytes válidos podem ser lidos antes dessa verificação de sequência, mas não se cria linha nem se faz POST fora de ordem.

## 8. Identidade e fingerprint

Referência: `local-photo:v1:<original-sha256>:<jpg|png|webp>:<transmitted-sha256>`.

O hash original é uma declaração do cliente sobre a seleção original, para futura nova seleção. Não é prova de origem, propriedade ou autenticidade. O servidor recebeu apenas os bytes transmitidos e verifica seu SHA-256 incrementalmente. Original e transmitido podem ser diferentes.

A referência inteira entra em `image_reference` e no fingerprint existente com loja, ator, cadastro, posição, UUID determinístico, ambiente e códigos Pai/Filho. O algoritmo antigo e a ordem de campos não mudaram; referências externas conservam o mesmo fingerprint. O nome Magazord permanece os primeiros 32 caracteres do hash efetivo mais extensão.

Após persistir prepared, trocar hash original, formato ou hash transmitido é troca de payload e é recusado. Antes de qualquer linha persistida, prepare não é reserva durável. Corridas com referências diferentes ficam protegidas pela unicidade cadastro/posição e pelo confronto do fingerprint após inserção/conflito, seguido pelo CAS de envio. Pedidos concorrentes não autorizam dois POSTs.

A recuperação não deve exigir recompressão idêntica: o futuro cliente precisa manter o Blob transmitido e a referência congelados durante as tentativas seguras. Quando já uploaded, associação/status dispensam o Blob. Se perdeu o Blob antes do envio confirmado e só possui o original, uma nova transformação pode produzir hash diferente e não pode substituir silenciosamente a operação reservada. Não há reset automático nem novo mecanismo de reconciliação nesta fase.

## 9. Reutilização do pipeline

`readLocalPhoto` devolve o mesmo `MediaImage` que `getImage`. Reutilizam-se `validateMediaImage`, `buildMagazordImageUpload`, nome por hash, limite do JSON de saída, CAS prepared→upload_started, POST único do Banco de Mídias, validação HTTP 201/envelope/ID, persistência de media_id e associação POST ao Filho. Não há PUT destrutivo nem leitura adicional de produto na Magazord.

A validação estrutural local ocorre antes da inserção e permanece também no ponto comum de construção do payload. As proteções persistentes do journal não foram removidas. Falha anterior ao POST permite tentativa segura no mesmo prepared; resultado incerto após reserva continua sem repetição automática.

## 10. Segurança

Reutilizados Auth, AAL2, perfil ativo e vínculo developer/admin/operator à loja ativa. O cadastro local deve retornar ID, loja e ator exatos, verified e códigos distintos. Só o backend possui credenciais administrativas existentes; nenhum segredo novo foi lido, exibido ou exposto ao cliente.

A entrada não é interpretada como URL nem enviada a Storage. Os caminhos externos conservam allowlist/redirect:error e o caminho legado mantém a verificação de loja/ator e bucket privado. Não há ampliação de RLS ou permissão DELETE.

Os logs mantêm os campos controlados existentes. Não recebem corpo, Base64, referência, hashes ou fotografia. A autorização do handler antecede o consumo do stream nos testes com backpressure; o runtime/proxy da plataforma pode ter recebido/bufferizado bytes antes de chamar a função. Não se promete controle sobre essa camada anterior.

## 11. Estados do journal

| Estado | Entrada local e recuperação |
| --- | --- |
| Sem linha / not_started | prepare/status apenas consultam; upload binário válido pode criar prepared após sequência validada |
| prepared | Reenvio dos mesmos bytes é validado; CAS decide quem inicia; erro pré-POST não é declarado resultado remoto incerto |
| upload_started | Upload bloqueado para revisão; não lê corpo nem repete POST; status permanece consultivo |
| uploaded | Responde confirmação sem reler corpo; link JSON usa media_id e não busca original |
| link_started | Upload/link locais bloqueados para revisão; status consulta, sem repetir POST |
| linked | Retorna confirmação sem ler corpo, baixar arquivo ou enviar novamente |

Para fontes legadas, respostas e semântica anteriores foram preservadas, inclusive upload que devolve stage link_started sem enviar bytes; esse retorno existente não repete associação. Não se alterou seu contrato para uniformizar mensagens. O novo caminho local recusa ação upload nesse estado explicitamente.

## 12. Compatibilidade e legado

Nenhuma alteração no App, formulários, seleção manual, galerias, referências, sinopse, pesquisa ISBN/título, concatenação ou prioridades. A interface continua usando Storage para fotos locais até autorização das próximas subetapas. Nenhum arquivo legado foi apagado, migrado ou reclassificado; nenhum bucket foi criado.

A decisão arquitetural aprovada para novas fotos substitui a recomendação futura de staging permanente/temporário da auditoria 5.1: a próxima integração manterá File/Blob e entregará gestão posterior à Magazord, sem exibição histórica permanente dos binários locais. Isso não autoriza excluir o legado nem implementar agora limpeza/histórico/cliente.

## 13. Testes realizados

Node 24.23.0 local, `tests/helpers/noNetwork.mjs`; transportes Auth/journal/Storage/Magazord e fontes externos simulados, fixtures sintéticas locais. Nenhuma instalação ou chamada real.

Seleção final: `tests/localPhotoTransport.test.mjs`, `tests/magazordMediaFlow.test.mjs`, `tests/magazordMedia.test.mjs`, `tests/magazordMediaImage.test.mjs`, `tests/magazordIsolation.test.mjs` e `tests/mfaSecurityGaps.test.mjs`.

Cobertura nova (51 testes, inclusive variações):

| Requisitos do pedido | Evidência sintética |
| --- | --- |
| 1–6 | JPEG/PNG/WebP válidos; exatamente 4.000.000; 4.000.001 sem tamanho declarado; declaração excessiva/inconsistente/inválida; sem cabeçalho; vazio |
| 7–11 | Formato recusado, MIME de transporte incorreto, assinatura divergente, estrutura truncada, pixels excessivos e SHA divergente |
| 12–17 | UUID/metadados/operação/posição, ausência de sessão, AAL1, perfil inadequado, ator/loja, cadastro não verified e origem cruzada; stream não consumido nos bloqueios de autorização/contexto |
| 18–19 | Dois uploads concorrentes e troca de original/formato/bytes em posição já reservada |
| 20–23 | uploaded/linked dispensam bytes; upload_started/link_started bloqueiam reenvio sem consumir stream |
| 24–26 | Stream quebrado/cancelado, falha de reserva, retry seguro prepared, resposta remota perdida sem novo POST e posições sequenciais |
| 27–29 | Regressões existentes de fontes externas, Storage privado, JSON prepare/status/link/lookup; novo caminho também associa via JSON; dispatcher preserva Request |

## 14. Resultados

**51 testes novos aprovados. Seleção completa: 194 executados, 193 aprovados e uma falha preexistente neste checkout; zero cancelados/ignorados.** Não se somaram execuções intermediárias.

Falha: `tests/mfaSecurityGaps.test.mjs:152`, “static Storage contract: each existing predicate is retained completely and ANDed with MFA”. A asserção compara texto com LF a arquivo de predicado com CRLF. O diff confirma que o teste, `mfa_storage_baseline.json`, `mfa_storage_read_predicate.sql` e `mfa_storage_insert_predicate.sql` não têm alterações perante HEAD. Não é regressão do transporte; não foi corrigida nem confundida com os onze casos legados bibliográficos conhecidos. Os demais 142 testes existentes da seleção passaram. Os onze casos bibliográficos não foram executados.

TypeScript: `node node_modules/typescript/bin/tsc --noEmit`, exit 0. Build: `node node_modules/vite/bin/vite.js build --outDir dist/qa-stage53`, exit 0, 2.077 módulos, 16,03 segundos; saída ignorada. Permanecem avisos anteriores de chunk acima de 500 kB e importação estática/dinâmica compartilhada. Build frontend não equivale a deploy do backend; os testes esbuild compilam e exercitam o handler Node.

`git diff --check` aprovado; arquivos novos também conferidos sem staging. Não foi executada a suíte geral nem homologação visual/remota. Nenhum teste foi modificado para obter aprovação.

## 15. Limitações

Não se mediram latência, memória ou buffering na Vercel, nem se homologou upload/ordem/capa reais. A rota Vite local permanece incompatível com esse caminho e requer avaliação própria antes de testes pelo navegador em servidor Vite. O contrato de Request do backend e o dispatcher foram validados localmente, sem garantir configuração efetiva do ambiente remoto.

O journal mantém metadados e IDs, não bytes. Perda do File/Blob pode exigir nova seleção; uma recompressão diferente não substitui identidade congelada. O transporte não transforma arquivos, não aceita qualquer formato, não elimina resultados incertos e não implementa reconciliação. Resolução histórica e descarte no navegador ainda não foram alterados.

## 16. Dependências e prontidão para a próxima subetapa

Backend pronto para revisão da Fase 5.4, com a limitação do adaptador Vite explicitada. A próxima autorização deverá integrar File/Blob, processamento somente quando necessário, preservação da qualidade e do Blob transmitido, geração dos dois hashes, envio sequencial individual automático e liberação apenas após linked. Será necessário tratar perda/reseleção, cancelamento/contexto, limites e mensagens sem replay incerto. Não ativar o transporte nem retirar Storage antes dessa autorização e validação.

Nenhuma operação real em Supabase, Magazord ou APIs bibliográficas; nenhum upload, exclusão, alteração de credencial/configuração/RLS, commit, push, deployment, produção ou Preview. Índice vazio e HEAD/branch preservados. Aguardar revisão Skynet e autorização do responsável.
