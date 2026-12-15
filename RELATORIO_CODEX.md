# Relatório Codex — autenticação Supabase

Data: 01/10/2026.

## Implementação

A identidade provisória foi substituída por Supabase Auth real com e-mail e senha. O cliente existente em `src/lib/supabase.ts` foi reutilizado, sem modificar suas chaves ou configuração. Nenhuma senha, identidade fixa, secret key ou service_role foi adicionada.

A estrutura foi analisada antes das alterações: `main.tsx` já envolve `App` com `UserProvider`, as permissões estão centralizadas no contexto e o seletor mock era consumido somente por `UserSwitcher`. `SettingsView` também consumia a lista mock de usuários. Por isso, a proteção foi implementada no provider, sem modificar `App.tsx`, `main.tsx` ou os fluxos operacionais.

## Arquivos e linhas aproximadas

| Arquivo | Alteração | Linhas finais afetadas |
| --- | --- | --- |
| `src/contexts/UserContext.tsx` | Sessão, identidade real, bloqueio de acesso, erros e logout; permissões preservadas | 1–176 |
| `src/components/UserSwitcher.tsx` | Identificação da conta, nome, iniciais, role, loja, ambiente developer e Sair; sem troca de identidade | 1–61 |
| `src/components/SettingsView.tsx` | Textos atualizados para a identidade real e lista limitada à sessão atual | 45, 242–245, 286–287 |
| `src/types.ts` | Campos adicionais de identidade/loja/ambiente compatíveis com os tipos antigos | 159–163 |
| `src/components/Login.tsx` | Novo formulário de autenticação, carregamento e mensagens amigáveis | 1–53 |
| `src/vite-env.d.ts` | Novo arquivo de tipos Vite para `import.meta.env` no cliente Supabase existente | 1 |
| `RELATORIO_CODEX.md` | Novo relatório | Documento completo |

As alterações preexistentes em `package.json`, `package-lock.json`, `src/App.tsx` e o cliente `src/lib/supabase.ts` foram preservadas. `.env.local` não foi alterado nem seu conteúdo exposto.

## Fluxo

1. Na inicialização, `getSession()` recupera a sessão persistida pelo SDK. `onAuthStateChange()` acompanha login, renovação e encerramento da sessão, inclusive em outras abas.
2. Sem sessão, o provider renderiza somente Login. Enquanto a identidade inicial é validada, renderiza “Carregando Projeto ISBN...”, sem montar os componentes operacionais.
3. Login usa `signInWithPassword()`. Não existe cadastro público. Credenciais inválidas, excesso de tentativas e falhas de conexão recebem mensagens amigáveis, sem divulgar detalhes internos.
4. `profiles` é consultada por `auth.user.id`, obtendo `id`, `display_name` e `active`.
5. `store_users` é consultada por `user_id`, filtrando `active = true`, obtendo `store_id`, `role` e `active`. A consulta mantém uma lista de vínculos; nesta etapa escolhe o primeiro, ordenado por `store_id`, permitindo adicionar seleção de loja futuramente.
6. `stores` fornece `id`, `name` e `slug`. Somente roles reconhecidas são aceitas.
7. Profile ausente/inativo, vínculo ausente, role inválida, loja indisponível ou erro de consulta bloqueiam o acesso e tentam encerrar a sessão local. Erros de logout também são tratados.
8. Sair usa `signOut({ scope: 'local' })`: encerra a sessão deste navegador. A aplicação protegida é desmontada e retorna ao login. Um encerramento externo/expiração sinalizado pelo SDK mostra mensagem para entrar novamente.

As consultas são executadas em um efeito separado do callback de autenticação. Há cancelamento de efeitos e controle de geração para impedir que consultas atrasadas restaurem a identidade depois de logout/troca de sessão. Eventos repetidos com o mesmo token não reiniciam o carregamento; renovação do token da mesma conta revalida a identidade sem desmontar o fluxo operacional já autorizado.

Referência consultada: [Supabase — onAuthStateChange](https://supabase.com/docs/reference/javascript/auth-onauthstatechange).

## UserContext e permissões

`currentUser`, `users`, helpers de permissão e `operationEnvironment` foram preservados para os consumidores existentes. `currentUser.name` permanece como alias de `displayName`; o usuário carregado inclui ID real, role, active, storeId, storeName, storeSlug e environment. `users` contém somente a identidade autenticada; não representa um diretório administrativo completo. Os setters de troca de identidade e `MOCK_USERS` foram removidos. `signOut` foi acrescentado.

| Role | Comportamento preservado | Ambiente |
| --- | --- | --- |
| admin | Consulta, cadastro, histórico global, Produção e Configurações; sem ferramentas developer | production |
| operator | Fluxo operacional e filtros existentes do próprio histórico/produção; sem aba administrativa de Produção, Configurações ou ferramentas developer | production |
| developer | Acesso administrativo/técnico, diagnósticos e ferramentas mock | development |

Não houve mudança da matriz RBAC. RLS permanece como proteção do banco. A identidade não lê nem grava a chave mock de localStorage; a persistência interna do SDK Supabase permanece ativa.

## Validação executada

- `npm.cmd run lint`: aprovado (`tsc --noEmit`). Foi necessário adicionar os tipos Vite para o cliente Supabase já existente.
- `npm.cmd run build`: aprovado. Vite apresentou aviso de chunk acima de 500 kB; otimização do bundle ficou fora do escopo.
- `git diff --check`: aprovado.
- 14 verificações isoladas do provider real, com respostas Supabase simuladas e execução controlada dos hooks: sem sessão não há consultas nem acesso; admin/operator/developer mantêm permissões e ambiente; profile ausente/inativo, vínculo ausente, falha de consulta e role inválida bloqueiam e fazem logout; eventos repetidos não repetem consultas; renovação revalida; logout voluntário retorna ao login sem erro; encerramento externo informa expiração; resposta atrasada não reabre a aplicação. O harness temporário foi removido após execução, sem adicionar dependências de teste ao projeto.

Essas verificações não substituem testes no navegador com o banco e as contas reais. Não foram fornecidas credenciais das três contas, e não houve login real, inspeção visual ou alteração de dados no Supabase durante esta tarefa.

## Pendências de homologação

- Entrar com Proprietário, João e Desenvolvimento e confirmar nomes, loja, roles, abas e ferramentas conforme a tabela acima.
- Atualizar a página após cada login e confirmar restauração da sessão sem novo login.
- Usar Sair nas três contas e confirmar retorno ao login; conferir propagação em outra aba.
- Validar profile inativo/ausente, ausência de vínculo ativo e expiração contra RLS real em contas de teste.
- A implementação espera `store_users.user_id` como referência ao usuário autenticado; confirmar essa coluna e leitura das três tabelas pelas políticas RLS na homologação.
- Gestão de outros usuários e seleção de múltiplas lojas permanecem para etapas futuras.

## Escopo preservado

Histórico, auditoria, operações, métricas e CSV **não foram migrados**. Permanecem com os mecanismos locais existentes. Os registros antigos conservam IDs mock; não foram remapeados para UUIDs reais, então o filtro de um operador real não atribui automaticamente registros mock antigos a ele.

Novo/Usado, BrasilAPI, Distribuidora Curitiba, câmera, Cadastro Magazord e métricas não foram alterados. Não houve implementação de Amazon, API Magazord real, migrations, alteração de RLS/triggers ou redesign das telas operacionais.

## Recuperação e redefinição de senha — 01/10/2026

Implementado o fluxo real `Login → Esqueci minha senha → e-mail → PASSWORD_RECOVERY → Definir nova senha → updateUser → logout → Login`. Esta etapa alterou somente o formulário de login, a camada de autenticação, o novo formulário de senha e este relatório. As alterações anteriores do projeto foram preservadas.

### Arquivos desta etapa e linhas aproximadas finais

| Arquivo | Mudança | Linhas |
| --- | --- | --- |
| `src/components/Login.tsx` | Recuperação pelo e-mail digitado, estados de envio, validação e mensagens de confirmação/erro | 1–92 |
| `src/contexts/UserContext.tsx` | Estado explícito de autenticação, precedência da recuperação, marcador de URL e logout após redefinição | 11–46, 76–145, 151–160, 179–243 |
| `src/components/ResetPassword.tsx` | Novo formulário com confirmação, mínimo de 8 caracteres, exibir senha, updateUser e retorno ao login | 1–101 |
| `RELATORIO_CODEX.md` | Registro desta implementação e validação | Esta seção |

As linhas acima substituem as referências anteriores dos arquivos modificados nesta etapa.

### Envio e reconhecimento da recuperação

“Esqueci minha senha” usa o e-mail já digitado; exige um endereço válido antes de chamar `supabase.auth.resetPasswordForEmail()`. O envio usa `redirectTo: window.location.origin + '/?auth=recovery'`, sem domínio ou porta fixos. A confirmação informa que, se o e-mail estiver cadastrado, receberá o link. O envio não exige preencher a senha do login.

Foi adaptado o listener `onAuthStateChange()` existente, sem adicionar outro. `PASSWORD_RECOVERY` ativa o modo de recuperação antes de aplicar a sessão e invalida consultas de identidade em andamento. Nesse modo, `SIGNED_IN`, `TOKEN_REFRESHED` e `USER_UPDATED` mantêm exclusivamente a tela de redefinição; não carregam profile/store_users nem montam a aplicação principal. A sessão Supabase é preservada para `updateUser()`.

Há estados explícitos `initializing`, `unauthenticated`, `authenticated` e `recovery`. Um marcador não sensível `auth=recovery` na URL preserva o fluxo após F5, mesmo quando o SDK já consumiu o fragmento do link. Links anteriores com `type=recovery` no fragmento também são reconhecidos. Erros de link na URL bloqueiam o formulário, mesmo se existir uma sessão anterior no navegador. Nenhuma senha ou token é copiado para armazenamento próprio da aplicação.

### Nova senha e conclusão

O formulário “Definir nova senha” exige os dois campos, igualdade e pelo menos 8 caracteres. A opção Exibir senhas não usa dependência nova. Ao salvar, chama `supabase.auth.updateUser({ password })`.

Após sucesso, limpa os campos de senha e executa `signOut({ scope: 'local' })`. Somente após logout bem-sucedido remove o marcador de recuperação e volta ao Login com “Senha alterada com sucesso. Entre novamente.” Se o logout falhar, permanece na recuperação e oferece repetir a saída, sem reenviar a alteração de senha. “Voltar ao login” também encerra a sessão temporária antes de abandonar o fluxo.

### Erros tratados

- E-mail vazio ou inválido: orientação para informar um endereço válido e foco no campo.
- Rate limit de envio: “Não foi possível enviar outro e-mail agora. Aguarde alguns minutos e tente novamente.”
- Falha de envio/conexão: mensagem amigável para tentar novamente.
- Link inválido/expirado ou sessão ausente: bloqueia alteração e orienta pedir outro link pelo login.
- Senha curta, campos vazios ou senhas diferentes: validação anterior à chamada Supabase.
- Sessão rejeitada por updateUser, senha igual à anterior, senha recusada pelo servidor e falha de atualização: mensagens amigáveis, sem detalhes internos.
- Falha no logout após atualização: mantém a aplicação bloqueada e permite tentar encerrar a sessão novamente.

Senhas ficam somente nos campos/estado transitório do formulário e são enviadas ao SDK. Não são registradas em console, banco, histórico, auditoria ou localStorage. O cliente com Publishable Key existente foi reutilizado; nenhuma Admin API ou chave privilegiada foi acrescentada.

### Testes desta etapa

- `npm.cmd run lint`: aprovado (`tsc --noEmit`).
- `npm.cmd run build`: aprovado; permanece o aviso de bundle maior que 500 kB.
- `git diff --check`: aprovado.
- 21 verificações isoladas dos componentes reais com hooks controlados e respostas Supabase simuladas: login persistido e logout normais; precedência de PASSWORD_RECOVERY sobre sessão existente; bloqueio durante SIGNED_IN/TOKEN_REFRESHED/USER_UPDATED; F5 na recuperação; link anterior com fragmento; link expirado com sessão prévia; sessão ausente; cancelamento de consulta atrasada; confirmação após logout; manutenção do bloqueio se logout falhar; e-mail vazio/inválido; envio pelo endereço digitado com origem dinâmica; rate limit; campos vazios; senha curta; senhas diferentes; updateUser bem-sucedido; repetição de logout sem repetir updateUser; sessão inválida; erro de atualização sem logout. Harness temporário removido após execução, sem novas dependências.

Referências consultadas: [Supabase — recuperação de senha](https://supabase.com/docs/guides/auth/passwords) e [Supabase — updateUser](https://supabase.com/docs/reference/javascript/auth-updateuser).

### Pendências de homologação desta etapa

- Confirmar em Supabase Auth → URL Configuration que as URLs de redirecionamento da aplicação local e publicada permitem `/?auth=recovery`. A configuração externa não foi alterada nesta tarefa.
- Solicitar um e-mail real, abrir o link, confirmar que não abre o sistema, atualizar a página durante a recuperação, salvar a nova senha e entrar com ela no login normal.
- Conferir link expirado/inválido e rate limit reais. Os testes locais simulam essas respostas; nenhum e-mail real foi enviado nem senha de conta real foi alterada.

Permissões, métricas, histórico, auditoria, operations, integrações, câmera, banco, RLS e migrations não foram alterados nesta etapa.

## Gravação de operações no Supabase — 02/10/2026

Implementada somente a escrita das novas operações em `public.operations`, em paralelo ao comportamento local existente. A autenticação e a recuperação de senha já homologadas não foram alteradas. Nenhuma tabela, migration, política RLS, trigger ou configuração externa foi modificada.

### Arquivos desta etapa

| Arquivo | Situação e alteração | Linhas aproximadas finais |
| --- | --- | --- |
| `src/services/operationsService.ts` | Criado: tipos, validação de contexto, conversão para campos da tabela e INSERT centralizado | 1–54 |
| `src/App.tsx` | Alterado: integração nos eventos finais de pesquisa, vinculação e cadastro; erros operacionais; aviso de gravação | 33–34, 57–65, 139–148, 209–218, 252–276, 320–336, 387–397, 439–451, 587–590, 711–719 |
| `src/components/magazord/ProductRegistrationForm.tsx` | Alterado: callback opcional para falha fatal e proteção síncrona contra envio duplicado | 6, 39, 49, 56–57, 104, 116, 126, 134–136 |
| `tests/operations.test.mjs` | Criado: 13 testes isolados do serviço e eventos reais dos componentes | 1–225 |
| `RELATORIO_CODEX.md` | Alterado: esta seção | Final do documento |

### Serviço, campos e identidade

`recordOperation(input, expectedActorId)` faz uma única tentativa de INSERT e retorna um booleano; não lança falhas de rede/banco ao fluxo operacional. O `storeId` vem do `currentUser` autenticado. Ausência de loja, UUID inválido, sessão ausente ou conta diferente daquela que iniciou o evento impedem o INSERT e resultam em aviso. A comparação de `expectedActorId` serve somente para evitar atribuir uma conclusão atrasada a outra conta; esse ID não é enviado ao banco.

Campos enviados: `store_id`, `isbn`, `title`, `condition`, `operation_type`, `status`, `parent_code`, `child_code`, `error_message`, `metadata` e `completed_at`. Campos opcionais ausentes são enviados como null; metadata ausente usa objeto vazio. Todas as operações desta etapa já estão concluídas: status success/error e completed_at capturado no evento final. Não há ciclo pending/update.

Campos deliberadamente **não enviados**: `user_id`, `environment`, `id`, `created_at` e `legacy_operator_name`. Identidade e ambiente continuam determinados por `operations_set_actor_defaults`, `auth.uid()`, vínculos da loja e RLS. O frontend não força production/development, mesmo para developer.

### Pontos de conclusão analisados e utilizados

| Tipo no banco | Evento exato |
| --- | --- |
| `isbn_search` / success | `handleSearch`: fim do fluxo bibliográfico, depois do enriquecimento e da preparação local; uma linha por consulta válida em formato ISBN-10/13. HTTP 404 ou resposta normal sem livro também é success, com resultFound=false. |
| `new_product_created` / success | `handleSuccessRegistration`: callback já existente após retorno bem-sucedido de `createProduct`, somente para condição novo. |
| `new_product_reused` / success | `handleLinkStock`: confirmação efetiva após retorno bem-sucedido de `addStockToExistingProduct`. Encontrar cadastro existente não grava esse evento. |
| `used_copy_created` / success | Mesmo callback final de cadastro, para condição usado, inclusive quando a bibliografia vem de uma edição conhecida. |
| `operation_error` / error | Pesquisa sem resultado causada por falha do serviço (não por 404), exceção fatal da pesquisa, falha de vinculação ou callback de falha fatal do cadastro. Validações de formulário, clique concorrente rejeitado e falha isolada do enriquecimento de uma consulta encontrada não geram esse tipo. |

Metadata é compacta: resultFound, status/resultados das fontes realmente consultadas, flow, mock, quantidade, modo de cadastro e origem bibliográfica, conforme o evento. Não são enviados objetos completos, tokens, chaves, sessões ou stack traces. Error_message usa descrições fixas e seguras, sem copiar erros externos.

O fluxo bibliográfico existente foi preservado: a Distribuidora Curitiba só é chamada quando a BrasilAPI retorna um livro; não foi acrescentado fallback nesta tarefa. Uma consulta encontrada continua success se o enriquecimento falhar. Uma busca normal sem resultado é registrada como success no banco, embora o histórico local preserve a classificação anterior de erro_consulta. A checagem Magazord posterior não cria outra operação de pesquisa.

### Duplicidades e falhas de gravação

Os INSERTs ficam nos handlers/callbacks de negócio, fora de efeitos, renderização e funções atualizadoras de estado. Guards com refs bloqueiam pesquisas, vinculações e cadastros concorrentes; o cadastro também bloqueia repetição do callback após conclusão. Não há replay do histórico antigo no carregamento, no rerender ou no F5. Consultas novas intencionais do mesmo ISBN podem gerar novas linhas: não há deduplicação permanente por ISBN.

A escrita não bloqueia a conclusão local. Em caso de falha, o serviço registra somente uma categoria fixa de erro no console em build de desenvolvimento; não registra payload, mensagem bruta do servidor ou dados sensíveis. A interface mostra um aviso dispensável: “Uma operação não pôde ser registrada no Supabase. O resultado e o histórico local foram preservados.” Falha do INSERT não provoca outro operation_error, retry automático ou loop.

Não há garantia de entrega offline nem transação entre localStorage e Supabase. Fechar/recarregar a página antes de concluir o INSERT pode perder essa gravação; ela não é reenviada automaticamente. A homologação deve aguardar o recebimento no banco antes de encerrar a página.

### Testes executados

- `npm.cmd run lint`: aprovado (`tsc --noEmit`).
- `npm.cmd run build`: aprovado; aviso de bundle maior que 500 kB permanece fora do escopo.
- `git diff --check`: aprovado.
- `node --test tests/operations.test.mjs`: **13 testes aprovados**, usando node:test e esbuild já disponíveis, sem novas bibliotecas.

Os testes executam o serviço e handlers reais com SDK/fontes simulados e hooks controlados: payload sem identidade/ambiente; UUID/sessão inválidos; falha de INSERT sem recursão; várias fontes em uma pesquisa; resultado ausente versus falha fatal; cliques concorrentes; novos/usados; reaproveitamento confirmado; permissões admin/operator/developer sem overrides de ambiente; erros operacionais seguros; aviso não destrutivo; ausência de replay em rerender/remontagem e proteção do formulário. Os atualizadores de estado são repetidos no harness para verificar que não contêm INSERTs. Não substituem teste visual em navegador.

Referência consultada: [Supabase — tratamento de erros no SDK](https://supabase.com/docs/guides/api/handling-errors-in-supabase-js).

### Homologação e escopo preservado

Não foram usadas credenciais nem realizadas gravações no Supabase real. Próximo passo manual: executar consulta, cadastro novo, reaproveitamento e cadastro usado com conta real; conferir uma linha por ação em public.operations, store_id, tipos/condição/status/completed_at e user_id/environment definidos pelo banco. Confirmar developer em development e admin/operator em production, conforme as triggers/RLS já existentes.

**metrics ainda NÃO lê Supabase. ProductionView ainda NÃO foi migrada. localStorage, histórico antigo e CSV foram preservados. audit_logs ainda NÃO foi implementado.** BrasilAPI, Distribuidora Curitiba, regras Novo/Usado, serviço/fluxo comercial Magazord, Amazon, câmera, autenticação, recuperação de senha, SMTP e Resend permanecem como antes. No formulário Magazord, houve somente instrumentação de erro e proteção contra duplicidade, sem mudar validações ou regras do cadastro.

## Mapa preciso de alterações — Correção de registrationMode e padrão do relatório

Padrão para esta tarefa e para as próximas: documentar cada ponto alterado em uma entrada separada, com arquivo, função/método/callback/componente (ou seção nomeada em documentação), linha inicial e final exatas no código final, resumo objetivo da implementação e nome exato do teste que o cobre, quando existir. Ler os arquivos finais após a implementação e conferir todas as alterações pelo diff, executando também `git diff --check`. Preservar o histórico e acrescentar uma seção `Mapa preciso de alterações — [nome da tarefa]` contendo somente as mudanças da tarefa correspondente.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
| --- | --- | --- | --- | --- |
| Correção do metadata de cadastro Novo e Usado | src/App.tsx | handleSuccessRegistration | 445–445 | Define registrationMode pela condição: usado → used_copy; novo → new_product. Cobertura: teste "New and used registration record only final completion, using the correct condition/type/registrationMode", em tests/operations.test.mjs, linhas 154–165. |
| Identificação e casos explícitos do teste de cadastro | tests/operations.test.mjs | teste "New and used registration record only final completion, using the correct condition/type/registrationMode" | 154–155 | Atualiza o nome do teste e inclui os valores esperados new_product e used_copy junto dos tipos e condições de cada caso. |
| Asserção específica de metadata.registrationMode | tests/operations.test.mjs | teste "New and used registration record only final completion, using the correct condition/type/registrationMode" | 163–163 | Compara metadata.registrationMode com o valor esperado em ambos os casos; as asserções de operationType e condition permanecem na linha 161. |
| Novo padrão e mapa de documentação | RELATORIO_CODEX.md | seção "Mapa preciso de alterações — Correção de registrationMode e padrão do relatório" | 195–208 | Institui localização final exata e cobertura por alteração, registra os pontos desta tarefa e os resultados de validação, preservando integralmente as etapas anteriores. Não há teste automatizado específico para documentação; conferência por leitura final e git diff. |

Resultado validado pelo teste acima: Novo → operation_type = new_product_created, condition = new, metadata.registrationMode = new_product; Usado → operation_type = used_copy_created, condition = used, metadata.registrationMode = used_copy. O serviço já converte operationType para operation_type; não foi necessário alterá-lo.

Validação desta tarefa: `node --test tests/operations.test.mjs` — 13 testes aprovados; `npm.cmd run lint` — aprovado. `git diff --check` — aprovado. Diff conferido: a definição de metadata, os dois pontos do teste e esta seção estão integralmente contemplados na tabela. Nenhuma outra alteração funcional foi realizada.

## Mapa preciso de alterações — ProductionView e métricas Supabase

Análise anterior à implementação: ProductionView recebia history de App e usava calculateMetrics/classifyOperationForMetrics sobre SearchHistoryItem. Exibia Produtos Processados (soma de cadastros/entradas), Novos Criados, Reaproveitados, Usados Criados, Pesquisas, produção individual por usuário e auditoria de desenvolvimento. Os filtros eram Hoje (meia-noite local do navegador), 7 dias, 30 dias, Todos e operador. Não havia botão de atualização nem indicador visual de erros/unidades; erros eram calculados internamente. O seletor e os nomes usavam identidades mock. UserContext já fornece storeId, UUID real e operationEnvironment; somente admin/developer têm acesso à aba. Essa matriz permanece intacta.

Fonte única desta tela: public.operations, usando o cliente Supabase existente com Publishable Key e RLS vigente. Cada página filtra store_id e environment explicitamente. Admin lê production; Developer lê development, inclusive nos cartões principais e agrupamento. App mantém histórico/localStorage/CSV nas demais telas, sem importar registros antigos para o banco.

Data operacional: completed_at quando não nulo; created_at somente quando completed_at é nulo. O período é aplicado no SELECT antes da paginação. Hoje conserva o fuso do navegador; 7/30 dias são janelas móveis. Um limite superior capturado no início da leitura exclui operações futuras e é reutilizado nas páginas. A ordenação created_at/id estabiliza a paginação. São solicitadas páginas de 500, usando count exact e avanço pelo número efetivamente recebido, inclusive se o servidor limitar a resposta abaixo de 500. Falha em qualquer página descarta o resultado parcial. Não há snapshot transacional entre páginas; alterações concorrentes em registros existentes exigem nova abertura da tela para conferência.

Semântica: cartões comerciais e produção individual contam operações bem-sucedidas, uma por cadastro/entrada; Produtos Processados = Novos Criados + Reaproveitados + Usados Criados. A classificação exige operation_type e condition coerentes, com status success. Erros são status error ou operation_type operation_error; pending não gera produção. metadata.registrationMode não participa da classificação, preservando o Usado antigo com valor incorreto. Pesquisas conta somente isbn_search com status success, inclusive consulta normal sem livro. operation_error com metadata.flow isbn_search conta como erro, sem entrar em Pesquisas, preservando a separação visual anterior. Erros continuam calculados internamente, sem inventar cartão novo.

Unidades movimentadas aparecem como informação complementar no cartão existente. Somente operações comerciais bem-sucedidas somam metadata.quantity: inteiro numérico positivo seguro. Quantidade ausente, texto, zero, negativa, fracionária ou inválida usa 1, coerente com uma entrada/exemplar comercial. Pesquisas e erros somam zero unidades, independentemente da quantidade no metadata.

Usuários são agrupados e filtrados exclusivamente por user_id real. profiles/display_name é consultado em lotes de até 100 IDs sob o RLS atual; nomes indisponíveis usam o UUID integral. Sem user_id, a operação continua no consolidado, sem atribuição individual. Como operations não fornece papel e esta tarefa não muda gestão de usuários, a etiqueta individual agora diz Usuário, sem inferir admin/operator. A possibilidade de leitura dos nomes dos demais usuários no banco real não foi homologada; se o RLS negar ou omitir perfis, o UUID permanece visível e as métricas continuam válidas.

Estados: loading e erro ocultam números anteriores; sucesso sem dados informa ausência no período/operador. Falha exibe texto fixo amigável, sem mensagem bruta nem fallback local. Entrada na aba e alteração de período/conta/loja/ambiente carregam os dados; filtro de usuário é local ao resultado já lido. Cleanup cancela a requisição e ignora respostas atrasadas. Rerenders comuns não recarregam. Sem Realtime. Layout, cartões e controles existentes foram preservados, com ajustes de texto necessários à fonte real e ao ambiente.

Validações: `node --test tests/production.test.mjs tests/operations.test.mjs` — 28 testes aprovados (15 novos e 13 anteriores); comando isolado dos novos testes: `node --test tests/production.test.mjs`. `npm.cmd run lint` — aprovado. `npm.cmd run build` — aprovado, com o aviso de chunk JavaScript acima de 500 kB após minificação. `git diff --check` — aprovado. Os testes executam serviço, métricas e componente reais com SDK/hooks simulados; não acessam banco real nem substituem homologação visual.

Homologação após deploy: abrir Produção como Admin e conferir os registros reais da loja em production, inclusive o Usado antigo; abrir como Developer e conferir somente development; validar filtros de período/usuário, nomes permitidos pelo RLS e unidades. Não foi realizado deploy nesta tarefa. Autenticação, recuperação de senha, RBAC, banco/schema/RLS/triggers/migrations, gravação de operações, Novo/Usado, APIs comerciais/bibliográficas, Amazon, câmera, CSV e histórico local não foram alterados. audit_logs não foi implementado.

Referências técnicas: [Supabase — paginação por range](https://supabase.com/docs/reference/javascript/range) e [Supabase — filtros or](https://supabase.com/docs/reference/javascript/or).

Cada teste citado abaixo está em tests/production.test.mjs. As entradas dos testes registram seu nome completo e intervalo final. Imports necessários estão incluídos nas entradas de integração/tipos/harness correspondentes.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
| --- | --- | --- | --- | --- |
| Modelo de leitura e períodos | src/services/productionService.ts | ProductionPeriod / ProductionOperation / ProductionData | 1–27 | Tipos dos campos estruturados e resultado com nomes opcionais. Cobertura: SELECT isolates store and admin/production or developer/development. |
| Limites do período | src/services/productionService.ts | productionPeriodBounds | 29–37 | Calcula início e fim únicos, preservando períodos existentes. Cobertura: Period SELECT uses completed_at first and created_at only when completion is null. |
| Validação de contexto e mensagem segura | src/services/productionService.ts | loadProduction / failure | 39–47 | Rejeita loja inválida e ambiente desconhecido antes do SELECT. Cobertura: Read errors discard partial pages and invalid contexts never query. |
| SELECT isolado e filtro operacional de data | src/services/productionService.ts | loadProduction | 48–55 | Seleciona operations por loja/ambiente e período com precedência de completed_at. Cobertura: SELECT isolates store and admin/production or developer/development; Period SELECT uses completed_at first and created_at only when completion is null. |
| Paginação completa e isolamento defensivo | src/services/productionService.ts | loadProduction | 56–66 | Ordena, pagina com count exact, avança pelo tamanho real e rejeita páginas incompletas com erro. Cobertura: Pagination retains more than 1000 operations even with a smaller server cap; Defensive isolation excludes unexpected rows from another store/environment; Read errors discard partial pages and invalid contexts never query. |
| Nomes sob RLS existente | src/services/productionService.ts | loadProduction / callback de flatMap | 67–80 | Resolve profiles por UUID em lotes; falha opcional preserva UUID. Cobertura: Profiles resolve real UUIDs and unavailable names remain unresolved safely. |
| Conclusão e descarte de falha/cancelamento | src/services/productionService.ts | loadProduction | 81–84 | Entrega resultado completo ou erro fixo sem payload bruto. Cobertura: Read errors discard partial pages and invalid contexts never query; Late requests cannot replace a newer period or reveal previous-account data. |
| Classificação estruturada | src/utils/metrics.ts | classifyProductionOperation | 7–19 | Novo, entrada Novo, Usado, pesquisa e erro por tipo/condição/status; não usa registrationMode. Cobertura: Structured fields classify Novo, reused Novo and old Usado despite incorrect registrationMode; Invalid commercial quantities default to one; errors, pending and inconsistent fields do not inflate production. |
| Quantidade comercial | src/utils/metrics.ts | productionUnits | 21–26 | Soma quantidade válida, fallback 1 comercial e zero para consulta/erro. Cobertura: Invalid commercial quantities default to one; errors, pending and inconsistent fields do not inflate production. |
| Totais Supabase | src/utils/metrics.ts | calculateProductionMetrics | 28–40 | Conta operações e unidades separadamente, preservando as funções legadas/CSV. Cobertura: Structured fields classify Novo, reused Novo and old Usado despite incorrect registrationMode; Legacy CSV metrics stay unchanged. |
| Desacoplamento do histórico local | src/App.tsx | App / renderização da aba producao | 762–762 | Monta ProductionView sem history, mantendo o guard canViewProduction. Cobertura do componente sem history: ProductionView loads Supabase without localStorage and rerenders/user filters do not refetch; guard conferido pelo diff e TypeScript. |
| Imports de integração | src/components/ProductionView.tsx | ProductionView / imports | 6–11 | Importa serviço e métricas Supabase. Cobertura: ProductionView loads Supabase without localStorage and rerenders/user filters do not refetch. |
| Estado de leitura | src/components/ProductionView.tsx | ProductionView | 29–36 | Associa estado à conta/loja/ambiente/período. Cobertura: ProductionView loads Supabase without localStorage and rerenders/user filters do not refetch. |
| Carregamento e cancelamento | src/components/ProductionView.tsx | ProductionView / callback de useEffect / then / catch / cleanup | 38–46 | Carrega na montagem e mudanças de contexto, cancela e ignora conclusões atrasadas. Cobertura: Late requests cannot replace a newer period or reveal previous-account data; ProductionView empty period and period changes issue one new read. |
| Dados e filtro por UUID | src/components/ProductionView.tsx | ProductionView / callbacks de useMemo e filter | 48–55 | Usa somente dados de sucesso do contexto ativo e calcula métricas do usuário escolhido. Cobertura: Real UUID grouping and user filter keep equal display names separate; ProductionView developer only displays development and UUID fallback. |
| Agrupamento real por usuário | src/components/ProductionView.tsx | ProductionView / callback userBreakdown de useMemo e map | 57–68 | Agrupa UUIDs sem nomes mock e reaproveita métricas estruturadas. Cobertura: Real UUID grouping and user filter keep equal display names separate. |
| Texto do ambiente ativo | src/components/ProductionView.tsx | ProductionView | 90–91 | Identifica métricas development no cabeçalho. Cobertura: ProductionView developer only displays development and UUID fallback. |
| Opções reais do filtro | src/components/ProductionView.tsx | ProductionView / callback userBreakdown.map | 113–113 | Substitui duas identidades mock por usuários reais com atividade. Cobertura: Real UUID grouping and user filter keep equal display names separate. |
| Loading, erro, vazio e abertura do bloco de sucesso | src/components/ProductionView.tsx | ProductionView | 168–171 | Renderiza os estados e mostra métricas apenas em sucesso. Cobertura: ProductionView read failure shows safe error without local metrics or partial success; ProductionView empty period and period changes issue one new read. |
| Fechamento do bloco de sucesso | src/components/ProductionView.tsx | ProductionView | 378–378 | Encerra a renderização condicional dos cartões e agrupamento. Cobertura: ProductionView read failure shows safe error without local metrics or partial success. |
| Unidades no cartão existente | src/components/ProductionView.tsx | ProductionView | 189–189 | Exibe soma das unidades sem mudar contagem de operações. Cobertura: ProductionView loads Supabase without localStorage and rerenders/user filters do not refetch. |
| Etiqueta individual sem papel inventado | src/components/ProductionView.tsx | ProductionView / callback userBreakdown.map | 295–295 | Usa Usuário em vez de inferir papel por identidade mock. Cobertura: ProductionView developer only displays development and UUID fallback. |
| Título de auditoria development | src/components/ProductionView.tsx | ProductionView | 344–344 | Remove referência exclusiva a mocks no título. Cobertura: ProductionView developer only displays development and UUID fallback. |
| Origem da auditoria development | src/components/ProductionView.tsx | ProductionView | 373–373 | Identifica o registro no Supabase. Cobertura: ProductionView developer only displays development and UUID fallback. |
| Harness de compilacao e dependencias isoladas | tests/production.test.mjs | compile | 1–27 | Compila codigo real via esbuild e substitui apenas SDK, hooks e icones; exercitado pelos testes deste arquivo. |
| Factories e dados de teste | tests/production.test.mjs | service / metrics / component / row | 29–40 | Instancia modulos reais e fabrica operations com UUIDs e campos estruturados; exercitado pelos testes deste arquivo. |
| SDK simulado paginado | tests/production.test.mjs | sdk / from / query / then / respond | 42–74 | Simula filtros, ordenacao, contagem, limites, perfis, erros e respostas atrasadas; exercitado pelos testes de SELECT e paginacao. |
| Flush de tarefas assincronas | tests/production.test.mjs | flush | 154–154 | Aguarda conclusoes e rerenders no harness; exercitado pelos testes ProductionView. |
| Harness do componente real | tests/production.test.mjs | mount / hooks / render / nodes / text / unmount | 156–178 | Executa componente com cleanup, deps e localStorage proibido; exercitado pelos testes ProductionView. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "SELECT isolates store and admin/production or developer/development" | 76–86 | Cobre especificamente: SELECT isolates store and admin/production or developer/development. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Defensive isolation excludes unexpected rows from another store/environment" | 88–91 | Cobre especificamente: Defensive isolation excludes unexpected rows from another store/environment. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Pagination retains more than 1000 operations even with a smaller server cap" | 93–100 | Cobre especificamente: Pagination retains more than 1000 operations even with a smaller server cap. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Period SELECT uses completed_at first and created_at only when completion is null" | 102–113 | Cobre especificamente: Period SELECT uses completed_at first and created_at only when completion is null. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Structured fields classify Novo, reused Novo and old Usado despite incorrect registrationMode" | 115–124 | Cobre especificamente: Structured fields classify Novo, reused Novo and old Usado despite incorrect registrationMode. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Invalid commercial quantities default to one; errors, pending and inconsistent fields do not inflate production" | 126–135 | Cobre especificamente: Invalid commercial quantities default to one; errors, pending and inconsistent fields do not inflate production. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Profiles resolve real UUIDs and unavailable names remain unresolved safely" | 137–144 | Cobre especificamente: Profiles resolve real UUIDs and unavailable names remain unresolved safely. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Read errors discard partial pages and invalid contexts never query" | 146–152 | Cobre especificamente: Read errors discard partial pages and invalid contexts never query. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "ProductionView loads Supabase without localStorage and rerenders/user filters do not refetch" | 180–194 | Cobre especificamente: ProductionView loads Supabase without localStorage and rerenders/user filters do not refetch. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "ProductionView developer only displays development and UUID fallback" | 196–203 | Cobre especificamente: ProductionView developer only displays development and UUID fallback. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "ProductionView read failure shows safe error without local metrics or partial success" | 205–212 | Cobre especificamente: ProductionView read failure shows safe error without local metrics or partial success. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "ProductionView empty period and period changes issue one new read" | 214–221 | Cobre especificamente: ProductionView empty period and period changes issue one new read. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Late requests cannot replace a newer period or reveal previous-account data" | 223–237 | Cobre especificamente: Late requests cannot replace a newer period or reveal previous-account data. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Legacy CSV metrics stay unchanged" | 239–241 | Cobre especificamente: Legacy CSV metrics stay unchanged. |
| Teste automatizado da migracao | tests/production.test.mjs | teste "Real UUID grouping and user filter keep equal display names separate" | 243–259 | Cobre especificamente: Real UUID grouping and user filter keep equal display names separate. |
| Documentacao da migracao | RELATORIO_CODEX.md | secao "Mapa preciso de alterações — ProductionView e métricas Supabase" | 210–280 | Registra analise, regras, limites, validacoes e mapa exato da tarefa; conferencia por leitura final e diff, sem teste automatizado especifico de documentacao. |

## Mapa preciso de alterações — ProductionView e métricas Supabase

Reconferência solicitada em 02/10/2026, no workspace C:\Desenvolv\isbn: a implementação está em disco como diff pendente, incluindo productionService.ts e production.test.mjs ainda não rastreados pelo Git. A frase da linha 193 descreve a etapa histórica de gravação de operações; não representa o código atual. O mapa completo nas linhas 210–280 documenta cada ponto funcional e teste do diff de migração e foi preservado integralmente. Nesta reconferência não foi necessária nova alteração funcional.

Diagnóstico atual: App monta ProductionView sem history; o componente carrega operations via loadProduction, com loja e ambiente de UserContext, e calcula métricas estruturadas via calculateProductionMetrics. A função calculateMetrics legada continua atendendo histórico/CSV e não é a função usada por Produção. UserContext e suas permissões permanecem sem diff.

Validações reexecutadas: `node --test tests/production.test.mjs tests/operations.test.mjs` — 28 aprovados; `npm.cmd run lint` — aprovado; `npm.cmd run build` — aprovado, warning de bundle JavaScript de 1.134,00 kB acima de 500 kB; `git diff --check` — aprovado. Também conferidos os novos arquivos com `git diff --no-index --check -- NUL src/services/productionService.ts` e `git diff --no-index --check -- NUL tests/production.test.mjs`. Nenhum banco real foi acessado; nomes não autorizados pelo RLS continuam como UUID. Deploy/homologação real não foram realizados.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
| --- | --- | --- | --- | --- |
| Registro desta reconferência | RELATORIO_CODEX.md | seção "Mapa preciso de alterações — ProductionView e métricas Supabase" (reconferência) | 282–292 | Documenta diagnóstico em disco, diff pendente e validações reexecutadas. Sem teste automatizado específico para documentação; conferência por leitura final e diff. |

## Mapa preciso de alterações — Proteção do Modo Teste

Correção pontual em 04/10/2026, partindo de main em 3aa0939d7146d89069e6b4f1b8c118d77eed83f7, com working tree inicialmente limpa. Causa: controles de simulação e handleModeChange não verificavam isDeveloper; o efeito de restauração sozinho não impedia mudanças manuais posteriores.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
| --- | --- | --- | --- | --- |
| Guard da alteração manual | src/components/magazord/MagazordStatusCard.tsx | MagazordStatusCard / handleModeChange | 87–91 | Não-developer restaura auto no serviço (memória/localStorage) e estado do componente, retornando antes da mudança solicitada e onRetryCheck. Cobertura: testes admin/operator de chamada direta. |
| Restrição do botão Modo Teste | src/components/magazord/MagazordStatusCard.tsx | MagazordStatusCard / botão de alternância | 198–210 | Renderiza somente quando isDeveloper. Cobertura: testes das três roles. |
| Restrição do alerta com retorno manual | src/components/magazord/MagazordStatusCard.tsx | MagazordStatusCard / alerta de modo forçado | 214–214 | Alerta e botão de retorno manual disponíveis somente para developer. Cobertura: ausência de botões de mudança para admin/operator. |
| Restrição do painel de opções | src/components/magazord/MagazordStatusCard.tsx | MagazordStatusCard / painel de simulação | 234–234 | Exige isDeveloper mesmo com showConfig previamente aberto. Cobertura: testes admin/operator com estado de painel aberto. |
| Harness sem dependências novas | tests/magazordMode.test.mjs | output / nodes / setup | 1–71 | Compila componente real em memória com esbuild, captura handler privado apenas no bundle de teste e usa serviço mock real com localStorage controlado; não altera código de produção para expor handler. |
| Preservação do developer | tests/magazordMode.test.mjs | teste Developer keeps manual controls, simulation options and local persistence | 73–94 | Verifica controle, opções existentes, persistência, estado e nova checagem após mudanças. |
| Bloqueio de admin/operator | tests/magazordMode.test.mjs | testes parametrizados hidden controls, persisted forced mode reset and direct handler blocked | 96–123 | Verifica controles ocultos, restauração de persistência/estado para auto, handler direto sem retry e transição de developer para não-developer. |
| Registro da correção | RELATORIO_CODEX.md | seção Mapa preciso de alterações — Proteção do Modo Teste | 294–311 | Acrescenta causa, mapa exato, validações e limites, preservando o histórico. Conferência por leitura e diff. |

Validações: `node --test tests/magazordMode.test.mjs tests/operations.test.mjs tests/production.test.mjs` — 31 aprovados; `npm.cmd run lint` — aprovado; `npm.cmd run build` — aprovado, com aviso existente de bundle acima de 500 kB (1.134,06 kB); `git diff --check` e verificação do novo teste com `git diff --no-index --check -- NUL tests/magazordMode.test.mjs` — sem erros de whitespace. `npm run lint/build` inicialmente bloqueados pelo PowerShell (npm.ps1); executados via npm.cmd sem alterar política do sistema. Conferidos git status, git diff --stat e git diff.

Persistência e opções do serviço permanecem inalteradas; o efeito existente continua restaurando auto ao carregar como admin/operator. Nenhuma alteração em UserContext, Auth, banco/RLS, operations, ProductionView/métricas, histórico/CSV, consultas ISBN ou regras Novo/Usado/reaproveitamento. audit_logs não implementado. Sem commit/push. Testes isolados não substituem homologação visual: conferir Modo Teste como developer e ausência dos controles/retorno a auto como admin/operator após modo forçado persistido.

## Mapa preciso de alterações — Aplicação confirmada do Modo Teste

Em 04/10/2026, partindo do diff pendente das etapas anteriores: Configurações e Consultar aplicavam imediatamente cada opção. Agora escolher uma opção altera somente selectedMode, um estado React local; Aplicar confirma a alteração. Modo ativo mostra currentMode, lido do serviço, e Aplicar fica desabilitado quando não existe diferença efetiva entre os dois modos. Nenhum botão Salvar foi acrescentado.

A regra de seleção/aplicação foi concentrada em useMagazordTestMode, utilizado pelos dois controles, preservando os estilos e ações operacionais do card. O atalho de Auto em Consultar passou a selecionar Auto e abrir o painel para confirmação. Somente uma aplicação efetiva dispara a nova consulta e limpa a mensagem de vinculação de estoque, como ocorria anteriormente na mudança imediata. A configuração efetiva continua no mesmo magazordMockService e na chave sebo_magazord_sim_config_v2; seleções pendentes não são persistidas e são descartadas ao desmontar. Aliases legados permanecem equivalentes sem regravação automática.

Developer vê os controles e pode selecionar/aplicar. Admin/operator continuam sem botão/painel; o efeito por perfil e os guards de seleção/aplicação restauram auto, inclusive nas chamadas diretas aos handlers e na troca de perfil com painel aberto. A proteção foi centralizada, não removida. App/activeTab e SettingsView/activeSubTab não foram alterados: F5 continua iniciando em Consultar. Auth, UserContext, banco/RLS, serviço de simulação, operations, ProductionView/métricas, histórico/CSV e regras ISBN/Novo/Usado permanecem sem alteração nesta etapa; audit_logs não implementado. Sem commit/push.

Validações: `node --test tests/magazordMode.test.mjs tests/operations.test.mjs tests/production.test.mjs` — 40 aprovados (12 magazordMode, 13 operations, 15 production); `npm.cmd run lint` — aprovado; `npm.cmd run build` — aprovado, com aviso de bundle acima de 500 kB (1.136,46 kB); `git diff --check` — sem erros de whitespace. Os arquivos novos também foram conferidos por `git diff --no-index --check -- NUL <arquivo>`, incluindo o hook compartilhado.

Os testes usam os componentes e o serviço reais, hooks/JSX controlados e localStorage em memória, contando cada chamada efetiva e gravação; a captura dos handlers ocorre somente no bundle de teste. A recarga é simulada por nova instância do módulo/serviço com a mesma persistência. Não foi realizada homologação visual no navegador nem acesso ao banco real nesta etapa.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
| --- | --- | --- | --- | --- |
| Opções, rótulos e compatibilidade | src/components/magazord/useMagazordTestMode.ts | magazordModeOptions / normalizeMode / getMagazordModeLabel | 5–22 | Mantém os seis modos visíveis e reconhece os aliases legados sem persistência adicional. |
| Estados de modo e seleção pendente | src/components/magazord/useMagazordTestMode.ts | useMagazordTestMode | 24–29 | Inicializa currentMode pelo serviço, selectedMode local e comparação que habilita Aplicar. |
| Restauração e proteção por perfil | src/components/magazord/useMagazordTestMode.ts | resetRestrictedMode / efeito por isDeveloper | 31–46 | Restaura auto no serviço e nos estados, fecha o painel e relê o serviço para developer. |
| Sincronização do resultado do catálogo | src/components/magazord/useMagazordTestMode.ts | efeito por syncKey | 48–54 | Relê o modo efetivo quando o resultado muda, preservando uma escolha pendente. |
| Seleção local protegida | src/components/magazord/useMagazordTestMode.ts | selectMode | 56–62 | Verifica developer e altera apenas selectedMode; não aplica nem persiste a escolha. |
| Aplicação confirmada protegida | src/components/magazord/useMagazordTestMode.ts | applyMode | 64–77 | Verifica developer, ignora reaplicação do mesmo modo, grava pelo serviço, relê currentMode e executa callback após mudança efetiva. |
| Controle em Configurações | src/components/magazord/MagazordTestMode.tsx | MagazordTestMode | 1–40 | Usa o hook compartilhado, exibe Modo ativo, destaca selectedMode e oferece somente Aplicar, condicionado à diferença pendente. |
| Integração do card de Consultar | src/components/magazord/MagazordStatusCard.tsx | imports / useMagazordTestMode / callback onApplied | 6; 13–14; 64–68 | Substitui a lógica duplicada pelo hook e mantém nova consulta/limpeza de mensagem somente após Aplicar. |
| Atalho de Auto com confirmação | src/components/magazord/MagazordStatusCard.tsx | botão Selecionar Padrão (Auto) | 174–180 | Seleciona Auto e abre o painel; não altera o modo efetivo antes de Aplicar. |
| Painel de Consultar | src/components/magazord/MagazordStatusCard.tsx | painel protegido / opções / botão Aplicar | 185–281 | Mantém guard developer, exibe Modo ativo, destaca apenas selectedMode e adiciona Aplicar desabilitado sem pendência. |
| Harness unificado das duas telas | tests/magazordMode.test.mjs | output / setupView / assertSelection | 1–166 | Compila componentes e hook reais com um único serviço; controla hooks, perfis, persistência e contadores de chamadas/gravações. |
| Fluxo developer e Auto | tests/magazordMode.test.mjs | testes parametrizados developer selects locally | 168–214 | Confere seleção sem escrita/chamada/retry, aplicação efetiva, indicação textual, destaque único, botão desabilitado e Auto pelo mesmo fluxo nas duas telas. |
| Leitura inicial e aliases | tests/magazordMode.test.mjs | testes parametrizados initial mode | 216–236 | Confere todos os modos iniciais, aliases e padrão sem configuração salva, sem gravação na montagem ou reaplicação direta. |
| Persistência e descarte de pendência | tests/magazordMode.test.mjs | testes parametrizados only applied selection survives | 238–267 | Confere navegação entre os controles, remontagem e nova instância do serviço; só o modo aplicado sobrevive. |
| Bloqueio admin/operator | tests/magazordMode.test.mjs | testes parametrizados has no controls | 269–312 | Confere controles ausentes, auto efetivo/persistido, chamadas diretas de seleção/aplicação bloqueadas e troca de perfil com escolha pendente. |
| Atalho e atualização do catálogo | tests/magazordMode.test.mjs | testes consultar Auto alert shortcut / catalog refresh | 314–332; 334–352 | Confere confirmação de Auto no atalho e preservação da seleção pendente durante atualização do resultado. |
| Documentação final desta etapa | RELATORIO_CODEX.md | seção Aplicação confirmada do Modo Teste | 313–343 | Acrescenta comportamento, escopo, validações, limites e mapa exato, preservando todo o histórico anterior. |

## Mapa preciso de alterações — Exclusão das simulações do Histórico

Em 04/10/2026, com working tree inicialmente limpa, foi aplicada a regra somente para novas ações. Nenhum registro antigo foi apagado. Sem commit/push.

Fonte do Histórico: estado history de App e localStorage na chave sebo_isbn_history_v1, compartilhados pelo Histórico Recente, aba Histórico e exportação CSV. Encontrados quatro pontos de criação: consulta encontrada, consulta sem resultado/erro bibliográfico, reaproveitamento de Novo e cadastro Novo/Usado; também foi protegida a atualização do resultado Magazord. A carga inicial/dataset canônico e a limpeza manual existentes foram preservadas.

Fonte de verdade: magazordMockService.getSimulationConfig().mode, sem alteração no serviço e sem nova persistência. updateOperationalHistory permite a gravação somente se o modo aplicado na origem da ação e o modo atual forem auto. Os handlers assíncronos capturam o modo antes do await; ProductRegistrationForm encaminha o modo do início do envio ao callback de sucesso, impedindo que uma conclusão tardia em Auto registre uma ação iniciada em modo forçado. Nenhuma decisão depende de isDeveloper.

Auto continua registrando consultas, erros bibliográficos, cadastros e reaproveitamento, com deduplicação imediata e limite de 50 itens mantidos. Modos forçados não criam entradas nem alteram resultados anteriores no Histórico, inclusive retries sobre ISBNs já presentes. Os fluxos de resultado, estoque e cadastro continuam funcionando. saveOperation permanece independente da supressão; operationsService e a atribuição de development pelo banco não foram alterados. Auth, UserContext, roles, banco/RLS/schema, ProductionView, métricas, regras Novo/Usado, navegação/F5 e CSV permanecem sem alteração. audit_logs não implementado.

Validações: node --test tests/magazordMode.test.mjs tests/operations.test.mjs tests/production.test.mjs tests/history.test.mjs — 70 aprovados (12 magazordMode, 13 operations, 15 production, 30 history). Inclui controles/aplicação pendente, bloqueio admin/operator, todos os modos visíveis, aliases e force_used_not_found, erros, cadastro real pelo formulário, reaproveitamento, retorno a Auto, conclusões assíncronas e independência de operations. npm.cmd run lint — aprovado; npm.cmd run build — aprovado, com aviso existente de bundle acima de 500 kB (1.136,77 kB). git diff --check — aprovado; arquivo novo conferido também com git diff --no-index --check -- NUL tests/history.test.mjs, sem erro de whitespace. Conferidos git status, git diff --stat e git diff, incluindo o arquivo novo por diff --no-index.

Regressão existente do histórico/CSV: runCanonicalMetricsRegressionTests de src/utils/metrics.test.ts — quatro cenários aprovados (global, João, proprietário e cenário limpo), compilados em memória com esbuild já instalado. A execução inicial via node --import tsx falhou no ambiente ao chamar uv_os_get_passwd (ENOMEM); a execução via esbuild não exigiu mudança de dependências nem de permissões.

Limites de validação: componentes, formulário, mock Magazord e operationsService reais executados com hooks/JSX, requisições bibliográficas, timers e respostas Supabase controlados. Não foi acessado banco real nem feita homologação visual. Os testes confirmam que os INSERTs seguem acontecendo sem override de environment/user_id; o isolamento development/production permanece coberto pela suíte existente. Git status final: modificados RELATORIO_CODEX.md, src/App.tsx, src/components/magazord/ProductRegistrationForm.tsx e tests/operations.test.mjs; novo tests/history.test.mjs.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
| --- | --- | --- | --- | --- |
| Supressão central na fonte | src/App.tsx | updateOperationalHistory / MagazordSimulationMode | 37; 61–68 | Usa o getter existente e bloqueia o setter antes de criar/atualizar registros quando a origem ou o modo atual forem forçados. |
| Proteção do resultado Magazord | src/App.tsx | runMagazordCheck | 108–112; 121–142 | Captura/recebe o modo aplicado e protege o enriquecimento de registros anteriores; o resultado em tela continua sendo atualizado. |
| Consulta encontrada | src/App.tsx | handleSearch | 161; 203–220; 231 | Captura o modo antes da consulta bibliográfica, protege a inserção e repassa a origem à checagem; operations segue fora do guard. |
| Consulta sem resultado/erro | src/App.tsx | handleSearch | 257–265 | Protege a entrada erro_consulta; mantém mensagem e gravação independente de operations. |
| Reaproveitamento comercial Novo | src/App.tsx | handleLinkStock | 335; 392–400 | Captura o modo antes da vinculação e suprime somente a gravação de histórico, mantendo saldo/resultado/operations. |
| Cadastro Novo/Usado concluído | src/App.tsx | handleSuccessRegistration | 414–418; 444–452 | Recebe o modo de origem do formulário, com getter como padrão, e protege a entrada de cadastro sem interromper o fluxo ou operations. |
| Origem do envio assíncrono | src/components/magazord/ProductRegistrationForm.tsx | ProductRegistrationFormProps / handleSubmit | 12; 38; 117; 129 | Acrescenta argumento opcional de modo ao callback, lendo o serviço no início do envio e encaminhando o valor após o await. |
| Compatibilidade da suíte existente | tests/operations.test.mjs | dependencies / magazord | 125 | Mock existente passa a oferecer getSimulationConfig em Auto; assertions e comportamento de operations foram preservados. |
| Harness de integração sem framework novo | tests/history.test.mjs | output / setup / forcedModes | 1–166 | Compila os módulos reais em memória; controla localStorage, respostas Supabase, hooks e timers, e verifica fonte persistida e fonte exibida. |
| Developer em Auto | tests/history.test.mjs | teste Developer + Auto | 168–180 | Confere registro normal, resultado Magazord e compartilhamento entre as duas telas de Histórico. |
| Todos os modos forçados | tests/history.test.mjs | testes parametrizados Developer + mode | 182–199 | Oito modos, incluindo aliases: zero gravações, registros antigos intocados, resultado/erro correto e INSERT independente de operations. |
| Consulta sem resultado/erro bibliográfico | tests/history.test.mjs | teste Auto keeps no-result | 201–215 | Compara Auto e modos forçados com 404, 500 e FALHA_CONEXAO, preservando os tipos de operations. |
| Cadastro completo Novo/Usado | tests/history.test.mjs | testes parametrizados registration | 217–235 | Envia pelo formulário real, verifica confirmação e banco simulado, histórico conforme modo e operations corretas. |
| Reaproveitamento Novo | tests/history.test.mjs | testes parametrizados Existing Novo stock reuse | 237–250 | Confere saldo, persistência no catálogo e operations em Auto/Novo Encontrado/Múltiplos Resultados. |
| Erro forçado de cadastro | tests/history.test.mjs | teste Forced registration failure | 252–261 | Erro real do mock em force_error não cria histórico; callback mantém operation_error. |
| Retorno a Auto e fonte aplicada | tests/history.test.mjs | teste Applied Auto resumes history | 263–274 | Nova consulta volta a registrar após resetModeToAuto; valor externo ao serviço não governa o guard. |
| Retry forçado sobre histórico anterior | tests/history.test.mjs | teste A forced catalog retry cannot alter | 276–286 | Verifica que a tela muda, mas a entrada Auto anterior e a contagem de operações permanecem preservadas. |
| Trocas de modo durante ações assíncronas | tests/history.test.mjs | testes lookup/retry/stock/registration finishing | 288–336 | Verifica consulta forçada concluída em Auto, Auto concluída em modo forçado, retry tardio e conclusões de estoque/cadastro após Auto. |
| Inicialização e regras legadas de Auto | tests/history.test.mjs | testes History initialization / Auto retains | 338–357 | Preserva dataset inicial em modo forçado, deduplicação imediata e limite de 50 em Auto sem suprimir operations. |
| Erros fatais e independência de operations | tests/history.test.mjs | teste Fatal bibliographic and stock errors | 359–370 | Falhas bibliográfica e de vinculação mantêm operation_error sem gravação de histórico em modo forçado. |
| Documentação desta etapa | RELATORIO_CODEX.md | seção Exclusão das simulações do Histórico | 345–383 | Acrescenta diagnóstico, decisões, cobertura, validações, limites e mapa com linhas finais, preservando integralmente o conteúdo anterior. |

## Mapa preciso de alterações — Histórico de Testes do Developer

Em 04/10/2026, partindo do diff local da etapa anterior, a regra definitiva substitui a supressão completa descrita nas linhas 345–383: simulações agora são registradas no mesmo histórico, classificadas e visíveis somente para developer. Todo o relatório anterior foi preservado, sem commit/push.

Campo escolhido: SearchHistoryItem.historyKind?: 'operational' | 'test'. Nas quatro criações atuais (consulta encontrada, consulta sem resultado/erro bibliográfico, reaproveitamento Novo e cadastro Novo/Usado), o valor é definido pelo actionMode capturado na origem: auto gera operational; qualquer modo forçado, incluindo aliases, gera test. O setter não suprime mais entradas. A captura antes do await e o repasse do modo pelo formulário da etapa anterior foram mantidos, sem consultar o modo final para reclassificar a conclusão.

Compatibilidade: entradas sem historyKind continuam operacionais/legadas, inclusive se contiverem userRole developer ou operationEnvironment development. Não há inferência retroativa, migração nem limpeza automática. A checagem Magazord atualiza somente consultas do ISBN com classificação compatível com a origem da checagem, preservando o campo original; retries de teste não alteram consultas operacionais, e retries Auto não alteram consultas test. No Simular Erro, a consulta fica registrada como test e a falha continua sendo exibida no card. Os callbacks de erro de cadastro/estoque e suas operations seguem o comportamento existente.

Visibilidade: visibleHistory em App entrega todo o histórico ao developer e remove entradas test para admin/operator antes da renderização. O mesmo dataset alimenta Histórico Recente, aba Histórico, historyCount do Header e exportação CSV. O badge âmbar discreto TESTE fica junto ao título de entradas test no componente compartilhado SearchHistoryGroup, independente da presença de status Magazord. CSV mantém as 13 colunas, ordem, formatos e nome de arquivo existentes; apenas o dataset exportado passa de history bruto para visibleHistory.

Deduplicação: preserva ISBN, pesquisa_isbn e janela de três segundos, acrescentando a equivalência da classificação (legado equivale a operational) para não descartar uma consulta operacional imediatamente posterior ao teste do mesmo ISBN. O limite continua em 50 entradas no histórico bruto compartilhado. A chave sebo_isbn_history_v1, carga inicial/dataset canônico, limpeza manual de todo o histórico, F5, navegação e persistência Magazord foram preservados. Nenhum segundo histórico, aba ou filtro novo foi criado.

Operations: todas as chamadas saveOperation e operationsService permanecem independentes de historyKind/visibleHistory; environment continua sendo atribuído pela infraestrutura existente (developer/development, produção/production), sem override no INSERT. Nenhuma alteração nesta etapa em Auth, UserContext, roles, banco/RLS/schema, ProductionView, métricas, regras Novo/Usado, Modo Teste/Aplicar ou mock Magazord. audit_logs não implementado.

Validações: node --test tests/magazordMode.test.mjs tests/operations.test.mjs tests/production.test.mjs tests/history.test.mjs — 80 aprovados (12 magazordMode, 13 operations, 15 production, 40 history). runCanonicalMetricsRegressionTests de src/utils/metrics.test.ts executado via esbuild em memória, já instalado — quatro cenários de histórico/CSV aprovados. npm.cmd run lint — aprovado; npm.cmd run build — aprovado, aviso existente de bundle acima de 500 kB (1.137,21 kB). git diff --check e verificação do arquivo novo com git diff --no-index --check -- NUL tests/history.test.mjs — sem erros de whitespace. Conferidos git status, git diff --stat e git diff, incluindo o novo teste.

Limites e estado final: módulos reais de App, SearchHistoryGroup, formulário, mock Magazord e operationsService testados com hooks/JSX, timers, requisições bibliográficas, DOM de download e respostas Supabase controlados; não houve homologação visual nem acesso ao banco real. Git status: modificados RELATORIO_CODEX.md, src/App.tsx, src/components/SearchHistoryGroup.tsx, src/components/magazord/ProductRegistrationForm.tsx, src/types.ts e tests/operations.test.mjs; novo tests/history.test.mjs. Os diffs do formulário e do mock de operations são herdados da etapa anterior e foram mantidos.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
| --- | --- | --- | --- | --- |
| Classificação opcional compatível | src/types.ts | SearchHistoryItem.historyKind | 181–182 | Adiciona operational/test; ausência do campo significa legado operacional, sem alteração dos dados persistidos antigos. |
| Fonte filtrada por perfil | src/App.tsx | visibleHistory | 61–63 | Developer recebe history completo; admin/operator recebem somente entradas que não são test. Substitui o helper anterior de supressão. |
| Classificação da consulta encontrada | src/App.tsx | handleSearch / newItem | 157; 186; 229 | Mantém captura do modo na origem, classifica a nova consulta e repassa a origem à checagem assíncrona. |
| Classificação da consulta sem resultado/erro | src/App.tsx | handleSearch / newItem | 245 | Persistência retomada em modo forçado com historyKind test; tipo erro_consulta e operations existentes preservados. |
| Atualização sem cruzar classificações | src/App.tsx | runMagazordCheck | 103–106; 120 | Getter/captura herdados; atualização exige classe compatível e preserva o campo original da consulta, inclusive sua ausência nos legados. |
| Deduplicação dentro da classificação | src/App.tsx | handleSearch / updater setHistory | 206 | Acrescenta comparação de classe à regra existente, tratando legado como operational e mantendo limite de 50 e persistência. |
| Reaproveitamento Novo classificado | src/App.tsx | handleLinkStock / auditItem | 334; 375 | Usa o modo capturado antes do await para gravar operational/test, mantendo estoque/resultado/operations. |
| Cadastro Novo/Usado classificado | src/App.tsx | handleSuccessRegistration / auditItem | 414–417; 428 | Retoma todas as gravações com a classe do início do envio; nenhuma reclassificação pelo modo na conclusão. |
| Preservação da origem do cadastro | src/components/magazord/ProductRegistrationForm.tsx | ProductRegistrationFormProps / handleSubmit | 38; 117; 129 | Alteração da etapa anterior mantida: lê o modo antes de criar o produto e encaminha ao callback de sucesso após o await. |
| CSV autorizado por perfil | src/App.tsx | handleExportHistoryCsv | 495; 513 | Verifica/exporta visibleHistory; não acrescenta colunas nem altera formatos existentes. |
| Contador e ambas as listagens | src/App.tsx | Header / SearchHistoryGroup | 598; 707; 766 | Todos recebem o mesmo dataset filtrado; registros test não entram no contador/lista de admin/operator. |
| Badge discreto de teste | src/components/SearchHistoryGroup.tsx | título do item / badge TESTE | 115–119 | Mostra TESTE junto ao título somente quando historyKind é test, inclusive em consultas sem status Magazord. |
| Compatibilidade da suíte de operations | tests/operations.test.mjs | dependencies / magazord | 125 | Getter Auto acrescentado na etapa anterior permanece; nenhum comportamento/assertion de operations alterado nesta etapa. |
| Harness integrado e download CSV | tests/history.test.mjs | output / setup | 1–181 | Acrescenta componente real de Histórico, captura do Blob CSV, troca de perfil e leitura de badges; mantém módulos/serviços reais em memória. |
| Auto e todos os modos forçados | tests/history.test.mjs | testes Developer + Auto / modos | 183–216 | Confere operational em Auto, test nos oito modos/aliases, legado não reclassificado e operations independentes. |
| Consultas sem resultado/erro | tests/history.test.mjs | teste No-result and bibliographic errors | 218–233 | Compara classificações em Auto e modos forçados com 404/500/FALHA_CONEXAO, mantendo operações correspondentes. |
| Cadastros Novo/Usado e reaproveitamento | tests/history.test.mjs | testes registration / Existing Novo stock reuse | 235–268 | Confere classes, confirmação pelo formulário real, persistência no catálogo, saldo e operations em Auto e modos forçados. |
| Erro simulado de cadastro | tests/history.test.mjs | teste Forced registration failure | 270–279 | Confere a consulta test preservada, falha mostrada pelo formulário e operation_error independente. |
| Retorno a Auto e retries isolados | tests/history.test.mjs | testes Applied Auto / Catalog retries | 281–311 | Confere classes distintas no mesmo ISBN, getter como fonte, atualização somente da classe correspondente e ausência de migração do legado. |
| Classificação durante mudanças assíncronas | tests/history.test.mjs | testes Lookup / retry / stock / registration | 313–364 | Origem test concluída em Auto e origem operational concluída em modo forçado permanecem na classe original; retry e operations preservados. |
| Inicialização, deduplicação e limite | tests/history.test.mjs | testes Canonical / Both classifications / immediate legacy | 366–397 | Preserva dataset legado, deduplicação em ambas as classes, equivalência do legado em Auto e limite compartilhado de 50 entradas. |
| Falhas fatais e operations | tests/history.test.mjs | teste Fatal bibliographic and stock errors | 399–411 | Mantém callbacks/operation_error e a consulta test sem alterar o fluxo existente das falhas. |
| Visibilidade, badge e CSV nas duas telas | tests/history.test.mjs | mixedHistory / countBadges / testes por role | 413–448 | Confere os três perfis, legado developer/development operacional, badge real, contador e CSV de 13 colunas somente com entradas autorizadas. |
| Troca de perfil e conjunto somente test | tests/history.test.mjs | testes Profile changes / admin/operator dataset | 450–476 | Filtra imediatamente sem excluir os dados; fonte vazia e exportação sem download quando todas as entradas são test. |
| Conclusão tardia após troca de perfil | tests/history.test.mjs | teste A test lookup completed after switching to admin | 478–494 | Persiste test pela origem e nunca entrega essa entrada ao histórico/contador de admin. |
| Limpeza manual preservada | tests/history.test.mjs | teste Manual clearing | 496–507 | Continua limpando o único histórico bruto, inclusive testes ocultos; nenhum registro de operations é criado por limpeza. |
| Documentação da regra definitiva | RELATORIO_CODEX.md | seção Histórico de Testes do Developer | 385–431 | Acrescenta regra vigente, diagnóstico, validações, limites e mapa de linhas finais, preservando integralmente todas as etapas anteriores. |

## Mapa preciso de alterações — Isolamento do Sandbox Magazord

Em 04/10/2026, sobre o diff local ainda pendente do Histórico de Testes do Developer, foi isolado o catálogo mock usado por simulações. Todas as seções anteriores do relatório foram preservadas integralmente. Sem commit/push.

Diagnóstico integral: antes desta correção havia um único catálogo Record<string, SimulatedRecord[]> por ISBN/EAN, lido pela chave sebo_magazord_simulated_db_v3 com fallback/migração em memória de sebo_magazord_simulated_db_v2. saveSimulatedDb escrevia ambos os nomes em toda mutação. O único estado duradouro em memória do serviço era config; os registros de catálogo eram desserializados por chamada, alterados localmente e persistidos. SimulatedRecord contém id, ean, Pai, Filho, condição, título, preço, estoque, descrição e registeredAt; SKU era derivado nas consultas.

Causa exata: Novo Encontrado devolvia uma resposta artificial com estoque fixo 3, sem registro próprio. addStockToExistingProduct lia o catálogo compartilhado e, ao não achar o produto, criava um fallback Novo com saldo 3 + quantidade, persistindo nas mesmas chaves consultadas por Auto. createProduct também inseria/atualizava Novo ou anexava Usado nesse catálogo único, independentemente do modo. checkProductByEan e createProduct verificavam this.config.mode somente após o await; addStock nem selecionava contexto. complementExistingProduct lia a mesma fonte, embora não persistisse alterações. Assim, dados exclusivos do teste passavam a aparecer em Auto.

Arquitetura: Auto preserva integralmente a fonte operacional sebo_magazord_simulated_db_v3 e a compatibilidade com sebo_magazord_simulated_db_v2, inclusive leitura de V2 em formato único e escrita simultânea dos dois nomes em mutações operacionais. Sandbox usa a nova chave sebo_magazord_sandbox_db_v1, com estrutura { modoCanônico: { isbn: SimulatedRecord[] } }. Cada cenário mantém seu próprio catálogo. force_existing compartilha force_new_found; force_not_found compartilha force_new_not_found. sebo_magazord_sim_config_v2 continua sendo apenas configuração. Não há cópia inicial do operacional, merge, promoção, migração destrutiva ou limpeza automática.

Fixtures: Novo Encontrado materializa somente no cenário sandbox um Novo com estoque 3; Usado/Edição Conhecida materializa um Usado de referência; Múltiplos materializa Novo com estoque 4 e dois Usados com estoque 1. Reconsultas reutilizam registros e seus saldos persistidos, sem sobrescrever alterações. O SKU opcional das fixtures é persistido junto com Pai/Filho/id no sandbox; registros operacionais anteriores continuam com a geração de SKU original. Múltiplos conserva status e composição Novo/Usado e agora incrementa seu saldo inicial 4 corretamente para 6 ao adicionar 2, em vez do antigo fallback 3 -> 5. Cenários Não Encontrado continuam forçando NOT_FOUND; cadastros realizados neles permanecem em seu namespace sandbox. Simular Erro mantém as falhas de consulta/cadastro sem mutação operacional.

Contexto assíncrono: getRecordsForEan, checkProductByEan, addStockToExistingProduct, createProduct e complementExistingProduct recebem actionMode opcional, cujo padrão captura o modo no início da chamada, antes do primeiro await. Todas as leituras/escritas dependentes recebem esse mesmo valor. App repassa o modo capturado antes da consulta bibliográfica, da vinculação e da conclusão do cadastro; o formulário usa a mesma captura para chamar createProduct e classificar o Histórico. Uma ação iniciada em teste continua no mesmo cenário sandbox após voltar a Auto; uma ação Auto continua operacional após ativar teste.

Perfis e exibição: captureActionMode em App consulta o modo para developer (incluindo Auto) e garante Auto a admin/operator; um efeito restaura a configuração persistida para Auto nesses perfis. UserContext/roles/Auth não foram alterados. As refs de perfil/contexto impedem resultados tardios de substituírem uma consulta atual de outro contexto e ocultam dados/error de sandbox ao trocar de perfil. O card também etiqueta a confirmação de estoque com a origem e só a mostra ao perfil/contexto autorizado; o fallback sem callback repassa o modo explicitamente. Isso evita tanto o vazamento de catálogo quanto uma confirmação visual antiga de estoque test.

Novo/Usado/estoque: incremento de Novo, criação/atualização de Novo e criação de cada exemplar Usado selecionam o dataset exclusivamente pelo contexto capturado. Pai/Filho/SKU, saldo, preço e descrição de sandbox não entram no operacional. Regras comerciais de incremento e independência dos exemplares Usados foram mantidas. complementExistingProduct segue sem mutação e agora lê somente o namespace correto. Reset/configuração alternam apenas modo; não copiam nem apagam catálogos. F5 recria o serviço e relê a mesma configuração e os dois estados persistidos separados. A nova chave facilita uma futura limpeza explícita, mas nenhum botão ou ação Limpar Sandbox foi implementado.

Preservações: SearchHistoryItem.historyKind, operational/test, legado operacional, badge TESTE, filtragem por perfil, contador, Histórico Recente/aba Histórico e CSV autorizado continuam funcionando; classificação de origem e datasets não foram substituídos. saveOperation/operationsService/INSERTs continuam independentes, sem user_id/environment manualmente adicionados; o ambiente permanece da infraestrutura existente. Sem alteração em banco/schema/RLS, ProductionView, métricas, API bibliográfica, navegação/F5, Amazon, audit_logs ou gestão de usuários.

Validações: node --test tests/magazordMode.test.mjs tests/operations.test.mjs tests/production.test.mjs tests/history.test.mjs tests/magazordIsolation.test.mjs — 108 aprovados (12 magazordMode, 13 operations, 15 production, 46 history, 22 magazordIsolation). A suíte nova reproduz o ISBN 9788528617931, testa leitura/escrita em ambos os sentidos de troca assíncrona, persistência/F5, V2 legado, aliases, estoque e identificadores, e instrumenta chaves lidas/escritas para confirmar isolamento. Integração cobre operador/developer no mesmo ISBN, cadastro admin/operator, resultado tardio e o card real com confirmação antiga/tardia. runCanonicalMetricsRegressionTests via esbuild em memória já instalado — quatro cenários de métricas/CSV aprovados. npm.cmd run lint e npm.cmd run build — aprovados; build com aviso existente de bundle acima de 500 kB (1.139,48 kB). git diff --check e verificações de whitespace dos dois arquivos novos via git diff --no-index --check -- NUL — sem erros. Conferidos git status, git diff --stat e git diff.

Limites e compatibilidade: validações isoladas usam o serviço e componentes reais, com hooks/JSX/timers/Supabase/DOM controlados; não houve nova homologação visual nem acesso a banco real. A correção impede novas contaminações. Registros que já estavam nas chaves operacionais, inclusive eventuais resíduos de testes anteriores sem origem identificável, foram preservados conforme solicitado e não são inferidos/removidos. Git status: modificados RELATORIO_CODEX.md, src/App.tsx, src/components/SearchHistoryGroup.tsx, src/components/magazord/MagazordStatusCard.tsx, src/components/magazord/ProductRegistrationForm.tsx, src/services/magazordMockService.ts, src/types.ts e tests/operations.test.mjs; novos tests/history.test.mjs e tests/magazordIsolation.test.mjs. Parte do diff é herdada das etapas anteriores.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
| --- | --- | --- | --- | --- |
| Chaves e estrutura dos datasets | src/services/magazordMockService.ts | constantes de storage / SimulatedRecord.sku / SimulatedCatalog / SandboxCatalogs | 36–39; 51; 55–56 | Mantém V3/V2/config existentes e acrescenta uma chave sandbox com namespaces por cenário e SKU opcional de fixture. |
| Aliases canônicos | src/services/magazordMockService.ts | normalizeMode | 89–93 | Aliases legados compartilham exatamente o dataset do cenário equivalente. |
| Leitura da raiz sandbox | src/services/magazordMockService.ts | getSandboxCatalogs | 95–103 | Lê somente a chave sandbox, validando objeto e retornando vazio em ausência/falha. |
| Seleção de fonte de catálogo | src/services/magazordMockService.ts | getSimulatedDb | 109–151 | Modos forçados leem somente o namespace sandbox; Auto conserva leitura/migração V3/V2 operacional. |
| Gravação com isolamento | src/services/magazordMockService.ts | saveSimulatedDb | 153–166 | Sandbox grava somente a nova chave e retorna; Auto grava V3/V2 sem consultar/copiar sandbox. |
| Fixtures persistentes do cenário | src/services/magazordMockService.ts | ensureSandboxFixtures | 169–196 | Materializa e reutiliza referências Novo/Usado/Múltiplos apenas no sandbox; preserva saldo e não copia o operacional. |
| Consulta direta/por Filho | src/services/magazordMockService.ts | getRecordsForEan | 201–203 | Usa o modo da origem em ambas as buscas, sem fallback entre datasets. |
| Checagem assíncrona e estoque reencontrado | src/services/magazordMockService.ts | checkProductByEan | 226–236; 244; 273; 303; 330 | Captura o modo antes do await; cenários encontrados usam fixtures persistidas, Auto usa somente o catálogo operacional e erro respeita a origem. |
| Incremento/reaproveitamento isolado | src/services/magazordMockService.ts | addStockToExistingProduct | 465–475; 509; 523 | Snapshot antes do await, fixture quando pertinente e leitura/escrita no mesmo contexto para atualização e fallback Novo. |
| Criação/atualização Novo e exemplares Usados | src/services/magazordMockService.ts | createProduct | 539; 543; 552; 588 | Erro, leitura, inserção/atualização e gravação usam a origem; regras comerciais existentes mantidas. |
| Complementação sem leitura cruzada | src/services/magazordMockService.ts | complementExistingProduct | 605–613 | Captura contexto no parâmetro e repassa à leitura após await; continua sem persistência. |
| Captura e autorização da origem na UI | src/App.tsx | currentUserRef / checkActionMode / captureActionMode / canShowActionResult | 60–68 | Preserva modo para developer e Auto para perfis restritos; checa perfil/modo atuais antes de exibir conclusão tardia. |
| Proteção da troca de perfil/F5 | src/App.tsx | canViewCheck / visibleMagazordCheck / efeito por role | 95–102 | Oculta resultado de sandbox para admin/operator e restaura configuração Auto sem apagar/copiar catálogos. |
| Consulta composta e estado tardio | src/App.tsx | runMagazordCheck / handleSearch | 123; 129–133; 161–164; 180 | Repassa origem bibliográfica à consulta mock; controla exibição sem interferir na classificação de histórico. |
| Vinculação sem contaminar saldo atual | src/App.tsx | handleLinkStock | 354; 357; 361; 376; 407–408 | Usa somente resultado autorizado, repassa contexto à mutação e impede atualização visual tardia sobre outro contexto. |
| Rechecagem pós-cadastro | src/App.tsx | handleSuccessRegistration | 440; 489–496 | Reconsulta no mesmo namespace da criação, controla resultado tardio e trata falha de atualização sem novo INSERT. |
| Props de resultado e contexto de cadastro | src/App.tsx | MagazordStatusCard / ProductRegistrationForm | 697; 699; 750 | Entrega somente resultado autorizado e a função de captura ao formulário. |
| Origem única de envio e histórico | src/components/magazord/ProductRegistrationForm.tsx | ProductRegistrationFormProps / handleSubmit | 36; 47; 119; 128; 131 | Captura na submissão e repassa o mesmo modo ao serviço e callback de sucesso. |
| Confirmação de estoque por contexto | src/components/magazord/MagazordStatusCard.tsx | stockLinkResult / stockLinkSuccess / handleLinkStockSubmit | 13; 58–62; 70–88 | Etiqueta origem na confirmação, oculta resultados de outro perfil/cenário e encaminha contexto no fallback direto. |
| Expectativas de leitura/estoque corrigidas | tests/history.test.mjs | harness / reaproveitamento / retry / troca para admin | 12; 178; 264–266; 343; 493 | Inclui card real; Múltiplos usa saldo inicial 4, retry retém a origem e admin não recebe resultado tardio de sandbox. |
| Integração do cenário obrigatório | tests/history.test.mjs | teste Developer sandbox stock remains separate | 513–535 | Mesmo ISBN entre operador/developer: Auto ausente, sandbox 3 -> 5, volta Auto ausente; Histórico e operations continuam classificados. |
| Proteção admin/operator em consultas e cadastros | tests/history.test.mjs | testes parametrizados queries only Auto | 537–554 | Configuração forçada anterior não provoca leitura/escrita sandbox nesses perfis; cadastro operacional não altera sandbox. |
| Saldo tardio na tela do operador | tests/history.test.mjs | teste A late sandbox stock completion | 556–571 | Sandbox concluído tardiamente não altera saldo operacional 7 nem substitui a consulta exibida; histórico test/operations mantidos. |
| Confirmação antiga/tardia no card real | tests/history.test.mjs | testes parametrizados The real card hides | 573–592 | Confirmação de sandbox já concluída ou pendente deixa de aparecer após trocar para operador, mantendo a ação operacional disponível. |
| Harness do serviço real sem dependências novas | tests/magazordIsolation.test.mjs | output / setup / seedOperational | 1–47 | Compila em memória e controla timers/storage, recarga de instância e instrumentação de chaves. |
| Reprodução e operacional já existente | tests/magazordIsolation.test.mjs | testes Required reproduction / Sandbox reuse | 49–87 | Reproduz ISBN obrigatório e mantém saldo operacional 7 intocado durante reaproveitamento, Novo e Usado de teste. |
| Não Encontrado e identificadores | tests/magazordIsolation.test.mjs | testes parametrizados created novo/usado | 89–111 | Três modos/aliases, seis casos: produtos, Pai/Filho, quantidade e descrição existem somente no namespace correspondente. |
| Usados e múltiplos cenários | tests/magazordIsolation.test.mjs | testes Used edition / Multiple matches | 113–155 | Usados independentes, SKU/fixtures, preservação dos saldos e isolamento entre cenários/alias canônico. |
| Trocas assíncronas de fonte/destino | tests/magazordIsolation.test.mjs | testes Async query / stock / create | 157–194 | Consulta, criação e estoque preservam contexto em test -> Auto e Auto -> test. |
| Snapshot explícito e complementação | tests/magazordIsolation.test.mjs | testes Explicit caller / Complement reads | 196–223 | Todas as APIs respeitam origem explícita; complementação lê o contexto original e permanece sem mutação. |
| Erro pela origem | tests/magazordIsolation.test.mjs | teste Forced errors | 225–240 | Cadastro iniciado em erro continua falhando após Auto; cadastro Auto continua operacional quando erro é ativado durante o await. |
| F5 e preservação de legado operacional | tests/magazordIsolation.test.mjs | testes F5 reloads / Existing V2 | 242–279 | Recria instância e mantém ambos os datasets, sem promoção/merge; V2 único conserva dados e compatibilidade de escrita Auto. |
| Instrumentação de isolamento de leitura | tests/magazordIsolation.test.mjs | teste Operational reads never access sandbox | 281–296 | Verifica chaves consultadas por cada API e ausência de escrita operacional durante ações forçadas. |
| Documentação do diagnóstico e isolamento | RELATORIO_CODEX.md | seção Isolamento do Sandbox Magazord | 433–492 | Acrescenta diagnóstico completo, arquitetura, preservações, cobertura, validações, limites e mapa exato, sem alterar o histórico anterior. |

## Gestão de Usuários Etapa 1 — 05/10/2026

Implementada a listagem somente leitura em Configurações → Usuários, substituindo a identidade
única da sessão por usuários vinculados à loja atual. Esta revisão termina na Etapa 1.

### Estado inicial e arquivos preservados

Branch main; git status inicial continha somente os cinco arquivos B1 não rastreados em supabase/.
Não houve limpeza, stash ou reversão. CHECKPOINT_B1.md, migration, rollback, preflight e plano B1
permaneceram intactos, comparados por SHA-256 antes/depois. Nenhum SQL B1 foi executado.

Criados: src/services/usersService.ts, src/components/users/UserManagement.tsx e tests/users.test.mjs.
Modificados: src/components/SettingsView.tsx, tests/magazordMode.test.mjs e RELATORIO_CODEX.md.
UserContext, App, Header, tipos globais, cliente Supabase, dependências e demais telas não mudaram.

### Origem, permissões e comportamento

usersService usa o cliente frontend existente, com a sessão autenticada e RLS atuais. Recebe
currentUser.storeId do UserContext e lê apenas store_users com filtro store_id, sem filtro active.
A leitura é paginada por user_id, usando count exato e tamanho efetivamente recebido para evitar
truncamento no limite do servidor. Perfis correspondentes são lidos em profiles por lotes de até
100 IDs, apenas id/display_name/active. Nenhum acesso a auth.users, e-mail ou service_role.

Nome vem de display_name, sem espaços externos; nome vazio recebe o rótulo neutro “Sem nome”.
Roles internas permanecem admin/operator/developer, exibidas como Proprietário/Operador/Desenvolvedor.
Status Ativo exige vínculo e profile ativos; qualquer false resulta em Inativo. Vínculos inativos
e developer permanecem na lista. O contador usa o número de usuários retornados, não UserContext.users.
Profile ausente/inacessível ou erro em qualquer consulta gera erro tratado, sem diretório parcial
ou status inventado. Leituras só exibem o que as RLS atuais autorizam; não se contorna restrição.

Admin e developer mantêm Configurações via canViewSettings existente. Operator segue sem acesso
no App; o componente também usa essa mesma permissão e não consulta quando ela é falsa.
Não há seleção multiloja, edição, Novo Usuário, convite, criação Auth, mudança de role/status,
Edge Function, audit_logs, migration, RLS nova ou implementação da Etapa 2.

UserManagement carrega somente ao abrir a aba, mostra carregamento, vazio, erro com nova tentativa
e tabela Nome/Perfil/Status. O contador aparece após sucesso, inclusive zero para lista vazia.
O visual mantém os padrões slate/blue e bordas da tela. Não existem controles administrativos.
AbortController e a chave conta/loja/role/permissão cancelam leituras e ocultam resultados antigos
ao mudar contexto; desmontar a aba cancela o carregamento. UserContext não virou diretório global.

### Validação executada

- 131 testes aprovados: 108 existentes nas cinco suítes e 23 novos em tests/users.test.mjs.
- Novos cenários: três rótulos, quatro combinações de status, isolamento por loja, inativos/developer,
  paginação acima de 1000, vazio, erros/transportes, profiles indisponíveis, abort, interface, retry,
  acesso admin/developer, negação operator, troca de loja/conta e resposta tardia.
- O harness Magazord isola UserManagement como componente de outra funcionalidade, sem carregar
  o cliente Supabase real; os testes de usuários exercitam o service e o componente reais em memória.
- Comando: node --test --test-reporter=dot tests/users.test.mjs tests/operations.test.mjs
  tests/production.test.mjs tests/history.test.mjs tests/magazordMode.test.mjs tests/magazordIsolation.test.mjs.
- npm.cmd run lint e npm.cmd exec tsc -- --noEmit aprovados.
- npm.cmd run build aprovado; Vite avisou de chunk acima de 500 kB. Sem mudança de bundling.
- git diff --check aprovado; whitespace dos arquivos novos também conferido, pois são não rastreados.

Não houve conexão real ao Supabase nesta implementação nem login/inspeção visual com contas reais.
Os testes usam dados sintéticos e SDK simulado; a homologação visual/RLS real permanece para o usuário.

### Homologação visual

1. Executar npm.cmd run dev e abrir a URL mostrada no terminal (porta padrão 3000).
2. Entrar como developer e abrir Configurações → Usuários. Conferir loja atual, nomes reais,
   contador, rótulos Proprietário/Operador/Desenvolvedor e ausência de botões administrativos/e-mail.
3. Sair, entrar como admin e repetir a conferência da mesma aba.
4. Sair e entrar como operator: Configurações deve continuar ausente/inacessível.
5. Conferir Inativo somente se já houver vínculo/profile inativo nessa loja; não criar/inativar dados.
6. Para observar carregamento, usar throttling no DevTools e reabrir a aba; para erro, ativar Offline,
   reabrir a aba, restaurar a rede e usar Tentar novamente. Lista vazia depende dos registros autorizados.
7. Nas requisições de rede, conferir SELECTs de store_users filtrados pela loja e profiles pelos IDs
   correspondentes, sem writes. Não compartilhar tokens ou respostas com dados pessoais.

## Mapa preciso de alterações — Gestão de Usuários Etapa 1

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
|---|---|---|---|---|
| Modelo de usuário da loja | src/services/usersService.ts | StoreUser / StoreMembership / StoreProfile | 4–22 | Tipos locais derivados somente das colunas existentes. |
| Rótulos e erro tratado | src/services/usersService.ts | USERS_LOAD_ERROR / storeUserRoleLabel / storeUserStatusLabel | 24–31 | Mantém códigos internos; rótulos em português e mensagem sem detalhes internos. |
| Leitura restrita e paginada | src/services/usersService.ts | loadStoreUsers | 34–53 | SELECT de vínculos por store_id, ordenação, count, paginação e cancelamento. |
| Perfis e status efetivo | src/services/usersService.ts | loadStoreUsers | 55–79 | Perfis pelos IDs, validação sem resultado parcial, status por ambas as flags e ordem por nome. |
| Carregamento próprio e contexto | src/components/users/UserManagement.tsx | UserManagement / useEffect / contextKey | 7–28 | Loja/conta/permissão atuais, cancelamento, retry e proteção contra resultado antigo. |
| Estados e contador | src/components/users/UserManagement.tsx | UserManagement | 30–62 | Título, contador real, carregamento, erro tratado e vazio. |
| Tabela somente leitura | src/components/users/UserManagement.tsx | UserManagement | 63–93 | Nome/Perfil/Status; sem e-mail, UUID visível ou controles administrativos. |
| Substituição da aba | src/components/SettingsView.tsx | SettingsView / UserManagement | 9, 25, 121, 239–242 | Remove lista da sessão, contador falso e conteúdo antigo; integra componente próprio. |
| Isolamento do harness Magazord | tests/magazordMode.test.mjs | mocks | 18 | Isola o novo componente, preservando a suíte Magazord sem Supabase real. |
| Testes do service | tests/users.test.mjs | compile / sdk / testes de leitura | 1–146 | Usa service real com SDK simulado; cobre rótulos, flags, loja, limites e erros. |
| Testes do componente e acesso | tests/users.test.mjs | mount / testes da interface | 148–242 | Hooks controlados, helper real de permissão, estados, retry e respostas tardias. |
| Relatório desta etapa | RELATORIO_CODEX.md | Gestão de Usuários Etapa 1 / mapa | 494–580 | Escopo, origem, preservação B1, validação e passos de homologação; histórico anterior preservado. |

## Gestão de Usuários — Etapa 2: backend local para convites

Status: implementação local concluída para revisão, sem implantação. A Etapa 1 permanece
homologada visualmente; a Etapa 3 não foi iniciada. Nenhum acesso ao Supabase real foi feito
nesta etapa, nem SQL, alteração de secrets, mudança no MCP, criação de conta ou envio de convite.
Não houve commit/push. Branch main preservada.

### Arquivos e separação das etapas

Etapa 2: criados supabase/functions/manage-store-users/index.ts, handler.ts, deno.json
e tests/manageStoreUsers.test.mjs; este relatório recebeu somente a seção adicional.
Etapa 1: SettingsView.tsx, UserManagement.tsx, usersService.ts, tests/users.test.mjs e
tests/magazordMode.test.mjs permanecem byte a byte como estavam ao iniciar esta etapa.
Os cinco arquivos B1 (checkpoint, migration, rollback, preflight e plano de autorização)
também mantêm seus SHA-256 anteriores. Nada foi executado ou alterado nesses arquivos.
Não foi preparada a função opcional inviteStoreUser no frontend: a listagem aprovada permanece integral.

### Fluxo e autorização no servidor

A única ação é POST com JSON { action: 'invite_user', displayName, email, role }.
Nome obrigatório, trim, até 120 caracteres; e-mail obrigatório, trim, lowercase, até 254
caracteres e formato básico. Caracteres de controle e qualquer campo adicional são rejeitados,
inclusive actor_id, store_id, password, active e redirectTo. Não há senha temporária.

Authorization: Bearer é validado com auth.getUser(token), sem confiar na decodificação
local do JWT ou em roles da metadata. Profile, vínculo e loja precisam estar ativos.
A loja vem do primeiro vínculo ativo do caller, ordenado por store_id, exatamente como
loadIdentity no UserContext. Se esse primeiro vínculo for operator, outro vínculo admin
não permite selecionar uma segunda loja. Não existe escolha de loja no payload.
Somente caller admin/developer pode convidar; operator ou caller sem profile/vínculo ativo
recebe 403. Destino somente admin (Proprietário) ou operator (Operador); developer,
perfil desconhecido ou campo extra recebe 400. A autorização é revalidada antes do convite
e antes do INSERT do vínculo. Essas leituras não oferecem bloqueio transacional entre serviços.
Referência de validação do JWT: [auth.getUser](https://supabase.com/docs/reference/javascript/auth-getuser).

O cliente administrativo existe somente no runtime da Edge Function. Lê SUPABASE_URL e
SUPABASE_SERVICE_ROLE_KEY do ambiente do servidor; não usa VITE_, persistência de sessão
ou JWT do caller nos headers padrão. Não há logs nem retorno de chave, JWT ou objeto Auth.
A dependência Deno é fixada em @supabase/supabase-js@2.117.2, mesma versão local validada.
Referência: [secrets das Edge Functions](https://supabase.com/docs/guides/functions/secrets).

CORS usa ISBN_ALLOWED_ORIGINS, lista de origens exatas separadas por vírgula, sem wildcard.
OPTIONS retorna 204 sem executar Auth; POST exige JWT mesmo em chamada direta sem Origin.
Respostas JSON usam Cache-Control: no-store e mensagens sem erros internos do SDK.
ISBN_INVITE_REDIRECT_URL é definida no servidor, deve pertencer às origens permitidas e conter
auth=recovery. Esse marcador reaproveita a tela de definição de senha já existente no app;
a aceitação completa do convite ainda depende de homologação futura, sem mudança na UI.

### Auth, profile e vínculo

Antes de convidar, listUsers verifica e-mail existente com paginação administrativa,
apenas no servidor. Conta existente retorna 409: "Já existe uma conta com este e-mail.",
sem informar loja, vínculo, senha ou perfil dessa conta. Não há upsert ou alteração de role.

inviteUserByEmail envia display_name e um identificador aleatório desta solicitação na
metadata, com redirectTo configurado no servidor. O trigger public.handle_new_auth_user()
é responsável por criar profiles: a função apenas verifica o profile ativo após o Auth,
sem inserir profile manualmente. Depois insere exclusivamente store_users com store_id
derivada, user_id retornado pelo Auth, role validada e active=true. Sucesso 201 retorna
somente success, message e user { id, displayName, role }.
Referência: [convite oficial](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail).

O Auth pode reutilizar uma conta não confirmada criada entre a consulta e o convite.
A metadata retornada deve conter o identificador aleatório desta solicitação; caso contrário,
a função retorna 409 e não cria/altera vínculos dessa conta. A API pode já ter enviado outro
e-mail nesse caso de concorrência. Esta proteção depende do comportamento atual do Auth e
deve ser homologada com a versão do projeto antes da publicação.
Referência do comportamento: [implementação oficial de invite](https://github.com/supabase/auth/blob/master/internal/api/invite.go).
A consulta paginada percorre o diretório Auth até uma página vazia e tem custo proporcional
ao número de contas; não retorna nem registra dados pessoais desse diretório.

### Falhas e limitação de atomicidade

Falha conhecida do convite retorna 502, conflito 409; falha de configuração, consulta ou
transporte inesperado retorna 503, sempre success=false. Sem JWT válido, 401; método diverso, 405.
Depois de sucesso do Auth, profile ausente/inativo, permissão revogada ou falha no INSERT
retorna 502 com code=membership_creation_failed e partial=true. A mensagem informa que
o convite foi enviado e o vínculo não foi concluído, solicitando verificação administrativa.

Auth e PostgREST não formam uma transação única. Podem restar conta/profile sem vínculo,
ou estado incerto em timeout do Auth/INSERT. Não há retry automático, exclusão do usuário,
revogação de convite ou rollback distribuído. Uma nova tentativa com conta já existente
é bloqueada; a conciliação precisa de análise administrativa em etapa autorizada separada.
Os códigos e mensagens ajudam o diagnóstico sem expor detalhes internos ao consumidor.

### Validação local concluída

- 188 testes aprovados: 131 preservados + 57 novos, usando mocks, sem rede ou convite real.
- Casos novos: todas as combinações admin/developer → admin/operator; operator, developer
  de destino, campos extras, nome/e-mail inválidos, JWT, profile/vínculo/loja inativos, loja
  externa, CORS, paginação, duplicidade, conta não confirmada concorrente, Auth e erro parcial.
- TypeScript geral e lint aprovados; o script lint deste repositório é tsc --noEmit.
- TypeScript strict isolado do backend aprovado com moduleResolution=bundler e libs ES2022,DOM.
- Build aprovado; aviso já existente de bundle acima de 500 kB.
- git diff --check aprovado; conferência adicional de whitespace nos arquivos novos.
- Deno CLI não está instalado neste ambiente. O runtime Deno e a resolução npm pelo deno.json
  ainda devem ser validados antes de deploy; os testes atuais executam o handler real via esbuild/Node.
- SHA-256 dos cinco arquivos B1 e dos cinco arquivos de código/testes da Etapa 1 preservados;
  conteúdo anterior deste relatório preservado.

### Passos para futura implantação (não executados)

1. Revisar esta implementação local e autorizar a implantação da função separadamente.
2. Validar com Deno check usando o deno.json local e ensaiar a função em ambiente isolado,
   com Auth/PostgREST simulados ou contas de teste expressamente autorizadas.
3. Confirmar SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY somente no backend. Configurar,
   em etapa autorizada, ISBN_ALLOWED_ORIGINS e ISBN_INVITE_REDIRECT_URL; incluir o redirect
   com auth=recovery na allowlist do Auth. Não publicar nenhuma dessas chaves no frontend.
4. Conferir gateway/JWT da Edge Function compatível com o projeto, preservando a validação
   getUser no handler; verificar SMTP/template de convite, entrega e tela existente de senha.
5. Após autorização de deploy, homologar com convites de teste permitidos: recebimento,
   definição da própria senha, primeiro login, profile, vínculo e isolamento entre lojas.
   Confirmar também conflito/concorrência e procedimento manual para falhas parciais.
6. Manter B1 e a Etapa 3 fora dessa implantação; nenhuma migration é necessária para este backend.

## Mapa preciso de alterações — Gestão de Usuários Etapa 2

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
|---|---|---|---|---|
| Inicialização e segredo de servidor | supabase/functions/manage-store-users/index.ts | runtime / getAdminClient | 1–22 | Deno.serve, configuração de origem/redirect e cliente administrativo sem sessão persistida. |
| Dependência Deno | supabase/functions/manage-store-users/deno.json | imports / compilerOptions | 1–8 | SDK fixado em 2.117.2 e strict habilitado. |
| Contratos e erros tratados | supabase/functions/manage-store-users/handler.ts | InvitePayload / HandlerOptions / RequestError | 1–22 | Ação e perfis limitados, opções injetáveis, erros públicos sem detalhes internos. |
| Validação de entrada | supabase/functions/manage-store-users/handler.ts | validateInvitePayload | 24–47 | Trim, limites, e-mail lowercase, controles e whitelist de campos; rejeita developer. |
| Autorização e derivação da loja | supabase/functions/manage-store-users/handler.ts | authorizedStore | 49–68 | Profile ativo, primeiro vínculo ativo por store_id, admin/developer e loja ativa. |
| Duplicidade prévia | supabase/functions/manage-store-users/handler.ts | rejectExistingAccount | 70–80 | Diretório Auth paginado só no backend; conflito genérico sem alteração de conta. |
| CORS, método e autenticação | supabase/functions/manage-store-users/handler.ts | createManageStoreUsersHandler | 82–119 | Origem exata, OPTIONS, POST, Bearer validado pelo Auth, JSON e redirect controlado. |
| Convite e proteção de concorrência | supabase/functions/manage-store-users/handler.ts | invitationRequestId / inviteUserByEmail | 121–137 | Revalida caller, metadata display_name, nonce e rejeição de conta reutilizada. |
| Profile automático e novo vínculo | supabase/functions/manage-store-users/handler.ts | newProfile / insert / resposta 201 | 139–149 | Confere resultado do trigger e insere somente store_users com loja derivada e role validada. |
| Erro parcial e sanitização | supabase/functions/manage-store-users/handler.ts | catch / invited | 150–158 | 502 partial após Auth; falhas gerais sem detalhes sensíveis e sem rollback automático. |
| Harness local | tests/manageStoreUsers.test.mjs | setup / esbuild | 1–96 | Handler real compilado em memória, Auth e tabelas simulados, nenhuma rede. |
| Autorizações e validações | tests/manageStoreUsers.test.mjs | testes parametrizados / validateInvitePayload | 98–170 | Combinações de perfis, primeira loja, payload externo, validações e JWT. |
| CORS, conflitos e falhas | tests/manageStoreUsers.test.mjs | testes parametrizados | 172–247 | Métodos, paginação, nonce concorrente, Auth, profile, revogação e vínculo parcial. |
| Segredos e preservação do frontend | tests/manageStoreUsers.test.mjs | teste do entry point | 249–259 | Configuração sem VITE/logs/updates, SDK fixado e service da Etapa 1 sem integração administrativa. |
| Relatório da Etapa 2 | RELATORIO_CODEX.md | Gestão de Usuários Etapa 2 / mapa | 581–715 | Fluxo, segurança, testes, limitações, preservação e requisitos futuros de deploy. |

## Gestão de Usuários — Etapa 2B: implantação e homologação do backend

Em 05/10/2026, manage-store-users foi implantada exclusivamente no projeto ISBN já
identificado pelo frontend e MCP. Management API confirmou status ACTIVE, versão 1,
com verify_jwt=true. Nenhuma outra função existia ou foi publicada. Branch main mantida;
sem migration, B1, alteração de schema, commit ou push. A única criação de dados foi
o convite real autorizado, detalhado abaixo. Etapa 3 não iniciada.

### Runtime e preservação local

Deno 2.9.6 e Supabase CLI 2.119.0 obtidos temporariamente via pacotes oficiais npm,
em cache fora do repositório; sem Docker, instalação global ou mudança de dependências.
deno check --no-lock --config supabase/functions/manage-store-users/deno.json passou
para index.ts e handler.ts. A inicialização real do index.ts com Deno.serve, SDK real
e Auth/PostgREST locais simulados passou: sem JWT 401, destino developer 400, JSON
malformado 400; origem local permitida, externa rejeitada; zero convites/gravações.
Nenhuma correção funcional da Edge Function foi necessária.

Os 188 testes existentes, TypeScript, lint e build passaram na primeira parte desta
Etapa 2B. Build mantém aviso conhecido de bundle acima de 500 kB. git diff --check
passou. SHA-256 dos cinco arquivos B1, dos cinco arquivos de código/testes da Etapa 1
e dos quatro arquivos de código/testes da Etapa 2 permanecem iguais ao início da etapa.
Somente este relatório recebeu alterações locais nesta execução.

### Implantação e configuração conferida

Deploy oficial executado com functions deploy manage-store-users, projeto explicitamente
informado, --use-api e --import-map supabase/functions/manage-store-users/deno.json.
Somente index.ts, handler.ts e deno.json foram enviados; nenhuma migration executada.

Antes da configuração, a lista de secrets customizados estava vazia. Criados somente
ISBN_ALLOWED_ORIGINS=http://localhost:3000 e
ISBN_INVITE_REDIRECT_URL=http://localhost:3000/?auth=recovery.
Após deploy, os nomes SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY foram confirmados
entre as variáveis fornecidas pelo runtime; não foram criados, copiados para o frontend
ou impressos. Tokens/chaves/senhas permanecem fora deste relatório e do Git.

Auth já tinha site_url=http://localhost:3000, e-mail habilitado e SMTP configurado;
não havia URL de produção na configuração consultada nem redirects adicionais.
Foi acrescentado somente http://localhost:3000/?auth=recovery à uri_allow_list,
preservando site_url e as demais configurações. CORS continua configurável por lista
de origens exatas no servidor, permitindo acrescentar uma origem de produção quando
ela for definida, sem wildcard. JWT público do projeto usa ES256; não houve mudança
de chave ou algoritmo. A função mantém sua validação auth.getUser e autorização própria.

### Testes na função publicada

- POST sem JWT: 401, code=unauthenticated, sem criar usuário.
- OPTIONS da origem http://localhost:3000: 204 com origem exata e headers esperados.
- OPTIONS de origem externa: 403.
- Payload role=developer com sessão autorizada do aplicativo: 400, code=invalid_payload.
- JSON malformado com a mesma sessão autorizada: 400, code=invalid_payload.

Os três negativos foram confirmados na função publicada após o usuário fornecer sua
sessão existente pela passagem local. Todos passaram; nenhuma tentativa de convite
foi executada durante os negativos. A autenticação do CLI administra o projeto; o JWT usado nestes testes
foi validado pelo Auth do aplicativo e pela autorização própria da função.

Uma passagem temporária vinculada somente a 127.0.0.1 e à origem local permitida foi
preparada fora do repositório. O usuário forneceu sua sessão já existente pelo navegador;
JWT permaneceu somente na memória do processo, sem logs ou arquivo. Os dois payloads
negativos não contêm um convite válido. Nenhum usuário, senha, link de acesso ou sessão
de outra conta foi criado para executar os testes.

### Aceite e teste real

O código existente reconhece ?auth=recovery antes de carregar a identidade e apresenta
ResetPassword, que chama auth.updateUser({ password }), encerra a sessão após sucesso
e volta ao login. Isso foi conferido no código; entrega do e-mail, abertura do link,
definição de senha e primeiro login ainda não foram observados com um convite real.
Nenhuma interface específica de convite foi criada.

Leitura do banco confirmou o trigger de criação de profiles via metadata display_name,
default active=true e três profiles/três vínculos existentes antes do convite. Nenhum
dado foi alterado nos testes negativos. Depois deles, foi informado que o backend estava
pronto e solicitados somente nome, e-mail e perfil para autorizar o convite único.

### Resultado do único convite real autorizado

O usuário confirmou Adalberto, o e-mail Gmail informado na conversa e Proprietário.
Foi executada uma única chamada invite_user com role=admin pela função publicada,
usando a sessão existente validada nos negativos. HTTP 201, success=true, sem erro parcial.
Nenhum retry ou segundo convite foi executado. Não houve criação manual de profile,
inserção SQL administrativa ou alteração de conta/vínculo preexistente.

Verificação posterior por SELECT, sem retornar UUIDs, chaves, tokens ou metadata completa:

- Auth: exatamente uma conta com o e-mail autorizado; invited_at e confirmation_sent_at
  preenchidos, display_name na metadata igual a Adalberto. E-mail ainda não confirmado
  no momento da leitura; entrega na caixa postal e aceite aguardam o usuário.
- profiles: criado pelo trigger existente, display_name=Adalberto e active=true.
- store_users: exatamente um vínculo para a nova conta, na única loja existente do projeto,
  role=admin (Proprietário), active=true; loja também ativa.

A passagem temporária foi encerrada após a verificação e o JWT descartado da memória.
O e-mail completo foi omitido deste relatório; nenhum UUID completo foi registrado.

Homologação do convidado: manter o ISBN em http://localhost:3000 em execução, abrir o
e-mail e seguir o link preferencialmente em janela anônima; definir e confirmar senha
de pelo menos oito caracteres na tela existente Definir nova senha. Após salvar e voltar
ao login, entrar com o e-mail convidado e a nova senha. Como Proprietário, conferir acesso
a Configurações → Usuários e Adalberto ativo na lista. Link inválido/expirado ou ausência
do e-mail exigem diagnóstico; não executar novo convite automaticamente.

Recebimento, abertura do link, definição de senha, primeiro login e acesso visual pelo
convidado ainda dependem dessa homologação. Nenhuma tela nova foi criada.

Referências: [deploy via CLI](https://supabase.com/docs/reference/cli/supabase-functions-deploy),
[secrets do runtime](https://supabase.com/docs/guides/functions/secrets),
[Auth e headers da função](https://supabase.com/docs/guides/functions/auth-headers),
[redirects](https://supabase.com/docs/guides/auth/redirect-urls).

## Mapa preciso de alterações — Gestão de Usuários Etapa 2B

| Alteração local | Arquivo | Implementação |
|---|---|---|
| Registro da implantação e homologação | RELATORIO_CODEX.md | Runtime Deno, deploy exclusivo, configuração remota, preservação, negativos executados e pendências antes do convite autorizado. |

Mudanças remotas desta etapa: publicação de manage-store-users, criação dos dois secrets
ISBN_ e inclusão do redirect local exato no Auth. Nenhum arquivo funcional foi alterado.

## Gestão de Usuários — Etapa 3: formulário Novo Usuário

Etapa 3 concluída localmente em 05/10/2026. A solicitação desta etapa confirmou a
homologação real da Etapa 2B: e-mail recebido, link aceito, senha definida, login feito
e perfil Proprietário funcionando. Esse aceite foi informado pelo usuário; nenhum
novo convite real ou acesso ao projeto Supabase foi executado nesta implementação.
Etapa 4 não iniciada. Branch main preservada, sem commit ou push.

### Arquivos e separação das etapas

- Etapa 1: listagem, contador, paginação, RLS, estados vazio/carregamento/erro/retry e
  status preservados. UserManagement.tsx recebeu a coordenação do painel e refresh;
  usersService.ts recebeu funções de convite após o código de leitura existente.
  tests/users.test.mjs adaptou o harness e as expectativas para o botão agora permitido.
  SettingsView.tsx e tests/magazordMode.test.mjs não mudaram nesta etapa.
- Etapa 2: index.ts, handler.ts e deno.json mantêm seus SHA-256 anteriores; nenhuma
  lógica funcional do backend foi alterada. Os 57 testes continuam presentes;
  apenas a asserção de separação frontend/backend em tests/manageStoreUsers.test.mjs
  foi ajustada para permitir functions.invoke e continuar proibindo segredos/admin/writes.
- Etapa 2B: deploy, secrets, CORS, redirect e Auth remoto preservados; nenhum redeploy.
- Etapa 3: criados src/components/users/NewUserForm.tsx e tests/userInvites.test.mjs;
  modificados UserManagement.tsx, usersService.ts, tests/users.test.mjs,
  tests/manageStoreUsers.test.mjs e este relatório. Dependências e configurações não mudaram.
- B1: checkpoint, migration, rollback, preflight e plano de testes mantêm os cinco
  SHA-256 do início da etapa; nenhum arquivo B1 foi executado ou alterado.

### Comportamento do formulário

Configurações → Usuários oferece + Novo Usuário para developer/admin, usando a
permissão existente canViewSettings. Operator continua sem Configurações no App;
UserManagement e NewUserForm também recusam renderização sem essa permissão.
O painel acompanha o padrão slate/blue, com labels Nome, E-mail e Perfil, Cancelar
e Enviar convite. Perfil começa sem seleção e oferece apenas Proprietário (admin)
e Operador (operator); Desenvolvedor continua na listagem se houver esse vínculo,
mas nunca aparece entre os perfis disponíveis para um novo convite.

Nome obrigatório, trim, até 120 caracteres; e-mail obrigatório, trim/lowercase,
formato básico e até 254 caracteres; caracteres de controle rejeitados em ambos.
Perfil obrigatório e limitado a admin/operator mesmo em chamadas diretas ao service.
O foco vai para Nome ao abrir e para o campo inválido na validação; ao fechar volta
ao botão de abertura. Enter envia o form nativo, sem necessidade de clicar no botão.
O painel usa aria-labelledby, aria-expanded/controls, aria-invalid/describedby,
aria-busy e feedback por role=status/alert; não é modal e não captura o foco em um ciclo.

NewUserForm usa uma trava síncrona em ref para bloquear submits concorrentes e uma
trava de conclusão para não reenviar após sucesso. Durante envio, campos e botões
ficam desabilitados, com Enviando... e feedback de carregamento. Cancelar fecha e
descarta os campos; reabrir começa limpo. Mudanças de conta/loja/role/permissão fecham
o painel e ocultam feedback anterior. Desmontagem e troca de contexto impedem efeitos
de respostas tardias; uma requisição já enviada não é abortada nem tratada como desfeita.

### Chamada ao backend e respostas

inviteStoreUser usa o cliente frontend já existente. Obtém a sessão via getSession,
confere a conta atual e a validade do contexto antes do envio, e chama
supabase.functions.invoke('manage-store-users') com POST e o JWT dessa sessão.
O body contém exatamente action='invite_user', displayName, email e role.
action é o discriminador obrigatório do contrato existente; actor_id, store_id,
password, redirect, flags e quaisquer dados extras não são transmitidos.
Nenhuma chave administrativa ou Auth Admin foi acrescentada ao frontend. O backend
continua validando o JWT e as permissões e derivando a loja como barreira real.
Referência: [invoke oficial](https://supabase.com/docs/reference/javascript/functions-invoke).

HTTP 201/success=true fecha e limpa o painel, mostra Convite enviado com sucesso
para o e-mail normalizado e recarrega a lista/contador pela leitura existente.
Falha na atualização da lista mantém a confirmação do envio e o erro/retry de leitura;
Tentar novamente nesse caso repete somente SELECTs e nunca outro convite.

FunctionsHttpError mantém o JSON de erro em Response, mesmo quando data é null;
o service lê uma cópia desse body. 409 recebe Já existe uma conta com este e-mail,
sem dados de outras lojas; 401/sessão ausente ou alterada pede novo login; 403 informa
falta de permissão; 400 pede conferência dos campos; 429 orienta aguardar. Falhas
conhecidas antes do convite (configuração/autorização/consulta de duplicidade)
informam indisponibilidade. Mensagens do SDK/backend, stacks, UUIDs e JWT não são exibidos.

partial=true tem prioridade inclusive sobre uma resposta success=true: informa que
o convite foi criado, o vínculo falhou e é necessária revisão antes de tentar novamente.
Falha de rede, resposta inesperada ou resultado incerto também pedem revisão, pois
um convite pode ter sido enviado antes da falha. Nessas situações Enviar convite fica
bloqueado no painel atual; Cancelar continua disponível após o fim da requisição.
Reabrir o painel é uma decisão manual, depois da revisão; não existe retry, reparo,
rollback, alteração de conta ou correção automática.

### Validação executada

- 229 testes aprovados: os 188 anteriores preservados, com expectativas de interface
  ajustadas, e 41 novos em tests/userInvites.test.mjs.
- Novos testes exercitam os componentes/service reais compilados em memória e o
  FunctionsClient real, com Auth, SELECTs e transporte HTTP simulados, sem rede real.
- Cobertura: developer/admin/operator, abertura/cancelamento/campos limpos/foco/labels,
  roles/opções, campos obrigatórios/limites/normalização, payload exato/JWT atual,
  sucesso e refresh/contador, 409, partial, sessão/permissão/payload/indisponibilidade,
  rede/incerteza, duplo clique, erro de refresh, troca de contexto e resposta tardia.
- Comando: node --test --test-reporter=spec tests/*.test.mjs.
- npm.cmd exec tsc -- --noEmit e npm.cmd run lint aprovados; lint continua sendo tsc.
- npm.cmd run build aprovado; aviso preexistente de bundle acima de 500 kB mantido.
- git diff --check aprovado; whitespace dos novos arquivos também conferido.
- SHA-256 confirmou backend, B1, SettingsView e harness Magazord sem alterações.

Nenhum convite real foi enviado nesta etapa. A homologação visual no navegador e o
envio manual pela nova interface ficam a critério do usuário; mocks não confirmam
entrega de e-mail nem substituem o teste visual.

### Passos exatos para homologação visual/manual

1. Executar npm.cmd run dev, se o servidor ainda não estiver ativo, e abrir
   http://localhost:3000. Entrar como Developer; abrir Configurações → Usuários.
   Conferir lista real, contador, rótulos e status e o botão + Novo Usuário.
2. Abrir o painel; conferir foco em Nome, labels, opções Proprietário/Operador e
   ausência de Desenvolvedor no select. Tentar enviar campos vazios/e-mail inválido;
   conferir mensagem/foco e ausência de requisição de convite. Preencher, Cancelar
   e reabrir: campos devem voltar vazios e o foco deve retornar corretamente.
3. Sair e entrar como Proprietário; repetir a abertura/validação. Sair e entrar
   como Operador: Configurações continua ausente/inacessível.
4. Ao decidir testar um convite real, entrar como Developer ou Proprietário,
   abrir Novo Usuário e informar nome, e-mail sob seu controle e perfil. Enviar uma
   vez (ou Enter): conferir Enviando..., campos/botões desabilitados, fechamento,
   mensagem com e-mail e atualização automática da lista e do contador.
5. Abrir o e-mail recebido, aceitar o link e definir a senha no fluxo já homologado.
   Entrar com a nova conta: Operador sem Configurações; Proprietário com
   Configurações → Usuários. Para testar 409 sem criar conta, usar e-mail já existente
   sob seu controle: deve aparecer Já existe uma conta com este e-mail.
6. Em falha parcial ou resultado incerto, conferir o aviso de revisão e não repetir
   o convite antes da revisão. Esses estados já estão cobertos por mocks; não provocar
   falhas de banco ou alterar permissões/dados para simulá-los nesta homologação.

## Mapa preciso de alterações — Gestão de Usuários Etapa 3

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
|---|---|---|---|---|
| Coordenação e foco do painel | src/components/users/UserManagement.tsx | UserManagement / formKey / notice / previousFormKey | 6–24 | Estado local, fechamento por contexto e foco de retorno após o fechamento. |
| Botão e sucesso com refresh | src/components/users/UserManagement.tsx | botão / NewUserForm / onSuccess | 48–75 | Novo Usuário, painel com contexto, confirmação por e-mail e atualização pela leitura existente. |
| Estado e prevenção de envio duplicado/tardio | src/components/users/NewUserForm.tsx | NewUserForm / handleSubmit | 7–58 | Campos, refs, validação, trava síncrona, sessão/contexto e callbacks protegidos. |
| Campos, perfis e acessibilidade | src/components/users/NewUserForm.tsx | form / inputs / select | 60–91 | Painel nativo com labels/foco/ARIA; somente admin e operator como perfis de destino. |
| Feedback e controles de envio | src/components/users/NewUserForm.tsx | alert / status / buttons | 92–106 | Erro seguro, carregamento, Cancelar e Enviar com bloqueios durante envio/revisão. |
| Contrato e validação de convite | src/services/usersService.ts | InviteStoreUserInput / InviteStoreUserError / validateInviteStoreUserInput | 81–111 | Nome/e-mail normalizados, limites e perfis restritos; erro associado ao campo. |
| Sessão e invocação | src/services/usersService.ts | uncertainInvite / inviteStoreUser | 113–131 | Sessão da conta atual, guarda de contexto, POST com exatamente os quatro campos do contrato. |
| Parsing e erros seguros | src/services/usersService.ts | httpResponse / result / catch | 132–168 | Body do FunctionsHttpError, 409, partial prioritário, sessão/permissão e resultado incerto sem vazamentos. |
| Harness anterior adaptado | tests/users.test.mjs | mount / testes da listagem / retry | 155, 175–188, 214 | Suporte a refs, botão agora permitido e seleção explícita do retry; regressões mantidas. |
| Separação servidor/frontend preservada | tests/manageStoreUsers.test.mjs | teste Entry point | 249–260 | Permite a invocação frontend, mantém bloqueio de credenciais administrativas e writes diretos. |
| Harness integrado sem rede | tests/userInvites.test.mjs | compiled / sdk / mount | 1–135 | Componentes/service e FunctionsClient reais, Auth/HTTP/SELECTs simulados e foco controlado. |
| Contrato, sessão e respostas | tests/userInvites.test.mjs | testes do service | 137–186 | Normalização, payload, validações, sessão, HTTP real do SDK, partial e rede. |
| Interface, refresh e concorrência | tests/userInvites.test.mjs | testes de UserManagement / NewUserForm | 188–281 | Permissões, opções/foco, estados, sucesso, contador, erros, duplo envio e respostas tardias. |
| Relatório desta etapa | RELATORIO_CODEX.md | Gestão de Usuários Etapa 3 / mapa | 838–981 | Escopo, separação das etapas, comportamento, testes e roteiro de homologação manual. |

## Gestão de Usuários — Ajuste da Etapa 3: status de convite

Ajuste implementado em 05/10/2026. A lista distingue habilitação interna de confirmação
do convite por e-mail no Supabase Auth. Formulário, envio de convite, perfis comerciais,
lista/contador, permissões e etapas anteriores preservados. Sem commit ou push.

### Regra e fonte do status

- Inativo: profiles.active=false OU store_users.active=false, independentemente do convite.
- Convite pendente: ambos ativos, invited_at presente e email_confirmed_at ausente.
- Ativo: ambos ativos e convite confirmado; contas não originadas de convite continuam
  com a classificação de habilitação anterior.
- Badge pendente âmbar, ativo verde e inativo cinza, todos com rótulo textual.
- O campo active do service continua representando habilitação interna; status é o
  estado apresentado na coluna. Nenhum status modifica a permissão de login ou a role.

email_confirmed_at foi escolhido porque o modelo oficial Auth usa esse campo em
IsConfirmed; confirmed_at é de compatibilidade e também pode representar confirmação
de telefone. invited_at identifica a origem por convite. last_sign_in_at não é usado.
Referência: [modelo oficial do Supabase Auth](https://github.com/supabase/auth/blob/master/internal/models/user.go).

Limite semântico: o Auth confirma o e-mail ao verificar o link e pode gerar uma senha
temporária aleatória nessa operação, antes da escolha de senha no aplicativo.
Portanto, esta regra representa confirmação do convite, não uma prova independente
de que o usuário escolheu a senha. O fluxo manual continua exigindo definir a senha.
Nenhum marcador de onboarding, metadata de controle ou migration foi introduzido.
Referência: [verificação oficial do convite](https://github.com/supabase/auth/blob/master/internal/api/verify.go).

### Contrato administrativo e segurança

manage-store-users recebeu POST action=get_invitation_status com somente userIds,
entre 1 e 100 UUIDs distintos por requisição. A loja e o solicitante são derivados
do JWT validado e das permissões existentes, nunca do payload. Admin/developer precisam
ter profile, vínculo e loja ativos; operator continua recebendo 403.

Antes de consultar Auth, todos os IDs precisam pertencer à loja derivada. ID ausente
ou de outra loja rejeita a requisição inteira, sem consulta Auth desses alvos ou
divulgação de quais existem. A função usa getUserById para os alvos autorizados,
com no máximo dez consultas simultâneas, sem listUsers na ação de status.
A autorização do solicitante e os vínculos dos alvos são verificados novamente
antes de responder. Não existe transação conjunta entre Auth e PostgREST.

Resposta HTTP 200: success=true e users=[{id,invitePending:boolean}]. Não são devolvidos
e-mail, timestamps, JWT, metadata ou objeto Auth completo. Cache-Control permanece
no-store. Falha de dependência retorna erro seguro, sem sucesso parcial ou status inventado.
Referência: [getUserById oficial](https://supabase.com/docs/reference/javascript/auth-admin-getuserbyid).

O frontend mantém as leituras públicas com RLS e paginação e pede o estado Auth apenas
dos usuários internamente ativos, em lotes de até 100. Usa functions.invoke com a sessão
do cliente existente; não acessa auth.users ou Auth Admin. Valida cobertura dos IDs,
duplicidades e booleanos; erro, resposta incompleta ou cancelamento impedem exibir
uma lista com usuários falsamente Ativos. Inativos não precisam da consulta Auth.

O refresh automático depois de HTTP 201 inclui essa leitura de status. Reabrir a
aba Usuários ou atualizar a página consulta Auth novamente, sem reenviar convites.
O botão existente Tentar novamente também repete apenas as leituras.

### Validação e implantação

- 273 testes aprovados: os 229 anteriores mantidos e 44 casos acrescentados.
- Casos novos: permissões, isolamento de loja, payload/limites, resposta mínima,
  confirmação nativa, independência de login/confirmed_at legado, falhas fechadas,
  revogação/vínculo removido, prioridade de Inativo, paginação, badges, cancelamento,
  refresh imediato após convite e reabertura após confirmação sem novo envio.
- node --test --test-reporter=spec tests/*.test.mjs aprovado.
- npx.cmd tsc --noEmit e npm.cmd run lint aprovados; lint continua sendo TypeScript.
- npm.cmd run build aprovado; aviso preexistente de bundle maior que 500 kB mantido.
- Deno check de index.ts com deno.json e --no-lock aprovado.
- git diff --check e conferência de whitespace dos arquivos novos aprovados.
- Publicada somente manage-store-users no projeto jcxdkrpmrfbrhzwbzhph pelo CLI
  existente com --use-api. Função ACTIVE, versão 2, verify_jwt=true.
- Checagens HTTP reais de leitura: sem JWT=401, JWT inválido=401,
  preflight local permitido=204, preflight de origem externa=403.
- Consulta HTTP positiva com sessão de admin/developer fica no roteiro manual abaixo;
  a execução automatizada positiva usou o handler/SDK reais com transporte simulado.
- Nenhum convite real, reenvio ou criação de conta neste ajuste. Nenhuma alteração
  em Auth/configuração, secrets, dados comerciais, schema, RLS ou migrations.
- SHA-256 confirmou NewUserForm.tsx, SettingsView.tsx, index.ts e deno.json intactos.
  Os cinco arquivos B1 também conservam os hashes anteriores e não foram executados.
  Dependências, configuração e arquivos Magazord não foram editados neste ajuste.

### Leitura real dos convites existentes

A consulta administrativa somente de leitura encontrou os dois usuários convidados,
Adalberto e Silveira, com profiles.active=true, store_users.active=true e
email_confirmed_at presente. A busca por convidados vinculados sem confirmação
retornou zero registros. A confirmação ocorreu depois do convite em ambos; a
configuração mailer_autoconfirm está false. Pela regra implementada, ambos são Ativos.

O caso real ANTES do aceite não pôde ser observado: não existe, na leitura atual,
um convidado vinculado com e-mail ainda não confirmado. Não se criou conta, não se
reenviou convite nem se alteraram campos para fabricar essa condição. A identificação
do usuário esperado foi solicitada; a transição pendente→confirmado passou nos mocks.
Não se afirma que a confirmação comprova escolha de senha ou aceite manual por pessoa.

### Passos exatos para homologar com o usuário já existente

1. Se necessário, iniciar npm.cmd run dev em C:\Desenvolv\isbn. Abrir
   http://localhost:3000 e atualizar a página para carregar o frontend ajustado.
2. Entrar como Desenvolvedor ou Proprietário. Abrir Configurações → Usuários.
   Localizar o usuário já convidado; não usar Novo Usuário nem reenviar o convite.
3. Se o convite desse usuário ainda não estiver confirmado no Auth, conferir
   Convite pendente com badge âmbar. Adalberto e Silveira já estão confirmados na
   leitura atual e devem aparecer Ativo; não é possível desfazer isso nesta homologação.
4. Para um convite existente efetivamente pendente, usar somente o e-mail já recebido,
   aceitar o link e definir a senha manualmente. Fazer esse fluxo em janela separada
   mantém a sessão administrativa disponível para conferir a lista.
5. Voltar à sessão administrativa; clicar em outra aba de Configurações e depois em
   Usuários, ou pressionar F5 e reabrir Configurações → Usuários. Conferir Ativo verde,
   mesmo usuário, mesmo perfil e mesmo contador, sem novo convite.
6. Opcionalmente, na aba Rede do navegador, conferir get_invitation_status com HTTP 200
   e resposta contendo somente success e users com id/invitePending. Não copiar tokens.
   Operator continua sem Configurações; não alterar contas/permissões para testar Inativo.

## Mapa preciso de alterações — Gestão de Usuários Etapa 3 — Status de Convite

As linhas abaixo correspondem aos arquivos finais deste ajuste; os mapas anteriores
descrevem suas respectivas etapas.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
|---|---|---|---|---|
| Validação e isolamento dos alvos | supabase/functions/manage-store-users/handler.ts | validateStatusPayload / assertStoreUsers | 24–41 | Payload mínimo, até 100 UUIDs distintos e pertencimento integral à loja antes de ler Auth. |
| Consulta administrativa de convite | supabase/functions/manage-store-users/handler.ts | readingStatus / get_invitation_status | 120–154 | Autorização existente, getUserById em grupos de dez, confirmação de e-mail e retorno mínimo após revalidação. |
| Falha segura de leitura | supabase/functions/manage-store-users/handler.ts | catch / status_unavailable | 197 | Erro sanitizado para exceção inesperada da nova ação; envio de convite preservado. |
| Modelo e rótulos | src/services/usersService.ts | StoreUserStatus / StoreUser / statusLabels | 4–12, 34–37 | Status separado da habilitação interna e três rótulos da interface. |
| Composição e consulta de status | src/services/usersService.ts | loadStoreUsers / enabledIds / pending | 74–108 | Inativo prioritário, invocação segura por lote, validação completa e cancelamento antes de publicar a lista. |
| Badges | src/components/users/UserManagement.tsx | user.status / storeUserStatusLabel | 112–118 | Âmbar pendente, verde ativo, cinza inativo, com texto. |
| Harness Auth e vínculos | tests/manageStoreUsers.test.mjs | setup / getUserById / query.then | 20–119 | Simulação separada de leitura Auth e alvos, sem interferir nos testes de convite. |
| Segurança e semântica do backend | tests/manageStoreUsers.test.mjs | statusPayload / testes de status | 286–363 | Escopo, roles, confirmação, payload, falhas, revogação e lote máximo. |
| Harness e compatibilidade da listagem | tests/users.test.mjs | sdk / statusCalls / statusLabel | 39–50, 97 | Mock independente de leitura de status e uso do novo rótulo. |
| Status, prioridade e refresh | tests/users.test.mjs | testes de status e badges | 253–321 | Pendência/inatividade, lotes, respostas inválidas, cores, reabertura e abort. |
| Harness integrado e refresh imediato | tests/userInvites.test.mjs | sdk / statusCalls / teste HTTP 201 | 38–84, 234 | Leitura de status sem contabilizar convite e asserção de pendência após criar em mock. |
| Aceite sem novo envio | tests/userInvites.test.mjs | teste de reabertura após aceite | 291–299 | Mock confirma o convite e a reabertura mostra Ativo sem segunda chamada de envio. |
| Registro do ajuste | RELATORIO_CODEX.md | Ajuste da Etapa 3 / mapa | 983–1116 | Regra, fonte oficial, limite semântico, segurança, testes, deploy, evidência real e roteiro manual. |

## Gestão de Usuários — Etapa 4: editar perfil e vínculo

Etapa 4 concluída em 05/10/2026, com implementação local validada e nova versão da
Edge Function publicada. Nenhuma alteração real de usuário, convite ou vínculo foi
executada durante a implementação. Homologação positiva real fica exclusivamente
manual, com usuários existentes. Etapa 5 não iniciada. Sem commit ou push.

### Arquivos e preservação

Criado src/components/users/EditUserForm.tsx. Alterados UserManagement.tsx,
usersService.ts, supabase/functions/manage-store-users/handler.ts, os testes
manageStoreUsers.test.mjs, userInvites.test.mjs, users.test.mjs e este relatório.
Os arquivos que já estavam modificados antes da Etapa 4 foram preservados.

Os SHA-256 do início/fim confirmaram NewUserForm.tsx, SettingsView.tsx, index.ts,
deno.json, tests/magazordMode.test.mjs e os cinco arquivos B1 intactos. Nenhum
checkpoint, migration, rollback, preflight ou plano B1 foi executado.
Dependências, UserContext, configurações, secrets, CORS e redirects não foram alterados.
Não há exclusão, edição de developer, edição de nome/e-mail/senha, banimento Auth,
multiloja, nova auditoria ou alteração de profiles.active nesta etapa.

### Ação backend, autorização e contrato

Nova ação POST update_user em manage-store-users. Body estrito: action, targetUserId
e pelo menos um dos campos role/active. targetUserId deve ser UUID; role só admite
admin/operator; active deve ser boolean. store_id, actor_id, e-mail, senha, dados
Auth e demais campos são rejeitados. O backend não usa dados de metadata para autorizar.

O JWT passa por auth.getUser; authorizedStore mantém caller autenticado, profile
ativo, primeiro vínculo ativo ordenado pela loja, role admin/developer e loja ativa.
A loja continua derivada do caller, sem parâmetro de escolha e sem multiloja.
Operator recebe 403. As permissões são verificadas outra vez antes do UPDATE.

O alvo precisa pertencer à mesma loja. Ausência e outra loja recebem o mesmo 404
target_not_found, sem divulgar dados da conta ou de outra loja. Developer alvo,
inclusive o próprio developer solicitante, recebe 403 developer_not_editable.
Role developer enviada recebe 400 invalid_role, mesmo que o alvo seja comercial.

Somente store_users.role e/ou store_users.active são atualizados. Cada UPDATE
filtra store_id, user_id, role anterior e active anterior. Se o alvo mudou desde a
leitura, não há sobrescrita: 409 target_changed. Isso também impede editar um alvo
promovido tecnicamente para developer entre a leitura e a escrita.
Resposta HTTP 200: success=true e user={id,role,active}, sem perfil/Auth completo,
JWT, e-mail ou metadata. Falhas de dependência recebem mensagem sanitizada.
Referência de UPDATE filtrado/retorno: [Supabase SDK](https://supabase.com/docs/reference/javascript/update).

### Último Proprietário e próprio acesso

Antes de retirar a habilitação de um admin com vínculo ativo, por rebaixamento a
operator ou active=false, o backend conta outros admins ativos na mesma loja.
A contagem é exata, sem depender do limite de linhas retornadas, exclui o alvo e
exige profiles.active=true e store_users.active=true nos outros Proprietários.
Convite pendente não introduz um critério adicional na contagem de habilitação.

Se não existir outro Proprietário ativo, retorna 409 last_active_admin:
“Não é possível alterar este usuário porque a loja precisa manter pelo menos um Proprietário ativo.”
Falha ou ausência de contagem bloqueia a alteração. Developer solicitante respeita
a mesma proteção; ele não substitui um Proprietário comercial na contagem.

Admin pode alterar/desativar a própria conta quando existir outro Proprietário ativo.
Depois desse sucesso, a página é recarregada para o UserContext existente reler o
vínculo e aplicar as novas permissões. Rebaixado perde Configurações; desativado
encontra o bloqueio existente de vínculo inativo. Nenhuma senha/token Auth é alterado.

Limite solicitado para esta etapa: a consulta de contagem e o UPDATE não formam
uma transação serializada. A comparação protege o estado de um mesmo alvo, mas
duas alterações simultâneas em Proprietários diferentes podem passar na contagem
antes das escritas. Não foram adicionados locks, SERIALIZABLE, RPC, triggers ou B1.
A homologação deste fluxo simples deve ser sequencial.

### Interface, refresh e erros

A tabela recebeu Ações. Somente admin/operator têm Editar; developer fica sem ação.
O painel segue o padrão de Novo Usuário, com Nome somente leitura, Perfil
Proprietário/Operador e Status Ativo/Inativo, Cancelar e Salvar. O foco inicial vai
para Perfil; o botão de origem recupera foco ao fechar. Há labels e estados ARIA.

membershipActive foi acrescentado ao modelo da lista para representar exclusivamente
store_users.active. O editor usa esse campo, não o status combinado da listagem.
Assim, editar alguém com profiles.active=false não reativa globalmente seu perfil.
O badge continua seguindo a regra anterior: Inativo prioritário, Convite pendente
quando habilitado e ainda não confirmado, e Ativo após confirmação do convite.
Editar perfil ou vínculo de um convidado não cancela nem reenvia convite Auth.

O service valida o input, lê a sessão da conta esperada, verifica contexto atual
antes do envio e chama a Edge Function com o JWT existente. Transmite somente os
campos alterados. Não há UPDATE direto pelo frontend. Salvar sem mudança fecha o
painel sem invocação de escrita. Novo Usuário e Editar ficam mutuamente exclusivos.

Uma trava síncrona bloqueia duplo submit. Durante salvamento, campos e Cancelar/Salvar
ficam desabilitados. Sucesso fecha o painel, mostra Usuário atualizado/desativado
com sucesso e refaz a leitura completa da lista/perfil/status, mantendo o contador.
Editar o perfil de alguém já inativo informa atualização, não nova desativação.
Falha do refresh preserva a mensagem de sucesso e oferece retry somente de leitura.

Mensagens amigáveis tratam último Proprietário, sessão/permissão, developer protegido,
alvo ausente/outra loja, role inválida, backend indisponível e falha de rede, sem stacks.
Resultado incerto, indisponibilidade da escrita ou alteração concorrente bloqueia
nova tentativa no painel: Cancelar fecha e atualiza a lista antes de editar novamente.
Não existe repetição automática de UPDATE. Mudança de conta/loja/role/permissão fecha
o painel; desmontagem e contexto alterado suprimem respostas tardias e refresh.

### Validação e deploy

- 359 testes aprovados: os 273 anteriores preservados, com expectativas da coluna
  Ações ajustadas, e 86 novos casos de backend/service/componentes.
- Cobertura mínima solicitada completa: admin/operator nos dois sentidos, developer
  caller, operator bloqueado, developer alvo/role bloqueados, ativar/desativar,
  outro Proprietário presente, último Proprietário, próprio acesso, outra loja,
  refresh, mensagens e duplo envio. Casos adicionais cobrem payload estrito, falhas
  de contagem/escrita, comparação do estado, pendência, profile inativo, sessão,
  cancelamento, respostas inválidas e retorno tardio. Todos os dados estão em mocks.
- node --test --test-reporter=spec tests/*.test.mjs aprovado.
- npx.cmd tsc --noEmit e npm.cmd run lint aprovados; lint continua sendo TypeScript.
- npm.cmd run build aprovado; aviso preexistente de bundle maior que 500 kB mantido.
- Deno check --no-lock de index.ts com deno.json aprovado.
- git diff --check aprovado, inclusive conferência --no-index --check dos novos arquivos.
- Deploy exclusivo de manage-store-users pelo CLI existente, --use-api, sem migrations.
  Projeto jcxdkrpmrfbrhzwbzhph; metadata após deploy: ACTIVE, versão 3, verify_jwt=true.
- Após deploy houve somente leitura de metadata para confirmar publicação. Não houve
  chamada real de update_user, edição real, banimento, convite ou reenvio.
- Leitura de catálogo confirmou o FK existente store_users.user_id → profiles.id,
  utilizado na contagem; nenhum DDL ou arquivo B1 foi executado.

### Passos exatos para homologação manual com usuários existentes

1. Se necessário, executar npm.cmd run dev em C:\Desenvolv\isbn. Abrir
   http://localhost:3000, atualizar com F5 e entrar como Desenvolvedor.
   Abrir Configurações → Usuários e anotar perfis/status originais dos alvos.
2. Conferir Ações: admin/operator possuem Editar; developer não possui ação.
   Abrir um comercial: Nome somente leitura, opções comerciais e Ativo/Inativo.
   Alterar campos e Cancelar: dados originais devem permanecer na lista.
3. Escolher um Operador existente. Alterar somente Perfil para Proprietário e Salvar.
   Conferir fechamento, sucesso, perfil atualizado e mesmo contador. Editar novamente
   e voltar a Operador; confirmar os mesmos comportamentos.
4. No mesmo Operador, salvar Status Inativo. Conferir badge e contador; em janela
   separada, o login dessa conta deve encontrar o bloqueio de vínculo inativo.
   Reativar pelo Desenvolvedor; confirmar o acesso novamente, sem mudar senha.
5. Havendo outro Proprietário ativo, desativar temporariamente um Proprietário
   comercial existente; conferir sucesso e reativá-lo. Também conferir seu
   rebaixamento/restauração de perfil mantendo outro Proprietário ativo.
6. Para testar a proteção, permanecer como Desenvolvedor e deixar, manualmente,
   exatamente um Proprietário comercial ativo. Anotar e restaurar depois cada perfil/
   status temporariamente alterado. No último Proprietário, tentar salvar Operador:
   deve aparecer a mensagem de manter pelo menos um Proprietário ativo, sem mudança.
   Cancelar/reabrir e tentar Inativo: deve ser bloqueado da mesma forma. Developer
   permanece intacto e não conta como Proprietário. Restaurar os demais vínculos.
7. Entrar como Proprietário e repetir uma edição de Operador existente, confirmando
   sua autorização. Para próprio acesso, somente havendo outro Proprietário ativo:
   rebaixar/desativar a própria conta em janela separada deve recarregar a página e
   aplicar a perda de Configurações/acesso; restaurar pelo Desenvolvedor.
8. Entrar como Operador: Configurações deve continuar ausente. Se existir convite
   ainda pendente, pode editar seu vínculo: Inativo ao desativar, Convite pendente
   ao reativar antes da confirmação, sem receber outro e-mail de convite.
9. Ao terminar, restaurar todos os perfis/vínculos anotados. Não criar usuários,
   reenviar convites, editar developer, alterar Auth ou executar migrations.

## Mapa preciso de alterações — Gestão de Usuários Etapa 4

Linhas finais desta etapa; mapas anteriores registram suas respectivas versões.

| Alteração | Arquivo | Função / símbolo | Linhas finais | Implementação |
|---|---|---|---|---|
| Contrato mínimo de edição | supabase/functions/manage-store-users/handler.ts | UpdatePayload / validateUpdatePayload | 24–41 | UUID, role comercial/active boolean e rejeição de campos extras. |
| Autorização do alvo | supabase/functions/manage-store-users/handler.ts | updateCommercialUser | 43–56 | Loja do caller, alvo comercial, developer bloqueado e revalidação do solicitante. |
| Último Proprietário | supabase/functions/manage-store-users/handler.ts | count / last_active_admin | 57–65 | Contagem exata dos outros Proprietários habilitados, com profile ativo, e erro amigável. |
| Escrita restrita e comparação | supabase/functions/manage-store-users/handler.ts | changes / updated / target_changed | 66–75 | Somente role/active do vínculo, filtros de loja/alvo/estado anterior e retorno mínimo. |
| Ação e falhas seguras | supabase/functions/manage-store-users/handler.ts | updating / update_user / catch | 174, 187–193, 258 | Dispatch administrativo com HTTP 200 e erro seguro para exceções de edição. |
| Flag exclusiva do vínculo | src/services/usersService.ts | StoreUser.membershipActive / loadStoreUsers | 12, 83 | Editor distingue habilitação do vínculo de profile/status Auth. |
| Contrato e validação frontend | src/services/usersService.ts | UpdateStoreUserInput / UpdateStoreUserError / validateUpdateStoreUserInput | 203–225 | Perfis comerciais, patch mínimo e erro com indicação de revisão. |
| Sessão, invocação e mensagens | src/services/usersService.ts | uncertainUpdate / updateStoreUser | 227–271 | JWT da conta atual, HTTP via Edge, parsing real do SDK e falhas sanitizadas sem retry automático. |
| Estado e envio do editor | src/components/users/EditUserForm.tsx | EditUserForm / handleSubmit | 5–38 | Snapshot do vínculo, payload só alterado, contexto, duplo submit e bloqueio de developer. |
| Campos e feedback | src/components/users/EditUserForm.tsx | form / inputs / selects / buttons | 40–77 | Nome readonly, opções comerciais, status do vínculo, foco, mensagens e controles. |
| Coordenação e foco | src/components/users/UserManagement.tsx | editing / editButton / previousEditKey | 13–28, 63 | Editor por contexto e exclusão simultânea com formulário de convite. |
| Sucesso e refresh | src/components/users/UserManagement.tsx | EditUserForm / onCancel / onSuccess | 84–98 | Fecha, informa resultado, recarrega leitura; próprio acesso força releitura da identidade pela página. |
| Ações comerciais | src/components/users/UserManagement.tsx | coluna Ações / Editar | 127, 144–155 | Botão somente para admin/operator; developer sem ação. |
| Harness backend | tests/manageStoreUsers.test.mjs | setup / updates / count / target | 20–136 | Leituras/UPDATE/contagem simuladas sem usuários reais. |
| Casos backend de edição | tests/manageStoreUsers.test.mjs | editPayload / testes update_user | 380–486 | Roles, vínculo, autorização, último Proprietário, próprio alvo, payload, falhas e comparação de estado. |
| Regressão da tabela | tests/users.test.mjs | testes da listagem para admin/developer | 182–202 | Coluna Ações e botões comerciais, preservando demais casos anteriores. |
| Harness integrado | tests/userInvites.test.mjs | compiled / load / sdk / mount | 6–157 | EditUserForm real, FunctionsClient real, escrita/refresh e reload em memória. |
| Casos service/interface de edição | tests/userInvites.test.mjs | editId / openEdit / changeEdit / testes | 316–495 | Patch/JWT, erros reais do SDK, painel, readonly/roles, vínculo, refresh, próprio acesso e concorrência. |
| Registro da etapa | RELATORIO_CODEX.md | Gestão de Usuários Etapa 4 / mapa | 1118–1299 | Implementação, limites, segurança, preservação, validação, deploy e roteiro manual. |

## Gestão de Usuários — Homologação Final

Homologação técnica da Etapa 5 concluída em 05/10/2026.
GESTÃO DE USUÁRIOS APROVADA PARA COMMIT.

Nenhum bloqueador real foi encontrado na revisão ou nos testes do escopo entregue.
A aprovação é técnica: não converte testes com dados simulados em homologação visual
ou login real. Os registros de homologação real estão discriminados abaixo.
Nesta etapa somente RELATORIO_CODEX.md foi alterado no repositório; não houve nova
funcionalidade, correção de código, mudança em outros módulos ou novo deploy.
Por isso não foi acrescentado Mapa preciso de alterações da Etapa 5.

### Funcionalidades entregues e permissões

| Perfil autenticado e habilitado | Listar usuários | Convidar Proprietário/Operador | Editar perfil/vínculo comercial | Administrar developer |
|---|---|---|---|---|
| Developer | Sim | Sim | Sim | Não |
| Proprietário (admin) | Sim | Sim | Sim | Não |
| Operador (operator) | Não acessa Configurações | Não | Não | Não |

A listagem traz nome, perfil, contador, status e Ações. Novo Usuário contém Nome,
E-mail e Perfil com somente Proprietário/Operador. invite_user usa Auth Admin no
backend, aproveita o profile automático e cria o vínculo da loja autorizada.
HTTP 201 fecha/limpa o formulário e atualiza lista e contador. Erros e resultado
incerto recebem mensagens seguras; não há reenvio automático ou criação de developer.

get_invitation_status devolve somente ID/pendência aos alvos da loja autorizada.
Inativo tem prioridade quando profile ou vínculo está desabilitado. Com ambos
habilitados, invited_at presente sem email_confirmed_at significa Convite pendente;
convite confirmado aparece Ativo. O frontend não acessa auth.users nem Auth Admin.

Editar oferece Nome readonly, Perfil comercial e Status do vínculo, Cancelar/Salvar.
update_user aceita somente targetUserId e campos role/active quando alterados.
A escrita atinge store_users; não modifica profiles.active, e-mail, senha ou Auth.
Alvo ausente/outra loja, role developer e alvo developer são rejeitados no backend.
Caller precisa de JWT válido, profile/vínculo/loja ativos e role admin/developer.

Retirar a habilitação de um Proprietário ativo exige outro Proprietário ativo, com
contagem exata no backend e mensagem amigável. Developer não substitui Proprietário
na contagem. A comparação do estado do alvo impede sobrescrever alteração concorrente
do mesmo vínculo. Duplo submit é bloqueado no frontend; não há retry automático.

Salvar fecha o painel e relê lista/perfil/status sem alterar o contador. A alteração
do próprio acesso recarrega a página para reler a identidade. Header/App usam as
permissões atuais; operador perde Configurações/Produção, e o vínculo inativo é
bloqueado pelo carregamento de identidade existente.

### Revisão e testes finais executados

- Suíte existente completa: 359 testes aprovados, zero falhas, cancelados ou ignorados.
  Comando: node --test --test-reporter=spec tests/*.test.mjs.
- A suíte cobre lista/RLS/paginação/contador, convite/contrato/trigger esperado, status,
  edição nos dois sentidos, ativação/reativação, caller operator, developer alvo/role,
  outra loja, último Proprietário, próprio acesso, refresh, erros e duplo envio.
- Nove verificações adicionais isoladas compilaram Login/UserProvider reais em memória:
  identidade/permissões de developer/admin/operator; vínculo inativo bloqueado;
  reativação voltando a permitir acesso; profile inativo bloqueado; mudança de role
  após releitura removendo Configurações; perda de vínculo após releitura; envio
  normalizado do login ao SDK. Todas passaram, com Auth/tabelas simulados e sem rede.
  Script temporário fora do repositório; os nove checks não aumentam a contagem
  de 359 testes da suíte e não fazem parte do commit.
- TypeScript: npx.cmd tsc --noEmit aprovado.
- Lint: npm.cmd run lint aprovado; o script existente é tsc --noEmit.
- Build: npm.cmd run build aprovado. Aviso conhecido de chunk maior que 500 kB
  mantido e não bloqueante, conforme solicitação.
- Deno: check --no-lock de index.ts com deno.json aprovado, utilizando runtime/cache
  temporários já existentes. Nenhuma função foi executada contra usuário real.
- git diff --check aprovado. Arquivos novos da entrega também conferidos com
  git diff --no-index --check.
- Servidor local existente: GET http://localhost:3000 retornou HTTP 200/text/html.
  Essa checagem não equivale a inspeção visual de navegador autenticado.
- SHA-256 dos arquivos existentes antes/depois comprova preservação de código,
  configurações, testes, módulos vizinhos e dos cinco arquivos B1.

### Regressão rápida dos demais módulos

| Área | Evidência na suíte existente |
|---|---|
| Consultar ISBN | history.test.mjs e magazordIsolation.test.mjs: consulta Auto/Modo Teste, resultados, falhas e troca de contexto. |
| Cadastro Novo/Usado | history.test.mjs e magazordIsolation.test.mjs: cadastro, estoque, reaproveitamento, condições e classificação. |
| Histórico e CSV | history.test.mjs: visibilidade por role, contador, colunas CSV e separação operacional/teste. |
| ProductionView | production.test.mjs: filtros, métricas, carregamento, vazio/erro e regressão CSV. |
| operations | operations.test.mjs: contrato, actor/loja, validações e persistência simulada por role. |
| Modo Teste | magazordMode.test.mjs: perfis, controles e configuração; mock de UserManagement já existente preservado. |
| Sandbox Magazord | magazordIsolation.test.mjs e history.test.mjs: separação dos catálogos, estoque, F5 e respostas tardias. |

Os testes exercitam código real com dependências externas simuladas. Nenhuma operação
real ISBN/Magazord/estoque foi criada nesta etapa. Nenhum arquivo desses módulos
precisou de correção.

### Homologações reais já registradas e leituras atuais

- Etapa 2B: função implantada; negativos reais sem JWT/origem externa e, pela sessão
  autorizada do usuário, role developer de destino/payload arbitrário rejeitados.
- Etapa 2B: único convite autorizado para Adalberto com perfil Proprietário,
  HTTP 201, profile automático e exatamente um vínculo na loja correta.
  Nenhum retry; JWT temporário descartado após a verificação.
- Etapa 3: o usuário informou recebimento do e-mail, aceite do link, definição da
  senha, login e funcionamento do perfil Proprietário. Esse relato foi registrado.
- Ajuste de status: leitura real confirmou os convites existentes no Auth e os
  estados internos habilitados; não havia convidado pendente naquele momento.
- Etapa 4: deploy da versão 3 confirmado. Não houve UPDATE real automatizado;
  edição/desativação/reativação/último Proprietário ficaram no roteiro manual.
- Etapa 5: leitura administrativa atual encontrou cinco vínculos habilitados:
  dois admins, dois operators e um developer, todos com profiles ativos.
  Há um convidado confirmado com vínculo admin e outro com vínculo operator;
  nenhum convite vinculado ainda pendente. Essa fotografia não prova quais
  ações manuais de edição foram realizadas.
- Etapa 5: catálogo confirmou handle_new_auth_user habilitado em auth.users.
  Metadata remota confirmou manage-store-users ACTIVE, versão 3, verify_jwt=true.

Não há confirmação explícita registrada de todos os casos visuais da Etapa 4.
Essa informação foi solicitada ao usuário para completar o registro; os casos
técnicos passaram na suíte e nas verificações isoladas. Não se presume login real
de todas as contas nem se cria um teste pendente artificial para homologação.

### Limitações conhecidas e acompanhamento não bloqueante

- Convite: email_confirmed_at confirma a verificação do link; não prova isoladamente
  a escolha da senha. Não existe novo marcador de conclusão de onboarding.
- Último Proprietário: contagem e UPDATE não são serializados entre alvos diferentes.
  Duas retiradas simultâneas podem passar na contagem; a proteção simples permanece
  exatamente no escopo aprovado, sem redesenho, locks ou B1.
- Permissões de outra sessão já aberta: o menu acompanha a releitura da identidade
  em login/F5/refresh de sessão; a própria alteração força reload. Não há push de
  invalidação de outras sessões nesta entrega. A função administrativa verifica
  habilitação e role a cada chamada.
- Falha parcial de convite/resultado incerto exige revisão; não há reparo automático.
- Prosseguir com o registro da homologação visual de edição/login com as contas
  existentes, conforme roteiro da Etapa 4, se ainda não confirmado pelo usuário.
- Otimização do bundle maior que 500 kB pode ser avaliada futuramente.
- B1, governança multiloja, serialização avançada e auditoria avançada continuam
  fora desta entrega. Não se estabelece autorização para executá-los futuramente.

### Git status e conjunto exato para o futuro commit

Antes de qualquer commit, o status apresenta três arquivos rastreados modificados:
RELATORIO_CODEX.md, src/components/SettingsView.tsx e tests/magazordMode.test.mjs.
Os componentes/service, testes de usuários, função, B1 e cache CLI estão como arquivos
não rastreados. Nenhum arquivo está no index; não houve git add, commit ou push.

Incluir exclusivamente estes 13 arquivos da Gestão Simples de Usuários:

- src/components/SettingsView.tsx
- src/components/users/EditUserForm.tsx
- src/components/users/NewUserForm.tsx
- src/components/users/UserManagement.tsx
- src/services/usersService.ts
- supabase/functions/manage-store-users/deno.json
- supabase/functions/manage-store-users/handler.ts
- supabase/functions/manage-store-users/index.ts
- tests/manageStoreUsers.test.mjs
- tests/magazordMode.test.mjs
- tests/userInvites.test.mjs
- tests/users.test.mjs
- RELATORIO_CODEX.md

tests/magazordMode.test.mjs entra porque sua única alteração integra o mock do novo
UserManagement ao harness antigo de Configurações; não modifica o comportamento Magazord.

Manter fora os cinco arquivos experimentais B1, não executados nesta entrega:

- supabase/CHECKPOINT_B1.md
- supabase/migrations/20261005000100_b1_authorization_hardening.sql
- supabase/preflight/b1_read_only.sql
- supabase/rollback/20261005000100_b1_authorization_hardening.sql
- supabase/tests/b1_authorization_plan.md

Também manter fora os artefatos locais do CLI:

- supabase/.temp/cli-latest
- supabase/.temp/linked-project.json

O conjunto específico evita incluir B1 ou cache por adição genérica do diretório
supabase. Nenhuma autorização de commit ou execução B1 foi inferida da aprovação
técnica. Encerramento da Etapa 5 neste ponto, aguardando a decisão do usuário.

## Pesquisa por título — Etapa 1 (11/11/2026)

### Base, segurança e arquitetura analisadas

- Repositório: `silveira8393-svg/isbn`; worktree: `C:\Desenvolv\isbn-layout-claro`.
- Branch inicial/de referência: `feature/isbn-layout-claro`.
- Commit analisado e base da nova branch: `ca5d82b4900668b51f301ed48f0d6a9fbd604c85` — Apply the shared light workspace to ISBN history.
- Branch criada: `feature/isbn-pesquisa-titulo`. HEAD permanece no commit de base; alterações entregues no worktree, sem commit, merge, push ou publicação.
- `git status --short` inicial vazio: nenhuma alteração local pendente. Todo o histórico deste relatório foi preservado.
- Metadados Git deste worktree ficam em `C:/Desenvolv/isbn/.git/worktrees/isbn-layout-claro`; a criação da branch exigiu execução fora do sandbox, sem alterar a base.
- Fluxo ISBN: `App.handleSearch` consulta os serviços existentes e preserva sua complementação por ISBN exato, histórico, auditoria e galerias. Não foi reutilizado para título, pois isso dispararia outras fontes e combinaria dados.
- Google Books existente: `src/services/googleBooks.ts` → `/api/google-books` (`api/google-books.ts` e middleware local já existentes) → `server/googleBooksFunction.ts` → normalização em `shared/googleBooks.ts`.
- Cadastro: `createRegistrationDraft` → `ProductRegistrationForm`, com edição, validação, revisão e simulador existentes. Nenhum formulário paralelo foi criado.
- Não houve alterações em autenticação, banco, categorias, produtos reais ou serviços externos. Nenhum cadastro real na Magazord foi executado.

### Implementação

1. Seletor Por ISBN / Por título no espaço claro existente; ISBN continua sendo o modo inicial.
2. Título consulta exclusivamente Google Books, por GET no endpoint existente, com `intitle:"..."`, `printType=books` e até 20 volumes. Não há pesquisa automática, paginação ou consultas Curitiba/Amazon neste fluxo.
3. Cada candidato conserva fonte, volumeId, metadados e proveniência próprios. Não se juntam autores, editoras, datas ou ISBNs de edições diferentes. IDs repetidos são removidos apenas dentro da resposta da mesma fonte.
4. Quadros mostram capa disponível como referência, título/subtítulo, autores, editora, ano, ISBN-10/13 e fonte; campos ausentes são identificados. ISBN-10 válido pode gerar seu ISBN-13 equivalente; ISBN ausente/inválido não é inventado e identificadores contraditórios são omitidos com aviso.
5. As opções Todos e Google Books filtram candidatos. Distribuidora Curitiba e Amazon ficam desabilitadas e marcadas “em breve”; contrato de candidatos já distingue as fontes.
6. Selecionar uma edição apenas prepara a confirmação. Confirmar abre o formulário existente com `createRegistrationDraft`, sem consultar outras APIs, sem complementar a edição e sem cadastrar. ISBN é opcional conforme as regras atuais. Edição manual e navegação preservam o rascunho.
7. Mudança de texto, troca de modo/aba, identidade ou desmontagem descarta respostas atrasadas. A confirmação cancela enriquecimentos ISBN pendentes antes de criar o rascunho da edição escolhida.
8. A normalização bibliográfica compartilhada foi extraída para uma função por volume. O filtro de identidade exata da consulta ISBN continua no caminho original.
9. Tratamentos distintos para nenhum resultado utilizável, consulta inválida, indisponibilidade/timeout e resposta malformada; mantidos limites de resposta, origem, método, chave exclusivamente no servidor e cookies de Preview somente na chamada de mesma origem.
10. Capa e descrição Google Books continuam referências para conferência, conforme a política preexistente; não viram automaticamente imagem comercial ou sinopse. Categorias comerciais, preço, conservação e demais requisitos continuam sob as regras atuais do cadastro.

Referência técnica consultada: [Google Books — Performing a search](https://developers.google.com/books/docs/v1/using#PerformingSearch), operadores `intitle`, `isbn` e filtro `printType`.

### Arquivos e intervalos de linhas finais desta etapa

Os intervalos abaixo correspondem ao estado final do worktree. Em arquivos existentes, linhas não relacionadas dentro do intervalo abrangente foram preservadas.

| Arquivo | Linhas inicial–final | Alterações |
| --- | --- | --- |
| `server/googleBooksFunction.ts` | 2–62 | Contrato de título, validação exclusiva de modo, query Google e retorno múltiplo; transporte existente reutilizado |
| `shared/googleBooks.ts` | 52–132 | Mapeamento de volume reutilizável, contrato por fonte, consulta por título e normalização de múltiplos volumes |
| `src/services/googleBooks.ts` | 3–25 | Cliente por título e validação da resposta; cliente ISBN preservado |
| `src/App.tsx` | 11–828 | Pontos modificados: 11, 64, 186, 453–472, 811–816, 825 e 828; seletor e confirmação no cadastro existente |
| `src/components/TitleSearch.tsx` | 1–84 | Novo componente de pesquisa, quadros, fontes e confirmação |
| `tests/manualRegistration.test.mjs` | 91–107 | Integração App → formulário existente, com/sem ISBN, sem requisições na confirmação, edição e navegação |
| `tests/titleSearch.test.mjs` | 1–126 | Novos testes de servidor, cliente, normalização e interação do componente |
| `scripts/test-title-search-browser.mjs` | 1–126 | Teste com React/App reais no Edge, fixtures, rede bloqueada e persistência proibida |
| `RELATORIO_CODEX.md` | 1478–1553 | Seção adicionada; conteúdo anterior mantido |

### Testes e resultados

- Dependências não estavam instaladas inicialmente: `npm.cmd ci --no-audit --no-fund` concluiu; package.json e lockfile não foram alterados.
- Ambiente disponível: Node `26.13.0`; package.json solicita `24.x`. Houve aviso de engine. Homologar também com Node 24.
- `node --test tests/titleSearch.test.mjs tests/googleBooks.test.mjs tests/manualRegistration.test.mjs`: 46 aprovados, zero falhas. Abrange múltiplas edições, ISBN-10/13, ausência/conflito de identificadores, dados incompletos, erros, origem, cookies, cancelamento, duas fases de seleção, formulário existente e cadastro simulado NOVO/USADO.
- `node node_modules/typescript/bin/tsc --noEmit`: aprovado no estado final. Uma falha inicial de JSX key foi corrigida antes da verificação final.
- `npm.cmd run build` e execução final direta `node node_modules/vite/bin/vite.js build`: aprovadas. Avisos existentes de chunk acima de 500 kB e importação estática/dinâmica do cliente Supabase. Uma execução concorrente adicional encontrou falta de memória do esbuild; a repetição sequencial concluiu.
- `npm.cmd test`: executado, com falhas. Para eliminar instabilidade por concorrência/memória, a suíte completa foi repetida como `node --test --test-concurrency=1 tests/*.test.mjs`: **970 testes, 919 aprovados, 51 falhas**.
- Comparação: exportado o commit base para diretório temporário, sem modificar este worktree, compartilhando somente as dependências instaladas. A mesma suíte sequencial na base, com acesso de leitura ao Git para os testes históricos, produziu **960 testes, 909 aprovados, 51 falhas**. A comparação dos nomes normalizados das falhas foi idêntica: **nenhuma nova falha; os 10 testes adicionados passaram**.
- As falhas preexistentes concentram-se em fixtures/revisão de cadastro, histórico, cenários de galerias SP-API, autorização/provisionamento SP-API, infraestrutura e teste de escopo preso a commit histórico. Não foram mascaradas nem corrigidas fora desta etapa. Logs locais ignorados pelo Git: `.test-title-search-sequential.log`, `.test-title-search.log` e `.test-title-search-direct.log`.
- `node scripts/test-title-search-browser.mjs`: **aprovado no Edge headless**, React StrictMode + App + formulário reais. Cenários `multiple`, `without-isbn`, `empty`, `failure`; quatro chamadas simuladas, zero requisições externas, zero cadastros, zero erros de página. Verifica escolha da segunda edição, campos transferidos, ISBN opcional, edição manual e retorno ao rascunho. O sandbox impediu a inicialização da página via CDP; o teste isolado foi concluído fora dele, com rede e persistência bloqueadas. Uma espera entre montagens dos cenários foi corrigida no próprio teste.
- `git diff --check`: aprovado.
- Revisão com `vercel:react-best-practices`: hooks no topo, controles rotulados, estados acessíveis, seleção por identidade, cancelamento na desmontagem e sem novas bibliotecas ou CSS global. Não houve teste visual humano de aprovação do layout.

### Pendências, riscos e homologação

- **Pronta para homologação funcional no navegador**, com a ressalva das 51 falhas já presentes na base e a necessidade de conferir o visual e a consulta real com a configuração existente de `GOOGLE_BOOKS_API_KEY`. Nenhum deploy foi feito e não se declarou validação real da API Google em ambiente autenticado.
- Passos sugeridos: abrir Consultar → Por título, buscar uma obra com várias edições, conferir editora/ano/ISBN, selecionar e confirmar, ajustar campos no formulário e alternar NOVO/USADO. Repetir com obra sem ISBN e com título inexistente. Voltar a Por ISBN e conferir o fluxo habitual. Não concluir gravações reais na Magazord.
- Limite intencional: primeiros 20 resultados. Busca por frase pode exigir tentativa com um título mais curto; paginação/refinamento por autor/editora ficam para evolução posterior.
- Ausências e divergências da API continuam exigindo conferência humana. Fonte original permanece no candidato e no originalBook; links do cadastro continuam sujeitos à validação preexistente por ISBN, inclusive quando ele está ausente.
- Nenhum evento de título é registrado falsamente como `pesquisa_isbn`; histórico e auditoria existentes não foram remodelados. Histórico próprio de pesquisa por título pode ser especificado em etapa posterior.
- A suíte global permanece vermelha na base e na funcionalidade. Corrigir suas 51 falhas em trabalho separado antes de usá-la como bloqueio confiável de entrega.
- Revalidar em Node 24 e com contas de homologação; nenhum login ou escrita real foi usado nos testes.

### Próximas etapas: Curitiba e Amazon

- Implementar adaptadores exclusivos de pesquisa por título com o contrato `TitleSearchCandidate`, chave por volume/produto e fonte original; verificar capacidades, limites e autenticação das APIs oficiais de cada serviço.
- Cada fonte deverá ter estados e testes próprios de disponibilidade, resultados incompletos, múltiplas edições, limites e cancelamento; não reutilizar automaticamente complementação por ISBN no fluxo de título.
- Habilitar cada aba somente após implementação e homologação. Todos deverá agregar candidatos identificados por fonte, sem fundir metadados entre APIs; estender seleção para identidade composta fonte + chave.
- Preservar a confirmação manual e o mesmo formulário. Nenhuma integração de título Curitiba/Amazon foi ativada nesta etapa.

## Preparação para homologação da pesquisa por título — 11/11/2026

### Revisão antes da publicação

- Branch conferida: `feature/isbn-pesquisa-titulo`, derivada de `feature/isbn-layout-claro` no commit `ca5d82b4900668b51f301ed48f0d6a9fbd604c85`.
- Revisados integralmente os nove arquivos desta etapa: `RELATORIO_CODEX.md`, `server/googleBooksFunction.ts`, `shared/googleBooks.ts`, `src/App.tsx`, `src/services/googleBooks.ts`, `src/components/TitleSearch.tsx`, `tests/manualRegistration.test.mjs`, `tests/titleSearch.test.mjs` e `scripts/test-title-search-browser.mjs`. Nenhum arquivo fora do escopo será incluído.
- A conferência manual e a varredura de padrões de chaves, tokens, JWTs, senhas e chaves privadas não identificaram credenciais reais nesses arquivos. A ocorrência em `tests/manualRegistration.test.mjs:20` é `synthetic-session`, fixture já existente. Referências a nomes de variáveis de ambiente não contêm seus valores; IDs de fixtures são sintéticos. Arquivos `.env`, cache, dependências e artefatos de build não são incluídos.
- Nenhuma configuração de produção, variável de ambiente, autenticação ou integração externa foi alterada. Não houve cadastro real na Magazord, merge ou promoção de deployment.

### Revalidação com Node 24

- Runtime temporário no cache npm: Node `v24.22.2`, sem modificar dependências, lockfile, configuração global ou versão padrão do sistema.
- `node24 node_modules/typescript/bin/tsc --noEmit`: aprovado.
- `node24 --test --test-concurrency=1 tests/titleSearch.test.mjs tests/googleBooks.test.mjs tests/manualRegistration.test.mjs`: **46 testes aprovados, zero falhas**.
- `node24 node_modules/vite/bin/vite.js build`: aprovado, 2046 módulos transformados. Persistem os avisos de bundle acima de 500 kB e importação estática/dinâmica do cliente Supabase.
- `node24 scripts/test-title-search-browser.mjs`: aprovado no Edge headless, cenários `multiple`, `without-isbn`, `empty` e `failure`; quatro chamadas simuladas, zero requisições externas, zero cadastros e zero erros de página.
- `git diff --check`: aprovado.
- A suíte global não foi repetida nesta preparação; mantém-se a comparação documentada acima: as mesmas 51 falhas na base e na funcionalidade, sem novas falhas na etapa anterior.

### Destino e acompanhamento

- Remoto confirmado: `https://github.com/silveira8393-svg/isbn.git`. A nova branch ainda não existia no remoto no início desta preparação. A publicação usará explicitamente apenas `refs/heads/feature/isbn-pesquisa-titulo`, sem force push.
- Vercel inspecionada somente por leitura, usando a conta Pessoal: projeto `isbn`, ID `prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e`, equipe `team_6Mb3ib4RldlG91XsfpCCDvYF`, runtime configurado `24.x`. O Preview existente da base confirma a integração com `silveira8393-svg/isbn`.
- Última implantação de produção observada antes do push: `dpl_4pwx2HrjCuZNCe4xWUi62HDTeH6x`, branch `main`, commit `93ff20473ca68b50d42d075276e07c624772c9e0`. Nenhuma operação será feita sobre ela.
- Esta atualização acompanha o commit funcional. Após o push, o resultado da criação automática do Preview será acrescentado ao relatório em commit exclusivamente documental, sem modificar o código homologável.

### Resultado da publicação e Preview

- Commit funcional publicado: `1fc72b05672f306598668c109ca2e42722a315b8` — `feat: add Google Books title search with manual edition selection`.
- Push realizado exclusivamente para `origin/feature/isbn-pesquisa-titulo`, com rastreamento da branch remota; sem merge, force push ou alteração de outra branch.
- A integração Git da Vercel criou automaticamente o deployment `dpl_HYH6smjL9XP3YEK7GZG2es2bUnKG`. Estado verificado: **READY**. Origem confirmada nos metadados: `silveira8393-svg/isbn`, branch `feature/isbn-pesquisa-titulo`, SHA `1fc72b05672f306598668c109ca2e42722a315b8`, ambiente Preview (`target: null`, sem destino production).
- URL exata para homologação deste commit: **https://isbn-75fnzmzcz-silveira8393-svgs-projects.vercel.app**.
- Inspeção do deployment: https://vercel.com/silveira8393-svgs-projects/isbn/HYH6smjL9XP3YEK7GZG2es2bUnKG.
- A produção foi reinspecionada após a publicação e continua no mesmo deployment `dpl_4pwx2HrjCuZNCe4xWUi62HDTeH6x`, commit `93ff20473ca68b50d42d075276e07c624772c9e0` da branch `main`.
- Não foi necessário configurar ou autorizar nada adicional para gerar este Preview. Não houve criação manual de deployment, mudança de proteção de acesso, variáveis de ambiente ou integrações. A conta Vercel Pessoal permitiu a inspeção; a segunda conexão disponível foi descartada após negar acesso à sua própria equipe, sem solicitar ou alterar permissões.
- A disponibilidade foi confirmada pela API Vercel como READY; a homologação humana autenticada, a conferência visual e a pesquisa real Google Books ficam para o operador no navegador. Os testes executados nesta preparação usaram fixtures e não gravaram na Magazord.
- Esta subseção é entregue em um segundo commit exclusivamente documental. O Preview acima fixa o SHA funcional testado; um Preview adicional pode ser gerado automaticamente ao publicar este relatório, contendo o mesmo código da aplicação.

## Etapa 2 por título — Fase A bloqueada e modal Google Books (11/11/2026)

### Base e decisão de escopo

- Referência: branch `feature/isbn-pesquisa-titulo`, commit `754c18b69bf998910791246d1ae58cd1fca5b950`. Git status inicial limpo; nenhum trabalho local foi sobrescrito.
- Branch exclusiva criada: `feature/isbn-amazon-titulo-etapa2`.
- Aplicada a alternativa expressamente autorizada na seção 13 do pedido: quando a Fase A não comprovar autorização apropriada, não integrar Amazon e implementar/testar exclusivamente o modal Google Books em commit próprio.
- Nesta entrega, somente `src/components/TitleSearch.tsx`, seus testes direcionados, o script de navegador e este relatório são alterados. Backend, clientes Amazon, pesquisa ISBN, cadastro, credenciais, OAuth, variáveis, banco, Magazord e arquivos históricos permanecem intactos.

### Fase A: evidência técnica existente e impedimento

- A conciliação anterior confirmou, somente por leitura dos logs, que o Preview `isbn-75fnzmzcz-silveira8393-svgs-projects.vercel.app` corresponde ao commit funcional `1fc72b05672f306598668c109ca2e42722a315b8` e ao deployment `dpl_HYH6smjL9XP3YEK7GZG2es2bUnKG`.
- Registro existente: `GET /api/amazon/spapi/catalog`, HTTP da Function **200**, cache **BYPASS**, em 11/11/2026 às **19:29:33.410 de Brasília**, ID `trtq9-1794436173410-1af6bb6e0185`. O código desse deployment exige autorização interna, troca LWA e resposta Catalog Items válida para retornar sucesso. Isso evidencia respostas upstream 2xx, sem comprovar seus códigos numéricos individuais. O registro não conserva ISBN, cabeçalho de loja, corpo ou vendedor; a vinculação ao ISBN `9786555320350` e à loja Sebo Livraria Sul é também evidência observacional fornecida pelo operador.
- A rejeição `selectedStore === config.store` foi introduzida deliberadamente no commit `0a2834f901b46953f21729d67f844a43796de2fc`: separa a loja operacional da loja vinculada às credenciais, valida perfil e vínculo operacional e admite developer/admin/operator. A documentação anterior que descreve consulta somente pela própria Silveira Lab está desatualizada em relação ao código.
- **Funcionamento técnico não equivale à comprovação do escopo organizacional autorizado pela Amazon.** Permanecem sem evidência suficiente o vínculo efetivo vendedor/aplicativo, a aprovação vigente de Product Listing e a autorização apropriada para atendimento à Livraria Sul com a conta configurada da Silveira Lab. Não se declarou que os segredos são inválidos ou que o acesso técnico está indisponível.
- Referências oficiais já consultadas: [Search catalog items](https://developer-docs.amazon/sp-api/docs/search-catalog-items) e [Authorize Private Applications](https://developer-docs.amazon/sp-api/docs/self-authorization). A primeira exige autorização do selling partner e papel Product Listing aprovado; a segunda descreve autoautorização em nome da própria organização. A operação suporta keywords, mas isso não comprova o escopo da conta configurada.
- **Decisão: Fase A bloqueada.** Nenhuma chamada Amazon ou troca LWA foi feita nesta etapa; segredos não foram lidos/exportados e não houve tentativa de contornar controles. `keywords=O Alquimista` não foi executado. Assim, não há HTTP upstream, quantidade, ASINs, ISBNs, campos, edições ou paginação real a relatar desta consulta.
- Fases B/C/E/F Amazon não iniciadas: nenhuma rota, adaptador, status por fonte ou paginação Amazon foi implementado; sua aba continua desabilitada. Não houve uso, execução, alteração, exclusão ou fallback para o mecanismo HTML histórico.

### Modal implementado

- Substituído o painel de confirmação ao final da lista por um diálogo nativo centralizado, aberto imediatamente após selecionar uma edição Google Books.
- Mostra capa como referência quando disponível, título, subtítulo, autores, editora, ano, ISBN-10/13 e fonte, identificando ausências.
- Ações: **Confirmar edição e abrir cadastro** e **Cancelar**. Escape também cancela. O foco inicial fica em Cancelar; Tab/Shift+Tab permanecem nos controles; cancelamento devolve foco ao resultado selecionado sem rolar a lista.
- Resultados e pesquisa permanecem ao cancelar. O diálogo usa nome e descrição acessíveis, fundo inerte, largura responsiva, altura limitada à janela e rolagem interna.
- Confirmar reutiliza o callback e o formulário existentes. Não cria consultas, cadastros, publicações, preços ou estoque. Cancelar não altera rascunhos; o mapeamento e a navegação do cadastro permanecem os existentes.
- Google Books conserva o limite de 20 volumes. Amazon e Distribuidora Curitiba permanecem desabilitadas na busca por título.

### Arquivos e linhas afetadas

Intervalos finais desta entrega; linhas não relacionadas dentro dos intervalos abrangentes foram preservadas.

| Arquivo | Linhas inicial–final | Alteração |
| --- | --- | --- |
| `src/components/TitleSearch.tsx` | 22–127 | Referências do diálogo/gatilho, abertura, cancelamento, foco, modal e ações; remoção do painel antigo |
| `tests/titleSearch.test.mjs` | 107–137 | Atualização da confirmação e teste de cancelamento/Escape, foco e ausência de consulta adicional |
| `scripts/test-title-search-browser.mjs` | 4–145 | Fixtures com 20 resultados/capa, CSS real do build, desktop/mobile, teclado via CDP e verificação do modal/cadastro |
| `RELATORIO_CODEX.md` | 1593–1651 | Diagnóstico da Fase A, entrega permitida, verificações e situação de publicação |

### Testes, falhas encontradas e correções

Runtime reutilizado do cache já instalado: **Node 24.22.2**; nenhuma dependência instalada ou lockfile alterado.

- TypeScript: `node24 node_modules/typescript/bin/tsc --noEmit`, aprovado no estado final.
- Build: `node24 node_modules/vite/bin/vite.js build`, aprovado. Mantidos os avisos conhecidos de bundle grande e importação estática/dinâmica Supabase. Nenhuma configuração alterada.
- Testes focados: `node24 --test --test-concurrency=1 tests/titleSearch.test.mjs tests/googleBooks.test.mjs tests/manualRegistration.test.mjs`, **47 aprovados, zero falhas**. Incluem ISBN e formulário existente NOVO/USADO, obras sem ISBN, campos ausentes, respostas atrasadas, modal e fontes futuras desabilitadas.
- Navegador: `node24 scripts/test-title-search-browser.mjs`, aprovado no Edge isolado em **1280 × 900**; `node24 scripts/test-title-search-browser.mjs --mobile`, aprovado em **390 × 900**. Cada execução cobre quatro cenários: múltiplos resultados, sem ISBN, nenhum resultado e falha Google Books. São 20 cartões nas listas válidas, quatro chamadas simuladas por execução, zero requisições externas, zero cadastros e zero erros de página.
- Verificações reais de DOM/CSS: diálogo `:modal`, conteúdo/capa, centralização, limites da janela, foco inicial, Tab/Shift+Tab reais, Escape, Cancelar, preservação dos 20 cartões, retorno de foco, confirmação sem requisição e edição do rascunho ao navegar.
- A primeira execução focada revelou que o helper de texto do teste ignorava números; corrigido para conferir o ano renderizado. A primeira execução de teclado revelou que o diálogo nativo podia mover foco ao documento ao pressionar Tab no último botão; adicionada retenção explícita nos extremos. A medição inicial de centralização foi ajustada para descontar a barra de rolagem, usando a largura útil da janela. Todos esses pontos foram revalidados.
- `git diff --check`: aprovado. Suíte global não executada, conforme o pedido. Nenhum teste Amazon por título simulado foi criado para representar como implementada uma fase bloqueada.
- Revisão React/acessibilidade conforme a skill já adotada `vercel:react-best-practices`; referência do diálogo: [MDN dialog](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog).

### Riscos, Preview e próximos passos

- Esta entrega homologa **somente o modal Google Books**; não declara validação ou integração Amazon por título.
- Antes da Fase A, obter evidência não sensível do aplicativo, da conta vendedora, do papel Product Listing e do escopo permitido entre Silveira Lab e Livraria Sul. Nenhuma rotação, mudança de OAuth, permissão ou ajuste de loja foi inferido como autorizado.
- Após comprovação, o menor ensaio é uma única chamada oficial com LWA existente, keywords `O Alquimista`, marketplace Brasil, pageSize 10 e os datasets solicitados, sem identifiers e sem alterar controles de acesso. Implementação/paginação permanecem posteriores ao sucesso desse ensaio.
- O modal utiliza HTMLDialogElement.showModal e foi validado no Edge atual. Homologação humana com tecnologias assistivas e nos navegadores móveis usados pela equipe continua recomendada.
- Publicação limitada à branch exclusiva de desenvolvimento, incluindo apenas o modal autorizado e seu diagnóstico. Nenhum merge, promoção ou alteração de produção, ambiente, proteção de Preview, Supabase ou Magazord. O resultado do push/Preview será registrado após a operação, em atualização documental.

## Amazon SP-API por título — implementação local (2026-11-11)

- Branch: `feature/isbn-amazon-titulo-etapa2`; base analisada: `4518ec72117e1332b4616e929f261a0291f50470`. Havia somente a atualização documental anterior deste relatório, preservada fora do novo commit funcional.
- Rota oficial existente aceita `title` ou `isbn`, exclusivamente. Título usa `searchCatalogItems`, `keywords`, marketplace Brasil, `pageSize=20`, LWA e autorização existentes. Consulta ISBN preservada; sem fallback ou extração HTML.
- Título é bloqueado no servidor fora de `NODE_ENV=development` e em Preview/produção Vercel. Cliente exige build de desenvolvimento, ambiente operacional de desenvolvimento, usuário desenvolvedor ativo e loja selecionada. Autorização efetiva permanece validada no servidor.
- Candidatos separados por fonte, marketplace e ASIN; campos bibliográficos disponíveis, ISBNs validados, avisos de ausência/conflito, capa somente de referência. Não presume ISBN exclusivo por ASIN. Dados de produtos/fontes diferentes não são concatenados.
- Aba Todos reúne Google Books e Amazon; respostas independentes permitem selecionar Google mesmo com Amazon pendente/falhando. Modal existente e formulário atual reaproveitados, sem cadastro automático.
- Erros de autorização, 429, transporte, resposta incompleta e ausência de resultados possuem tratamento. Primeiros 20 candidatos; quando houver mais, a interface solicita refinar o título, sem novas chamadas automáticas.

Arquivos desta entrega:

- `server/spapi/catalog.ts`, `server/spapi/handler.ts`: palavras-chave, projeção e restrição de desenvolvimento.
- `shared/amazonTitle.ts`, `src/services/amazonTitle.ts`, `src/types.ts`: contrato, normalização, identidade, sessão existente e cliente oficial.
- `src/components/TitleSearch.tsx`, `src/App.tsx`: abas, fontes independentes, contexto de desenvolvimento e seleção existente.
- `vite.config.ts`: encaminhamento local para o mesmo handler, mantendo a lista de origens HTTPS autorizadas.
- `tests/amazonTitle.test.mjs`, `tests/titleSearch.test.mjs`, `tests/spapiOfficial.test.mjs`, `scripts/test-title-search-browser.mjs`: testes simulados focados e opção `--amazon` no teste de navegador existente.
- `RELATORIO_CODEX.md`: este registro.

Validação com Node **24.22.2**:

- `node --test --test-concurrency=1 tests/amazonTitle.test.mjs tests/titleSearch.test.mjs`: **15/15 aprovados**.
- `node --test --test-concurrency=1 --test-name-pattern='title|catalog|equivalent ISBN|all four' tests/spapiOfficial.test.mjs`: **8/8 aprovados**, incluindo regressão ISBN e isolamento do servidor oficial.
- `tsc --noEmit`: aprovado. `vite build`: aprovado; avisos de bundle grande e importação estática/dinâmica da biblioteca de sessão, sem falhas.
- `node scripts/test-title-search-browser.mjs --amazon`: aprovado no Edge, 1280 px; múltiplas edições, sem ISBN, vazio, falha, foco/Tab/Escape/cancelamento, confirmação no cadastro atual e edição manual. **8 respostas simuladas, zero consultas externas, zero cadastros, zero erros de página**. Controle CDP exigiu execução fora do sandbox; teste permaneceu isolado e com rede bloqueada.
- Revisão React: requisições concorrentes e independentes, atualizações funcionais de estado, descarte de respostas antigas, identidade por fonte e modal acessível preservado. Nenhuma suíte global executada.

Pendências e limites: validação oficial real e confirmação do escopo de autorização continuam para etapa autorizada posterior; integração sem liberação comercial. Desenvolvimento real requer origem HTTPS já autorizada e configuração existente válida; localhost HTTP continua bloqueado, sem relaxar segurança. Paginação além dos primeiros 20 não faz parte desta entrega. Sem push, merge, Preview ou alterações em produção, Vercel, Supabase, Magazord, credenciais ou OAuth.

## Etapa 3 — bibliografia, referências e Curitiba por título (2026-11-12)

- Branch exclusiva: `feature/isbn-etapa3-bibliografia-referencias`, derivada de `f5ae3eda01b70fa1a41908838e80162afadfdeb6`.
- Commit funcional publicado: `033bd35c59c3916576b89b58cd52c5e5b778ddeb`. A alteração documental anterior foi preservada fora dos commits desta entrega.
- Amazon: paperback/softcover e hardcover/hardback passam aos valores CC/CD já aceitos pelo cadastro (`CC - Capa Convencional`, equivalente à capa comum, e `CD - Capa Dura`). Formatos desconhecidos ficam vazios para edição manual; outros formatos reconhecidos do fluxo ISBN foram preservados. Autores pessoais inequivocamente invertidos são normalizados, preservando partículas, nomes compostos e créditos ambíguos.
- Editora: somente atributos explicitamente bibliográficos do ASIN, incluindo `book_publisher` e `publishing_company` quando presentes; fabricante e marca não são usados. Nenhuma consulta Amazon nova para enriquecimento.
- Referência da obra no início do cadastro, após a identificação bibliográfica: fonte, ASIN/volume/produto e link HTTPS validado, aberto em outra aba. Amazon usa ASIN real; Google usa o URL retornado do volume; Curitiba reaproveita somente URLs atestadas pela infraestrutura existente. Referências funcionam sem ISBN quando a identidade da fonte permite. Nenhuma busca genérica ou URL inventada.
- Referências e fonte são preservadas no histórico local existente, incluindo seleções por título e eventos do cadastro simulado. Registros antigos sem URL continuam válidos; referências existentes não são substituídas. CSV, chaves do armazenamento, exportação comercial e snapshots permanecem sem novos links. Não houve migração ou gravação real na Magazord.
- Curitiba por título implementada: lista de até 20 candidatos identificados por código, sem seleção automática, fontes independentes e ficha individual somente após escolha manual. Fichas são reutilizadas dentro da mesma pesquisa; timeout, serviço indisponível, vazio, dados inválidos e falha individual têm tratamento. Uma ficha Curitiba pendente não bloqueia seleção Google/Amazon nem pode substituir uma seleção posterior.
- A liberação Amazon em Preview inclui explicitamente esta nova branch e mantém a anterior; produção segue bloqueada para Amazon por título. Nenhuma variável, credencial, permissão ou configuração externa foi alterada.

### Validação pontual da Distribuidora Curitiba

- Fonte: `https://distribuidoracuritiba.com.br/up-server/public/service`; não foi usada a busca VTEX das Livrarias Curitiba.
- Bootstrap público `POST /auth/loginAcessoPublico`: HTTP 200, sessão mantida somente em memória.
- Configuração pública 41 obtida por `POST /query/execute/upConfiguracaoController/getConfiguracao`, conforme JavaScript oficial: opção 1 = **Cód. ou Descrição**, opção 4 = **ISBN ou Cód. Barras**.
- ISBN `9788584390670`, filtro 4: HTTP 200, produto `LV415976`. Título `O Alquimista`, filtro 4: vazio, confirmando que o filtro ISBN não serve para título.
- Título `O Alquimista`, filtro 1: HTTP 200, **cinco códigos de produto distintos**, entre eles `LV415976`, `LV554823`, `LV544191` e `LV556476`. Uma ficha individual por `POST /query/execute/produtoController/findProdutoByPrimaryKey`: HTTP 200, com autor, editora, ano, edição, ISBN, formato, idioma e páginas nos campos AD_.
- Preflight OPTIONS: HTTP 200, origem `*`, método POST e content-type permitidos. Nenhuma coleta massiva, contorno de bloqueio ou persistência de sessão. Não houve novas consultas reais Amazon.

### Arquivos e intervalos do commit funcional

Os intervalos abaixo indicam as linhas adicionadas/alteradas; trechos não relacionados entre intervalos não foram modificados.

| Arquivo | Linhas |
|---|---|
| `scripts/test-title-search-browser.mjs` | 16–17, 25, 32–41, 45–46, 73–76, 86, 89, 98–99, 101–107, 109–113, 117 |
| `server/spapi/catalog.ts` | 110 |
| `shared/amazonBibliography.ts` | 1–19 |
| `shared/amazonTitle.ts` | 6, 37, 40 |
| `shared/amazonTitleEnvironment.ts` | 5 |
| `src/App.tsx` | 12, 301–306, 333–334, 475–479, 574–575, 626–627 |
| `src/components/EditionReferenceLinks.tsx` | 1–19 |
| `src/components/SearchHistoryGroup.tsx` | 8, 85, 90, 204–205 |
| `src/components/TitleSearch.tsx` | 7, 9–10, 15, 22–25, 51–65, 72–73, 100–112, 118, 129, 132, 156–157 |
| `src/components/magazord/ProductRegistrationForm.tsx` | 20, 430 |
| `src/services/amazonOfficial.ts` | 9, 340, 342 |
| `src/services/distribuidoraCuritiba.ts` | 5–7, 106, 109, 219–225, 349–415 |
| `src/types.ts` | 20–21, 97, 232–233, 255–262 |
| `src/utils/draft.ts` | 12, 108 |
| `src/utils/editionReferences.ts` | 1–48 |
| `tests/spapiIntegrated.test.mjs` | 124, 171, 188, 278, 473–474, 530, 1195 |
| `tests/spapiOfficial.test.mjs` | 358–359 |
| `tests/stage3Bibliography.test.mjs` | 1–118 |
| `tests/titleSearch.test.mjs` | 89, 91, 95, 111, 179–216 |
| `RELATORIO_CODEX.md` | 1691–1752 (seção documental desta etapa na cópia de trabalho) |

### Testes e pendências

- Runtime: **Node 24.22.2**, sem instalação de dependências.
- `stage3Bibliography`, `titleSearch`, `amazonTitle` e `sourceLinks`: **35 aprovados**. `curitibaProductLink`: **10 aprovados**. `manualRegistration`: **19 aprovados**. Seleção focada de `spapiIntegrated`: **8 aprovados**. Seleção focada de `spapiOfficial`: **9 aprovados**. Persistência/isolamento do `history`: **5 aprovados**. Total: **86 testes focados aprovados**; suíte global não executada.
- TypeScript `tsc --noEmit` e `vite build`: aprovados. Avisos de bundle grande e importação estática/dinâmica da biblioteca de sessão permanecem, sem erro de build.
- Navegador Edge isolado, desktop 1280 px: `scripts/test-title-search-browser.mjs --amazon` e `--curitiba` aprovados. Normalização Amazon, múltiplas edições, ausência de ISBN, seleção/cancelamento/Escape, ficha sob demanda, referências no cadastro/histórico e edição manual validadas. Respectivamente 16 e 14 respostas simuladas, **zero consultas externas e zero cadastros reais**, sem erros de página.
- A execução expandida de `tests/history.test.mjs` encontrou falhas antigas no harness de confirmação do cadastro simulado (`btn-confirm-magazord-registration` ausente). O caso “Search continuation: normal” foi reproduzido carregando App e formulário do commit-base `f5ae3ed`, sem substituir arquivos de trabalho. Não foi ampliado o escopo para reparar esse harness; os cinco casos direcionados de persistência e os 19 testes atuais de cadastro passaram.
- Revisão React: fontes concorrentes, estado atualizado funcionalmente, rejeição de respostas atrasadas, identificação por fonte/produto, links fora dos botões do histórico e modal existente preservado.

### Publicação

- Preview funcional **READY**: **https://isbn-kmbtb4rg6-silveira8393-svgs-projects.vercel.app**; deployment `dpl_GNoWr5h9ysUfRxGfW5GcR2WF6XV3`, metadados confirmando a branch e o SHA funcional acima. A URL é fixa para esse commit; o commit documental posterior mantém o mesmo código funcional.
- Projeto `isbn`, equipe `silveira8393-svgs-projects`, proteção `all_except_custom_domains` conferida por leitura. Produção de referência: `dpl_4pwx2HrjCuZNCe4xWUi62HDTeH6x`, SHA `93ff20473ca68b50d42d075276e07c624772c9e0`.
- Reinspeção após publicação: produção permaneceu com esse mesmo ID e SHA. HEAD sem autenticação do Preview retornou HTTP 302 para a proteção Vercel; nenhuma proteção foi alterada.
- Somente a nova branch foi publicada, sem merge, force push, promoção ou alteração de produção. Homologação humana no Preview é recomendada; paginação além dos primeiros 20 e manutenção do harness antigo de histórico permanecem fora desta entrega.

## Recuperação isolada v1.5.0 para Production (2026-11-13)

- Branch release/isbn-v1.5.0-production criada diretamente de 52b49baec10b6fc6cd2681d0ca7e0d3949000187 (tag congelada demo-v1.0). Nenhum commit posterior incorporado. Branch de melhorias, tags e relatório documental local anterior preservados.
- Alterações funcionais exclusivamente em shared/amazonTitleEnvironment.ts (linhas 1–8) e vite.config.ts (linha 18): Production exige VERCEL_ENV=production e NODE_ENV=production; Preview permite esta release e as duas branches já autorizadas na base. Build e servidor compartilham a política. Referência técnica restrita à política de 45a9e337, sem cherry-pick; autenticação, vínculo de loja, credenciais e GET oficial preservados.
- GOOGLE_BOOKS_API_KEY presente globalmente em Production e Preview, conferida apenas por metadados Vercel, sem descriptografar valores. Mapeamento Google Books preservado da base; complementação por ISBN pós-demo, melhorias de editora e dimensões posteriores não importadas.
- Categorias: MAGAZORD_BASE_URL, MAGAZORD_API_USER, MAGAZORD_API_PASSWORD e MAGAZORD_STORE_ID presentes globalmente em Preview e ausentes em Production. Alternativas VITE_SUPABASE_* de autenticação presentes nos dois ambientes. As quatro ausências são impedimento concreto à leitura de categorias em produção (503 store_not_configured/not_configured). Nenhuma variável alterada. GET /v2/site/categoria e simulador mantidos.
- Node 24.22.2: 87 testes direcionados aprovados: amazonTitle/googleBooks/titleSearch/stage3Bibliography/magazordCategories (66), política/rota Amazon e configuração Vite (7), histórico/CSV (5), integração ISBN (3), cadastro NOVO/USADO e edição manual (6). TypeScript --noEmit e build Vite em contexto Production aprovados. Avisos conhecidos de import.meta nos harnesses CJS, tamanho do bundle e importação estática/dinâmica. Sem suíte global ou consultas reais Amazon/Magazord.
- Testes alterados/adicionados: tests/spapiOfficial.test.mjs (papéis, matriz de ambientes, autorização e GET Production/Preview) e tests/releaseProduction.test.mjs (flag do build). Demais funcionalidades intactas.
- Publicação exclusivamente em Preview protegido via Git/Vercel, build novo Node 24 e configuração atual do Preview. Produção de referência: dpl_6zJZY1dHvoX9PKufGNbsMm8fDZBc. Sem deploy Production, merge, alteração de tags, Supabase, produto, estoque ou gravação Magazord. SHA/URL finais serão registrados localmente após READY.
- Antes de produção: regularizar de forma autorizada as quatro configurações de categorias e homologar o Preview. Presença da chave Google não comprova retorno real em produção; validação real de navegador fica para o operador.


## Magazord — Etapa 4: criação Pai/Filho, implementação local (2026-11-18)

- Branch: feature/magazord-homologacao-etapa3. Base: ac27e0bab31626fa6ba20b72681744b668dc226b. Sem push, deploy, merge, alteração de variáveis/aliases, aplicação de SQL ou requisição operacional real nesta execução.
- Arquivos desta entrega: api/magazord/registration.ts; server/magazordRegistration.ts; server/magazordRegistrationStore.ts; shared/magazordRegistration.ts; src/services/magazordRegistration.ts; src/components/magazord/MagazordRealRegistration.tsx; src/components/magazord/ProductRegistrationForm.tsx; vite.config.ts; supabase/setup/magazord_registration_journal.sql; tests/magazordRegistration.test.mjs; tests/magazordRegistrationUi.test.mjs; este resumo. Pesquisa por título, consultas anteriores, lógica NOVO/USADO e serviço do simulador não alterados.
- Endpoint interno: POST /api/magazord/registration, ações preview (somente leituras remotas e revisão de payload) e create (orquestração). Protegido por Bearer validado no Supabase, AAL2 do mesmo usuário, perfil/vínculo developer/admin/operator e loja ativos, origem same-origin e x-isbn-store-id igual ao MAGAZORD_STORE_ID. Campos, tamanho do JSON e IDs validados. Basic Auth só no servidor. Qualquer base diferente do host exato de homologação é bloqueada, inclusive produção válida; redirect:error e ausência de fallback.
- Documentação oficial consultada diretamente: https://docs-v2.api.magazord.com.br/api/post-produto/ e https://docs-v2.api.magazord.com.br/api/post-produto-derivacao/. Os schemas do body estão em recursos públicos carregados pelo site (504fbad3.5bffdee2.js e 15737df6.fc52602b.js); foram lidos como dados, sem executar código remoto.
- Pai: POST /v2/site/produto. Obrigatórios documentados: codigo (string, máximo 25), nome (string, máximo 100), marca (ID inteiro previamente cadastrado), derivacoes (array de IDs), categorias (array de IDs), produtoLoja (array, cada item exige loja numérica), origemFiscal (inteiro para produto tipo 1). O payload inclui tipo=1, ativo=false, unidadeMedida e NCM quando informado; produtoLoja recebe título e descrição existente. HTML limitado à formatação strong/br do compositor.
- Filho: POST /v2/site/produto/{codigoProduto}/derivacao, com código do Pai no caminho. Obrigatórios: codigo, nome, derivacoes (array de objetos), lojas (array de IDs numéricos). Não é o endpoint de cadastro geral de definição de derivação. EAN é opcional e permanece bibliográfico; ativo=false. Respostas documentadas de ambos os POSTs: 201, status=success, data vazio; só isso não confirma conclusão.
- Leitura antes/depois: GET /v2/site/produto/{codigo}, GET /v2/site/produtoDerivacoes?codigo=... e GET /v2/site/produto/{Pai}/derivacao. Códigos são conferidos nas duas posições comerciais; divergência de detalhe/lista falha fechada. Referências validadas por GET /v2/site/marca?id=..., /v2/site/categoria?id=... e /v2/site/loja?ativo=1. ISBN repetido não bloqueia registros comerciais distintos; NOVOS e cada exemplar USADO usam seus códigos explícitos. Confirmação de sucesso exige GETs que validem Pai, Filho e agrupador.
- Interface: ação real separada dentro da revisão já existente, com dois campos necessários de ID (Marca e canal Magazord), preview do JSON e confirmação própria. ID do canal não é UUID ISBN. Simulador continua disponível em botão identificado; após iniciar a operação real, os dados ficam congelados para reconciliação e não são enviados a callbacks/auditoria de cadastro simulado. Formulário original continua com suas validações locais de preço/quantidade, mas esses valores não entram no payload remoto.
- Nenhum preço é obrigatório nos schemas de criação consultados. Preço, estoque/quantidade, mídia, fotos, SEO, medidas e demais campos opcionais não mapeados não são enviados nesta etapa. Não existem chamadas de escrita a estoque/preço/mídia. Pai e Filho são criados inativos.
- Livros sem variações: arrays derivacoes obrigatórios enviados vazios, como arrays válidos sem minItems no schema oficial. Isso não comprova aceitação por regras de negócio do tenant. Se o primeiro teste autorizado rejeitar o formato, parar para definir IDs/itens de variação existentes, sem criar definições gerais automaticamente.
- Idempotência persistente: diário e reservas transacionais dos dois códigos por loja, sem depender de memória serverless. Estado monotônico preparado → intenção Pai → Pai confirmado → intenção Filho → vínculo verificado, com compare-and-set antes dos POSTs. Reenvio com chave/dados iguais consulta o remoto; payload diferente ou outra chave com códigos reservados é rejeitado. POST de resultado incerto nunca é repetido automaticamente; inexistência após intenção exige reconciliação manual. Pai já confirmado nunca é recriado.
- SQL preparado apenas localmente: duas tabelas novas com RLS sem acesso anon/authenticated, grants limitados a service_role, triggers SECURITY INVOKER para reserva atômica e transições imutáveis. Nenhuma tabela/política existente alterada. É necessário para exclusão concorrente entre instâncias; usar só localStorage/memória não satisfaria a proteção. Adaptador backend usa SUPABASE_SERVICE_ROLE_KEY existente, exclusivamente para estas tabelas e somente após autorização ISBN. Não houve leitura/exposição de segredo nem provisionamento externo.
- Chave e payload congelado são preservados em sessionStorage versionado por usuário/loja/códigos antes do primeiro envio; reload da mesma aba retoma a mesma operação. Nenhum token é persistido. Encerramento/perda da aba mantém reservas no servidor; não há liberação automática nem interface administrativa de reset. Troca de usuário/loja invalida exibição/submissão da operação anterior. Clique duplo é bloqueado por ref e controle servidor.
- Testes finais: node --test tests/magazordRegistration.test.mjs tests/magazordRegistrationUi.test.mjs tests/magazordBaseUrl.test.mjs tests/magazordProducts.test.mjs tests/magazordCategories.test.mjs tests/magazordIsolation.test.mjs tests/magazordMode.test.mjs tests/mfa.test.mjs tests/mfaSecurityGaps.test.mjs tests/manualRegistration.test.mjs: 185/185 aprovados. Cobrem criação sequencial, ISBN compartilhado NOVO/USADO, colisão Pai/Filho e entre namespaces, autorização/AAL2/loja/origem negados, produção bloqueada, concorrência, respostas perdidas, falha parcial, ausência de confirmação do Pai, preview sem escrita, adaptador PostgREST, duplo clique, recarga, payload congelado e troca de loja. Todos os transportes remotos são fixtures.
- TypeScript: node node_modules/typescript/bin/tsc --noEmit aprovado. Build: node node_modules/vite/bin/vite.js build aprovado. Avisos conhecidos de tamanho do bundle, importação estática/dinâmica do Supabase, harness CJS/import.meta e localStorage experimental. Suíte global e chamadas reais não executadas.
- Limites da validação: SQL revisado estaticamente e adaptador testado com PostgREST simulado; criação/constraints/triggers ainda precisam ser validados em PostgreSQL autorizado antes do primeiro POST Magazord. Sem diário/configuração, criação falha fechada. Nenhuma garantia de sucesso remoto é inferida das fixtures.
- Pendências para o primeiro cadastro: revisão e autorização separadas do SQL/diário; confirmar configuração backend de homologação, credencial administrativa já disponível e IDs de Marca/canal/categoria; revisar payload e códigos escolhidos; só então autorizar explicitamente o primeiro cadastro remoto. Preparação local concluída, execução operacional e publicação não autorizadas nesta entrega.
- Histórico local preexistente do relatório e backups/ preservados. O commit inclui somente este novo resumo documental, deixando alterações documentais anteriores fora do commit.

## ISBN — Etapa 6 — Correção local controlada do upload de imagens (2026-11-20)

Escopo autorizado: somente branch `feature/magazord-homologacao-etapa3`, implementação e testes locais simulados. Nenhum acesso operacional à Magazord, Supabase ou Vercel. Nenhum upload real, migração, alteração de registro existente, commit, push ou deployment. O registro de LVP013 / 9788532530837 permanece intocado e bloqueado. Alterações locais preexistentes dos documentos e `backups/` preservadas.

### Causas identificadas e limite da conclusão

- O backend anterior unificava rejeições HTTP, timeout, transporte, parsing/ID inválido e falha de persistência em `media_outcome_uncertain`, sem diagnóstico sanitizado. Portanto o estado `upload_started` com ID nulo não permite recuperar a causa exata da primeira tentativa.
- O JSON/Base64 era construído depois de gravar `upload_started`. Falhas locais de construção podiam deixar a reserva sem qualquer envio remoto.
- O limite global de 30s não coordenava os prazos independentes de autenticação, diário, download de 15s, envio de 20s e persistência. Havia risco de interrupção após a reserva ou após sucesso remoto.
- A imagem era validada somente por MIME/assinatura inicial. Os testes utilizavam 12 bytes de cabeçalho JPEG, sem arquivo completo. Corrupção/truncamento além do cabeçalho não era coberta.
- O download privado pelo SDK não aplicava o mesmo limite de streaming/prazo do download externo.
- O contrato permanece inalterado: POST JSON, Basic Auth, tipo=6, plataforma=1, tipoMidia=1, midiaFile Base64 sem data URI e nomeArquivo com extensão. Confirmação continua exigindo 201, application/json, status=success e data.id inteiro positivo. Nenhuma hipótese de HTTP 200 ou outro envelope foi promovida a sucesso.
- A causa remota do incidente original continua não comprovada: não foram examinados logs reais nem executadas novas consultas operacionais.

### Implementação e arquivos

| Arquivo / linha inicial | Alteração |
| --- | --- |
| `server/magazordMedia.ts:38` | Diário com prazos compartilhados, duração/status/resultado sanitizados; confirmação de identidade, estágio, fingerprint e ID no retorno da persistência. CAS vazio é conflito. |
| `server/magazordMedia.ts:71` | Leitura binária limitada por streaming e cancelável por prazo; cancelamento de corpos recusados. |
| `server/magazordMedia.ts:83` | Download externo e privado usam os mesmos limites; caminho autenticado privado continua restrito a loja/ator, sem URL assinada e sem redirects. |
| `server/magazordMedia.ts:118` | Runtime por requisição; prazo compartilhado também envolve a autorização MFA existente, sem alterar suas regras. |
| `server/magazordMedia.ts:205` | Validação estrutural, construção completa do JSON e conferência de tamanho antes do CAS para upload_started. Falta de orçamento também impede reservar. |
| `server/magazordMedia.ts:221` | Upload e leitura do retorno com diagnósticos distintos de timeout, transporte, rejeição HTTP e resposta inválida; persistência continua separada e sem reenvio automático. |
| `server/magazordMedia.ts:253` | Associação continua exclusiva ao Filho verificado, por POST aditivo, com mesmo orçamento e bloqueio persistente. |
| `server/magazordMediaRuntime.ts:3` | Schema fechado de diagnóstico e requestId aleatório; relógio monotônico e reserva de tempo. Códigos remotos somente de lista conhecida; mensagens livres nunca são registradas. |
| `server/magazordMediaImage.ts:17` | Validação estrutural de JPEG/PNG/WebP, limite de 16 milhões de pixels e descompressão PNG limitada. Sem dependência nova. |
| `src/services/magazordMedia.ts:37` | Mensagem simples para falha de preparação/orçamento; detalhes internos permanecem exclusivos dos logs. |
| `tests/magazordMedia.test.mjs:4` | Fixture JPEG completa no contrato puro. |
| `tests/magazordMediaFlow.test.mjs:5` | Matriz de erros, persistência, concorrência, sigilo, isolamento, download privado e prazos. |
| `tests/magazordMediaImage.test.mjs:1` | Arquivos completos, formatos divergentes, todos os truncamentos das fixtures, CRC/dimensões e orçamento. |
| `tests/helpers/mediaImages.mjs:1`, `tests/fixtures/media/cover.{jpg,png,webp}` | Fixtures locais completas: JPEG/PNG 2x2 produzidos com System.Drawing e WebP 1x1. Nenhum download externo. |
| `tests/helpers/noNetwork.mjs:1` | Preload que recusa fetch real; chamadas permitidas nos testes usam mocks/injeção. |

### Diagnóstico e tempo

- Logs JSON `event=magazord_media`, com requestId aleatório de correlação por requisição; fases auth, request, journal, source, preparation, reserve, upload, response, persistence e link.
- Campos permitidos: fase, duração em ms, resultado controlado, status HTTP quando recebido, formato permitido, tamanho binário e tamanho do JSON. Não há ator, loja, códigos de produto, referência de imagem, URLs, headers, credenciais, tokens, Base64, mensagens de exceção, respostas integrais ou ID da mídia nos logs.
- Resultado de validação e de persistência ficam em eventos próprios. Erros HTTP preservam o status mesmo quando a leitura diagnóstica falha. Códigos remotos são opcionais e passam por lista explícita; valores desconhecidos são descartados. Logger com falha não muda o resultado da operação.
- Budget total de 28s, reservando 2s abaixo do limite já existente de 30s da função/cliente. A configuração Vercel não foi aumentada e nenhum endpoint foi criado.
- Autorização mantém seu limite existente de 5s e recebe também o deadline global; corpo de entrada até 1s; diário/reserva até 3s por chamada; download até 8s; upload/link até 12s, reduzidos pelo saldo global e preservando 5s para confirmação final. Leitura do retorno até 1s dentro desse saldo; leitura diagnóstica de rejeição até 500ms / 16KiB; persistência até 4s. Retorno de sucesso continua limitado a 64KiB.
- Antes de reservar são exigidos ao menos 13s restantes: até 3s de CAS, ao menos 5s de envio e 5s finais. Os limites são tetos coordenados pelo mesmo relógio, não prazos somados que precisem caber integralmente.
- Depois de qualquer reserva, erros continuam preservando *_started. Nem rejeição HTTP, timeout ou falha local autorizam reset ou repetição do POST. A resposta ao operador continua genérica e segura.

### Verificações locais executadas

- Runtime local: Node v26.13.0; projeto continua direcionado a Node 24. O teste existente de inicialização ESM nativa da rota de preço inclui o grafo de mídias e passou; não houve execução em Preview real nesta etapa.
- `node --import ./tests/helpers/noNetwork.mjs --test tests/magazordMedia.test.mjs tests/magazordMediaImage.test.mjs tests/magazordMediaFlow.test.mjs`: **53 testes aprovados**, zero falhas.
- Cobertura inclui JPEG/PNG/WebP completos; truncamentos; MIME/formato divergentes; CRC e dimensões inválidos; excesso de bytes; HTTP 200 inesperado/400/401/413/500; JSON, envelope, MIME de resposta e ID inválidos; corpo excessivo; transporte; timeout simulado e timeout real do corpo; sucesso remoto seguido de falha HTTP/timeout/CAS/ID divergente na persistência; confirmação perdida após commit; reserva perdida; concorrência no upload e no vínculo; loja/MFA; produção bloqueada; nenhuma consulta extra de existência de Pai/Filho; sigilo dos logs e logger defeituoso.
- Regressão com preload sem rede, 15 arquivos de imagens/preço/estoque/cadastro/resolução de ambiente: **177 testes, 166 aprovados, 10 falhas preexistentes, 1 ignorado**. Estoque e testes de backend/runtime de cadastro/preço passaram. O teste SQL de preço é ignorado quando seu PostgreSQL isolado não está disponível.
- Falhas preexistentes: `tests/magazordPriceContract.test.mjs:14`; `tests/magazordPriceUi.test.mjs:27,34,40,57`; `tests/magazordRegistrationUi.test.mjs:22,34,40,45,55`. As mesmas dez posições falharam em cópia temporária local com as versões anteriores de server/magazordMedia.ts e src/services/magazordMedia.ts obtidas de HEAD, sem substituir o working tree. Cópia temporária removida após conferir o destino de limpeza.
- Motivos observados: contrato de preço espera bloqueio para sentinelas null/zero; fixtures/UI de preço divergem do fluxo atual; fixture de cadastro não fornece additionalImageUrls iterável. Esses arquivos não foram corrigidos fora do escopo autorizado de imagens.
- Typecheck completo (`node node_modules/typescript/bin/tsc --noEmit`): resta somente erro preexistente em `src/components/magazord/MagazordExistingMedia.tsx:65`, propriedade JSX key não reconhecida na tipagem disponível. O mesmo erro aparece com o arquivo anterior de mídias. Os módulos implementados não apresentam erros TypeScript. Não declarar typecheck global aprovado.
- `git diff --check` dos arquivos de código/teste alterados: aprovado. Alterações preexistentes dos documentos não foram reformatadas. Relatório atualizado exclusivamente por acréscimo.

### Pendências e reconciliação de LVP013

- Não publicar esta alteração enquanto não forem revisadas as falhas preexistentes e o typecheck global. A correção local não constitui homologação do contrato remoto nem comprova o resultado do incidente anterior.
- A validação é estrutural: PNG inclui CRC, descompressão completa limitada e tamanho/filtros; JPEG/WebP não passam por decodificação completa de pixels. Corrupção interna de entropia ainda pode escapar. WebP animado e imagens acima de 16 milhões de pixels são recusados antes da reserva. Um decoder completo futuro exige avaliação de dependência e compatibilidade Node 24/Vercel.
- Limites reais da Magazord/proxy e eventuais diferenças do ambiente continuam sem validação remota. O limite local permanece 5MiB binários, com JSON/Base64 conferido antes do envio; não foi inventado um novo limite contratual remoto.
- Logs são emitidos para stdout estruturado e sujeitos à retenção do runtime; não foi criada tabela de diagnósticos nem migração. Um encerramento abrupto do processo ainda pode impedir o último log ou PATCH; a reserva persistente continua impedindo duplicidade.
- A operação de LVP013 / 9788532530837 não foi consultada, alterada, desbloqueada ou reenviada. Não existe nova ação de reconciliação/reset neste patch.
- Plano seguro, dependente de autorização futura: correlacionar horário/deployment/logs existentes; examinar exclusivamente o acervo de mídias da homologação com filtros/paginação e nome hash da imagem; nunca consultar novamente a existência de Pai/Filho. Se houver correspondência inequívoca, revisar e autorizar uma transição CAS upload_started → uploaded com aquele ID, sem upload, e só depois a associação controlada ao Filho. Se houver ausência ou ambiguidade, manter bloqueado; ausência visual isolada não autoriza reset, mudança de posição/UUID ou reenvio.

## ISBN — Etapa 6 — Finalização local e correção de tipagem (2026-11-20)

- Branch conferida antes da alteração: `feature/magazord-homologacao-etapa3`. Nesta execução, somente `src/components/magazord/MagazordExistingMedia.tsx` e este acréscimo ao relatório foram modificados. Correções de imagens da execução anterior foram revisadas e preservadas. Nenhuma instalação de dependências, operação remota, alteração Supabase, consulta/upload Magazord, deploy, commit, push ou staging.
- Causa do erro TypeScript na linha 65: a instalação atual não contém `@types/react`; com a tipagem disponível, `key` não é reconhecida como atributo JSX especial no componente MagazordMedia com props explícitas. Não era uma prop funcional de upload nem um erro de identificador de cadastro.
- Correção mínima preservando o comportamento: importar Fragment na linha 1; substituir o fragmento anônimo pelo Fragment com `key={found.registrationId}` na linha 56; remover somente a key do componente MagazordMedia na linha 65; fechar Fragment na linha 67. A mudança de cadastro continua remontando a subárvore e reinicializando o estado de imagens. Nenhum cast, supressão TypeScript, dependência nova ou mudança das props de MagazordMedia foi introduzido.
- `npm.cmd run typecheck` (equivalente a `npm run typecheck`, usando o launcher .cmd porque a política do PowerShell bloqueia npm.ps1): **aprovado, exit 0**, sem erros. Este resultado resolve e substitui a pendência de tipagem descrita na seção anterior.
- `node --import ./tests/helpers/noNetwork.mjs --test tests/magazordMedia.test.mjs tests/magazordMediaImage.test.mjs tests/magazordMediaFlow.test.mjs`: **53 testes aprovados**, zero falhas, zero ignorados. O preload recusa fetch real; os cenários usam exclusivamente mocks. Inclui bloqueio de produção, MFA/loja, upload_started sem reenvio e concorrência de upload/associação com um único POST.
- `git diff --check`: **aprovado** no diff local completo; somente avisos informativos de conversão futura LF/CRLF nos documentos preexistentes, sem erro de whitespace. Arquivos novos também revisados; não foi usado git add para ocultar ou incluir alterações alheias.
- Revisão das proteções: server/magazordMedia.ts:129 mantém homologação exclusiva; linhas 132–138 mantêm loja/MFA; linha 202 bloqueia upload se não estiver prepared; linhas 217–218 mantêm CAS/fingerprint/loja/ator antes do envio; linha 254 mantém bloqueio de link_started. Diário e migração não foram alterados. Não há diff em api/, supabase/, shared/, package.json, package-lock.json ou vercel.json; nenhum endpoint novo ou dependência foi criado nesta correção.
- Produção do Marcos permanece isolada pelas guardas locais existentes; nenhum ambiente real foi acessado. LVP013 / 9788532530837 não foi consultado, modificado ou desbloqueado. Dado o estado upload_started informado anteriormente, o backend continua recusando seu reenvio. Esta confirmação é estática e por testes simulados; não houve nova leitura do registro remoto.

### Arquivos para o próximo commit da Etapa 6

Modificados (selecionar apenas os trechos da Etapa 6 do relatório, que já continha outras alterações locais):

- `server/magazordMedia.ts`
- `src/components/magazord/MagazordExistingMedia.tsx`
- `src/services/magazordMedia.ts`
- `tests/magazordMedia.test.mjs`
- `tests/magazordMediaFlow.test.mjs`
- `RELATORIO_CODEX.md` — acréscimos da Etapa 6

Novos e ainda não rastreados — os oito arquivos precisam ser incluídos explicitamente:

- `server/magazordMediaImage.ts`
- `server/magazordMediaRuntime.ts`
- `tests/magazordMediaImage.test.mjs`
- `tests/helpers/mediaImages.mjs`
- `tests/helpers/noNetwork.mjs`
- `tests/fixtures/media/cover.jpg`
- `tests/fixtures/media/cover.png`
- `tests/fixtures/media/cover.webp`

Não incluir neste commit: `docs/MAGAZORD_PRECO_SIMPLIFICACAO.md`, `docs/MAGAZORD_PRICE_READ_DIAGNOSTICO.md`, alterações anteriores não relacionadas do relatório e `backups/`. Todos foram preservados. Nenhum arquivo foi staged ou commitado.

As dez falhas preexistentes na regressão ampliada de preço/UI de cadastro, reproduzidas na execução anterior, não foram reexecutadas ou corrigidas nesta finalização restrita. O plano de reconciliação e as limitações da validação estrutural de JPEG/WebP continuam os da seção anterior; passar nos testes locais não autoriza publicar, reconciliar ou reenviar LVP013.


## Etapa 2 — Diagnóstico e correção local de características Magazord — 01/12/2026

### Escopo e preservação

- Worktree exclusivo: C:\Desenvolv\isbn-magazord-investigacao.
- Branch: investigacao/magazord-caracteristicas. HEAD preservado em c6e2a2a267783827c79084fe269e43a3677d3716.
- Somente código, testes, este relatório e uma proposta SQL foram alterados neste worktree. Nenhum staging, commit, push, merge, rebase, reset, deploy ou requisição real à Magazord/Supabase.
- LVP021 / 9786583856166 / LUIS EDUARDO DE SOUZA continua usando magazord_author_pilot_jobs; LVP022 / 9788551006757 / NEIL GAIMAN continua usando magazord_author_pilot_lvp022_jobs.
- Nenhuma linha histórica é reclassificada, apagada ou preenchida retroativamente. O novo código não faz PATCH/DELETE dos diários dos pilotos. Novas reservas permanecem em attempt_started como trava; a evolução do resultado fica em eventos separados.
- Nenhum comando de edição foi executado em outros worktrees. isbn-layout-claro continua com as 37 entradas de status da preparação. As branches de homologação e produção não foram movidas.

### 1. Diagnóstico das quatro hipóteses

| Hipótese | Evidência local | Causa real |
|---|---|---|
| Recusa do PUT | A escrita aponta ao Pai. Antes, recusas HTTP e erros individuais acabavam em uncertain sem evidência persistente detalhada. Agora 400/401/403/422 e 201 com erros individuais são distinguidos. | Desconhecida. Não há nesta etapa resposta histórica original nem leitura remota dos diários. Não se comprovou ACL, permissão ou recusa do payload real. |
| Interpretação HTTP/JSON | Aceite exige 201, status=success, caracteristicasAtualizadas=[5], erros=[]. msg não é critério. 200, JSON inválido, Content-Type diferente e envelopes inesperados não são aceitos. | O contrato fornecido foi reproduzido por mocks. A resposta recebida pelas tentativas antigas permanece desconhecida. |
| Confirmação GET | Reconciliação antiga verificava apenas ID/valor, enquanto confirmação imediata exigia tipo/descrição. Preflight olhava somente o Filho. Defeitos corrigidos e reproduzidos em testes. | Não se comprovou qual código é autoridade de leitura na instalação real. Não se presume que o Filho seja correto pelo fluxo anterior. |
| Timeout/perda | Cliente expirava em 25 s e servidor em 28 s, sem orçamento antes da reserva. Teste novo também detectou cancelamento do corpo sendo interpretado como JSON inválido; agora o sinal abortado prevalece. | Sem telemetria real, não é possível atribuir a falha histórica ao timeout nem afirmar que 4,5 s basta no serviço real. |

### 2. Caminho completo, autenticação e contrato

1. MagazordAuthor exige preparo, confirmação explícita e trava local de uma tentativa. Não há retry automático.
2. Cliente envia POST da aplicação para /api/magazord/price?characteristic=1, sessão Bearer, x-isbn-store-id e {action,registrationId,confirm:true} no envio. Basic Auth não sai do servidor.
3. api/magazord/price.ts já encaminhava corretamente a query. O middleware Vite encaminhava tudo ao preço: corrigido apenas para a query exata de características, com teste do middleware real sem iniciar servidor.
4. Handler conserva origem exata, recusa cross-site, host exclusivo de homologação, VERCEL_ENV=preview e branch feature/magazord-homologacao-etapa3. A branch de investigação não foi liberada para escrita real; testes usam configuração sintética da branch permitida.
5. authorizeAmazonSearch valida Auth, AAL2, perfil ativo, papel e vínculo de loja ativos. Depois exige cadastro verified da mesma loja/ator. Essas validações não comprovam as permissões Basic internas da Magazord.
6. URL final prevista LVP022: https://homologacaosilveiralab.painel.magazord.com.br/api/v2/site/produto/LVP022/caracteristica. Método PUT; Content-Type e Accept application/json; redirects proibidos.
7. JSON LVP022: {"caracteristicas":[{"caracteristica":5,"valor":"NEIL GAIMAN"}]}. LVP021 conserva seu autor próprio. Não são enviados outros campos bibliográficos nessa operação.
8. Catálogo é filtrado por produtoPaiCodigo. Os GETs de características do Pai e do Filho precisam ser conclusivos e vazios antes do envio, evitando sobrescrever características do Pai quando só o Filho está vazio.
9. Reserva persistente e evento attempt_started são reconhecidos antes do PUT. O resultado sanitizado é persistido antes dos GETs. Aceite contratual não confirma persistência; 5xx, transporte ou formato desconhecido ficam indeterminados.

### 3. GET e classificação dos resultados

- Validador único: HTTP 200, JSON válido, status=success, data array, exatamente um codigo=5, tipo=3, tipoDescricao=Texto e valor exato. ID 5 duplicado invalida mesmo que um item corresponda. Sem coerção de ID, tipo ou valor.
- Por segurança, a confirmação imediata exige aceite do PUT e correspondência estrita no Pai E no Filho. É uma regra provisória conservadora, não prova de herança real entre os produtos.
- Somente Pai com valor: accepted_pending_get / parent_only. Somente Filho: accepted_pending_get / child_only. Divergência, tipo incorreto, duplicata ou GET indisponível também não confirmam.
- put_rejected: recusa HTTP ou erros individuais, com evidência própria preservada.
- accepted_pending_get: contrato aceito, leituras ainda insuficientes.
- accepted_value_confirmed: aceite e valor observado nos dois GETs imediatamente após a tentativa; não promete causalidade absoluta.
- indeterminate: timeout, transporte, resposta desconhecida ou ausência de evidência histórica.
- value_found_unproven: valor encontrado posteriormente, inclusive após alteração manual. Não atribui essa gravação à tentativa antiga. O resultado anterior permanece no evento original.
- Mesmo linhas antigas stage=confirmed são relidas e nunca promovidas com base apenas no nome do estado; nenhuma atualização é feita nelas.

### 4. Timeouts e cancelamento

- Cliente 32 s > função existente 30 s > prazo do handler 28 s.
- PUT 4,5 s inclui fetch e consumo do corpo JSON. GETs/leituras auxiliares têm até 3,5 s por chamada e diário/diagnóstico até 2 s, combinados com o deadline global e sinais próprios do Auth/Store.
- O limite PUT foi mantido, não ampliado por suposição. Sua adequação real precisa de métricas.
- Após verificar a disponibilidade do diagnóstico, exigem-se 16,5 s restantes antes da reserva: reserva 2 s + evento inicial 2 s + PUT 4,5 s + resultado 2 s + GETs paralelos 3,5 s + evento final 2 s + margem 0,5 s.
- Orçamento é verificado novamente antes do dispatch. Cancelamento ou falta de prazo depois da reserva mantém a trava e registra not_sent_cancelled_or_budget.
- Cancelamento do cliente antes do envio impede o PUT; depois do dispatch, o backend coleta evidências sob seu próprio prazo. Perder a resposta no navegador nunca autoriza retry.
- Mocks exercitaram efetivamente ~4,5 s de espera por timeout de transporte e de corpo. A leitura cancelada pode encerrar o reader antes da rejeição do Promise: consultar o sinal abortado evita classificá-la incorretamente como JSON inválido.

### 5. Diagnóstico persistente e proposta SQL — NÃO EXECUTADA

Arquivo: supabase/setup/PROPOSTA_magazord_author_diagnostic_events.sql.

- Tabela nova magazord_author_diagnostic_events, somente acréscimos; nenhum ALTER/UPDATE/DELETE/TRUNCATE das tabelas antigas.
- UUID por tentativa; eventos attempt_started, put_result e read_result; horário da observação e do banco, tempo decorrido, estado anterior, cadastro/loja/ator/Pai/Filho e endpoint.
- put_result guarda somente resultado, HTTP recebido, análise JSON, IDs numéricos atualizados, indicação de erros e motivo enumerado.
- reads guarda HTTP, formato, quantidade e flags de presença/tipo/valor dos dois códigos. Endpoint de leitura é derivado de Pai/Filho pelo mesmo construtor de caminho.
- Não grava tokens, credenciais, cabeçalhos, autor, corpos/erros remotos ou snapshots arbitrários. Identificadores necessários à correlação são protegidos por acesso administrativo.
- Índices únicos bloqueiam segundo início por cadastro/loja/Pai e segundo resultado por tentativa. FK/trigger vinculam os eventos à tentativa e ao cadastro verified.
- RLS habilitada, sem grants para anon/authenticated. service_role recebe somente SELECT/INSERT. Trigger SECURITY INVOKER valida escopo/estrutura e recusa UPDATE/DELETE.
- Sem a tabela proposta, novo envio falha antes da reserva, sem PUT. Falha do evento inicial mantém a reserva sem envio; falha de persistência depois do PUT mantém a trava e informa journalRecorded=false.
- Históricos antigos não recebem evidência inventada. Ausência de evento é ausência de comprovação.
- A ação status de uma tentativa nova pode inserir read_result. Para coleta operacional estritamente sem escrita, usar SELECT direto e GETs autorizados, não essa ação.
- SQL foi revisado como texto, NÃO executado nem validado em engine PostgreSQL. Schema real dos pilotos, índices, triggers, grants e exposição da nova tabela na Data API precisam de conferência antes de aprovação.

Documentação consultada, sem mudança relevante identificada no índice de breaking changes para esta proposta:
- https://supabase.com/changelog.md
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/api/securing-your-api

### 6. Correções de interface e revisão React

- Removidas apenas keys redundantes de MagazordAuthor/MagazordSeo. Fragment pai já possui key=found.registrationId, preservando remontagem da subárvore e comportamento ao trocar de cadastro. Sem casts, supressões, props artificiais ou novas dependências.
- Interface distingue cinco resultados e alerta para diagnóstico não persistido. Cliente valida piloto, identidade e condições de confirmação.
- Skill React aplicada: hooks incondicionais, refs de bloqueio mantidas, ações explícitas, role=status para mensagens e nenhuma nova consulta em efeito/biblioteca. Funcionalidades externas à integração não foram refatoradas.

### 7. Arquivos e linhas modificados

- `server/magazordCharacteristics.ts`: linhas 24, 49, 132, 152, 163, 188, 209, 244, 247, 279.
- `shared/magazordBibliographicCharacteristics.ts`: linhas 71, 79, 104, 123, 139, 152.
- `src/services/magazordCharacteristics.ts`: linhas 17, 34, 62.
- `src/components/magazord/MagazordAuthor.tsx`: linhas 58.
- `src/components/magazord/MagazordExistingMedia.tsx`: linhas 90, 124, 138.
- `vite.config.ts`: linhas 26, 44.
- `supabase/setup/PROPOSTA_magazord_author_diagnostic_events.sql`: linhas 4, 54, 57, 61, 65.
- `tests/magazordCharacteristicsFlow.test.mjs`: linhas 20, 120, 175, 244.
- `tests/magazordCharacteristicsClient.test.mjs`: linhas 20, 32, 44.
- `tests/magazordCharacteristicsLocalRoute.test.mjs`: linhas 9.

- RELATORIO_CODEX.md: somente esta seção acrescentada; texto anterior preservado.
- package.json, package-lock.json e api/magazord/price.ts não foram modificados nesta etapa.

### 8. Testes e falhas preexistentes

Node 24.23.0 no cache local do worktree; nenhuma dependência nova nesta etapa.

Comando específico, usando o executável Node 24:
node --import ./tests/helpers/noNetwork.mjs --test tests/magazordCharacteristics*.test.mjs tests/magazordBibliographicCharacteristics.test.mjs tests/magazordPriceRuntime.test.mjs

Resultado final: 49 aprovados, 0 falhas, 0 ignorados. Log: validation-characteristics.log.
Cobertura: LVP021/LVP022, 201 válido/com erros, 400/401/403/422, JSON inválido, Content-Type inesperado, timeout de transporte/corpo, perda de resposta, GET Pai/Filho assimétricos, divergentes, duplicados e indisponíveis, alteração manual posterior, legado confirmed/uncertain, concorrência, persistência indisponível, orçamento, cancelamento, guards de homologação, cliente e middleware Vite real. Fetch real é integralmente bloqueado no comando específico.

TypeScript: node node_modules/typescript/bin/tsc --noEmit — exit 0, sem erros. Log: validation-typecheck.log.

Suíte geral: node --test --test-reporter=tap tests/*.test.mjs, com o mesmo preload em memória da preparação que bloqueia fetch externo e permite somente loopback para testes de processos/HTTP locais.
- Base: 1.276 testes, 1.184 aprovados, 91 falhas, 1 ignorado.
- Final: 1.318 testes, 1.227 aprovados, 90 falhas, 1 ignorado.
- São 42 testes novos; os outros 7 do comando específico já existiam.
- Comparação por nomes: nenhuma falha nova; as 90 falhas finais já existiam.
- A falha da base ausente na execução final é "serviços reais: Vite → proxy → TypeScript com HTTP habilitado; SIGINT libera ambas as portas". Falhou antes e passou na final: intermitência local, sem atribuir melhora a esta correção.
- Fora do escopo: mocks React/import.meta.env incompatíveis, expectativas antigas de EAN/categorias/formato/SEO e função SEO antiga createMagazordSeoLookup.
- O teste SQL de preço permanece ignorado por falta da configuração opcional PGlite.
- Logs ignorados pelo Git: validation-tests.log (base) e validation-tests-stage2.log (final).
- git diff --check aprovado; avisos de futura conversão LF/CRLF não são falhas.
- Mocks aprovados não homologam a operação real. Tentativas reais não foram consultadas, repetidas ou alteradas.

### 9. Riscos e etapas antes de qualquer PUT real

1. Revisar diff e proposta SQL. Conferir schema/constraints dos dois diários por leitura, sem desbloqueá-los.
2. Preservar e correlacionar registros/logs por cadastro, produto e horário. Não recriar cadastros nem preencher retrospectivamente evidência inexistente.
3. Obter respostas históricas sanitizadas e confirmar com contrato/suporte a autoridade de leitura e semântica Pai/Filho. Até lá, exigir ambos pode manter um aceite pendente mesmo com Pai correto.
4. Validar a proposta em PostgreSQL isolado: integridade, índices, RLS/grants, triggers, Data API e falhas parciais. Migração real exige autorização separada.
5. Medir latências reais antes de alterar os limites. Não foi determinada a causa da falha histórica.
6. Falhas entre reserva/evento inicial ou PUT/evento de resultado deixam evidência incompleta e bloqueio conservador. Nunca reenviar para reconstruir a resposta perdida.
7. Revisar consumidores: stage do piloto passa a ser trava imutável; classificação evolui nos eventos. Ferramentas antigas que leem só stage não verão o resultado novo.
8. Deploy exige revisão e autorização separadas. A branch de investigação não ganhou permissão de escrita na Magazord.
9. Novo PUT exige autorização explícita de uma operação nova, revisão do alvo, características atuais e preservação de dados. LVP021/LVP022 já tentados continuam bloqueados; não se autoriza repeti-los.
10. Presença posterior de Autor não prova isoladamente a origem da gravação, mesmo com aceite HTTP antigo.

Etapa concluída localmente. Aguardando revisão antes de migração, publicação ou teste real de escrita.


## Etapa 3 — Validação local da estrutura de diagnóstico — 01/12/2026

### Escopo e ambiente

Trabalho exclusivo em C:\Desenvolv\isbn-magazord-investigacao, branch investigacao/magazord-caracteristicas. HEAD permanece c6e2a2a267783827c79084fe269e43a3677d3716, com as alterações locais das Etapas 2 e 3. Nenhum commit, push, deploy, consulta externa ou gravação na Magazord/Supabase foi realizado.

Não havia servidor PostgreSQL nativo disponível. Foi usada uma cópia de PGlite 0.5.17 já presente no cache npm local: leitura do pacote em cache e extração somente em node_modules/.sql-validation deste worktree. Não houve download, npm install, alteração de package.json/package-lock.json ou escrita no cache de origem.

O motor reportou PostgreSQL 18.7 (PGlite 0.5.17), wasm32-unknown-emscripten. Banco em memória, fechado ao final, sem portas/conexões ou dados reais. Isso executa PostgreSQL/PLpgSQL efetivos, não um simulador de SQL. Não equivale a validar a versão/configuração do Supabase remoto ou sua Data API/PostgREST.

O cenário final carrega integralmente supabase/setup/magazord_registration_journal.sql, incluindo RLS, reserva de códigos e trigger de transições. Cadastros fictícios percorrem prepared → parent_started → parent_confirmed → child_started → verified; não se desabilitam esses controles para gerar os dados normais. Roles locais anon/authenticated/service_role BYPASSRLS reproduzem os limites de acesso relevantes. O estado das duas tabelas antigas de piloto continua simulado pelo fetcher, pois seu DDL real não foi consultado nem está disponível como migração neste escopo.

### 1. Problemas comprovados na proposta inicial

A primeira execução terminou com 8 testes SQL aprovados e 3 falhas. Log preservado: validation-sql-stage3-before.log.

1. JSON null em campos como kind/reason podia resultar em SQL NULL na expressão de validação; CHECK aceita NULL, e o IF do trigger também não recusava todas essas combinações.
2. Casts de números JSON para integer/bigint não asseguravam que a origem fosse um inteiro seguro; valores fracionários e classificações incompatíveis precisavam de rejeição explícita.
3. Era possível inserir um read_result alegando accepted_value_confirmed sem put_result anterior aceito ou com evidência de recusa. A tabela validava a forma do registro, mas não a origem dessa conclusão.

A proposta não deveria ser aplicada na forma anterior. Os três grupos de defeitos foram corrigidos e seus testes passaram a rejeitar os dados inválidos.

### 2. Correções da versão final

- Funções de validação de inteiro JSON, resultado PUT e leitura GET, sempre retornando booleano definido. As constraints usam IS TRUE para rejeitar NULL, estruturas incompletas e tipos incorretos.
- Inteiros JSON precisam ter valor integral e intervalo adequado, sem coerção silenciosa. IDs/contagens ficam no intervalo inteiro seguro compartilhado com JavaScript.
- Chaves JSON são enumeradas; campos extras como authorization/token são recusados. Nenhum corpo remoto ou credencial foi acrescentado ao diagnóstico.
- accepted exige HTTP 201, JSON válido, exatamente [5], errorsPresent=false e reason=accepted_contract. rejected exige a correspondente recusa HTTP 4xx ou 201 com erros individuais. Motivos de indeterminação não podem se apresentar como aceite.
- Leituras matched exigem HTTP 200, array, quantidade positiva e flags de presença/correspondência consistentes. Fracionários, null em campos obrigatórios e falso positivo de correspondência são recusados.
- Trigger agora recupera a evidência PUT da mesma tentativa e recalcula outcome/reason conforme a mesma regra do backend. Confirmação imediata sem evidência PUT é recusada.
- Novo índice único impede segundo read_result imediato para a mesma tentativa; as consultas posteriores continuam gerando eventos próprios.
- Proibição de TRUNCATE acrescentada à proteção contra UPDATE/DELETE. Role da aplicação possui somente SELECT/INSERT, sem privilégio de manutenção.
- As funções auxiliares SECURITY INVOKER têm grants EXECUTE explícitos para service_role; PUBLIC/anon/authenticated não recebem execução dessas funções.
- validAuthorPutObservation no código compartilhado foi alinhado à consistência entre kind/status/reason exigida pelo SQL. Nenhum produto ou permissão de escrita foi liberado.

### 3. Resultado dos controles PostgreSQL

| Controle | Evidência e resultado |
|---|---|
| DDL/PLpgSQL | Proposta inteira executada em banco em memória, sem erro de sintaxe. |
| Constraints | Rejeição de campos obrigatórios, JSON null, campos extras, valores fracionários, IDs fora do intervalo, endpoint e piloto não permitido. |
| FKs | Rejeição de cadastro/tentativa inexistentes também com os triggers de usuário temporariamente desabilitados no teste local; as FKs foram verificadas independentemente. |
| Escopo/trigger | Ator, loja, Pai/Filho e cadastro verified validados; referência a outra tentativa/escopo é recusada. |
| Índices únicos | Segundo início, segundo resultado PUT e segunda leitura imediata recusados. |
| RLS | relrowsecurity=true; role de prova sem BYPASSRLS, mesmo recebendo privilégios e acesso ao cadastro comercial no teste, vê zero diagnósticos e recebe erro específico de row-level security no INSERT. Essa policy/grants temporários pertencem apenas ao teste e são revertidos por rollback. |
| Privilégios | anon/authenticated sem SELECT/INSERT. service_role consegue SELECT/INSERT válidos e não possui UPDATE/DELETE/TRUNCATE. |
| Imutabilidade | UPDATE/DELETE/TRUNCATE também recusados pelo trigger quando executados pelo dono do banco de teste com privilégios normais de administração. Não se promete defesa contra um superusuário que desabilite ou remova deliberadamente os controles. |
| Classificação | Confirmação não pode preceder PUT aceito, nem contradizer a resposta persistida e as leituras. Presença posterior não é convertida em autoria da gravação. |

### 4. Compatibilidade com o backend e falhas de persistência

O fixture do handler foi extraído para tests/helpers/magazordCharacteristicsFixture.mjs. A suíte anterior continua usando mocks; a suíte SQL injeta um eventSink e um eventSource que inserem/consultam o próprio PostgreSQL. Os JSONs são produzidos pelo handler real, sem reescrever ou corrigir campos antes da inserção. Executam-se com role service_role.

- LVP021 e LVP022: attempt_started, put_result e read_result inseridos e relidos com sucesso.
- Também passaram recusas 400/401/403/422, 201 com erros, timeout, resposta perdida, JSON inválido e Content-Type inesperado.
- GETs somente Pai/somente Filho, divergentes, indisponíveis, duplicados, de tipo incorreto ou estrutura de objeto mantêm a classificação compatível entre TypeScript e trigger SQL.
- Mudança manual posterior produz value_found_unproven; aceite HTTP anterior permanece disponível como evidência separada.
- Rejeições reais de constraint foram injetadas em cada fase de escrita do diagnóstico, via savepoint, evitando simular somente um erro genérico do fetch.
- Falha de attempt_started: a reserva de envio fica travada e nenhum PUT é iniciado.
- Falha de put_result ou read_result: no máximo um PUT simulado; status/send posteriores não reenviam.
- Persistência bem-sucedida seguida por perda da confirmação de recebimento: backend informa ausência de confirmação do diagnóstico, mas a consulta posterior recupera o PUT aceito do PostgreSQL e continua sem reenviar.
- As reservas antigas não são atualizadas, apagadas ou reinicializadas. O SQL da proposta não altera as tabelas de piloto existentes.

### 5. Revisão da confirmação GET

Três evidências permanecem distintas:

1. Aceite HTTP/JSON: o endpoint reconheceu a atualização da característica 5 sem erros individuais.
2. Presença observada: GET de um identificador retorna exatamente o Autor/tipo esperados naquele instante.
3. Confirmação conservadora da tentativa: aceite persistido e leituras estritas do Pai e Filho na etapa imediata, ambos correspondentes. Não prova causalidade absoluta nem durabilidade indefinida, e não substitui verificar a autoridade de leitura do serviço real.

A regra dos dois GETs foi mantida. Se apenas Pai ou Filho corresponde, permanece accepted_pending_get, com motivo parent_only/child_only. Não há evidência nova que autorize considerar um desses códigos isoladamente como autoridade.

A consulta posterior sempre distingue o valor atual da gravação histórica; uma alteração manual pode produzir presença válida sem comprovar aquele PUT. A nova trigger replica essa separação. O nome accepted_value_confirmed deve ser entendido como aceite e observação imediata consistentes, não como prova exclusiva da origem ou de persistência futura.

Evolução possível após evidência oficial: política de leitura específica por operação, fixando o alvo autoritativo documentado e, se necessário, leituras em dois instantes. Só pode ser revista com documentação/respostas capturadas e aprovação; nunca por fallback automático do Filho para o Pai. Nenhum novo GET remoto foi executado.

### 6. Produtos futuros, como LVP023 — desenho sem ativação

LVP023 continua negado pelo backend e pelo CHECK do SQL; ambos foram exercitados em teste. Não foi adicionada autorização genérica nem ampliada a lista de pilotos.

Para uma próxima etapa, recomenda-se uma autorização persistente individual, separada do diagnóstico:

- operation_id único, cadastro verified, loja, ator, Pai/Filho, característica 5, ambiente/host/branch exatos, fingerprint do payload revisado e do estado anterior, aprovador, horário e expiração.
- Aprovação criada por um papel administrativo separado; service_role da aplicação não pode criar ou ampliar a aprovação. O cliente não fornece livremente destino, valor ou permissão.
- Consumo atômico por compare-and-set/reserva antes do dispatch, vinculado a attempt_id e ao fingerprint. Se expirado, revogado, divergente, já consumido ou com resposta de consumo perdida: falhar sem envio ou manter reserva, sem retry.
- Uma restrição por alvo/loja/ambiente/característica e checagem dos históricos impedem contornar a trava criando outro cadastro ou outro operation_id para o mesmo produto já tentado.
- LVP021/LVP022 permanecem preservados e bloqueados mesmo diante de uma futura aprovação genérica incorreta. Não se reutilizam suas operações para LVP023.
- Autorizar um produto futuro exige revisar seu cadastro, payload e estado atual e aprovar aquela operação concreta. Não basta aceitar regex LVP*, inserir uma linha em uma lista ampla ou liberar uma variável global.

Esse desenho NÃO foi implementado nem incluído como liberação na proposta SQL atual. Exige futura revisão do contrato de autorização, sua migração própria e testes de expiração, escopo, concorrência e consumo. A tabela atual continua limitada aos dois pilotos históricos.

### 7. Testes executados

Runtime Node 24.23.0 e rede integralmente bloqueada por tests/helpers/noNetwork.mjs.

Comando final no próprio worktree:
node --import ./tests/helpers/noNetwork.mjs --test tests/magazordCharacteristics*.test.mjs tests/magazordBibliographicCharacteristics.test.mjs tests/magazordPriceRuntime.test.mjs

O teste SQL detecta o módulo offline em node_modules/.sql-validation/package/dist/index.js; também aceita ISBN_AUTHOR_PGLITE_MODULE com caminho explícito. Em CI sem engine, sinaliza skip com instrução de configuração. Nesta validação o motor estava disponível: zero testes ignorados.

Resultado final: 65 aprovados, zero falhas, zero ignorados, incluindo 15 testes PostgreSQL e um novo teste do validador compartilhado. Há casos parametrizados adicionais dentro desses testes. Log: validation-characteristics-stage3.log.

TypeScript: node node_modules/typescript/bin/tsc --noEmit, exit 0, sem erros. Log: validation-typecheck-stage3.log.
git diff --check aprovado.

A suíte geral não foi reexecutada nesta etapa: as falhas fora de escopo já registradas na Etapa 2 não foram tratadas. O comando específico reexecutou toda a regressão da integração após a extração do fixture.

### 8. Arquivos e versão final para revisão

- supabase/setup/PROPOSTA_magazord_author_diagnostic_events.sql: validadores nas linhas 6/16/49; tabela na 83; índices nas 124/127/129; RLS/grants nas 134–136; trigger na 138; proteção de TRUNCATE e grants das funções nas 203–212.
- tests/magazordCharacteristicsSql.test.mjs: testes de PostgreSQL, roles, DDL comercial completo, constraints e compatibilidade efetiva do JSON do handler.
- tests/helpers/magazordCharacteristicsFixture.mjs: fixture compartilhado; eventSink/eventSource permitem testar persistência real somente no banco em memória.
- tests/magazordCharacteristicsFlow.test.mjs: passou a importar o mesmo fixture; cenários funcionais anteriores preservados.
- shared/magazordBibliographicCharacteristics.ts: consistência do validador de evidência persistida.
- tests/magazordBibliographicCharacteristics.test.mjs: teste das classificações persistidas inválidas.
- RELATORIO_CODEX.md: esta seção acrescentada; histórico anterior preservado.

SHA-256 da proposta SQL final:
8574f571ba5aef283bd39c840314e61c6399c74da495aae13552320e3d596343

### 9. Antes de aplicação real

Os ajustes locais necessários foram implementados e validados no motor PostgreSQL. Isso NÃO autoriza aplicar a proposta no Supabase.

Ainda é necessário, mediante autorização para acesso externo, comparar a versão/configuração PostgreSQL, schema efetivamente implantado, owner/roles/grants, eventuais colisões de nomes e a exposição na Data API. A proposta usa CREATE explícito e não deve ser reaplicada ou adaptada automaticamente se objetos homônimos já existirem. O DDL do repositório não comprova que a instalação remota seja idêntica.

A validação não inclui PostgREST, JWT remoto, políticas adicionais do projeto ou permissões internas da Magazord. Nenhuma causa histórica de falha de PUT foi determinada por estes testes locais.

Revisão da proposta SQL final e autorização explícita continuam obrigatórias antes de qualquer migração real, deploy, consulta externa ou novo teste de escrita. LVP021/LVP022 não foram repetidos, desbloqueados ou alterados. LVP023 não foi liberado.

## Etapa 4 — Consolidação para GitHub — 01/12/2026

- Diff revisado contra c6e2a2a267783827c79084fe269e43a3677d3716: 14 arquivos, limitados à integração de características Magazord, interface/rota local correspondente, testes/fixtures, proposta SQL e este relatório.
- SQL final e testes PostgreSQL incluídos explicitamente no pacote. Os helpers mfa.mjs/noNetwork.mjs e o DDL comercial utilizado pelos testes já pertencem ao repositório base.
- Manifesto conferido sem arquivos inesperados. Revisão dos conteúdos e busca por chaves privadas, tokens GitHub/AWS, JWTs literais, chaves opacas Supabase e URLs com credenciais não identificaram credenciais reais.
- Valores fixture-user/fixture-secret, sb_secret_fixture e synthetic existem apenas nos testes com mocks e não são credenciais válidas.
- Arquivos .env, .vercel, node_modules/cache/PGlite, logs de validação, temporários e binários não entram no commit. A dependência opcional do teste PostgreSQL é configurável por ISBN_AUTHOR_PGLITE_MODULE; sua disponibilidade e execução sem skips foram confirmadas neste ambiente.
- Nova execução específica: 65 aprovados, zero falhas e zero ignorados, incluindo 15 testes PostgreSQL em memória. Rede real bloqueada pelo preload noNetwork.mjs. Log local ignorado: validation-characteristics-stage4.log.
- TypeScript novamente aprovado com Node 24.23.0 e tsc --noEmit, exit 0; log local ignorado: validation-typecheck-stage4.log. git diff --check aprovado.
- Não houve nova instalação nem alteração de dependências. A suíte geral fora do escopo não foi reexecutada.
- Destino exclusivo do commit/push autorizado: refs/heads/investigacao/magazord-caracteristicas no origin https://github.com/silveira8393-svg/isbn.git. A branch de destino não existia na conferência remota anterior à publicação.
- Referências remotas observadas antes do push: homologação c6e2a2a267783827c79084fe269e43a3677d3716 e main 93ff20473ca68b50d42d075276e07c624772c9e0. Não serão alvo do push.
- Nenhum merge, rebase, migração real, PUT Magazord ou deploy foi executado. Os históricos LVP021/LVP022 continuam preservados. LVP023 não foi liberado.
- Esta consolidação registra validação e revisão do pacote; a confirmação do hash publicado e da referência remota é entregue ao usuário após o push. Não se inclui o próprio hash neste conteúdo para evitar autorreferência do commit.
- Próxima etapa permanece sujeita a revisão/autorização: examinar a migração para aplicação no Supabase e preparar uma operação individual nova de homologação.


## Fluxo reutilizável de Autor — retomada e conclusão local — 02/12/2026

### Estado Git e preservação

Trabalho realizado exclusivamente em C:/Desenvolv/isbn-magazord-investigacao, branch investigacao/magazord-caracteristicas, HEAD 4c709524af207a9499d9364ee28aedd6841d5477 (merge do PR 7). A sincronização com essa base havia sido concluída na sessão anterior. Na retomada foram encontrados 11 arquivos rastreados modificados e quatro novos arquivos não rastreados; todos foram preservados e revisados antes das correções adicionais. Não houve novo fetch, merge, push, reset, limpeza ou troca de branch nesta retomada. Nenhum commit novo foi criado.

### Implementação concluída

- O backend utiliza Pai/Filho do cadastro verified e Autor da bibliografia persistida. Não contém uma lista de novos produtos/autores autorizados por código. LVP023 e LVP024 aparecem somente nos testes.
- A ação capture exige confirmação explícita do operador, valida título/ISBN/Autor e confere a identidade remota do Pai e Filho, agrupador e EAN quando disponível. Persiste um snapshot imutável vinculado a cadastro, fingerprint comercial, loja, ator e categoria.
- O hash SHA-256 usa campos com comprimento em bytes UTF-8, com equivalência comprovada entre Node e SQL, inclusive para acentos.
- prepare e send consultam a bibliografia persistida e recalculam sua integridade. send aceita somente cadastro, confirmação e fingerprint; não aceita Autor, título, ISBN ou destino arbitrários no payload do navegador.
- A captura inicial tem proveniência operator_reviewed: o operador é responsável pela revisão factual do Autor. Título, identidade e ISBN disponível são confrontados com a Magazord; o hash comprova integridade e vínculo, e não comprova autoria bibliográfica em uma fonte independente. Esta execução não consultou CBL, editora ou outro catálogo externo.
- A característica deve ser ID 5, nome Autor, tipo 3/Texto e ativa, em catálogo completo. A categoria é conferida quando informada; informação ambígua, divergente ou incompatível bloqueia a operação.
- Características preexistentes em qualquer um dos alvos bloqueiam a gravação. O fluxo não tenta reconstruir ou substituir listas desconhecidas. O preflight não oferece uma transação distribuída contra alterações simultâneas feitas diretamente por terceiros na Magazord.
- A reserva permanente em magazord_author_jobs precede o evento inicial e o PUT. Há unicidade por cadastro e por Pai/loja, além de vínculos compostos com bibliografia e diagnóstico. A resposta da reserva deve corresponder integralmente ao objeto enviado.
- Falha ou perda de resposta depois de persistir a reserva mantém a trava, mesmo se o evento inicial falhar e nenhum PUT tiver sido enviado. Rejeição da reserva antes de persistir não envia PUT. Não existe retry automático de gravação.
- LVP021/LVP022 e seus ISBNs históricos são negados no backend, no construtor compartilhado, na interface e nos novos triggers. A migração não atualiza, apaga ou reinicializa seus registros.
- O PUT continua dirigido ao Pai; os GETs do Pai e Filho são separados e preservados no diagnóstico. HTTP 201 isolado, erros individuais, JSON inesperado, timeout e perda de resposta permanecem distintos.
- Confirmação efetiva requer o contrato de aceite do PUT e ambos os GETs estritos imediatamente após a tentativa. Presença posterior é value_found_unproven; não é atribuída automaticamente ao PUT.
- Respostas desconhecidas preservam apenas evidência estrutural sanitizada: tipo da raiz, classificação do status e contagens de IDs/erros, além do HTTP. Não são persistidos corpo bruto, mensagens remotas, headers ou credenciais.
- A interface exige confirmação separada para preservar a bibliografia e para enviar a única tentativa. A recuperação de cadastro existente disponibiliza Autor sem recriar o produto. Novos cadastros recebem uma sugestão congelada de bibliografia da operação original; ISBN-10 é convertido para ISBN-13.

### SQL final e validação isolada

Nova proposta aditiva: supabase/setup/PROPOSTA_magazord_author_reutilizavel.sql.

Pré-requisitos revisáveis: supabase/setup/magazord_registration_journal.sql e supabase/setup/PROPOSTA_magazord_author_diagnostic_events.sql. A proposta original de diagnóstico permanece intacta. A evolução cria bibliografia e reserva reutilizáveis, adapta o trigger de diagnóstico e acrescenta bibliography_hash/FK. Registros históricos mantêm bibliography_hash NULL e não recebem backfill.

A identificação do CHECK antigo deve encontrar exatamente uma restrição conhecida; divergência interrompe a migração para revisão. Os CREATEs são explícitos: não reaplicar automaticamente se já existirem objetos homônimos.

Validação real em PostgreSQL 18.7, PGlite 0.5.17, exclusivamente em memória. Os testes carregam o DDL comercial, a proposta original, um evento histórico LVP022 e a proposta aditiva. O histórico anterior é comparado após a migração e permanece idêntico, exceto pela nova coluna nullable.

Foram verificados constraints, checksum e prefixo de ISBN, FKs, índices únicos, triggers, RLS habilitada, ausência de acesso anon/authenticated e privilégios SELECT/INSERT para service_role. UPDATE/DELETE/TRUNCATE são proibidos por privilégios e triggers. A service_role de teste tem BYPASSRLS, como pressuposto pelo backend; não há políticas que concedam leitura pública.

O handler foi exercitado com persistência SQL efetiva de bibliografia, reserva e eventos, e transporte Magazord inteiramente simulado. Foram injetadas rejeições de persistência nas fases de reserva, início, resposta PUT e confirmação GET.

SHA-256 da proposta aditiva final: 29a3574c4fef26e65a22de9953929375bcb8da266cabb04b35019d34bbe9f298.

### Correções adicionais na retomada

1. Conferência completa de id, cadastro, loja, ator, Pai/Filho, característica, hash e etapa na reserva lida/retornada; perda da resposta de reserva deixa a operação bloqueada.
2. Validador SQL de ISBN alinhado ao prefixo bibliográfico 978/979 aceito no backend.
3. Testes de confirmação explícita, clique duplicado e perda de resposta na interface; históricos sem controles de captura/envio.
4. ISBN-10 convertido na sugestão bibliográfica; ausência de lista de autores resulta em campo vazio para revisão.
5. A regressão ampliada expôs fixtures preexistentes incompletos: imports de filhos carregavam configuração real do Supabase, faltavam arrays/quantidade do draft, nomes de componentes eram instáveis no bundle e a comparação após sessionStorage diferenciava undefined de propriedade ausente. O harness foi isolado e passou a comparar JSON transportado.
6. A expectativa do teste de derivações usava o payload de livro usado também no cenário novo. O fixture passou a respeitar a condição e o EAN correspondente. Nenhum comportamento do backend de cadastro foi alterado por essa correção.

### Verificação final

Comandos PowerShell, usando Node 24.23.0 disponível localmente, sem instalação adicional e sem redirecionar saídas:

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' --import ./tests/helpers/noNetwork.mjs --test tests/magazordCharacteristics*.test.mjs tests/magazordAuthor*.test.mjs tests/magazordBibliographicCharacteristics.test.mjs tests/magazordPriceRuntime.test.mjs tests/magazordRegistration*.test.mjs

Resultado final: 158 aprovados, zero falhas, zero ignorados, incluindo 19 testes PostgreSQL. Chamadas HTTP usam mocks; noNetwork.mjs impede fetch real. As rodadas anteriores com falhas de harness foram corrigidas e substituídas por esta execução final aprovada.

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' node_modules/typescript/bin/tsc --noEmit

TypeScript: exit 0, sem erros. git diff --check: aprovado. A suíte geral fora desta seleção não foi executada; não se afirma que todos os testes do repositório foram validados.

Cenários cobertos: LVP023 / 9788528617931 / STAR WARS - LIVRO DOS SITH - BERTRAND / DANIEL WALLACE; outro ISBN e GEORGE ORWELL sem alterar backend; adulteração de Autor/hash, identidade/ISBN/loja/ator/categoria incorretos, históricos, duplicidade concorrente, falhas de persistência, HTTP/JSON divergentes, GET assimétrico, timeout e resposta perdida.

### Arquivos alterados ou novos nesta implementação

Backend e contrato:
- server/magazordCharacteristics.ts
- server/magazordAuthorBibliography.ts (novo)
- shared/magazordAuthorBibliography.ts (novo)
- shared/magazordBibliographicCharacteristics.ts

Interface e cliente:
- src/components/magazord/MagazordAuthor.tsx
- src/components/magazord/MagazordExistingMedia.tsx
- src/components/magazord/MagazordRealRegistration.tsx
- src/services/magazordCharacteristics.ts

SQL, testes e documentação:
- supabase/setup/PROPOSTA_magazord_author_reutilizavel.sql (novo)
- tests/helpers/magazordCharacteristicsFixture.mjs
- tests/magazordAuthorReusableSql.test.mjs (novo)
- tests/magazordAuthorUi.test.mjs (novo)
- tests/magazordBibliographicCharacteristics.test.mjs
- tests/magazordCharacteristicsClient.test.mjs
- tests/magazordCharacteristicsFlow.test.mjs
- tests/magazordCharacteristicsSql.test.mjs
- tests/magazordRegistration.test.mjs
- tests/magazordRegistrationUi.test.mjs
- RELATORIO_CODEX.md

### Prontidão e autorizações externas pendentes

A implementação está tecnicamente pronta para revisão e publicação em homologação quanto ao código e à validação local. Não está validada no ambiente real e esta entrega não libera execução externa.

Ainda exigem autorização específica:
1. Consultar o schema remoto para comparar versão PostgreSQL, objetos existentes, owners, grants, BYPASSRLS e exposição pela Data API; confirmar quais pré-requisitos já estão implantados. PostgreSQL/PGlite não valida PostgREST remoto nem políticas adicionais do projeto.
2. Revisar e aplicar somente os SQLs efetivamente pendentes, na ordem dos pré-requisitos, preservando os históricos.
3. Publicar a branch/PR e realizar eventual integração e deploy em homologação. O backend continua condicionado a preview, branch feature/magazord-homologacao-etapa3, loja configurada, autenticação/MFA e host de homologação exatos. A branch de investigação não habilita gravações por si.
4. Recuperar o cadastro verified do LVP023 pela funcionalidade existente, sem criar outro produto. Revisar e confirmar a captura imutável de título/ISBN/Autor (esta ação escreve bibliografia no Supabase).
5. Executar prepare para conferir identidade, catálogo/categoria e listas atuais de características. Se houver dados existentes, a tentativa permanece bloqueada.
6. Autorizar explicitamente uma única operação de Autor para LVP023 / 9788528617931 / DANIEL WALLACE. Somente então enviar PUT com o fingerprint revisado e coletar GETs/evidências; não repetir em caso de recusa, timeout ou resultado incerto.

Nenhuma migração no Supabase real, consulta externa de produto, criação de produto, PUT Magazord, push, merge ou deploy foi feita nesta retomada. Produção e os demais worktrees não foram modificados. Os registros e bloqueios anteriores foram preservados.


## Gravação conjunta das características bibliográficas — 02/12/2026

### Base, escopo e contexto de homologação

Implementação exclusivamente em C:/Desenvolv/isbn-magazord-investigacao, branch investigacao/magazord-caracteristicas. Estado inicial limpo no commit 309bb31ccb817b8c7921811ac30cb68a818e8bba. Após fetch, origin/feature/magazord-homologacao-etapa3 apontava para 13bb124 (PR 8), descendente direto e com árvore idêntica. A branch local foi avançada para essa referência com update-ref após validar ancestralidade e igualdade das árvores; não houve merge, alteração de arquivos durante a sincronização ou modificação de outros worktrees.

Contexto fornecido pelo usuário: Autor RYAN PARROTT homologado no LVP026 / 9786554481311 em 02/12/2026, com HTTP 201, GETs imediatos positivos no Pai e Filho e conferência administrativa. Essa operação não foi repetida nem novamente investigada. LVP021, LVP022, LVP025 e LVP026 permanecem permanentemente bloqueados para novas tentativas.

### Comportamento entregue

- Uma única interface Características bibliográficas substitui a ação isolada de Autor. O componente mantém o nome interno MagazordAuthor para integração existente, mas oferece somente um botão de gravação conjunta.
- O contrato da homologação Silveira Lab é: 5 Autor, 6 Editora, 7 Ano, 8 Idioma, 9 Páginas, 10 Formato, 11 ISBN, 12 EAN13, 13 Edição. Não é um mapeamento da loja real do cliente.
- RegistrationDraft fornece authors, publisher, year, language, pageCount, format, isbn13/isbn10, ean e edition. Autores são unidos com ponto e vírgula; páginas e ano são enviados como Texto. ISBN-10 válido é convertido para ISBN-13.
- Ausência de valor omite a característica. Nenhum valor fictício, vazio ou null entra na lista enviada. Fotografia sem Autor ou ISBN é possível se houver outro campo elegível; não são fabricados valores de preenchimento.
- Dados inválidos informados continuam sujeitos a validação, inclusive ISBN com checksum incorreto, EAN13 inválido, ano malformado e páginas não inteiras/positivas. Um ISBN inválido informado no draft não é silenciosamente tratado como ausente.
- NOVO permite EAN13 quando explicitamente fornecido e validado. Quando ISBN e EAN13 são informados, devem corresponder. USADO conserva o ISBN bibliográfico e omite EAN13; presença de EAN comercial na derivação usada impede a operação. Este handler não cria nem altera EAN comercial.
- A captura explícita preserva bibliographic_values e condition na fotografia existente, com hash v2 vinculado ao cadastro verified, fingerprint comercial, loja, ator, Pai/Filho, título e categoria.
- O backend usa exclusivamente a fotografia persistida no PUT. O corpo de send continua restrito à operação/cadastro, confirmação e fingerprint; dados bibliográficos arbitrários adicionais no send são rejeitados.
- A revisão factual continua sendo responsabilidade do operador (operator_reviewed). Identidade/título, ISBN disponível, relação Pai/Filho e EAN aplicável são confrontados com o produto; o hash comprova integridade e vínculo, não consulta uma fonte editorial independente.
- Antes da tentativa são verificados os nove IDs, mesmo que alguns valores estejam ausentes: nome exato, tipo 3/Texto, ativo, unicidade no catálogo completo e categoria quando informada. A interface apresenta o campo e o motivo de incompatibilidade.
- Qualquer característica preexistente no Pai ou Filho bloqueia o PUT para revisão de preservação, inclusive valores coincidentes. Não se assume que um PUT parcial preserve listas desconhecidas. Não há compare-and-swap distribuído contra edições simultâneas de terceiros na Magazord.
- Todas as características elegíveis seguem em um único PUT para o Pai, em ordem de ID, com a mesma autenticação/MFA, endpoint e reserva permanente de tentativa já utilizados pelo Autor.
- O diário magazord_author_jobs e seus índices únicos continuam sendo a única trava. Não foi criada uma segunda via de tentativa para contornar operações anteriores. Falha/perda de resposta após reserva mantém a trava; não há reenvio automático.
- O retorno 201 só representa aceite quando o JSON confirma exatamente o conjunto de IDs esperado, sem IDs extras/duplicados nem erros individuais. A ordem da lista retornada pode variar.
- GETs separados preservam evidência por campo: ID, presença única, valor/tipo correspondente e allValuesMatch. Confirmação efetiva exige aceite do PUT e todos os valores corretos imediatamente no Pai e no Filho.
- Retorno parcial, divergência de qualquer campo, recusa, timeout, JSON desconhecido e presença observada posteriormente continuam distintos. Respostas desconhecidas guardam somente o resumo estrutural sanitizado existente.
- O caminho legado de fotografia somente Autor continua compatível para cadastros elegíveis, com a mesma proteção. Fotografias antigas são imutáveis e não recebem ampliação/backfill automático. Históricos bloqueados não podem usar esse caminho.
- Preview, branch feature/magazord-homologacao-etapa3, loja configurada e API de homologação permanecem obrigatórios; produção não foi habilitada.

### Migração aditiva preparada

Arquivo: supabase/setup/PROPOSTA_magazord_bibliographic_fields.sql.

Ordem dos pré-requisitos:
1. magazord_registration_journal.sql.
2. PROPOSTA_magazord_author_diagnostic_events.sql.
3. PROPOSTA_magazord_author_reutilizavel.sql.
4. Nova PROPOSTA_magazord_bibliographic_fields.sql.

Somente os arquivos ainda pendentes no ambiente real devem ser aplicados após revisão autorizada do schema. Os três scripts anteriores permanecem intactos nesta entrega.

A nova proposta acrescenta condition/bibliographic_values e valida as versões antiga e v2 da fotografia, preservando os hashes antigos. Amplia os validadores de PUT/GET e o trigger existente para vincular expectedIds/fields ao conjunto persistido. Mantém FKs, RLS, índices únicos, privilégios append-only e proibição de UPDATE/DELETE/TRUNCATE. Inclui o bloqueio de novos registros para os quatro produtos históricos.

Nenhum UPDATE, DELETE, backfill ou reinicialização de históricos integra a migração. Objetos são criados explicitamente; colisões de nomes e diferenças nos constraints pré-requisitos devem interromper a aplicação para revisão.

SHA-256 da proposta final: 3212b706a7565ac3b3d48ccddca1574e4ce72a4d92f989eb8480ed8b6f8f3e46.

### Testes e correções

Comando final, Node 24.23.0, sem redirecionamento de saída:

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' --import ./tests/helpers/noNetwork.mjs --test tests/magazordCharacteristics*.test.mjs tests/magazordAuthor*.test.mjs tests/magazordBibliographic*.test.mjs tests/magazordPriceRuntime.test.mjs tests/magazordRegistration*.test.mjs

Resultado: 215 aprovados, zero falhas, zero ignorados. Inclui 30 testes PostgreSQL (11 novos), payloads com nove/oito/subconjunto de campos, valores ausentes/inválidos, NOVO/USADO, preservação, incompatibilidades de catálogo/categoria, concorrência, adulteração, falhas de persistência, HTTP/JSON, GET divergente por ID, isolamento e regressão do Autor e do cadastro.

A nova migração foi executada em PostgreSQL 18.7 / PGlite 0.5.17 em memória, com roles e DDL comercial compatíveis. A sequência insere um histórico fictício anterior e uma operação somente Autor confirmada do LVP026 antes da migração; fotografias, tentativas e eventos permanecem idênticos após a evolução, descontando somente as novas colunas nullable.

Os fluxos novos exercitam o handler com persistência SQL efetiva e Magazord simulada. Verificam hash Node/SQL com valores acentuados, compatibilidade JSON, constraints, FKs, imutabilidade, acesso por roles, falhas de gravação do diagnóstico e bloqueio permanente da tentativa.

A primeira rodada encontrou ambiguidade da variável item em um alias da nova função SQL de PUT. O alias foi corrigido; a persistência de respostas conjuntas e a seleção completa passaram na rodada final.

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' node_modules/typescript/bin/tsc --noEmit

TypeScript exit 0, sem erros. git diff --check aprovado. Rede real bloqueada por noNetwork.mjs nos testes; não houve instalação de dependências. A suíte geral fora da seleção acima não foi executada. A interface foi verificada por testes unitários de revisão/confirmação e bloqueio de clique duplicado; não houve teste de navegador contra serviço real.

### Arquivos da entrega

- server/magazordAuthorBibliography.ts
- server/magazordCharacteristics.ts
- shared/magazordAuthorBibliography.ts
- shared/magazordBibliographicCharacteristics.ts
- shared/magazordBibliographicFields.ts (novo)
- src/components/magazord/MagazordAuthor.tsx
- src/components/magazord/MagazordRealRegistration.tsx
- src/services/magazordCharacteristics.ts
- supabase/setup/PROPOSTA_magazord_bibliographic_fields.sql (novo)
- tests/helpers/magazordCharacteristicsFixture.mjs
- tests/magazordAuthorUi.test.mjs
- tests/magazordCharacteristicsClient.test.mjs
- tests/magazordBibliographicFields.test.mjs (novo)
- tests/magazordBibliographicSql.test.mjs (novo)
- RELATORIO_CODEX.md

### Publicação e operações externas pendentes

Commit e push autorizados exclusivamente para investigacao/magazord-caracteristicas. O SHA é informado após a publicação para evitar autorreferência no commit.

O código está pronto para revisão/publicação em homologação quanto à validação local. Ainda são necessárias autorizações para:
1. Conferir o schema remoto e aplicar apenas a migração/pré-requisitos pendentes, após revisão de constraints, funções, versão PostgreSQL, privilégios e exposição Data API.
2. Integrar a branch à homologação pelo fluxo de revisão e realizar o deploy Preview; nenhum merge/deploy foi executado aqui.
3. No próximo cadastro elegível, revisar todos os valores e a condição, autorizar a captura persistente da fotografia e executar a preparação com GETs.
4. Autorizar uma única gravação conjunta real naquele cadastro específico, preservando os eventos e as leituras imediatas do Pai/Filho. Produtos históricos permanecem proibidos.

Não foram criados produtos, realizados PUT/POST/PATCH reais na Magazord, aplicadas migrações remotas, alterada produção ou modificados outros worktrees. SEO e imagens não foram ampliados ou alterados. O critério de valores aparecerem no painel da Magazord depende da próxima operação real autorizada e não é declarado como verificado por testes locais.

Referências de apoio consultadas para a segurança SQL: https://supabase.com/docs/guides/database/postgres/row-level-security.md e https://supabase.com/changelog.md. A validação desta proposta não pressupõe igualdade entre PGlite e a configuração remota de PostgREST/RLS.


## SEO — inconclusive ao preservar revisão após localizar candidata — 02/12/2026

### Escopo e conclusão comprovada

Trabalho exclusivamente no worktree de investigação, branch investigacao/magazord-caracteristicas, sobre 6079507b1c70966075ddad5cbfb14447ed5f8e73. Não foram alterados os campos bibliográficos, SQLs, produtos, permissões de gravação SEO, liberação de homologação ou mecanismo de PATCH.

O fluxo de Consultar página SEO executa lookup. Preservar revisão SEO não reutiliza essa resposta como prova: realiza uma segunda listagem, exige uma única candidata, lê GET /v2/site/paginas/{id}, valida seoPage e compara exatamente a Meta Description da nova listagem com a leitura detalhada antes de reservar a revisão.

Defeito comprovado no código: o catch da leitura detalhada descartava o motivo, e a divergência da Meta Description retornava o mesmo {status:inconclusive,pages:[]}. A segunda listagem também podia falhar, sem uma identificação inequívoca de sua etapa nos diagnósticos. Assim, uma candidata anterior não permitia distinguir HTTP recusado, JSON/formato inválido, canal divergente, ID inesperado ou alteração do texto.

Não há resposta real/log sanitizado do caso remoto nesta entrega. Portanto, não foi provado qual dessas causas ocorreu na operação do usuário. Não foram inventados aliases, coerções de IDs/canal ou envelopes alternativos para fazer o preparo passar.

### Correção restrita

- server/magazordSeo.ts: identifica prepare_lookup, prepare_detail e prepare_compare; mantém inconclusive e não reserva em falha.
- server/magazordSeoTransport.ts: erros tipados conservam status HTTP e diferenciam http_error, content_type_invalid, json_invalid, timeout, network_error e unexpected_response. Logs [SEO READ DIAG] e o campo diagnostic da resposta contêm somente enums, números e classificação estrutural.
- shared/magazordSeo.ts: seoPageIssue explica a rejeição mantendo as mesmas regras de seoPage. Não aceita ID textual, canal textual/divergente, array no lugar de página, Meta Description inválida ou ID de outra página.
- Divergência entre listagem e detalhe recebe meta_description_mismatch e somente os tipos de estado dos textos (text/null/empty/absent), sem seus valores.
- A ausência de candidata única na segunda listagem é identificada por candidate_not_unique, conservando o status original not_found/multiple_candidates.
- O fluxo válido continua preservando a revisão, com writeEnabled:false na configuração sem liberação; nenhuma autorização nova foi introduzida.

### Leitura dos novos diagnósticos

| phase | reason / pageIssue | Interpretação |
| --- | --- | --- |
| prepare_lookup | http_error, json_invalid, network_error ou unexpected_response | Falha da segunda listagem, antes do detalhe |
| prepare_detail | http_error + httpStatus | HTTP recusado no GET detalhado |
| prepare_detail | content_type_invalid ou json_invalid | Tipo de conteúdo/JSON não utilizável |
| prepare_detail | unexpected_response + page_not_object | data não é o objeto de página esperado |
| prepare_detail | page_id_invalid ou page_id_mismatch | ID inválido ou diferente do solicitado |
| prepare_detail | page_store_mismatch | id_loja ausente, de tipo diferente ou de outro canal |
| prepare_detail | meta_description_invalid | Valor de Meta Description fora do contrato |
| prepare_compare | meta_description_mismatch | Listagem e detalhe divergiram, inclusive ausência/null/vazio |
| prepare_lookup / prepare_detail | timeout | Prazo de transporte/leitura excedido |

As últimas quatro causas de validação de página aparecem em pageIssue com reason=unexpected_response. httpStatus é o código recebido quando há resposta; null significa que nenhum HTTP foi recebido ou que a etapa é uma comparação local/avaliação de candidatas.

Não entram nesses diagnósticos: código de produto, ID de usuário/loja/cadastro, URL privada, corpo remoto, texto SEO, cabeçalho Authorization, credenciais ou mensagem bruta de exceção.

### Testes e verificação

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' --import ./tests/helpers/noNetwork.mjs --test tests/magazordSeoPreparation.test.mjs

23 testes aprovados, zero falhas e zero ignorados, usando o handler atual com autenticação simulada e journal em memória. Cobrem candidata seguida de preparo válido, segunda listagem, HTTP 404/500, conteúdo/JSON inválidos, envelope/array inesperados, canal ausente/incorreto, ID textual/diferente, Meta Description inválida/divergente, timeout, estados absent/null/empty e sanitização dos logs/diagnostic. Cada chamada remota do fixture exige GET; tentativa send sem liberação é recusada com 403; falhas não reservam revisão nem avançam o diário.

A primeira execução encontrou somente um erro no novo fixture: propriedade explicitamente undefined foi confundida com propriedade ausente. O teste foi corrigido para manter exatamente a regra existente, sem flexibilizar o código de produção.

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' node_modules/typescript/bin/tsc --noEmit

TypeScript aprovado, exit 0. git diff --check aprovado. Nenhum teste bibliográfico ou investigação geral foi repetido. O teste legado magazordSeoLookup.test.mjs, que ainda referencia createMagazordSeoLookup descontinuada (limitação já registrada anteriormente neste relatório), não foi alterado nem incluído; os novos testes exercitam createMagazordSeoFunction e o contrato atual.

### Entrega

Cinco arquivos: server/magazordSeo.ts, server/magazordSeoTransport.ts, shared/magazordSeo.ts, tests/magazordSeoPreparation.test.mjs (novo) e RELATORIO_CODEX.md.

Commit local da correção na branch de investigação. Esta solicitação não pediu push; não será executado push nesta etapa. Nenhum acesso à Magazord real ou Supabase real, criação de produto, PATCH, habilitação de gravação SEO, migração, merge ou deploy foi realizado.

O diagnóstico permite atribuir o próximo inconclusive à etapa e causa observadas, sem presumir que a candidata anterior valide o detalhe. Uma eventual adaptação do formato remoto continua dependendo de evidência concreta desse diagnóstico; não foi antecipada nesta correção.


## LVP027 — proposta de instrumentação SEO no backend da Preview — 02/12/2026

### Evidência disponível e orientação atual

O usuário confirmou a falha real: prepare_detail, HTTP 200, dataShape object, page_store_mismatch. Identidade autorizada: Pai LVP027, SKU Filho 9788535929881 e canal 1. O ID da página ainda não foi identificado. Foram autorizados um GET de listagem filtrada e, somente com uma candidata única, um GET detalhado.

A evidência atual comprova somente que body.data.id_loja não passou na igualdade estrita com o canal esperado. Não distingue ausência, null, string, outro número ou identificador em outro campo. Nenhuma dessas hipóteses foi declarada como causa real.

A sessão local Vercel está autenticada e o projeto ISBN foi localizado. A tentativa de executar uma conferência de presença de variáveis Preview em memória não disponibilizou MAGAZORD_API_USER/MAGAZORD_API_PASSWORD; a CLI informou que valores Secret não podem ser exportados. Nenhum segredo foi exibido, salvo localmente ou incluído no Git.

O usuário prefere manter os segredos somente na Vercel e pediu uma proposta de instrumentação no backend, apresentada antes de eventual novo deployment. Não foi feita consulta Magazord real nesta etapa.

### Alteração preparada, ainda não publicada

A proposta usa exclusivamente o lookup já existente em /api/magazord/price?seo=1, acionado por Consultar página SEO. Não cria endpoint nem ação pública de diagnóstico.

É desativada por padrão. Exige conjuntamente:
- MAGAZORD_SEO_SCHEMA_DIAGNOSTIC=LVP027.
- VERCEL_ENV=preview.
- Branch feature/magazord-homologacao-etapa3 ou investigacao/magazord-caracteristicas.
- API de homologação já fixada.
- SKU 9788535929881 e canal 1; o handler exige também Pai LVP027.
- A mesma origem, autenticação/MFA, loja autorizada e registro verificado exigidos pelo fluxo existente.

Em uma chamada lookup elegível, o backend:
1. Faz GET /v2/site/paginas com codigoDerivacao do SKU autorizado, id_loja=1, page=1 e limit=25.
2. Exige a listagem completa e exatamente uma candidata segundo a validação existente.
3. Faz um único GET /v2/site/paginas/{id}, usando o ID retornado.
4. Registra a estrutura sanitizada e retorna o lookup. Não consulta/reserva o diário SEO, não preserva revisão, não habilita send e não executa PATCH.
5. Em ausência, ambiguidade ou erro de listagem não lê o detalhe e não executa a alternativa por código Pai. Não há retry.

Essa execução usa os segredos apenas dentro da função Vercel. O deployment não dispara a leitura automaticamente; um único acionamento de Consultar página SEO gera a sequência de GETs.

### Conteúdo sanitizado dos logs

Prefixo: [SEO SCHEMA DIAG]. Etapas listing e detail.

Os logs incluem somente nomes/tipos dos parâmetros, confirmação booleana do SKU/canal vinculados, HTTP, estrutura do envelope, resultado de validação e fatos limitados dos campos:
id, id_loja, idLoja, lojaId, loja, loja.id quando aplicável, codigoDerivacao, codigo_derivacao e metaDescription.

Cada campo informa presença e tipo; campos de identidade informam correspondência estrita com o ID/SKU/canal esperado. Há ainda um booleano canonicalNumericStringMatches para reconhecer, como evidência, string decimal canônica correspondente a um número esperado. Isso NÃO converte nem aceita o valor.

O detalhe informa se seu ID corresponde ao da listagem. Meta Description informa somente presença, tipo e classificação absent/null/empty/text/invalid; o texto não é registrado. Nenhum identificador real, senha, token, header, URL privada, mensagem bruta de erro ou JSON completo é acrescentado aos logs.

Nomes alternativos são observados apenas para produzir evidência. A proposta não altera seoPage, não fornece id_loja ausente, não aplica fallback de canal, não aceita strings e não corrige o page_store_mismatch por suposição.

### Arquivos e validação local

- server/magazordSeoSchemaDiagnostic.ts (novo): gate temporário e projeção limitada dos campos.
- server/magazordSeoTransport.ts: observa as respostas já recebidas, mantendo a validação.
- server/magazordSeo.ts: no lookup opt-in, lê o detalhe sem passar pelo diário.
- tests/magazordSeoPreparation.test.mjs: regressão e provas de sanitização/isolamento/ausência de escrita.
- RELATORIO_CODEX.md: esta proposta.

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' --import ./tests/helpers/noNetwork.mjs --test tests/magazordSeoPreparation.test.mjs

30 testes aprovados, zero falhas e zero ignorados, com rede real bloqueada. Incluem os 23 anteriores e sete testes de instrumentação. Com flag ativa, o caso de ID de loja textual continua bloqueado; com campo ausente ou aninhado também não há aceitação automática. Sem flag/fora de Preview/fora das branches permitidas/fora do SKU não há GET adicional nem log estrutural. O teste da branch de investigação permite avaliar a proposta sem merge.

TypeScript tsc --noEmit aprovado, exit 0. git diff --check aprovado. Nenhum teste bibliográfico foi repetido nem arquivo bibliográfico/SQL alterado.

### Próximo passo sujeito à autorização

A proposta será entregue em commit LOCAL na branch de investigação. Sem push ou novo deployment nesta etapa, pois um push pode disparar Preview automaticamente e o usuário pediu apresentação prévia da alteração.

Para obter a causa real é necessário autorizar a publicação dessa instrumentação em Preview e a flag temporária, utilizando a configuração de credenciais server-side já existente no ambiente apropriado. Não se modifica produção nem se extrai segredo para o computador.

Após publicação autorizada: acionar uma única vez Consultar página SEO para o cadastro LVP027, coletar somente os dois registros sanitizados e apresentar o diagnóstico comprovado ANTES de implementar a correção funcional. A correção futura precisará manter a mesma validação de identidade no preparo e na leitura posterior; a proposta atual não altera nenhuma dessas regras.

Nenhum PATCH, criação/alteração de produto, liberação SEO, SQL, merge ou deploy foi executado. O problema funcional permanece bloqueado até a evidência real; esta entrega é instrumentação para revisão.

## LVP027 — correção objetiva após evidência real (02/12/2026)

### Evidência e causa comprovada

Fonte: diagnóstico sanitizado da Preview fornecido pelo operador nesta etapa. Nenhum GET real adicional foi realizado nesta execução.

A listagem filtrada pelo SKU Filho 9788535929881 e canal 1 retornou HTTP 200, uma única candidata com ID numérico, id_loja numérico 1 e metaDescription null. O detalhe retornou HTTP 200 e o mesmo ID, mas omitiu id_loja e metaDescription, representando a loja como objeto loja com id numérico 1. O contrato anterior exigia id_loja diretamente no detalhe e comparava estritamente null com absent, causando page_store_mismatch e, após essa barreira, divergência da descrição.

### Correção limitada ao SEO

- shared/magazordSeo.ts: modo explícito de detalhe admite loja.id numérico; listagem continua exigindo id_loja. IDs textuais, ausentes sem vínculo alternativo e IDs conflitantes no detalhe são rejeitados. O transporte mantém a igualdade exata entre ID solicitado e retornado.
- server/magazordSeoTransport.ts: o mesmo parser de detalhe é usado na preparação, na verificação anterior à escrita e na leitura posterior. Não há canal presumido ou conversão de strings.
- server/magazordSeo.ts e server/magazordSeoOperation.ts: null e absent são representações compatíveis apenas para comparar o estado anterior. A fotografia conserva o estado efetivamente recebido no detalhe (absent); não inventa uma descrição vazia. Texto divergente e empty continuam distintos.
- A confirmação posterior continua exigindo o texto desejado, exato, e a preservação dos demais campos revisados. Campo ausente, null, empty, texto divergente ou falha de leitura nunca confirmam gravação.
- O vínculo permanece: cadastro verificado/loja/operador → SKU Filho e canal autorizados → listagem filtrada com candidata única → detalhe com mesmo ID e loja. Candidata alterada bloqueia a operação; tentativas anteriores não são reenviadas.
- Removidos server/magazordSeoSchemaDiagnostic.ts e seus hooks: Consultar página SEO volta a não provocar o GET detalhado extra da instrumentação.

### Instrumentação e configuração Preview

A variável MAGAZORD_SEO_SCHEMA_DIAGNOSTIC foi removida via CLI autenticada exclusivamente da Preview da branch feature/magazord-homologacao-etapa3, projeto isbn. A verificação posterior encontrou zero entradas dessa variável no projeto e zero entradas MAGAZORD_SEO_HOMOLOGATION_RELEASE. Nenhum valor de segredo foi extraído, registrado ou copiado para arquivo local.

A remoção de variável no projeto não altera o snapshot de deployments já publicados. Antes da próxima homologação deve ser publicada uma nova Preview com esta correção, sem instrumentação; não reutilizar a Preview antiga instrumentada. Não foi realizado deployment nesta etapa.

### Validação direcionada

Com Node 24, rede real bloqueada pelo preload tests/helpers/noNetwork.mjs:

    node --import ./tests/helpers/noNetwork.mjs --test tests/magazordSeoPreparation.test.mjs

35 testes aprovados, zero falhas. Cobrem a representação real, divergências de página/canal/tipos, vínculos da candidata, preparação sem liberar escrita, comparação anterior null/absent, confirmação posterior somente com texto explícito, preservação dos outros campos e reconciliação sem reenvio. Portas de escrita nos testes são exclusivamente mocks em memória; nenhum PATCH real foi enviado.

TypeScript: node ./node_modules/typescript/bin/tsc --noEmit, exit 0.

Registro de falha preexistente: foi executado também tests/magazordSeoLookup.test.mjs. Seus quatro testes falham com TypeError: api.createMagazordSeoLookup is not a function, antes de exercitar o fluxo. O arquivo chama uma exportação que já não existe no HEAD inicial 75cdc003a566090efc33aca73caab79cc5a458cc (que exporta createMagazordSeoFunction). Não se alterou esse contrato legado nem se iniciou refatoração paralela. Os testes atuais de preparação incluem o lookup efetivamente utilizado.

### Entrega e limites

Arquivos da entrega: shared/magazordSeo.ts; server/magazordSeo.ts; server/magazordSeoTransport.ts; server/magazordSeoOperation.ts; exclusão de server/magazordSeoSchemaDiagnostic.ts; tests/magazordSeoPreparation.test.mjs; RELATORIO_CODEX.md.

Correção pronta em commit na branch investigacao/magazord-caracteristicas para publicação em homologação. Nesta etapa não houve push, merge ou deploy. Próximos passos externos: publicar esta revisão em nova Preview de homologação e validar a preservação da revisão SEO do LVP027. A gravação controlada exige autorização própria posterior; PATCH continua bloqueado sem a liberação individual já exigida pelo backend.

Nenhuma característica bibliográfica, produto, migração SQL, histórico comercial ou produção foi modificado. Nenhuma operação real de escrita na Magazord/Supabase foi realizada.

## LVP028 — origem de imagens Distribuidora Curitiba (03/12/2026)

Ajuste local na branch investigacao/magazord-caracteristicas, sem chamadas externas:
- server/magazordMedia.ts: aceita o host exato conteudo.livrariascuritiba.com.br somente em HTTPS, sob /images/, com diretórios alfanuméricos/hífen/underscore e arquivo JPG/JPEG, PNG ou WebP. Sem query, fragmento, credenciais ou porta alternativa. Demais hosts mantidos.
- Permanecem intactos: download sem redirecionamento, MIME/conteúdo, tamanho até 5 MiB, validação estrutural/dimensões, payloads e endpoints, associação ao Filho, ordenação e diário de tentativa única.
- tests/magazordMediaFlow.test.mjs: mocks para a nova origem e identificação parametrizada de produto; casos LVP028, extensões, rejeição de URLs indevidas, redirecionamento, bytes inválidos, tamanho excessivo, resposta perdida, bloqueio de reenvio e bloqueio da imagem privada na posição 2 antes de associar a capa.

Validação: Node 24, preload noNetwork, --test-name-pattern 'Curitiba:', tests/magazordMediaFlow.test.mjs: 24 aprovados, zero falhas. Somente mocks; nenhum POST real. git diff --check sem erros. Sem bateria geral ou repetição dos demais módulos.

Retomada em nova Preview: lookup consulta o diário por Pai LVP028 / Filho 9788568263259 e conta/loja autorizada, independentemente da URL da Preview. Porém lookup não devolve referências de imagens, selected é estado React e a lista congelada está em sessionStorage, que não acompanha uma nova origem. O ajuste do host não oferece recuperação automática da lista.

Procedimento: localizar o cadastro existente; incluir a referência exata da Curitiba primeiro; incluir a referência privada original do Supabase depois, via Incluir URL (sem reupload do JPG). Conferir Imagem 1 de 2 antes de Preparar, pois a primeira preparação congela a lista e sua ordem. Se existir diário anterior, manter referência e posição exatas; divergências continuam bloqueadas, sem reset nem reenvio. A posição 2 só é enviada após linked da posição 1.

Resultado: a barreira do host foi removida para URLs que atendem à restrição. O endereço real completo não foi fornecido nem consultado; disponibilidade/MIME do servidor externo e a configuração da futura Preview serão verificadas na homologação autorizada. Não há outro impedimento comprovado nesta inspeção; a reinformação manual das duas referências é necessária na nova origem.

Arquivos alterados: server/magazordMedia.ts; tests/magazordMediaFlow.test.mjs; RELATORIO_CODEX.md. Sem commit, push, deploy, SQL, alteração de produção, criação de produto ou chamadas à Magazord.

## Capas Google Books — seleção explícita no cadastro (03/12/2026)

### Causa comprovada no código

TitleSearch mostra googleBooksReference.coverUrl da edição retornada. shared/googleBooks.ts mantém essa capa apenas como referência e não preenche coverUrl/thumbnailUrl comerciais, nem description/synopsis. Essa separação é preservada.

createRegistrationDraft montava a galeria apenas com book.coverUrl, book.thumbnailUrl e additionalImages; não copiava googleBooksReference para RegistrationDraft. ImagesSection não oferecia ação para escolher a referência. Além disso, a entrada manual, validateRegistrationDraft e registrationSnapshot rejeitavam URLs com query. O backend de mídia autorizava alguns parâmetros de books.google.com, mas não jscmd=viewapi, presente nas capas mapeadas. Esses pontos juntos impediam usar a capa mostrada na pesquisa.

### Comportamento entregue

- A referência Google Books é copiada para o rascunho como candidata independente, sem inclusão automática na galeria ou no snapshot comercial.
- Imagens da obra mostra a capa da edição selecionada, aviso sobre autorização/direitos para uso comercial e duas ações explícitas: usar como principal ou adicionar às imagens. Adicionar às imagens exige uma principal existente, para evitar que o snapshot promova silenciosamente uma imagem adicional.
- Escolher principal preserva a principal anterior e as demais fotos na mesma ordem relativa. Escolher adicional mantém a principal e acrescenta a capa ao final. Variantes de tamanho da mesma capa/volume/lado são deduplicadas, sem reescrever a URL escolhida. A escolha manual não dispara inclusão de descrição ou sinopse.
- A candidata exige volumeId correspondente ao parâmetro id e ISBNs bibliográficos preenchidos compatíveis com a referência. Outra edição ou ISBN divergente não expõe a candidata para seleção. Sem ISBN, a seleção continua vinculada ao volume da referência.
- googleBooksCoverUrl é a validação compartilhada por mapeamento, formulário, snapshot e backend. Hosts exatos books.google.com e books.google.com.br, caminho /books/content, id de volume válido, URL até 2048 caracteres. Apenas id, jscmd=viewapi, img=1, zoom, edge, source, printsec, w, h e imgtk, com valores limitados e sem parâmetros repetidos. Exige img=1 ou jscmd=viewapi.
- HTTP retornado pela fonte é normalizado para HTTPS na candidata; o cadastro e o backend exigem a referência HTTPS. Credenciais, fragmentos, portas alternativas, hosts semelhantes, caminhos diferentes, parâmetros desconhecidos e URLs de redirecionamento são recusados. Nenhum host curinga foi acrescentado.
- A URL selecionada sobrevive ao snapshot e à sua leitura posterior com todos os parâmetros aceitos. O snapshot continua excluindo googleBooksReference e conteúdo apenas candidato.
- Nenhum download/upload para Supabase Storage é acionado pela seleção. O backend existente obtém a imagem diretamente da origem no envio manual futuro; preserva MIME, conteúdo, tamanho, dimensões, redirect:error, diário e associação ao Filho.
- Suporte Curitiba e imagens privadas locais mantido. Não foram alterados preço, estoque, características, SEO ou criação de produtos. src/services/googleBooks.ts e TitleSearch.tsx foram inspecionados e não exigiram mudança de implementação.

### Arquivos e linhas alteradas (versão local desta entrega)

| Arquivo | Linhas |
| --- | --- |
| shared/googleBooks.ts | 17–37, 40 |
| src/types.ts | 97–98 |
| src/utils/draft.ts | 10, 110, 279 |
| src/utils/imageUrls.ts | 1–3, 17–34, 45, 48–52 |
| src/utils/registrationSnapshot.ts | 2, 29 |
| src/components/magazord/ImagesSection.tsx | 7, 54–55, 190–199, 203, 243–256 |
| server/magazordMedia.ts | 1, 27 |
| tests/googleBooksCovers.test.mjs (novo) | 1–164 |
| tests/titleSearch.test.mjs | 232–253 |
| tests/magazordMediaFlow.test.mjs | 62, 362–390 |
| RELATORIO_CODEX.md | seção atual |

### Testes executados

Node 24, rede real bloqueada com tests/helpers/noNetwork.mjs:

    node --import ./tests/helpers/noNetwork.mjs --test tests/googleBooksCovers.test.mjs tests/googleBooks.test.mjs tests/titleSearch.test.mjs tests/magazordMediaFlow.test.mjs

Resultado final: 138 testes aprovados, zero falhas, zero ignorados. Incluem pesquisa por título com seleção da edição correta; capa não incorporada automaticamente; ações reais do componente por harness React controlado; principal/adicional/ordenação/deduplicação; ISBN divergente; snapshot; URLs válidas e inválidas; ausência de acesso ao Storage na seleção; pipeline de mídia por fetcher injetado; regressões Curitiba, arquivos privados, concorrência e resultado incerto. As falhas iniciais do novo harness React foram corrigidas no próprio teste; não restam falhas nessa execução final.

TypeScript: node ./node_modules/typescript/bin/tsc --noEmit, exit 0. git diff --check sem erros. Não executada bateria geral de outros módulos.

### Pendências e limites

A qualidade, disponibilidade, autorização comercial e eventual expiração da URL da capa precisam ser conferidas pelo operador na homologação real. Redirecionamentos e parâmetros novos fora do contrato continuam bloqueados. Sem cópia permanente, a disponibilidade depende da origem externa; o backend não promete recuperar uma capa indisponível e não faz reenvio automático.

Próximo teste reservado: Guerra Mundial Z, Max Brooks, ISBN-13 9780307950826, USADO; Pai LVP029 e Filho LVP02901 são apenas referências fornecidas pelo usuário. Nenhum desses produtos foi criado nesta etapa. O teste de título usa metadados sintéticos com esse ISBN, sem afirmar cobertura ou imagem real da API.

Entrega local na investigação, sem commit, push ou deploy nesta etapa. Publicação da Preview e qualquer upload/associação real exigem autorização posterior. Nenhuma chamada externa foi feita e nenhum arquivo de imagem foi armazenado no Supabase. Demais worktrees e produção preservados.

## Auditoria e plano de consolidação definitiva (03/12/2026)

Auditoria estática no worktree C:/Desenvolv/isbn-magazord-investigacao, branch investigacao/magazord-caracteristicas, base 22b261841711b5e1e904c553643c80a0d458433e. Estado inicial limpo. Criado PLANO_CONSOLIDACAO_ISBN.md com dez seções: inventário, situação das pesquisas, preservação de componentes/regras, garantias Magazord, pendências comprovadas, interface, fotos locais transitórias, etapas/dependências, regressão/riscos e critérios de aceite.

Conclusões:
- Shell e formulário atuais são reutilizáveis. O caminho principal continua ligado ao simulador e apresenta operações reais de homologação separadas. Consolidar apresentação não significa trocar uma constante para produção.
- Amazon título é bloqueada na branch de homologação pelo gate compartilhado de build/cliente/servidor. Amazon ISBN já é chamada pelo App; a disponibilidade real depende de configuração/autorização não consultadas. Não se afirmou que credenciais estejam inválidas. Preservar loja técnica versus operacional, Auth e AAL2.
- Reconciliação não é uniforme: preço lê o valor; estoque/mídia bloqueiam tentativas incertas sem reconciliação automática equivalente. Características/SEO conservam evidências e autorizações próprias.
- Fotos locais usam bucket privado via ImagesSection/ExistingMedia; revisão/histórico/backend leem referências existentes. Planejado caminho futuro em memória com hash e tentativa única, preservando legado e sem apagar arquivos.
- IDs e autorizações de homologação não são mapa de produção. O deployment/SHA de produção aprovado precisa ser identificado em leitura autorizada futura; main local não foi considerado prova do deployment ativo.

Metodologia: código, referências Git locais, testes e relatórios existentes. Skill Supabase consultada somente para orientar preservação do legado e planejamento de fotos. Não houve acesso remoto, leitura de segredos, banco/configuração remota, testes, build, SQL, escrita Magazord, criação de produto, upload, mudança de Storage/RLS/Auth/2FA, commit, push, merge ou deploy.

Apenas PLANO_CONSOLIDACAO_ISBN.md e este acréscimo foram escritos. Verificação documental: dez seções obrigatórias, links locais existentes e diff sem erros de whitespace. Nenhuma mudança de código do aplicativo ou de outros worktrees.

Próxima ação: aguardar autorização do usuário para a Etapa 1 (acabamento/contexto visual sobre os componentes existentes). Não iniciar reativação Amazon, integração produtiva ou fotos transitórias sem a aprovação do respectivo incremento.

## Consolidação — Etapa 1: acabamento visual e clareza de ambiente (03/12/2026)

Base preservada: 22b261841711b5e1e904c553643c80a0d458433e, branch investigacao/magazord-caracteristicas, worktree C:/Desenvolv/isbn-magazord-investigacao. O plano e o acréscimo de auditoria já existentes foram mantidos integralmente.

### Escopo e melhorias

- App apresenta a loja operacional em bloco próprio e separa três contextos: cadastro no simulador; operações reais de homologação mediante confirmação/backend; produção Magazord não habilitada por este fluxo. Não utiliza o ambiente do perfil como autorização ou prova de destino da integração.
- Aviso original do simulador preservado dentro de seu contexto, sem prometer que as ações reais de homologação são simuladas. Nenhuma chamada nova, seletor de ambiente ou liberação de escrita foi acrescentada.
- Cabeçalho Cadastro de livro e subtítulo contextual por aba, mantendo menu lateral, cabeçalho superior, navegação e permissões. Botões desktop/mobile recebem aria-current para identificar a página ativa. Texto mobile/rodapé deixa de identificar o sistema inteiro como apenas simulado.
- Estilos mantêm paleta/nav escura e centro claro. Melhorados respiro de blocos, painel de pesquisa, campos e resumo, espaçamento vertical, legibilidade, foco e alvos de interação. Controles com altura mínima de 40px, navegação mobile 44px, campos mobile 16px para legibilidade.
- Contextos viram colunas em telas largas e empilham em telas menores. Formulário continua vertical, com resumo lateral existente no desktop e uma rolagem de documento. Galeria, capa principal, campos/valores NOVO/USADO e ações não foram reimplementados.

### Arquivos e linhas afetadas na versão local

| Arquivo | Linhas/pontos |
| --- | --- |
| src/App.tsx | 803–807: contexto de loja; 820–833: contextos das operações; 1057: rodapé |
| src/components/Header.tsx | 57, 71, 88, 115–116, 131–132, 199, 213, 230, 257–258, 273–274: aria-current; 151–158 e 177: títulos/textos |
| src/visual14.css | 111–112: campos; 133: painel de pesquisa; 178–225: respiro de formulário/resumo; 258–289: contextos, foco e adaptação responsiva |
| tests/dashboardNavigation.test.mjs | 109–150: loja/ambiente por perfil, navegação desktop/mobile e títulos |
| tests/visualConsolidation.browser.mjs (novo) | 1–95: verificação visual offline com App/Header/formulário reais, fixtures e rede externa bloqueada |
| RELATORIO_CODEX.md | Este acréscimo |

PLANO_CONSOLIDACAO_ISBN.md permanece como documento preexistente da auditoria, sem alteração nesta etapa.

### Evidências de validação

1. Teste isolado de navegação/contexto: 16 aprovados, zero falhas, com preload tests/helpers/noNetwork.mjs. Perfis admin/developer/operator mantêm permissões; ambiente de perfil não libera produção Magazord; troca de loja atualiza somente a identificação.
2. Smoke visual offline tests/visualConsolidation.browser.mjs: 8 cenários aprovados, NOVO e USADO em 390, 768, 1024 e 1440 px. App, Header e formulário reais, identidade/serviços isolados; capa é SVG geométrico servido apenas em loopback.
3. Em todos os cenários: largura do documento igual à viewport; formulário em coluna; zero containers internos com rolagem ativa no formulário; navegação preserva título, ISBN, Código Filho manual e capa principal; EAN correto por condição (vazio no USADO); zero pageerrors. Oito requisições de fonte Google foram bloqueadas; nenhuma API externa ou Storage foi chamada, nenhum upload/associação foi realizado.
4. Capturas revisadas: dist/qa-stage1/screenshots/topo-1440.png e topo-390.png; também disponíveis topo-768.png, topo-1024.png e cadastro-{largura}-{novo|usado}.png completos. Artefatos locais ignorados pelo Git, com dados sintéticos; fonte externa bloqueada usa fallback local.
5. TypeScript: node node_modules/typescript/bin/tsc --noEmit aprovado, exit 0.
6. Build local: node node_modules/vite/bin/vite.js build --outDir dist/qa-stage1 aprovado. Não é deploy. Avisos de chunk grande e importação estática/dinâmica do módulo Supabase foram mantidos fora do escopo.
7. git diff --check aprovado. Checklist React Best Practices aplicado à semântica, foco, ausência de hooks/efeitos novos e preservação de handlers; sem refatorações paralelas.

### Falhas preexistentes distinguidas de regressões

A execução direcionada de dashboardNavigation.test.mjs, manualRegistration.test.mjs e history.test.mjs teve 108 testes: 84 aprovados e 24 falhas. Não declarar essa seleção integralmente verde.

A comparação posterior recompilou App/Header do HEAD em memória por plugin esbuild (git show), sem substituir arquivos de trabalho. Os mesmos 24 casos já falham nessa base: history 23/64 falhas e manualRegistration 1/28 falhas. O caso manual espera EAN comercial preenchido no USADO, enquanto o contrato atual mantém vazio; outros casos encontram componentes ausentes nas fixtures/percursos legados. Não foram corrigidas regras comerciais nem iniciada manutenção ampla dessas suites. Nenhuma falha nova foi identificada nessa comparação. Os 16 testes de navegação/contexto e os oito cenários de navegador passaram.

### Impactos, pendências e encerramento

A apresentação fica mais explícita e ocupa um bloco de contexto acima da pesquisa; em telas pequenas os três itens se empilham. Não representa descoberta em tempo real do backend ou garantia de credenciais disponíveis. A revisão visual com Marcos e aprovação do diff continuam pendentes antes de commit/publicação.

As falhas legadas registradas acima continuam pendentes de manutenção própria; não invalidar os bloqueios NOVO/USADO para fazê-las passar. Não se validou integração externa nesta etapa.

Nenhum módulo de pesquisa/mapeamento, API/contrato Magazord, preço, estoque, características, SEO, imagens, recuperação, Auth/2FA/RLS, credencial ou política de branches foi alterado. Nenhuma escrita Magazord/Supabase, criação de produto, commit, staging, push, deploy ou mudança de alias foi feita. Outros worktrees e produção preservados.

Etapa 1 concluída localmente para revisão. Execução interrompida; aguardar autorização específica para Etapa 2 — Amazon SP-API. Não avançar automaticamente.

## Etapa 2 — Consolidação Amazon SP-API (03/12/2026)

### Base, diagnóstico e escopo

Worktree C:/Desenvolv/isbn-magazord-investigacao. Início limpo em a289be57b8319bfa19991c57ff1d00eed12d3358, checkpoint aprovado da Etapa 1. A branch local feature/magazord-homologacao-etapa3 estava atrasada em relação ao checkpoint; foi selecionada neste worktree e avançada por fast-forward exclusivamente até esse SHA, já presente em origin/feature/magazord-homologacao-etapa3. Nenhum outro worktree ou branch foi alterado. A branch de investigação conserva seu checkpoint. Não houve commit, staging, push ou deploy nesta etapa.

Causa comprovada: shared/amazonTitleEnvironment.ts não incluía a branch de homologação entre as Previews permitidas. vite.config.ts usa a mesma função para definir ISBN_AMAZON_TITLE_PREVIEW; TitleSearch e o cliente amazonTitle aplicam essa guarda, e server/spapi/handler.ts repete a política antes da consulta por título. Não é necessário alterar o botão ou reconstruir a integração.

Correção mínima: adicionar somente feature/magazord-homologacao-etapa3 à lista explícita de Preview. Branches com sufixos, branch de investigação e Preview sem referência continuam bloqueadas. As branches previamente autorizadas e o comportamento preexistente de production/development permanecem iguais; esta alteração não publica nem habilita um novo ambiente de produção.

### Fluxos e controles conferidos

- Título: TitleSearch → searchAmazonByTitle → GET /api/amazon/spapi/catalog?title=… → handler → authorizeCatalog → LWA → searchCatalog. Resultados por ASIN/marketplace, até 20 por consulta, fonte Amazon SP-API, edição escolhida e confirmada explicitamente. Capa permanece referência da candidata; sinopse/descrição não são importadas.
- ISBN: App → searchAmazonOfficial → mesma rota com isbn. Validação ISBN-10/13, equivalência, registros ambíguos e complemento apenas de lacunas preservados; troca de loja/conta descarta resposta tardia. Nenhum serviço ou mapeamento foi modificado.
- Segurança: Bearer validado no Auth, usuário não anônimo, AAL2 vinculado ao mesmo usuário, perfil ativo, vínculo ativo developer/admin/operator e loja operacional ativa. Loja selecionada deve ser distinta da loja técnica proprietária da credencial. Origem de mesma aplicação e origem autorizada no servidor permanecem obrigatórias. Não há confiança em papel ou identidade arbitrários enviados pelo navegador.
- Catálogo: GET https://sellingpartnerapi-na.amazon.com/catalog/2022-04-01/items, marketplace brasileiro A2Q3Y263D00KWC. Título usa keywords e ISBN usa identifiers/identifiersType, sem combiná-los. Projeção estrita de fatos bibliográficos, synopsis_omitted, respostas sem cache; tokens e corpos brutos de erro não chegam ao cliente. Não há paginação ou reenvio automático. HTTP 429 e Retry-After existentes preservados.
- A autenticação LWA existente usa refresh_token em uma requisição interna de token, sem persistir a renovação; não foi executada nesta etapa. A pesquisa corrente não inicia OAuth/provisionamento e não precisa de migração, AES ou service role para ler o catálogo.

A documentação oficial exige Product Listing para searchCatalogItems. Referências consultadas: https://developer-docs.amazon/sp-api/docs/catalog-items-api e https://developer-docs.amazon/sp-api/lang-en_us/reference/searchcatalogitems (GET, parâmetros e limites do provedor). Nenhuma nova limitação local foi inventada. Changelog Supabase consultado apenas para revisão dos controles existentes; nenhum SDK, Auth, RLS ou 2FA alterado.

### Configuração e evidência real disponível

Apenas metadados da Vercel foram consultados, com decrypt=false, sem leitura/descriptografia ou exportação dos valores. Foi confirmada a presença de entradas Preview para AMAZON_SPAPI_ENABLED, AMAZON_SPAPI_CLIENT_ID, AMAZON_SPAPI_CLIENT_SECRET, AMAZON_SPAPI_REFRESH_TOKEN, AMAZON_SPAPI_SELLER_ID, AMAZON_SPAPI_STORE_ID, AMAZON_SPAPI_ORIGIN e configuração Supabase URL/publishable. A listagem específica da branch não apresentou override Amazon; existem entradas gerais Preview. A resposta de metadados foi marcada como truncada pelo conector: não usar ausência nessa resposta para concluir que uma variável falta.

Presença não comprova valor correto, enabled=true, token vigente, role Product Listing concedida ou origem efetivamente válida no deployment. Esses valores não foram extraídos. O worktree contém apenas .env.example; não há credenciais Amazon/Supabase no ambiente deste processo nem sessão Bearer AAL2 da aplicação disponibilizada à execução. A conexão administrativa Vercel não substitui a sessão da aplicação.

Não foram feitas consultas reais Amazon nesta execução. Não afirmar sucesso nem indisponibilidade real do provedor. A evidência atual é liberação e funcionamento em testes locais sintéticos, além da presença de configuração na Preview. A versão remota continua no checkpoint da Etapa 1, pois a publicação desta alteração não foi autorizada.

### Arquivos e linhas afetadas

- shared/amazonTitleEnvironment.ts, linha 6: somente a nova branch na lista Preview.
- tests/amazonTitle.test.mjs, linhas 67–81: política real alimenta o cliente compilado; branch exata habilitada e demais branches negadas sem fetch.
- tests/spapiOfficial.test.mjs, linhas 373–374 e 409–442: matriz de ambientes e regressão de título/ISBN na homologação para MFA, identidade, vínculo/loja, origem, papéis permitidos, resposta sanitizada e uma única leitura de catálogo.
- PLANO_CONSOLIDACAO_ISBN.md: status da Etapa 1 aprovada e da Etapa 2 local, distinguindo diagnóstico histórico da validação funcional pendente.
- RELATORIO_CODEX.md: este registro. Nenhum TSX, CSS, contrato ou integração Magazord foi alterado.

### Validação executada

Runtime Node 24 local já instalado; nenhuma dependência foi instalada.

1. node --test --test-reporter=spec tests/spapiOfficial.test.mjs tests/amazonTitle.test.mjs tests/titleSearch.test.mjs: 56 aprovados, zero falhas. Inclui resultados encontrados/ausentes, formato inesperado, 401/403/429/5xx, falha de transporte, ambientes autorizados/não autorizados, parâmetros inválidos, preservação das fontes e seleção/confirmacão da edição.
2. node --test --test-reporter=spec --test-name-pattern="Preview uses|private token|catalog requires|missing environment|catalog rejects|ISBN/title|automatic client|client handles source failure|existing ISBN form|ambiguous Amazon without|late Amazon|Amazon can supply" tests/spapiIntegrated.test.mjs: 14 aprovados, zero falhas. Reutilizados somente casos de ISBN, isolamento, sessão, ambiguidade, preenchimento e galeria já existentes, sem executar toda a suíte extensa.
3. node node_modules/typescript/bin/tsc --noEmit: exit 0, sem erros.
4. NODE_ENV=production, VERCEL_ENV=preview e VERCEL_GIT_COMMIT_REF=feature/magazord-homologacao-etapa3; node node_modules/vite/bin/vite.js build --outDir dist/qa-stage2-amazon: exit 0. Saída local ignorada pelo Git, sem deploy.

Total: 70 testes aprovados. Testes usam respostas sintéticas/mocks; nenhuma escrita externa ocorreu. Avisos não impeditivos: build mantém chunk principal acima de 500 kB e importação estática/dinâmica Supabase; harness integrado CJS emite avisos import.meta em módulos de título, sem falhas nos casos de ISBN selecionados. O cliente de título foi testado separadamente com define explícito. Não iniciar refatoração para eliminar esses avisos nesta etapa.

### Pendências e encerramento

Implementação local pronta para revisão, sem evidência de falha nova nos cenários executados. Para concluir a homologação funcional: autorizar separadamente commit/push/publicação de Preview, confirmar seu SHA e READY e, em sessão existente com MFA e loja operacional autorizada, consultar um ISBN conhecido e um título. Conferir fonte, edição, campos factuais e ausência de importação de sinopse; registrar somente resultado/código sanitizado. Se o backend negar, usar seus códigos existentes (configuração, origem, acesso, autorização upstream, limite), sem girar credenciais ou relaxar segurança.

Nenhuma consulta/escrita Magazord, escrita Supabase, migração, alteração de produção/alias, Amazon OAuth real, commit, push ou deploy. Sem mudança visual ou nos provedores Google Books/BrasilAPI/Curitiba. Etapa 3 não iniciada. Aguardar revisão e autorização específica.

## Etapa 2.3.1 — Extração controlada do núcleo bibliográfico (03/12/2026)

### Base e autorização

Worktree conferido por Get-Location: C:/Desenvolv/isbn-magazord-investigacao. Branch feature/magazord-homologacao-etapa3, SHA 47b5f57c49ca32bae941f15ec9d3ff29b4ab1d1c. Estado inicial limpo, correspondente à investigação e ao planejamento. Não houve fetch, correção de referências ou alteração de outros worktrees.

Escopo: extração local do encadeamento de App.handleSearch, sem integração título → ISBN. Não foram alterados serviços individuais, mapeamentos, regras de edição, formulário, layout, backend, banco, credenciais, ambiente, autenticação/MFA ou Laboratório Amazon.

### Caracterização ANTES da alteração do aplicativo

Comando com Node 24 local: node --test --test-reporter=dot tests/spapiIntegrated.test.mjs tests/titleSearch.test.mjs tests/curitibaGallery.test.mjs tests/googleBooksCovers.test.mjs tests/dashboardNavigation.test.mjs.

Linha de base: 200 testes existentes; 190 aprovados e 10 falhas. São preexistentes, observadas com App original antes da extração:

- spapiIntegrated.test.mjs:572: caso package-only/invalid/unsupported measurements espera a string constructor e recebe undefined.
- :951: revisão/envio de galeria encontra componente ausente na fixture (props de undefined).
- :1015: revisão após processamento de foto encontra componente ausente na fixture.
- :1066: revisão de dimensões espera texto 3,18 cm, mas o percurso da fixture retorna texto vazio.
- :1112: seis casos (developer/admin/operator × ISBNs 9786555982688 e 9781419762109) esperam URLs de imagens na revisão e recebem lista vazia.

Não foram corrigidos testes legados, expectativas ou funcionalidades para esconder essas falhas. A origem completa das falhas legadas não foi investigada; foram registradas as asserções observadas, sem presumir que todas sejam defeitos exclusivamente de fixture.

Antes de alterar App, foi criado tests/bibliographicLookup.test.mjs: 12 testes de caracterização, usando helpers reais de merge/rascunho e provedores simulados, passaram com o App original. A montagem inicial das novas fixtures precisou ser ajustada para acessar a aba Cadastro em resultados vazios e o botão real Por título; a codificação do rótulo também foi corrigida. Esses ajustes ocorreram antes da extração, sem alterar código ou expectativas dos testes existentes.

### Implementação e contrato

Criado src/services/bibliographicLookup.ts (linhas 1–84): lookupBibliography e contratos BibliographicLookupOptions/BibliographicLookupResult.

Entrada: ISBN já limpo pelo App, usuário capturado e opções obrigatórias de ciclo de vida. Não foi acrescentada validação mais forte nesta extração: preserva-se a validação e a normalização dos serviços existentes.

Opções: signal, sameActor, isCurrent, onSourceState, onCuritibaResult e complementImages. O núcleo não importa React, hooks de histórico/auditoria, navegação ou serviço Magazord. Seus callbacks permitem ao App executar os complementos existentes e limitar os efeitos ao contexto atual.

Retorno: resultados individuais de BrasilAPI/Curitiba/Amazon/Google, diagnósticos projetados por campos (sem mensagens brutas ou URLs de requisição), descritor de galeria Curitiba quando disponível, livros suplementares elegíveis, livro-base de ISBN, livro enriquecido e indicadores de falha. Retorna null quando a geração foi invalidada após o complemento de imagens. Os resultados Amazon já passam pelo contrato público existente; nenhum extrator foi ampliado.

App.tsx: importações reorganizadas nas linhas 38–46; handleSearch nas linhas 179–385; ligação ao núcleo e complementos nas linhas 216–231. A criação/aplicação do rascunho e complementos tardios permanecem no App. handleConfirmTitleResult, agora nas linhas 423–446, não foi alterado; deslocamento de linhas decorre da extração.

O callback onCuritibaResult inicia galeria/link no mesmo ponto anterior: após resolver Curitiba, antes de aguardar o resultado Amazon. complementImages chama o complemento existente a partir do App e somente sob as condições anteriores. Não foi editado ou executado o Laboratório Amazon; nos testes esse limite foi simulado.

A guarda de aborto/geração é conferida no núcleo e novamente no App após o novo await, evitando aplicar resultado invalidado entre essas duas continuações. sameActor continua com os critérios existentes. Não foram ampliadas permissões nem corrigido o fallback preexistente da base BrasilAPI/Curitiba após uma troca de ator.

### Equivalência anterior/posterior

- Início das consultas: Amazon → Google → BrasilAPI; Curitiba inicia depois de BrasilAPI, sem aguardar Amazon. Paralelismo anterior preservado.
- Consolidação: BrasilAPI → Curitiba → Amazon → Google. Mesmos helpers, prioridades por atributo, conversões e restrições de conteúdo.
- Galeria/link Curitiba: uma execução por pesquisa, no mesmo ponto e sem bloquear o resultado principal; aplicação continua protegida no App.
- Imagens Amazon: mesmas condições existentes, incluindo não executar complemento quando resultado Amazon é ambiguous.
- Sinopse, referência Google e seleção explícita da capa: regras inalteradas.
- Navegação, inicialização/limpeza de rascunho, histórico, auditoria, trava contra pesquisa duplicada e checagem simulada: permanecem no App.
- Título: confirmação continua abrindo diretamente o rascunho; zero consultas ISBN ou verificação simulada adicionadas.

### Testes DEPOIS da extração

Mesma seleção anterior + tests/bibliographicLookup.test.mjs, executada com node --test --test-reporter=tap; resumo filtrado em memória para contagens e nomes de falhas, sem arquivos de log ou redirecionamentos.

Resultado: 219 testes, 209 aprovados, 10 falhas, zero cancelados/ignorados. Os dez nomes de falha são os mesmos da execução anterior. Dos 200 existentes, 190 seguem aprovados; os 19 novos passaram. Não declarar a seleção integralmente verde.

Os 19 novos incluem os 12 cenários caracterizados antes e sete casos do núcleo: falha individual de cada fonte com dados aproveitáveis nas demais (4), sanitização/descritore(s), geração invalidada durante imagens e ambiguidade Amazon sem complemento. Cobrem ordem/paralelismo, ausência de chamadas duplicadas, prioridades reais, peso kg→g, formato/idioma, referências, deduplicação/ordem de imagens, regras NOVO/USADO, falhas individuais/totais, navegação, histórico/auditoria/checagem únicos, troca de usuário/loja/papel/ambiente e título inalterado. As suítes existentes também cobrem edição/identificadores, seleção explícita Google e complementos tardios que preservam escolhas manuais.

Todas as respostas de provedores usadas são simuladas. A nova caracterização bloqueia fetch inesperado nos percursos App e usa helpers reais. Os testes existentes exercitam transportes com mocks/fixtures locais. Nenhuma consulta real foi necessária ou realizada.

TypeScript: node node_modules/typescript/bin/tsc --noEmit, exit 0. Build: node node_modules/vite/bin/vite.js build --outDir dist/qa-stage231, exit 0; saída ignorada pelo Git. Nenhuma dependência instalada.

Avisos não impeditivos: harness CJS emite aviso import.meta em módulos não executados; build mantém chunk acima de 500 kB e importações estática/dinâmica Supabase. Não foram abertas refatorações paralelas para esses avisos.

### Arquivos, revisão e limites

Arquivos modificados: src/App.tsx e este RELATORIO_CODEX.md. Arquivos novos: src/services/bibliographicLookup.ts e tests/bibliographicLookup.test.mjs. App: 18 linhas adicionadas, 57 removidas no diff; nenhum componente de título, formulário, CSS, serviço de provedor, backend ou SQL alterado.

Inspecionados: App, serviços BrasilAPI/Curitiba/Amazon/Google e helpers de pesquisa, galeria, referências/rascunho; suítes locais citadas. Revisão estática do diff confirma que o corpo de handleConfirmTitleResult foi preservado. As evidências são de equivalência nos cenários automatizados, não de disponibilidade real das APIs nem homologação visual/funcional externa.

Pendências independentes: dez falhas legadas acima; limitações de identidade entre fontes já registradas na Etapa 2.1; comportamento preexistente de fallback após mudança de ator. Nada disso foi corrigido nesta etapa de equivalência.

Etapa 2.3.2 permanece não iniciada: comparação da edição selecionada e ligação da confirmação por título à consulta ISBN dependem de autorização própria. Não foi criado titleEditionCompatibility.ts.

Estado final previsto para revisão: branch e HEAD originais, quatro arquivos de entrega modificados/novos, sem staging, commit, push, deploy ou mudança de referências. Produção, Preview, aliases, credenciais, configuração, Supabase, Magazord e outros worktrees preservados. Nenhuma operação externa realizada. Encerrar e aguardar nova autorização.

## Etapa 2.3.2 — Validação local da identidade bibliográfica (03/12/2026)

### Estado inicial e escopo

Ambiente confirmado antes de editar: C:/Desenvolv/isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 68c9e2a32e54af113536485da86613674c200155, worktree limpo. Esse é o checkpoint local da Etapa 2.3.1; não foi criado outro commit. Nenhum AGENTS.md foi encontrado no worktree ou nos caminhos ancestrais verificados.

Implementação isolada em funções puras. Não há ligação com App, confirmação por título, fluxo direto por ISBN ou execução automática. Nenhum serviço de provedor foi modificado. Não houve instalação, consulta real a APIs, alteração de configuração/credenciais ou operação externa.

### Inspeção e reutilização

Inspecionados: src/utils/isbn.ts, bibliographicEvaluation.ts, bibliographicNormalization.ts, draft.ts e researchSources.ts; src/types.ts; src/services/bibliographicLookup.ts, amazonOfficial.ts, amazonTitle.ts, googleBooks.ts, brasilApi.ts e distribuidoraCuritiba.ts; shared/googleBooks.ts e amazonTitle.ts; testes bibliographicContract, bibliographicLookup e titleSearch; package.json e o histórico deste relatório. O preload tests/helpers/noNetwork.mjs foi inspecionado e usado na verificação final.

Reutilizados sem alteração: canonicalBookIsbn e cleanIsbn (prefixo bibliográfico, dígitos verificadores, limpeza e equivalência ISBN-10/13); normalizeEdition (edições numéricas); normalizeCoverFormat, COVER_FORMATS e normalizeLanguage. Foram reutilizados por import type os contratos BookInfo, TitleSearchCandidate, ResearchSource e BibliographicLookupResult, sem importar serviços em tempo de execução.

A seleção de registros Amazon equivalentes foi inspecionada como referência: exige identificadores originais e equivalência antes da escolha por completude. Não foi reutilizada diretamente porque seu contrato seleciona/combina registros Amazon, enquanto esta etapa deve avaliar pares de livros de fontes diferentes sem consolidá-los. A validação Google existente exige edição exata e referência vinculada ao ISBN; o novo mecanismo consome essa evidência já preservada no contrato público.

### Arquivos e linhas

Criados:

- src/utils/titleEditionCompatibility.ts, linhas 1–163: contratos (9–38), elegibilidade de identificadores (47–67), evidência independente (70–83), formatos/idiomas (85–94), comparação individual (97–152) e avaliação separada dos resultados do núcleo (155–163).
- tests/titleEditionCompatibility.test.mjs, linhas 1–196: 58 casos executados, incluindo tabelas parametrizadas, objetos congelados e fixtures sintéticas representativas dos quatro provedores. Usa também os mapeadores reais de candidatas Amazon e Google Books e de respostas Google por ISBN.

Modificado somente este RELATORIO_CODEX.md, por acréscimo após o histórico anterior (a partir da linha 2807). App, núcleo, serviços individuais, testes legados e Laboratório Amazon permanecem sem edição.

### Contratos implementados

- evaluateCandidateIdentifiers(book): retorna IdentifierEligibility com status eligible/missing/invalid/conflicting, canonicalIsbn somente quando todos os identificadores retidos são válidos e consistentes, eligible e findings estruturados. Aceita ISBNs de BookInfo, rawIdentifiers bibliográficos e EAN opcional, já existente no domínio de cadastro; não adiciona EAN a BookInfo nem inventa evidência de origem.
- evaluateTitleEditionCompatibility(candidate, incoming): recebe a candidata nativa e um resultado individual identificado por ResearchSource; aceita Partial<BookInfo> para corresponder ao resultado Curitiba real. Retorna EditionCompatibility.
- evaluateLookupEditionCompatibility(candidate, lookup): avalia separadamente BrasilAPI, Curitiba, Amazon e Google Books, sem ler enrichedBook, primaryBook ou outros resultados consolidados. Resultados Amazon/Google sem success não contribuem. É apenas um utilitário sem chamador operacional.

EditionCompatibility: status compatible/conflicting/insufficient; eligibleForAutomaticEnrichment; source; candidateIdentifiers; sourceIdentifiers; independentSourceIsbn quando comprovável; findings. Cada IdentityFinding identifica field, candidateValue, foundValue, source, reason e severity (match/missing/review/conflict). Valores de arrays nos diagnósticos são copiados. Não são devolvidos livros completos, respostas brutas, sinopses, imagens ou credenciais.

### Regras e exemplos

Compatível exige identificadores válidos e consistentes nas duas partes, ISBN da resposta com evidência independente, ausência de conflitos e ausência de pendências de revisão. Campo ausente é missing, não conflito; a identidade já estabelecida pelo ISBN permite campos complementares ausentes. Apenas compatible habilita elegibilidade futura, sem executar enriquecimento nesta etapa.

Conflitante: identificadores válidos diferentes, ISBNs internos conflitantes, títulos/autorias diferentes após normalização estrita, edições numéricas distintas, formatos explicitamente incompatíveis ou idiomas reconhecidos incompatíveis. Os conflitos têm precedência na classificação geral, mesmo quando há também evidências insuficientes.

Insuficiente: ISBN ausente/inválido, falta de evidência independente, formatos/idiomas/edições não reconhecidos, ano não reconhecido e diferenças de editora, ano ou subtítulo que exijam revisão. Editora/ano diferentes não são declarados prova definitiva de outra edição. Formato físico genérico não comprova uma encadernação específica. Não se infere ano de datas arbitrárias ou comercialização; comparam-se apenas os anos bibliográficos já presentes nos contratos.

Apresentação: comparação Unicode NFC, caixa, espaços e pontuação; nomes de autores são conjuntos ordenados após normalização, sem expansão de iniciais ou inferência de pseudônimos. Edição usa normalizeEdition; idioma e encadernação usam os normalizadores existentes. Não se usa distância textual nem correspondência aproximada para liberar dados.

Exemplos exclusivamente simulados:

- compatible: As Duas Torres, ISBN 9788595084766, versus AS DUAS TORRES!, J. R. R. Tolkien versus J R R TOLKIEN, HarperCollins Brasil versus HARPERCOLLINS BRASIL, 1ª edição versus 1 e Capa dura versus Hardcover, com ISBN original confirmado pela fonte.
- conflicting: mesmo ISBN informado, mas título O Hobbit; edição 1 versus 2; Capa dura versus Capa comum ou Livro digital; idioma explícito pt versus en. O resultado identifica o campo e os dois valores e bloqueia elegibilidade automática.
- insufficient: mesma ficha bibliográfica e mesmo ISBN aparente, mas resposta BrasilAPI cujo identificador foi copiado da consulta; Curitiba sem AD_CDISBN; Amazon sem rawIdentifiers; editora ou ano divergente necessitando revisão.

### Proveniência e limites conhecidos

BrasilAPI: o mapeador operacional preenche isbn10/isbn13 com a consulta; essa resposta não comprova ISBN de forma independente. O pt sem provenance.language em id brasilapi-* é sugestão do importador e não confirma nem contradiz idioma explícito da candidata.

Curitiba: isbn13 pode ser nuCdBarras original ou fallback da consulta, sem distinção preservada no contrato. Por isso isbn13 sozinho não habilita enriquecimento automático. AD_CDISBN é preservado em isbn10 com provenance.isbn10=distribuidora_curitiba e pode comprovar a identidade canônica. Essa regra deliberadamente conservadora pode impedir enriquecimento legítimo de uma fonte que tenha retornado apenas ISBN-13.

Amazon: usa somente rawIdentifiers bibliográficos preservados pelo serviço; isbn10/isbn13 preenchidos com a consulta e amazonCatalogReference isolado não bastam. Google Books: usa provider Google Books e googleBooksReference consistente com o ISBN, conforme os mapeadores/validações existentes de edição exata. A referência pressupõe consumo do resultado individual já validado, não autentica um objeto arbitrário ou consolidado.

Não foram inventados flags de origem nem campos de resposta que os provedores não preservam. Identificadores inválidos/conflitantes descartados pelos mapeadores anteriores não podem ser reconstruídos: quando restam somente ausências, a classificação é insuficiente. A candidata de título é validada com os identificadores que efetivamente conserva, incluindo originais Amazon retidos.

Riscos de falsos conflitos: grafias com acentuação diferente, autoria abreviada versus nome expandido, listas parciais de coautores, títulos que incluem subtítulo e diferenças de selo/editora não são automaticamente equiparados. Autoria/título distintos recebem conflito conservador; editora, subtítulo e ano divergentes recebem revisão. Idiomas fora do conjunto reconhecido, edições por extenso/romanas e encadernações não mapeadas exigem revisão. A identidade não é liberada por semelhança textual. Limites de proveniência podem causar recusas conservadoras, não confirmação inventada.

### Verificações locais e falha preexistente adicional

Execução inicial usou o Node padrão v26.13.0: 100 casos, 99 aprovados e uma falha em bibliographicContract.test.mjs:50, que espera CC - Capa Convencional, enquanto COVER_FORMATS retorna CC — Capa Comum. Os novos 55 casos iniciais passaram. A checagem inicial de TypeScript detectou incompatibilidade de Partial<BookInfo> de Curitiba; o contrato do utilitário foi ajustado para aceitar a projeção real, sem alterar o núcleo ou provedor.

A falha de rótulo foi confirmada isoladamente em Node v24.23.0 com --test-name-pattern 'três provedores'. O teste e seus módulos de normalização/avaliação não importam o utilitário novo e foram conferidos com git diff --exit-code HEAD, sem diferenças. Trata-se de falha preexistente adicional, fora da seleção que tinha diagnosticado as dez falhas anteriores; não se atribui regressão ao novo módulo nem se declara a seleção integralmente verde. Nenhuma expectativa foi alterada. As dez falhas legadas anteriores permanecem pendências independentes e não foram reexecutadas ou corrigidas nesta etapa.

Comando final (runtime local já instalado; nenhuma instalação):

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/titleEditionCompatibility.test.mjs tests/bibliographicContract.test.mjs tests/bibliographicLookup.test.mjs tests/titleSearch.test.mjs

Resumo final: 103 testes, 102 aprovados, 1 reprovado, zero cancelados/ignorados. Por arquivo: compatibilidade 58/58; núcleo 19/19; título 17/17; contrato bibliográfico 8/9 (falha de rótulo acima). Foram cobertos dígitos verificadores, ISBN-10/13, EAN, divergências, apresentações equivalentes, ausência de atributos, idioma sugerido, identidade independente, quatro fontes, objetos congelados e o caso simulado As Duas Torres. A verificação final usa preload que bloqueia fetch real; novos testes também bloqueiam fetch inesperado. Não foi executada toda a suíte.

TypeScript final em Node 24: node_modules/typescript/bin/tsc --noEmit, exit 0. Build local em Node 24: node_modules/vite/bin/vite.js build --outDir dist/qa-stage232, exit 0 (2075 módulos; 30,28 s). Saída dist/qa-stage232 confirmada como ignorada por git check-ignore. Mantidos os avisos existentes de chunk acima de 500 kB e importação estática/dinâmica do módulo Supabase; nenhum ajuste paralelo foi feito.

Revisão de whitespace: git diff --check aprovado para o relatório e git diff --no-index --check -- /dev/null aplicado a cada arquivo novo sem erros de whitespace. Avisos Git de futura conversão LF/CRLF não indicam modificação de conteúdo dos arquivos existentes. A revisão de git diff --exit-code HEAD confirmou ausência de alterações em App, núcleo, quatro provedores e módulos/teste associados à falha de rótulo.

### Resumo final e próxima etapa

Diff da entrega: dois arquivos novos (163 e 196 linhas) e acréscimo de 87 linhas ao relatório; total de 446 inserções e nenhuma remoção. Histórico anterior preservado. Nenhum arquivo foi adicionado ao índice. Branch e HEAD permanecem feature/magazord-homologacao-etapa3 e 68c9e2a32e54af113536485da86613674c200155. Estado final esperado/confirmado por status: somente RELATORIO_CODEX.md modificado, src/utils/titleEditionCompatibility.ts e tests/titleEditionCompatibility.test.mjs novos.

A implementação e os testes novos estão concluídos localmente; a seleção completa executada mantém uma falha preexistente adicional documentada, sem regressão introduzida identificada. Não se declara a seleção integralmente aprovada. As dez falhas legadas diagnosticadas anteriormente continuam independentes e intocadas.

Para a Etapa 2.3.3, mediante autorização expressa: ligar a candidata selecionada à consulta do ISBN canônico e inserir a avaliação individual antes do merge operacional; aplicar somente fontes elegíveis, bloqueando também imagens de respostas incompatíveis/insuficientes; preservar as escolhas manuais, o ciclo de vida e os efeitos únicos. O helper que lê a projeção do núcleo não altera a ordem operacional: será necessário definir o ponto de avaliação anterior à consolidação na próxima etapa. Rever, se necessário e com escopo próprio, a preservação de evidência original de ISBN-13 Curitiba/BrasilAPI; esta etapa não alterou esses contratos. A pesquisa por título continua abrindo diretamente o rascunho, e a consulta direta por ISBN permanece inalterada.

Sem commit, push, deployment, consulta real a APIs, instalação, alteração de credenciais/configurações, operação Supabase/Magazord, modificação do Laboratório Amazon ou de outros worktrees. Produção, Preview e aliases preservados, sem consulta remota para reconferir seu estado. Etapa 2.3.3 não iniciada. Encerrar e aguardar autorização expressa.

## Etapa 2.3.2.1 — Ajustes pontuais de identidade e política opcional (03/12/2026)

### Ambiente e escopo

Antes de implementar: worktree C:/Desenvolv/isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 25eaae34784c082809dea6d967a5eb474a039067, estado limpo. Não foram encontrados AGENTS.md nos caminhos ancestrais e no worktree inspecionados. Implementação limitada aos cinco arquivos autorizados. Nenhuma alteração em App.tsx ou integração de handleConfirmTitleResult.

Modificados e intervalos relevantes na versão final:

- src/utils/titleEditionCompatibility.ts: importações 3–8, contratos 13–43, contexto/comparação 101–195 e funções de avaliação/fábrica 198–212. Validação de dígitos verificadores/equivalência e reconhecimento de evidência independente preservados.
- src/services/bibliographicLookup.ts: importação de tipo na linha 2, opções 10–19, avaliação/projeção 25–44, consultas e callbacks 45–73, merge/complementos 74–98, retorno/diagnósticos 105–118. Arquivo com 121 linhas.
- tests/titleEditionCompatibility.test.mjs: expectativas ajustadas 50–157 e novos casos 200–286. Arquivo com 286 linhas; 85 testes executados.
- tests/bibliographicLookup.test.mjs: exportação do utilitário puro no harness na linha 6, parâmetro de ISBN no helper 92–97 e casos com política 119–225. Arquivo com 225 linhas; 32 testes executados.
- Este relatório: somente acréscimo após o histórico anterior, a partir da linha 2894.

### Aceitação contextual e contrato de avaliação

EditionCompatibility mantém status compatible/conflicting/insufficient e acrescenta identityEvidence (independent_isbn/contextual/insufficient/conflicting), eligibility (eligible/eligible_with_restrictions/insufficient/incompatible) e restrictedFields. eligibleForAutomaticEnrichment é verdadeiro somente para identidade suficientemente estabelecida e sem conflito impeditivo. Os motivos estruturados anteriores continuam disponíveis.

O contexto opcional EditionQueryContext contém queriedIsbn, informado pelo chamador real. Não é inferido do identificador atribuído pelo importador. createTitleEditionPolicy(candidate) captura uma cópia da candidata e produz a política tipada para o núcleo, que fornece o ISBN efetivamente consultado.

Aceitação contextual exige simultaneamente: candidata com ISBN válido e consistente; consulta canonicamente correspondente; título e autoria coincidentes pela normalização estrita existente; ausência de identificadores inválidos/conflitantes e de contradição relevante; uma edição numérica coincidente OU pelo menos dois atributos coincidentes entre editora, formato reconhecido e ano. Não é necessário que todos estejam presentes. Duas ou mais divergências secundárias entre editora/ano/subtítulo mantêm o caso contextual insuficiente; uma divergência isolada pode restringir somente o atributo quando as demais âncoras sustentam a identidade.

Assim, BrasilAPI sem campo edição pode ser aproveitada com título/autoria e editora+ano, editora+formato ou ano+formato. O último par permite restringir editora isoladamente divergente sem descartar toda a fonte. Curitiba também pode ser aceita sem AD_CDISBN sob evidência contextual suficiente. Nesses casos independentSourceIsbn permanece ausente: não se fabrica confirmação independente nem novo campo de proveniência.

Continuam impeditivos: outro ISBN canônico explícito, identificadores internamente conflitantes, edição numérica distinta, formato reconhecidamente incompatível, título/autoria substancialmente diferentes segundo comparação estrita e idiomas explicitamente incompatíveis. Outro ISBN retido em googleBooksReference/amazonCatalogReference também bloqueia o caso, sem ser sobreposto por coincidências contextuais. Consulta divergente impede elegibilidade, mesmo se o livro isoladamente tiver evidência independente.

Sem contexto informado, a ausência de evidência independente ainda não habilita enriquecimento; título isolado nunca basta. A lógica existente de idioma sugerido foi mantida, sem corrigir o valor presumido da BrasilAPI. A única utilização do módulo experimental bibliographicEvaluation.ts continua sendo o normalizeEdition já usado antes: seu motor de avaliação/consolidação não foi integrado.

### Restrição de atributos e preservação

Uma fonte com identidade independente ou contextual estabelecida pode ser eligible_with_restrictions. Os findings permanecem com review, mas não causam rejeição automática de toda a fonte. Divergência de ano/editora/subtítulo, valor não reconhecido de edição/formato/idioma e formato físico genérico restringem a contribuição daquele campo; não são declarados equivalência semântica. Conflitos impeditivos de identidade continuam rejeitando a fonte.

O núcleo cria uma projeção por fonte, removendo os atributos restringidos e suas entradas de provenance antes de chamar os helpers existentes. year e publishedDate são restringidos em conjunto, inclusive quando uma divergência surge apenas pela data ou quando só a data da candidata fornece o ano bibliográfico comparável. Não são usadas datas de comercialização. Os valores originais da candidata e dos provedores não são alterados.

### Política opcional e ordem dos efeitos

BibliographicLookupOptions.sourcePolicy é opcional e síncrona:

    ({ source: ResearchSource, book: Partial<BookInfo> | null, queriedIsbn: string }) => EditionCompatibility

A política recebe cópia do livro individual. O retorno adicional sourceEvaluations preserva decisões/motivos por fonte, separados dos diagnósticos de transporte. Fonte rejeitada recebe book null nas saídas operacionais; Curitiba perde o descritor de galeria; candidatos Amazon rejeitados não são devolvidos para incorporação. Status/códigos de transporte são preservados; rejeição de identidade não é falsamente marcada como falha HTTP. Os estados de resultado são publicados após avaliação, com review_required para livro rejeitado. Estados querying continuam indicando apenas o início da consulta.

A avaliação/projeção acontece antes de cada merge: BrasilAPI/Curitiba antes de formar primaryBook; Amazon antes de complementWithAmazon; Google antes de complementWithGoogleBooks. onCuritibaResult só recebe fonte admitida e uma cópia completa do resultado no caminho com política, antes do qual nenhuma galeria/link foi iniciada por esse callback. attachBookSourceLinks recebe somente livros admitidos. Os helpers e sua ordem/prioridades não foram substituídos ou alterados.

complementImages só é chamado no caminho com política quando Amazon foi admitida, sem ambiguidade e com contexto atual. O helper existente também pode devolver fatos bibliográficos de uma consulta complementar. Por isso, nesse caminho, apenas coverUrl/thumbnailUrl/additionalImages/amazonImages de seu retorno são aproveitados: fatos não avaliados não podem restaurar ano/data/editora ou outros atributos já restringidos. Nenhuma alteração foi feita no serviço ou Laboratório Amazon. Sem política, o retorno integral e as condições anteriores do complemento permanecem preservados.

No caminho com política, signal/isCurrent/sameActor são verificados antes da avaliação/efeitos e após esperas relevantes; respostas tardias não disparam novos complementos e não devolvem livro aplicável. As proteções do caminho direto permanecem nas condições anteriores, incluindo a guarda final isCurrent. Cópias nos pontos de avaliação, projeção, callback e entrada do complemento impedem alteração dos objetos originais por esses consumidores.

### Testes novos e expectativas atualizadas

Foram acrescentados 40 testes: 27 de compatibilidade e 13 do núcleo. Cobrem BrasilAPI/Curitiba aceitas e recusadas por contexto, âncoras parciais, ISBN da chamada errado/ausente, outro ISBN explícito incluindo referências, edição/formato/autoria/título incompatíveis, atributos isolados restringidos, ano/data nos dois sentidos, objetos congelados, captura estável da candidata, avaliação anterior aos efeitos, exclusão de dados/imagens/referências, respostas tardias e caso sintético As Duas Torres 9788595084766 com contribuições das quatro fontes.

Nenhum teste existente foi removido. Dez casos executados da suíte criada na Etapa 2.3.2 tiveram expectativas alteradas, exclusivamente conforme o comportamento agora autorizado:

- Iniciais equivalentes com edição não reconhecida: permanece a revisão da edição, mas ISBN independente permite a fonte com restrição (1 caso).
- Editora, ano e subtítulo divergentes isoladamente: passam de rejeição integral a elegibilidade com restrição do campo (3 casos).
- Referência Google com outro ISBN: passa de insuficiente a conflitante; referência ausente permanece insuficiente (1 caso).
- Ano malformado: passa a restrição conjunta de ano/data, sem rejeitar os demais campos da fonte com ISBN confirmado (1 caso).
- Formato, edição e idioma desconhecidos: continuam sem equivalência presumida, mas restringem o atributo em fonte com identidade independente (3 casos).
- Físico genérico versus encadernação específica: restringe formato; físico versus digital permanece conflitante (1 caso).

Os 19 testes anteriores do núcleo e os 17 de título permanecem sem mudança de expectativas. O harness do núcleo apenas passou a expor a fábrica de política e aceitar ISBN parametrizado para o novo caso. Na primeira execução, duas falhas locais foram resolvidas antes da entrega: expectativa restritiva de físico genérico ainda não atualizada e fixture nova Amazon sem capa-base, cuja imagem adicional era tratada pelo helper existente. A fixture passou a incluir capa-base; nenhum helper ou teste legado foi alterado para isso.

### Verificação final e equivalência

Runtime local existente Node v24.23.0, sem instalação. Comando final:

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/titleEditionCompatibility.test.mjs tests/bibliographicLookup.test.mjs tests/titleSearch.test.mjs

Resultado final: 134 testes, 134 aprovados, zero falhas/cancelados/ignorados. Por arquivo: compatibilidade 85/85; núcleo 32/32; título 17/17. Apenas mocks/fixtures locais, com fetch real bloqueado pelo preload. Não foi executada a suíte inteira nem as onze falhas legadas conhecidas; permanecem intocadas e não se declara sua resolução.

TypeScript final: Node 24 executando node_modules/typescript/bin/tsc --noEmit, exit 0. Build final: Node 24 executando node_modules/vite/bin/vite.js build --outDir dist/qa-stage2321, exit 0, 2075 módulos, 10,60 s. Mantidos os avisos existentes de chunk acima de 500 kB e importações estáticas/dinâmicas do módulo Supabase. Saída de build confirmada como ignorada pelo Git. git diff --check sem erros de whitespace; apenas avisos de futura conversão LF/CRLF.

Equivalência direta: ausência de sourcePolicy mantém os livros originais, condições e resultado integral dos complementos, callbacks e diagnósticos existentes, sem sourceEvaluations no retorno. Os testes anteriores continuam verificando ordem Amazon/Google/BrasilAPI e espera Curitiba após BrasilAPI, paralelismo, prioridades, conversões, sinopses, galerias, referências, falhas, identidade de ator/ambiente, geração e confirmação de título sem chamada ISBN. Novo teste compara política omitida com undefined, incluindo callback e fato bibliográfico retornado pelo complemento, comprovando que a restrição desse complemento não entrou no caminho direto. git diff --exit-code HEAD confirmou App, quatro serviços de provedor, motor experimental e testes legados sem edição.

### Limites e orientação para 2.3.3

Os ajustes são suficientes para preparar a ligação por título sem exclusão sistemática de BrasilAPI/Curitiba quando houver evidência contextual suficiente, com os limites conservadores descritos. Contexto não comprova informação ausente nem equivale a ISBN independente. Autoria abreviada/listas parciais, títulos com subtítulo e grafias substancialmente diferentes ainda podem exigir revisão. Falta de âncoras ou múltiplas divergências secundárias mantém a fonte insuficiente. Nenhuma revisão geral de proveniência, idioma presumido, múltiplos Amazon, ISBNs 979, peso/dimensões, alternativas visuais ou interface foi feita.

Na Etapa 2.3.3, somente após autorização: validar o ISBN canônico da candidata antes de consultar; capturar a candidata; fornecer sourcePolicy: createTitleEditionPolicy(candidate) ao núcleo; usar as contribuições projetadas e diagnósticos sem reintroduzir resultados brutos; preservar os valores válidos já selecionados ao preencher lacunas; conservar a candidata como fallback quando nenhuma fonte contribuir. O núcleo não recebeu seed/fallback de candidata nesta etapa: o teste de rejeição total garante enrichedBook null e candidata intacta, ficando a aplicação do fallback no chamador futuro. Se o núcleo retornar null por cancelamento/geração/ator, não aplicar fallback tardio. Manter histórico/auditoria/checagens únicos no fluxo integrado. Não chamar apenas o avaliador posterior ao merge para tentar filtrar algo já incorporado.

Estado final: somente os cinco arquivos autorizados modificados, sem staging; branch e HEAD iniciais preservados. Nenhum commit, push, deployment, consulta externa, instalação, alteração de configuração/credenciais, operação Supabase/Magazord, modificação do Laboratório Amazon ou de outros worktrees. Produção e Preview preservados. Etapa 2.3.3 não iniciada. Encerrar e aguardar autorização expressa.

## Etapa 2.3.3 — Integração da pesquisa por título ao núcleo bibliográfico (03/12/2026)

### Checkpoint inicial e ambiente

Ambiente inicial conferido: C:/Desenvolv/isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 25eaae34784c082809dea6d967a5eb474a039067. Havia exclusivamente os cinco arquivos aprovados da Etapa 2.3.2.1, com 408 inserções e 40 remoções. Diff e hooks inspecionados; git diff --check aprovado. Staging explícito somente de src/utils/titleEditionCompatibility.ts, src/services/bibliographicLookup.ts, tests/titleEditionCompatibility.test.mjs, tests/bibliographicLookup.test.mjs e RELATORIO_CODEX.md.

Criado o único commit autorizado: 02ce7adfddd7e8f58a3c9bbc322da7b57c44f501, mensagem fix: refine edition compatibility and source enrichment policy. Branch e worktree limpo foram confirmados após o commit e antes de iniciar a integração. Não houve git add . ou git add -A, bypass de hooks, push ou deployment. Nenhum AGENTS.md foi encontrado nos caminhos ancestrais/worktree inspecionados.

### Inspeção e arquivos da nova integração

Inspecionados: App.tsx, bibliographicLookup.ts, titleEditionCompatibility.ts, tipos BookInfo/TitleSearchCandidate, TitleSearch.tsx, draft.ts, imageUrls.ts, editionReferences.ts, bookSourceLinks.ts, serviços Curitiba gallery/product-link, complemento Amazon existente, useOperationAudit.ts e operationsService.ts (somente leitura do contrato), além das suítes bibliographicLookup, titleSearch, compatibilidade, imagens e navegação. Não houve consulta a serviços externos nem execução real de auditoria/banco; testes substituem os limites por mocks.

Modificados:

- src/App.tsx: imports 43–47, estado/ref 63–64, handleConfirmTitleResult 427–531, cancelamento por navegação 856–862 e mensagem/painel/cancelamento 902–907. Corpo de handleSearch preservado.
- tests/bibliographicLookup.test.mjs: linhas 84–86, adaptação do cenário de confirmação direta para candidata sem ISBN. Os outros cenários e expectativas permanecem preservados.
- Este RELATORIO_CODEX.md: acréscimo após o histórico anterior, a partir da linha 2977.

Criados:

- src/utils/titleBibliographicEnrichment.ts, linhas 1–49: captura congelada, adaptação do livro selecionado ao contrato da política e preenchimento de lacunas a partir do resultado já filtrado.
- tests/titleBibliographicIntegration.test.mjs, linhas 1–198: harness com App/núcleo/política/helpers reais, provedores simulados, efeitos com limpeza e 34 testes de integração.

O núcleo, a política, suas regras contextuais/normalização/restrições e os quatro serviços de provedores não foram modificados nesta etapa. Não foram alterados TitleSearch, formulário, categorias, estoque, preços, SEO, autenticação, Laboratório Amazon ou motor experimental.

### Fluxo implementado e política

A confirmação explícita captura uma cópia profunda congelada da candidata e valida todos os identificadores retidos com evaluateCandidateIdentifiers. Quando há ISBN válido e consistente, utiliza o canônico, captura usuário/loja/papel/ativo/ambiente/geração e chama lookupBibliography com createTitleEditionPolicy. Não chama handleSearch nem repete o encadeamento de provedores.

O operador vê Complementando os dados pelo ISBN..., usando isLoading e os componentes existentes. A confirmação fica desabilitada durante o trabalho. Há cancelamento explícito e a navegação por abas cancela a operação pendente. O formulário existente abre somente após a conclusão válida.

A avaliação anterior ao merge, referências e complementos continua sendo a implementada no checkpoint. O App recebe apenas contribuições projetadas; Curitiba só inicia galeria/link pelo callback de fonte admitida. A ordem de consultas e a prioridade BrasilAPI → Curitiba → Amazon → Google são as do núcleo, sem mudança de helpers. Os complementos Amazon são invocados uma única vez pelo núcleo, com o sinal da operação fornecido pelo chamador; a integração não faz uma segunda chamada de imagens.

complementSelectedTitle não consolida provedores: recebe somente o livro já consolidado/filtrado pelo núcleo, completa as lacunas e preserva os valores presentes da candidata. Não recebe respostas individuais brutas. Capa original válida tem prioridade sobre novas imagens, com deduplicação pelo helper existente imageReferences. Links e referências passam por bookSourceLinks/editionReferences, mantendo suas regras de vinculação à edição e ao volume escolhido. Referência/capa Google permanece referência sujeita à seleção manual, sem promover automaticamente googleBooksReference.coverUrl a capa principal. Não são importados novos conteúdos comerciais ou descrições Google/Amazon fora dos contratos já existentes.

Quando a candidata não possui ISBN, possui dígito inválido ou identificadores conflitantes, o caminho anterior é mantido: nenhuma consulta ISBN, nenhuma nova checagem simulada e cadastro parcial da candidata com avisos/validações existentes. A adaptação de uma expectativa anterior em bibliographicLookup.test.mjs é necessária porque candidatas válidas agora consultam automaticamente; seu teste direto passou a representar explicitamente a exceção sem ISBN, e os três provedores de candidatas válidas são cobertos pela suíte nova. Não foi removido teste nem alterada uma das onze falhas legadas.

### Falhas, contexto, histórico e auditoria

Em falha parcial, aproveitam-se os dados admitidos e os da candidata. Em falha total, ausência de fontes elegíveis ou exceção inesperada do enriquecimento, preserva-se uma cópia integral da candidata e permite-se cadastro. Resultado null por invalidação/cancelamento retorna sem aplicar fallback, abrir formulário, registrar histórico ou auditoria tardios.

A trava compartilhada searchInFlight impede confirmação duplicada e pesquisa direta simultânea. titleLookupInFlight identifica qual geração pode liberar o carregamento: o finally antigo não pode destravar ou limpar a mensagem de uma operação nova. As guardas comparam usuário, loja, papel, ativo, ambiente, geração e signal. A limpeza já existente dos efeitos cancela na troca de contexto e desmontagem. A finalização inválida também limpa a mensagem mesmo antes de o aborto ser propagado.

O resultado principal cria o rascunho uma única vez. Callbacks tardios acrescentam somente links/imagens, verificando contexto, geração, ISBN da edição e registro ainda não concluído. A galeria aguarda revisão/upload e usa appendCuritibaGalleryToDraft, que respeita imageSelectionManual. Não recriam nem reaplicam integralmente o rascunho. A candidata e as respostas originais não são alteradas.

Uma conclusão válida gera um único SearchHistoryItem com operationType pesquisa_titulo. Para a consulta automática válida há uma única chamada de auditoria com o tipo existente isbn_search e metadata.flow=title_search, lookupByIsbn=true, enrichmentOutcome, status/códigos das fontes e decisões/motivos/restrições por campo. Não foi criado tipo de operação ou alterado o contrato de banco. O status success representa a operação de título concluída com candidata preservada; enrichmentOutcome distingue enriquecimento, indisponibilidade e falha. No caminho parcial sem ISBN válido, a ausência de auditoria de consulta ISBN permanece como antes. Há uma guarda local de aplicação única, inclusive para impedir duplicação caso uma etapa de aplicação dispare exceção.

Não há nova checagem simulada Magazord no fluxo de confirmação. Histórico/auditoria não são repetidos pelos complementos tardios nem por uma chamada indireta a handleSearch.

### Testes locais e cenário de referência

34 testes novos cobrem: candidatas Amazon/Curitiba/Google válidas; quatro consultas por ISBN canônico; contribuição das quatro fontes; contexto BrasilAPI/Curitiba; restrição de ano/data/editora; rejeição de cada fonte sem dados/imagens/referências; falta/invalidade/conflito de ISBN; conversão ISBN-10; falhas parciais/totais e exceção; nenhuma fonte elegível; duplicidade/concorrência; cancelamento/navegação/desmontagem; usuário/loja/papel/ativo/ambiente; finally antigo versus operação nova; galeria antiga versus novo rascunho; imagens manuais, revisão, deduplicação, referências e regras NOVO/USADO.

Cenário As Duas Torres, ISBN 9788595084766: candidata Amazon sintética inicialmente sem paginação, ano, edição, idioma, peso, sinopse ou capa comercial. Após enriquecimento, o rascunho recebe 464 páginas e ano 2019 da BrasilAPI; edição 1 e peso 760 g pela conversão existente de 0,76 kg Curitiba; idioma normalizado e imagem adicional Amazon; referência Google Books. Capa principal/sinopse vêm da fonte prioritária elegível, sem importar a imagem de referência Amazon da candidata como capa comercial. O teste contrapõe paginação Amazon 700 e Google 900, comprovando prioridade BrasilAPI 464. Preserva título/autores/editora/formato selecionados, com quatro chamadas, um histórico, uma auditoria e zero checagens Magazord.

Todos esses valores são fixtures autorais simuladas, não afirmações sobre a ficha real da edição ou expectativas imutáveis de APIs. Os testes confirmam cadastro efetivamente mais completo, sem rede.

Runtime local Node 24.23.0. Comando final:

    & './node_modules/.npm-cache/_npx/387698761821791d/node_modules/node/bin/node.exe' --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/titleBibliographicIntegration.test.mjs tests/bibliographicLookup.test.mjs tests/titleEditionCompatibility.test.mjs tests/titleSearch.test.mjs tests/googleBooksCovers.test.mjs tests/dashboardNavigation.test.mjs tests/curitibaGallery.test.mjs

Resultado final: 253 testes, 253 aprovados, zero falhas/cancelados/ignorados. Integração nova 34; compatibilidade 85; núcleo 32; título 17; imagens/navegação Curitiba/Google/Dashboard 85. As onze falhas legadas conhecidas não foram reexecutadas ou corrigidas. Nenhuma regressão nova foi identificada na seleção. Os testes usam fixtures e mocks locais, com fetch real bloqueado pelo preload.

Durante a elaboração dos testes novos, o marcador REJECTED havia sido usado também para imagens da galeria Curitiba admitida nos casos de rejeição de outra fonte; a fixture foi corrigida para distinguir imagens admitidas. O teste de duas confirmações concluídas também precisou voltar de Cadastro para Consultar, como faz o operador. Essas eram falhas do material novo de teste; nenhum bloqueio de política ou comportamento de helper foi relaxado.

TypeScript final: Node 24 executando node_modules/typescript/bin/tsc --noEmit, exit 0. Build final: Node 24 executando node_modules/vite/bin/vite.js build --outDir dist/qa-stage233, exit 0, 2077 módulos, 10,54 s. Saída ignorada pelo Git. Mantidos os avisos existentes de chunk acima de 500 kB e importações estáticas/dinâmicas do módulo Supabase. Nenhuma dependência instalada.

### Preservação do ISBN direto, limites e encerramento

A chamada direta continua sem sourcePolicy. O corpo de handleSearch não foi alterado; tampouco núcleo/serviços/regras de consolidação do checkpoint. Os testes do núcleo, imagens e navegação seguem aprovados, cobrindo ordem/paralelismo, prioridades, sinopse, conversões, referências, complementos e efeitos existentes. Os 34 testes novos confirmam que o caminho por título não chama a checagem simulada e não duplica histórico/auditoria/consultas.

Os limites conservadores da política aprovada permanecem: faltas de âncoras e contradições substanciais podem manter fontes insuficientes/incompatíveis. Regras de idioma presumido, ISBNs 979, múltiplos Amazon, dimensões, alternativas e pendências legadas não foram revisadas. Cancelamento impede a aplicação de resultados; transportes internos seguem os sinais/timeouts já previstos pelos serviços existentes. Não foi homologada disponibilidade de APIs reais, autenticação, navegação visual real em Preview ou persistência real da auditoria nesta execução local.

Parecer: implementação local pronta para revisão e para os testes integrados finais autorizados separadamente, seguida da homologação na Preview mediante nova autorização. As evidências locais não substituem confirmar SHA/READY e executar o percurso real autorizado em Preview.

Estado final previsto e conferido: branch feature/magazord-homologacao-etapa3, HEAD 02ce7adfddd7e8f58a3c9bbc322da7b57c44f501; integração sem commit ou staging. Modificados App.tsx, tests/bibliographicLookup.test.mjs e este relatório; novos src/utils/titleBibliographicEnrichment.ts e tests/titleBibliographicIntegration.test.mjs. Histórico anterior do relatório preservado. Sem push, deployment, consultas reais, operações Supabase/Magazord, alteração de credenciais/configurações, dependências, Laboratório Amazon ou outros worktrees. Produção e Preview intactos. Encerrar e aguardar autorização para testes integrados finais/publicação.


## Etapa 2.5.2 — correção local direcionada após homologação real

### Ambiente inicial e escopo

Worktree C:\Desenvolv\isbn-magazord-investigacao; branch feature/magazord-homologacao-etapa3; HEAD 7702fe623a293902d3d736235ba1dbe239063a6f. Estado inicial limpo, índice vazio. Ambiente esperado confirmado antes de editar. Autorização: implementação local, testes sintéticos, TypeScript, build e atualização deste relatório; sem commit, push, deployment ou consultas reais.

A referência é a auditoria já recuperada em atividade anterior, evento de 04/12/2026 às 09h29min02,705s de Brasília, ISBN 9788595084766, flow title_search. BrasilAPI: different_title, formato não reconhecido e ausência de ISBN independente; autoria missing. Curitiba: different_title/different_authors/different_language. Amazon: eligible/independent_isbn. Google: os três conflitos e restrições year/publishedDate. Os valores comparados não foram persistidos. Nenhum payload real foi reconstruído ou inventado; as fixtures novas são representativas e explicitamente sintéticas. Não houve nova leitura remota nesta etapa.

### Normalização e identidade

A chave de comparação usa decomposição Unicode, remoção de marcas de acento, caixa, espaços e pontuação. A apresentação comercial dos autores não foi alterada. O normalizador amazonAuthorName existente é reutilizado; a comparação também reconhece sobrenome separado por vírgula e iniciais pontuadas, além de grupos consonantais de iniciais como JRR. Não expande iniciais para nomes completos nem aceita apenas o sobrenome. Casos ambíguos fora dessas formas continuam conservadores.

Títulos aceitam igualdade normalizada ou título completo após prefixo delimitado por dois-pontos/travessão/hífen espaçado. A comparação exige o sufixo completo; não usa substring, palavras em comum nem dois subtítulos arbitrários coincidentes. O Senhor dos Anéis: As duas torres e As duas torres são equivalentes sob evidência suficiente. Qualificadores de volume/tomo/parte/livro, números arábicos/romanos, box, kit, coleção completa e produtos como guias/adaptações não podem desaparecer ao remover o prefixo. Obras diferentes da mesma série permanecem incompatíveis.

ISBNs são validados e canonicalizados como antes, distinguindo identificadores originais retornados, os atribuídos pelo importador e contexto. ISBN independente idêntico estabelece identidade forte sem dispensar bloqueios de outro ISBN, autores efetivamente diferentes, outra edição numérica, produto/volume distinto ou formato físico/digital incompatível. Diferenças de apresentação normalizadas não produzem conflito integral.

### Evidência contextual por natureza da fonte

BrasilAPI: consulta efetiva pelo ISBN exato, identificador mapeado coerente e título completo correspondente e distintivo (ao menos três palavras e doze caracteres normalizados) podem sustentar identidade contextual, mesmo faltando autoria, editora, edição, ano ou formato. Trata-se de combinação positiva de consulta e título, não de prova independente do ISBN nem de mera ausência de contradições. Títulos curtos/insuficientes ainda precisam das demais âncoras ou de identificador independente.

Curitiba, cuja busca pode usar palavra-chave: o ISBN de fallback não vira confirmação independente. Sem AD_CDISBN confirmado/proveniente, exige título correspondente e autoria compatível com uma edição numérica coincidente ou duas coincidências entre editora/formato/ano; alternativamente, três coincidências entre edição/editora/formato/ano sustentam o contexto com autoria ausente. Mantido limite de uma divergência secundária entre editora/ano/subtítulo. Contradições relevantes prevalecem sobre essas âncoras. A query real deve corresponder à candidata.

### Idioma e impacto na pesquisa direta

Divergência isolada de idioma é registrada como different_language/review e restrictedFields inclui language; não descarta contribuições restantes quando a identidade é suficiente. O valor conflitante da resposta é retirado antes da consolidação. A distinção do pt presumido pela BrasilAPI permanece; não se resolveu globalmente idioma presumido nem se declarou correto o Português da consulta direta.

server/spapi/catalog.ts passa a escolher published antes de valores sem type. original/translated sozinhos devolvem language null, evitando apresentar o idioma original como confirmação da edição. Valores sem type preservam o contrato anterior. O impacto intencional alcança tanto título quanto ISBN: a edição publicada prevalece; apenas idioma original deixa o idioma sem confirmação. Nenhuma outra regra do mapeamento Amazon foi alterada. Um teste existente, anteriormente aprovado, teve exclusivamente sua expectativa de idioma original ajustada para null; os onze testes legados não foram corrigidos.

### Prioridades, restrições e fallback

complementSelectedTitle parte do resultado já consolidado e preenche somente lacunas com valores aproveitáveis da candidata. Valores consolidados, inclusive peso/dimensões e proveniência, prevalecem. A candidata continua como âncora e conserva suas referências e as regras preexistentes de imagens.

O App passa as sourceEvaluations existentes ao complemento. Restrições de fontes elegíveis e restrições da autoavaliação dos atributos da candidata bloqueiam reposição de campos ausentes; year e publishedDate são tratados juntos. Não apaga um valor já admitido de outra fonte. Placeholders, atributos bibliográficos desconhecidos e datas inválidas não completam lacunas. Medidas copiadas conservam as próprias unidades; campos consolidados não são relabelados, e lacunas de eixos não recebem medidas com unidade incompatível. Não houve ordenação por magnitude, rejeição por aparência ou correção global dos eixos.

Sem resultado elegível, a candidata é preservada integralmente, com seus avisos e as validações existentes do formulário. A preservação de fallback não certifica a exatidão de seus valores. Cancelamento e contexto invalidado continuam impedindo aplicação/fallback tardio.

### Paridade integrada e imagens/referências

A fixture de As Duas Torres combina título da série, autoria invertida, lacunas BrasilAPI, Curitiba com ISBN-10 retornado e medidas sintéticas, e contribuições Amazon/Google. O teste compara os campos finais dos fluxos reais do App usando os mesmos resultados controlados e os consolidadores existentes. Resultado: título/autoria/editora/ano/edição/idioma/formato/páginas/peso/unidade/largura/altura/profundidade/sinopse coincidem quando não há divergência legítima nesses valores finais. Peso 760 g, altura 20,8 cm e profundidade 2,01 cm da fixture consolidada prevalecem sobre 170 g/2,8 cm/21,4 cm da candidata. Isso comprova prioridade no cenário sintético, não a correção desses valores no catálogo real.

Curitiba admitida executa um callback de galeria e um de link por fluxo; imagens e links elegíveis chegam ao cadastro sem duplicação. A seleção manual e os campos editados continuam protegidos. Os testes existentes mantêm bloqueio de imagens/links das respostas rejeitadas, aplicação assíncrona vinculada à edição/contexto, adiamento durante revisão e ausência de fallback tardio. Não houve mudança nos serviços de galeria, links ou regras comerciais de conteúdo/sinopse.

O núcleo bibliographicLookup.ts e os consolidadores dos provedores permanecem sem alterações. A política continua opt-in no fluxo de título. O corpo de handleSearch foi comparado ao HEAD e está idêntico; o único impacto autorizado no ISBN direto é a seleção de idioma do catálogo Amazon. metadata.evaluations mantém eligibility, identityEvidence, restrictedFields e reasons por fonte, com contextual/independent_isbn e restrições/rejeições distinguíveis. Não foi criada interface, tabela, mecanismo alternativo de consolidação ou integração operacional com o motor experimental; só se reutiliza normalizeEdition como anteriormente.

### Testes e verificações finais

Executados com Node local 24.23.0 e preload tests/helpers/noNetwork.mjs; providers e transportes mockados, bundles esbuild em memória. Nenhuma instalação ou consulta real.

Seleção final: 325 aprovados, zero falhas/cancelados/ignorados:
- tests/titleEditionCompatibility.test.mjs: 115.
- tests/titleBibliographicIntegration.test.mjs: 36.
- tests/bibliographicLookup.test.mjs: 32.
- tests/titleBibliographicEnrichment.test.mjs: 8.
- tests/amazonEditionLanguage.test.mjs: 14 (sete condições, cada uma por título e ISBN).
- tests/titleSearch.test.mjs: 17.
- tests/googleBooksCovers.test.mjs + tests/dashboardNavigation.test.mjs + tests/curitibaGallery.test.mjs: 85.
- tests/sourceLinks.test.mjs + tests/amazonGallery.test.mjs: 18.

Regressão específica adicional em spapiIntegrated.test.mjs e spapiOfficial.test.mjs, com --test-name-pattern para catalog projects publisher|automatic client uses|safe physical record fills|existing ISBN form automatically|Amazon can supply|title catalog returns distinct|title catalog handles empty|homologation Preview title and ISBN: oito aprovados, zero falhas. Total final das seleções: 333 testes aprovados. As execuções intermediárias orientaram correções locais; a contagem final não acumula reexecuções. Os onze casos legados conhecidos ficaram fora da seleção e suas expectativas não foram alteradas.

TypeScript: node node_modules/typescript/bin/tsc --noEmit, exit 0. Build final: node node_modules/vite/bin/vite.js build --outDir dist/qa-stage252, exit 0; 2077 módulos, 8,87 s. Permanecem avisos anteriores de chunk acima de 500 kB e importação estática/dinâmica compartilhada. Saída de build local ignorada pelo Git. git diff --check aprovado; índice vazio.

### Arquivos e intervalos da alteração

- server/spapi/catalog.ts: 95-97 (seleção de idioma).
- src/App.tsx: 501 (repasse das avaliações ao complemento).
- src/utils/titleEditionCompatibility.ts: 5, 46-80, 125, 157-171, 190, 209-240 (normalização, contexto e restrição de idioma).
- src/utils/titleBibliographicEnrichment.ts: 1-3 e 24-65 (prioridade, autoavaliação, restrições e unidades no fallback).
- tests/titleEditionCompatibility.test.mjs: 56-68, 194-200 e 287-330 (expectativas do comportamento autorizado e casos novos).
- tests/titleBibliographicIntegration.test.mjs: 79, 113 e 199-223 (prioridade, não reposição e paridade/idioma).
- tests/spapiIntegrated.test.mjs: 504 (somente expectativa autorizada de idioma original).
- tests/amazonEditionLanguage.test.mjs: 1-21 (novo).
- tests/titleBibliographicEnrichment.test.mjs: 1-34 (novo).
- RELATORIO_CODEX.md: presente seção acrescentada ao final, histórico anterior preservado.

### Limitações e encerramento

A normalização é conservadora e não resolve nomes abreviados arbitrários, todo padrão editorial de série ou títulos contextuais muito curtos. Fontes podem permanecer insuficientes ou incompatíveis quando não atendem às evidências exigidas. Campos restringidos sem outra contribuição admitida podem ficar vazios para revisão, em vez de receber automaticamente o valor da candidata.

A homologação com APIs reais e o comportamento visual na Preview continuam pendentes. A correção ainda não está publicada. Não se verificou a exatidão dos valores físicos reais. A investigação dos eixos/peso Amazon e Curitiba fica registrada como pendência da Etapa 3, sem iniciá-la. Demais pendências anteriores, idioma presumido BrasilAPI, ISBN 979, registros múltiplos Amazon e alternativas de valores não foram ampliados nesta etapa.

Estado final: mesmo HEAD/branch, sete arquivos de código/testes rastreados modificados, dois testes novos e este relatório modificado (dez arquivos de entrega), sem staging. Não houve commit, push, deployment, consultas a APIs reais, operações Supabase/Magazord, alteração de credenciais/configurações, banco, Laboratório Amazon ou outros worktrees. Produção e Preview preservadas. Implementação local encerrada; aguardar autorização antes de commit/push/publicação.


## Etapa 2.5.4 — unificação operacional da pesquisa bibliográfica pelo ISBN

### Ambiente e decisão arquitetural

Worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 1696509286a7a44fb3ac4a668452f4ebf3978dae. Ambiente esperado confirmado e worktree inicialmente limpo. Autorizada exclusivamente implementação local e validação com mocks, sem publicação.

A decisão do responsável substitui a política operacional anterior: título localiza a candidata; havendo ISBN válido e coerente, sua origem não pode alterar a admissão das fontes nem o resultado bibliográfico. Não se investigaram novos payloads reais. O caso As Duas Torres continua sendo referência de homologação, sem presumir que as medidas ou outros valores da pesquisa direta sejam necessariamente corretos.

### Reaproveitamento do fluxo existente

handleConfirmTitleResult captura a candidata e usa evaluateCandidateIdentifiers somente para validar e canonicalizar seus identificadores. Com ISBN válido, chama o próprio handleSearch(canonical, selected). O parâmetro opcional apenas identifica origem, conclusão e fallback; não é passado à consulta ou aos consolidadores.

Existe uma única chamada operacional de lookupBibliography no App, dentro de handleSearch. As opções bibliográficas são as mesmas para digitação, scanner e seleção por título: mesmas fontes, ordem/prioridades, complementAmazonImages, callbacks de loadCuritibaGallery e loadCuritibaProductLink, funções append de imagens/links e createRegistrationDraft. bibliographicLookup.ts, os serviços/consolidadores e os mapeamentos físicos não foram alterados.

O App não importa nem chama createTitleEditionPolicy ou complementSelectedTitle e não fornece sourcePolicy. Não há veto de fontes por comparação com a candidata, nem preenchimento de lacunas com atributos dela quando existe enrichedBook. Título, autores, editora, ano, idioma, páginas, peso, eixos, sinopse, imagens e referências vêm do mesmo resultado ISBN. As regras já existentes dentro dos próprios provedores continuam válidas em ambos os caminhos.

completeTitleSelection apenas aplica o livro resolvido ao cadastro e registra a origem; não compara nem consolida atributos. O fluxo por título abre automaticamente a aba de cadastro, mantendo histórico pesquisa_titulo e auditoria flow=title_search/lookupByIsbn=true, com resultado da complementação e diagnósticos de transporte. Não grava um segundo histórico/auditoria de pesquisa_isbn para a mesma confirmação. O fluxo direto mantém seus registros e sua checagem simulada preexistente; a seleção por título continua sem disparar nova checagem simulada, como antes. Essa diferença operacional não altera a bibliografia nem executa escrita automática na Magazord.

### ISBN ausente, inválido, conflitante ou consulta sem resultado

Sem identificador válido/coerente, nenhuma consulta ISBN é executada. Dados, referências e imagens da candidata permanecem disponíveis no formulário; não é inventado ISBN. A mensagem informa que os identificadores devem ser conferidos e que o cadastro precisa de complementação manual. As validações existentes do formulário e a candidata original preservam as informações pertinentes a identificadores inválidos/conflitantes.

Se a consulta automática não retorna enrichedBook, ou ocorre uma exceção antes da conclusão, a candidata é preservada como fallback com mensagem explícita de complementação indisponível e revisão manual. O histórico/auditoria de título é criado uma única vez. Resultado enriquecido existente nunca é substituído ou complementado pela candidata.

O lock compartilhado impede confirmações concorrentes e competição entre ISBN direto e confirmação por título. As guardas de geração, AbortController e usuário/loja/perfil/atividade/ambiente invalidam resultados tardios. O release da operação por título é vinculado à sua própria geração, evitando que um finalizador antigo libere ou altere a operação nova. titleCompleted impede reaplicação do fallback depois de uma conclusão. Cancelamento voluntário ou invalidação de contexto não abre cadastro, não registra conclusão e não aplica fallback tardio.

Galeria e links usam os callbacks existentes do handler direto. Mantidas as guardas de edição/contexto e cadastro concluído, o adiamento da galeria durante revisão/upload e a proteção da seleção manual de imagens. Nenhuma nova lógica de imagens, sinopse, referência ou consolidação foi criada.

### Preservação do trabalho anterior

Os arquivos titleEditionCompatibility.ts e titleBibliographicEnrichment.ts, seus normalizadores, evidência independente/contextual e testes unitários foram preservados integralmente para futura política compartilhada da Etapa 3. A opção sourcePolicy do núcleo continua disponível para esse uso futuro e para os testes de contrato, sem aplicação exclusiva ao título no App. O histórico deste relatório permanece intacto.

A seleção published antes de idioma não tipado em server/spapi/catalog.ts e o tratamento de original/translated como não confirmação de idioma da edição continuam exatamente como no checkpoint. Não houve mudança no Laboratório Amazon, regras gerais das fontes, mapeamento de peso/eixos, categorias, preços, banco, autenticação, credenciais ou configuração.

### Testes de paridade e regressão

Os testes de integração que antes exigiam rejeição exclusiva de fontes por título foram adaptados à decisão aprovada, comparando suas saídas com a pesquisa direta nas mesmas condições. Não foram removidos os testes unitários das políticas anteriores. O harness falha se createTitleEditionPolicy for chamado e verifica ausência de avaliações exclusivas na auditoria operacional do título.

O teste principal usa as mesmas quatro fixtures sintéticas de As Duas Torres nos dois caminhos, inclusive diferenças de apresentação e medidas da candidata. Cada caminho recebe promises separadas de galeria e link Curitiba; a comparação ocorre depois de resolver esses callbacks e abrir os formulários. Título, autoria, editora, ano, edição, idioma, formato, páginas, peso/unidade, largura/altura/profundidade, sinopse, capa, fotos adicionais, sourceLinks, editionReferences e referências Google/Amazon são equivalentes. A galeria e o link são carregados uma vez por caminho, e o título gera um histórico e uma auditoria. Os valores 760 g/20,8 cm/2,01 cm são dados da fixture, sem declaração de verdade sobre a obra real.

Também foi comprovado que uma candidata com campos exclusivos, sinopse e imagens próprias não preenche lacunas do resultado ISBN utilizável; sua língua não restringe fontes; divergências de editora/ano/título das fontes recebem o mesmo tratamento do fluxo direto. ISBN-10 8595084769 é encaminhado como 9788595084766, com identificador retornado por Curitiba preservado. Permanecem casos de ISBN-13, ausência, inválido, par conflitante, falhas parciais/totais, não localizado, exceção, cancelamento/navegação/unmount, mudança de usuário/loja/perfil/atividade/ambiente, duplicação, respostas e galerias antigas, edição manual, revisão e NOVO/USADO. Acrescentados cadastro sem ISBN com imagens/referência, competição iniciada pelo ISBN direto e exceção tardia de imagem após cancelamento.

Seleção final, com Node local 24.23.0, preload tests/helpers/noNetwork.mjs e --test-reporter=tap: 329 aprovados, zero falhas/cancelados/ignorados:
- tests/titleBibliographicIntegration.test.mjs: 40.
- tests/bibliographicLookup.test.mjs: 32.
- tests/titleEditionCompatibility.test.mjs: 115, sem alteração.
- tests/titleBibliographicEnrichment.test.mjs: 8, sem alteração.
- tests/amazonEditionLanguage.test.mjs: 14, sem alteração.
- tests/titleSearch.test.mjs: 17.
- tests/googleBooksCovers.test.mjs, tests/dashboardNavigation.test.mjs e tests/curitibaGallery.test.mjs: 85.
- tests/sourceLinks.test.mjs e tests/amazonGallery.test.mjs: 18.

Seleção adicional em tests/spapiIntegrated.test.mjs e tests/spapiOfficial.test.mjs com --test-name-pattern='catalog projects publisher|automatic client uses|safe physical record fills|existing ISBN form automatically|Amazon can supply|title catalog returns distinct|title catalog handles empty|homologation Preview title and ISBN': oito aprovados, zero falhas. Total das seleções finais: 337 testes aprovados, sem acumular reexecuções intermediárias. Os onze casos legados conhecidos ficaram fora da seleção e não foram corrigidos nem tiveram expectativas alteradas.

TypeScript: node node_modules/typescript/bin/tsc --noEmit, exit 0. Build: node node_modules/vite/bin/vite.js build --outDir dist/qa-stage254, exit 0; 2077 módulos, 15,21 s. Saída ignorada pelo Git. Permanecem os avisos anteriores de chunk grande e importação estática/dinâmica compartilhada. git diff --check aprovado.

### Arquivos modificados e intervalos

- src/App.tsx: 44-46 (imports), 182-212 (conclusão por origem), 214-248 (handler compartilhado e controle da operação), 262-343 (guarda de contexto e conclusão por título após os callbacks existentes), 430-448 (fallback de exceção e release), 487-497 (confirmação reduzida a encaminhamento/sem ISBN).
- tests/titleBibliographicIntegration.test.mjs: 6-11 e 39 (harness/guarda contra política exclusiva), 75-93 (comparação pelo handler direto), 107-139 (ISBN-10 e cenários de admissão/falha), 159-192 (marcadores de respostas novas e imagens), 205-255 (paridade após callbacks e casos adicionais).
- RELATORIO_CODEX.md: esta seção acrescentada ao final, preservando o conteúdo anterior.

### Limitações e estado final

Nenhuma homologação real ou inspeção visual da Preview foi executada nesta etapa; a mudança está somente local. As respostas reais podem variar entre consultas por disponibilidade, tempo e dados dos provedores. O resultado agora usa exatamente o fluxo ISBN existente, incluindo seus limites e regras anteriores; não se certificou a exatidão dos dados bibliográficos nem se resolveu o mapeamento físico. Parte dos transportes continua sujeita aos sinais/timeouts já existentes; o cancelamento garante descarte de aplicação tardia e não promete interromper todos os GET já iniciados. Avaliação bibliográfica compartilhada e investigação de medidas ficam para futura autorização da Etapa 3, que não foi iniciada.

Estado final: branch e HEAD iniciais preservados; apenas src/App.tsx, tests/titleBibliographicIntegration.test.mjs e RELATORIO_CODEX.md modificados, sem arquivos novos e sem staging. Nenhum commit, push, deployment, consulta real a APIs ou operação Supabase/Magazord. Credenciais, produção, Preview, configurações e demais worktrees preservados. Encerrar a implementação local e aguardar autorização antes de commit/push/publicação.


## Etapa 2.5.6 — limitação para ajuste exclusivamente visual da rejeição BrasilAPI

Ambiente conferido: C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 93ca2dd1ea3bdb7816eeacfee6fc59dfb28de85b, worktree inicialmente limpo.

A homologação unificada foi aprovada pelo operador. Foram informadas rejeições externas de três ISBNs 979, com corpo {"message":"ISBN inválido","type":"bad_request","name":"BadRequestError"}. Esses dados são evidência fornecida pelo operador; nenhuma consulta real foi repetida e não se concluiu que todos os ISBNs 979 sejam rejeitados.

A mensagem apresentada está em src/App.tsx:285-292; o cabeçalho de consulta bibliográfica parcial está em src/App.tsx:915. Texto atual: "Falha na consulta bibliográfica: BrasilAPI (HTTP 400). Isso não confirma que a obra inexiste. Os dados disponíveis foram preservados; complete os campos ausentes no cadastro." Texto solicitado: "A BrasilAPI não aceitou o ISBN pesquisado. Os dados disponíveis nas demais fontes foram preservados."

Limitação comprovada por inspeção: src/services/brasilApi.ts:106 não preserva o JSON de respostas não OK e produz apenas apiErrorMessage genérico com o status HTTP. O campo apiErrorMessage já existe no contrato (linha 36), mas não contém a mensagem original nesse caminho. Além disso, src/services/bibliographicLookup.ts:108 expõe ao App somente diagnostic.status. Portanto, no ponto de apresentação não existe evidência capaz de separar HTTP 400 por ISBN inválido de outro HTTP 400. Não é possível cumprir a condição específica mediante alteração exclusivamente visual neste estado do código.

Conforme a instrução expressa de informar essa limitação antes de modificar o contrato, o ajuste da mensagem não foi implementado e nenhum contrato foi alterado. Identificar 979 ou comparar o ISBN com os três exemplos não foi usado como atalho; status 400, isoladamente, também não foi tratado como prova de rejeição do identificador. A mensagem e o cabeçalho existentes permanecem inalterados para todos os cenários.

Próximo passo proposto, dependente de autorização: reconhecer a resposta específica no corpo do HTTP 400 já recebido, propagar somente um marcador diagnóstico opcional e controlado pelo núcleo e usá-lo para a apresentação. A confirmação pode exigir os três campos exatos fornecidos pelo operador; corpo inválido/ausente, outro HTTP 400 ou ausência de confirmação manteriam o texto anterior. Não seriam necessárias novas requisições, alteração do status HTTP original, novas regras de ISBN ou mudança de estados/contingência. Também é necessário preservar a apresentação das demais falhas, inclusive quando simultâneas. Arquivos previstos nessa eventual autorização: brasilApi.ts, bibliographicLookup.ts, App.tsx e testes diretamente pertinentes; não foram modificados nesta atividade.

Validação desta atividade: inspeção local dos três arquivos e git diff --check aprovado. Não foram executados testes, TypeScript ou build, pois nenhum código ou comportamento foi alterado; essas verificações ficam pendentes da implementação autorizada, sem repetir a suíte de 337 testes. Não se afirma validação da nova mensagem, que ainda não existe no código.

Arquivo efetivamente modificado: somente RELATORIO_CODEX.md, nesta seção acrescentada ao final; histórico anterior preservado. Branch e HEAD mantidos, índice vazio, sem arquivos novos. Validação de ISBN, prefixos 978/979, requisições, fluxo unificado, prioridades, elegibilidade, estados, contingência, imagens/referências/sinopse, histórico, auditoria e mensagens técnicas permanecem intactos. Nenhum commit, push, deployment, consulta real a APIs, operação Supabase/Magazord, alteração de credenciais/configuração, produção ou Preview. Etapa 3 não iniciada. Aguardar autorização específica antes de alterar o contrato de diagnóstico.


## Etapa 2.5.6 — implementação autorizada do diagnóstico específico BrasilAPI

### Ambiente e autorização complementar

Worktree C:\Desenvolv\isbn-magazord-investigacao; branch feature/magazord-homologacao-etapa3; HEAD 93ca2dd1ea3bdb7816eeacfee6fc59dfb28de85b. No início desta continuação, somente este relatório estava modificado pela seção de limitação anterior; índice vazio. A autorização complementar permite reconhecer o corpo da resposta HTTP 400 já recebida e propagar exclusivamente um marcador diagnóstico para apresentação. Não exige os campos type/name, apenas message igual a "ISBN inválido". Histórico anterior preservado.

### Alteração mínima e apresentação

brasilApi.ts acrescenta diagnostic.isbnRejected?: true. Somente para HTTP 400, tenta ler o JSON recebido; message exatamente igual a "ISBN inválido" ativa o marcador. Outro valor, corpo ausente, JSON inválido/null ou falha de leitura não ativam o marcador e mantêm o comportamento anterior. A leitura não dispara outra requisição. O status HTTP, apiErrorMessage técnico genérico, endpoint, contagens e tempo já medido permanecem como antes; o corpo bruto não é propagado ou registrado. Não existe regra baseada no prefixo 979 nem nos três exemplos de homologação.

bibliographicLookup.ts projeta somente status e o marcador opcional confirmado para HTTP 400. Estados das fontes, brasilFailure/technicalFailure, consolidação, prioridades, contribuições, callbacks e contingência permanecem inalterados. Nenhuma informação bruta adicional chega à interface. Histórico/auditoria conservam seus campos e o código HTTP original, sem novo payload técnico.

Mensagem anterior para a falha isolada com dados disponíveis: "Falha na consulta bibliográfica: BrasilAPI (HTTP 400). Isso não confirma que a obra inexiste. Os dados disponíveis foram preservados; complete os campos ausentes no cadastro."

Nova mensagem, exclusivamente com o marcador confirmado e resultado bibliográfico disponível das demais fontes: "A BrasilAPI não aceitou o ISBN pesquisado. Os dados disponíveis nas demais fontes foram preservados."

Sem resultado bibliográfico das demais fontes: "A BrasilAPI não aceitou o ISBN pesquisado. Nenhuma das demais fontes retornou dados bibliográficos." O fluxo direto mantém a orientação existente de cadastro manual; no fluxo por título, informa que os dados da edição selecionada foram preservados para revisão manual. A candidata não é apresentada como recuperação de outra fonte. O cabeçalho existente de consulta bibliográfica parcial permanece inalterado quando aplicável. Falhas simultâneas das outras fontes continuam apresentando suas mensagens anteriores; os demais HTTP 400 e tipos de falha mantêm seus textos originais. O mesmo marcador é comunicado nos dois caminhos existentes, sem mudar suas conclusões, fallback ou registros.

### Testes e verificações

Node local 24.23.0, preload tests/helpers/noNetwork.mjs, providers/transportes mockados e bundles esbuild em memória. Nenhuma consulta real ou instalação.

- tests/brasilApiRejection.test.mjs: 9 aprovados. HTTP 400 específico, mensagem suficiente sem type/name, outra mensagem, corpo ausente, ilegível, null, mensagem ausente, outro status e exceção durante leitura. Verificam uma única requisição simulada, book null, status original, apiErrorMessage e contagens preservados.
- tests/bibliographicLookup.test.mjs: 39 aprovados (32 existentes e sete adicionais). Marcador restrito ao HTTP 400, ausência de exposição de mensagem bruta, texto anterior para erro genérico, cabeçalho parcial, contribuições preservadas, status na auditoria, ausência de alegação de recuperação sem dados, falhas simultâneas e apresentação/fallback por título.
- tests/titleBibliographicIntegration.test.mjs: 40 aprovados, sem alteração no arquivo. Regressão diretamente pertinente aos handlers compartilhados, cancelamento, paridade, imagens/referências e conclusão por origem.

Total das seleções: 88 aprovados, zero falhas. A suíte de 337 testes não foi repetida; os onze casos legados não foram executados nem alterados.

TypeScript: node node_modules/typescript/bin/tsc --noEmit, exit 0. Build: node node_modules/vite/bin/vite.js build --outDir dist/qa-stage256, exit 0; 2077 módulos, 19,13 s. Saída local ignorada pelo Git. Permanecem os avisos anteriores de chunk acima de 500 kB e importação estática/dinâmica compartilhada. git diff --check aprovado.

### Arquivos modificados e intervalos

- src/services/brasilApi.ts: 37 e 99–113 (marcador e leitura defensiva da resposta 400).
- src/services/bibliographicLookup.ts: 108–110 (projeção controlada do marcador).
- src/App.tsx: 58–62, 214–222 e 297–308 (mensagem condicionada, ausência de recuperação e preservação das outras falhas).
- tests/brasilApiRejection.test.mjs: 1–33 (novo, testes do transporte simulado).
- tests/bibliographicLookup.test.mjs: 226–260 (sete casos de diagnóstico/apresentação e preservação).
- RELATORIO_CODEX.md: esta seção acrescentada após a limitação anterior, sem reescrever o histórico.

### Estado final e preservações

Branch e HEAD mantidos; cinco arquivos rastreados modificados (incluindo o relatório) e um teste novo não rastreado, sem staging. Nenhuma alteração na validação de ISBN, tratamento de 978/979, requisições, fluxo bibliográfico unificado, elegibilidade, prioridades, consolidação, mecanismos de contingência, imagens, referências, sinopses ou registros técnicos existentes. O ajuste se limita à interpretação diagnóstica do erro recebido e sua comunicação.

Nenhum commit, push, deployment, consulta real às APIs, operação Supabase/Magazord ou alteração de credenciais/configurações. Produção, Preview, domínio comercial, proteções de acesso e outros worktrees preservados. Etapa 3 não iniciada. Implementação local encerrada; aguardar autorização antes de commit/publicação.


## Etapa 2.6 — checkpoint proposto e encerramento documental da Etapa 2

### Ambiente e identificação homologada

Conferidos worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3 e HEAD b6fa2e9426fefdb1d62931d3beb888dd0be7a97d. Estado inicial limpo; índice vazio. Homologação funcional e visual informada pelo responsável em 04/12/2026; não repetida pelo Codex nesta atividade. Leitura administrativa pontual da Vercel confirmou deployment dpl_JBkBGXWsRMAufrfDAKpqURoekrae, READY, target não produção, com o mesmo SHA/branch. URL: https://isbn-3uxikpv8w-silveira8393-svgs-projects.vercel.app. Não houve nova publicação ou consulta bibliográfica.

### Documentos criados

- docs/ARQUITETURA_BIBLIOGRAFICA.md: arquitetura efetiva do commit homologado, dois diagramas Mermaid, regras por atributo, identificadores, fontes, conteúdo/imagens/referências, idioma/medidas, contingência, registros, contexto e integração futura. Cada regra relevante indica arquivos/funções/intervalos do commit, incluindo diferenças entre validação estrutural e canônica e exceções dos merges.
- docs/HOMOLOGACAO_ETAPA_2.md: casos manuais informados pelo operador (As Duas Torres, A Sociedade do Anel, O Retorno do Rei, Perdido em Marte, Dom Casmurro sem ISBN e O Rei de Amarelo), aprovação visual BrasilAPI, checkpoint e evidências automatizadas históricas. Seleções de 337 e 88 mantidas separadas, sem soma como testes únicos; onze casos legados permanecem pendentes.
- docs/BACKLOG_ETAPA_3.md: observações comprovadas, limitações, hipóteses e propostas futuras, incluindo avaliação compartilhada, alternativas/proveniência, múltiplos registros Amazon, normalização, idiomas, medidas/eixos, identificadores, ISBNs 979, novas fontes e testes legados. Registra o princípio de preservar mecanismo homologado e investigar padrões recorrentes antes de modificar.

### Evidências e cuidados da documentação

Inspeção de src/App.tsx (handleSearch, handleConfirmTitleResult, completeTitleSelection e callbacks); bibliographicLookup.ts; quatro serviços de fontes; isbn.ts; TitleSearch.tsx; draft.ts; normalizadores de idioma/formato/data/autoria; sanitizer.ts; galerias/links/referências; hooks de histórico/auditoria; idioma do catálogo Amazon e componentes preservados. Intervalos estão detalhados na arquitetura e se referem ao commit b6fa2e9, não a futuro commit documental.

Os avaliadores/fábrica de política de titleEditionCompatibility.ts, complementSelectedTitle e sourcePolicy estão preservados, sem regra operacional exclusiva de título. evaluateCandidateIdentifiers e captureTitleEdition permanecem ativos, respectivamente para encaminhamento de ISBN e snapshot. A documentação distingue essas funções para não declarar os arquivos inteiros inativos. Também registra que complementAmazonImages já pode preencher fatos via helper existente; sinopse/HTML comerciais não são incorporados por esse complemento. Não foi ativado o motor experimental como consolidador geral.

Não se certificou exatidão física/editorial, disponibilidade futura ou licença dos conteúdos. Casos reais são relato do operador; fixtures sintéticas e testes históricos são evidências distintas. Não existem payloads novos reconstruídos, validação externa de todos os metadados ou prova de rejeição universal de 979. Diferenças pertinentes de imagens reais foram aceitas pelo responsável; medidas ausentes não viraram defeito comprovado. Detalhes não fornecidos para alguns casos não foram inventados.

### Tags e checkpoint proposto

Consultadas todas as tags locais (git tag --list) e remotas (git ls-remote --tags origin): 11 nomes em cada conjunto, com os mesmos nomes. Nenhuma tag explícita etapa2 ou checkpoint-etapa2-bibliografia-homologada. Há tags históricas de fontes/galerias/pesquisa integrada e versões, preservadas sem alteração ou reclassificação.

Proposta: tag anotada checkpoint-etapa2-bibliografia-homologada apontando exatamente para b6fa2e9426fefdb1d62931d3beb888dd0be7a97d. Não criar sobre futuro commit de documentação. Nenhuma tag foi criada/publicada; nenhuma versão comercial nova atribuída. Tag, commit dos documentos e push dependem de autorização posterior expressa.

### Verificação e estado final

Atividade exclusivamente documental. Revisadas referências de arquivos/linhas, diagramas e links locais; git diff --check aprovado, incluindo verificação sem staging dos três documentos novos. git diff --exit-code HEAD para src, tests, server, shared, api e arquivos de configuração conferiu ausência de alterações. Nenhum teste, TypeScript ou build repetido.

Estado final: mesmo HEAD/branch; somente RELATORIO_CODEX.md modificado e os três documentos novos em docs/ não rastreados, índice vazio. Nenhuma alteração de código-fonte, teste existente, configuração ou credencial. Nenhuma operação Supabase/Magazord, consulta real às APIs, commit, tag, push, deployment, promoção ou merge. Produção, Preview, domínios, aliases e proteções não foram modificados. Etapa 2 encerrada documentalmente; Etapa 3 não iniciada. Aguardar autorização antes de criar tag, realizar commit ou publicar documentos no GitHub.


## Passo 4.1 — auditoria técnica do cadastro e preparação para homologação comercial

Ambiente conferido: C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD b6fa2e9426fefdb1d62931d3beb888dd0be7a97d. Não há commit posterior exclusivamente documental no HEAD atual. Estado inicial preservado: este relatório já modificado pela Etapa 2.6 e três documentos novos não rastreados (ARQUITETURA_BIBLIOGRAFICA.md, HOMOLOGACAO_ETAPA_2.md e BACKLOG_ETAPA_3.md); índice vazio.

Criado docs/AUDITORIA_PASSO_4_CADASTRO.md. Contém resumo/parecer, inventário classificado, matriz de obrigatoriedade e destino dos campos, comparação NOVO/USADO/SEM ISBN, regras comerciais, validações, preparação Magazord, limites/riscos, pendências, evoluções, roteiro de 19 testes manuais sem escrita e referências E01–E24 com arquivos/funções/linhas do SHA inspecionado.

Comprovados por leitura: cadastro editável sem obrigação de ISBN; códigos comerciais obrigatórios e manuais nos casos sem ISBN/USADO; não há gerador sequencial automático demonstrado. Conservação de USADO compõe HTML strong + sinopse, com revisão em negrito; modelos opcionais e texto livre. Preço/quantidade/categoria real são exigidos; opcionais bibliográficos geram avisos, com limites adicionais no contrato remoto. Descrição resumida e Meta Description são distintas/editáveis; não foi comprovado campo dedicado de título SEO. Marca/canal numéricos não se confundem com editora, label de marca ou localização livre.

Simulador e criação real são ações distintas. Contrato real cria Pai/Filho inativos somente em homologação, com allowlist, validação de códigos/IDs, diário e reservas/reconciliação. Bibliografia, mídia e SEO são etapas próprias; preço inicia automaticamente após criação verificada e estoque após preço confirmado. Roteiro termina na revisão: não acionar criação, preço/estoque/mídias/características/SEO, prévia remota, upload Storage, salvamento de modelos ou confirmação final que grave auditoria remota. Nenhum desses passos foi executado nesta atividade.

Não foi demonstrado defeito bloqueador geral do cadastro. A escrita em produção é impedida intencionalmente, e implantação comercial integrada depende de homologação/configuração/autorização posteriores. Riscos delimitados documentados: rascunho geral em memória, validações locais menos restritivas que o contrato remoto, cobertura limitada de colisões no simulador e possível reposição de adicional removida quando flag manual ainda falso e galeria tardia retorna a URL. Esse último comportamento foi identificado por inspeção dos ramos handleRemoveImage e appendCuritibaGalleryToDraft, não reproduzido por execução. Nenhuma correção foi implementada nem normalização/concatenação reaberta.

Fontes principais: App.tsx; ProductRegistrationForm e seções de identidade/bibliografia/comercial/físico/sinopse/SEO/imagens/categorias; draft.ts e metaDescription.ts; shared/magazordRegistration.ts e contratos bibliográficos; painéis reais e backends/journals existentes de cadastro/preço/estoque/mídia/SEO; documentação histórica Magazord e cenários dos testes existentes. A skill supabase:supabase foi consultada somente para leitura dos controles locais relacionados a journal/Storage; nenhuma ferramenta/consulta ao serviço foi utilizada. Evidências antigas não foram convertidas em certificado atual de homologação comercial integrada.

Verificação documental: git diff --check aprovado; documento novo conferido sem staging quanto a whitespace/links/referências. Comparação com HEAD confirma ausência de alterações em código, testes e configurações. Nenhum teste, TypeScript ou build foi executado. Estado final: somente este relatório rastreado modificado e quatro documentos novos em docs/ não rastreados (três preexistentes e a auditoria); índice vazio, mesmo HEAD/branch.

Nenhuma consulta real às APIs, operação Supabase/Magazord, modificação de credenciais/configurações, commit, push ou deployment. Produção e Preview não foram alteradas. Auditoria documental encerrada; aguardar avaliação e autorização antes de implementar qualquer ajuste.


## Fase 5.1 — auditoria do ciclo de vida das imagens e fluxo sustentável de mídia

Ambiente conferido: C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD b6fa2e9426fefdb1d62931d3beb888dd0be7a97d. Estado inicial preservado: este relatório modificado e quatro documentos anteriores novos não rastreados (arquitetura, homologação Etapa 2, backlog Etapa 3 e auditoria Passo 4); índice vazio.

Criado docs/AUDITORIA_FASE_5_FLUXO_MIDIA.md. Contém inventário Amazon/Google/Curitiba/BrasilAPI/manual/fotos locais/retomadas, separação de URLs/metadados e binários, uso de Storage, protocolo de mídia/journal, tabela dos cenários A–L, limpeza existente, riscos, comparação A/B/C, proposta mínima incremental, possíveis arquivos afetados, critérios futuros de homologação e referências M01–M19 por arquivo/função/linhas. Inclui dois diagramas Mermaid, atual e proposto; proposta não implementada.

Comportamento comprovado: URLs externas admitidas podem ser baixadas/validadas e enviadas em Base64 pelo backend à Magazord sem cópia no Storage; fotos locais confirmadas usam bucket privado isbn-registration-images, caminho loja/usuário/hash e referências authenticated. Não há transcodificação/redimensionamento implementados nesse caminho. Hash deduplica no escopo, mas não cria ciclo de vida ou vínculo de retenção. Outro bucket de imagens ou executor de limpeza não foi encontrado nos módulos locais auditados; isso não é inventário da infraestrutura remota.

Journal atual mantém prepared→upload_started→uploaded→link_started→linked, media_id e fingerprint por cadastro/posição, com CAS antes dos POSTs e bloqueio de reenvio incerto. Download/preparo ocorre antes da reserva da tentativa remota. Preparar/status e associação têm dependências distintas; depois de media_id persistido, link/status não precisam baixar os bytes originais, mas continuam vinculados à referência/fingerprint. O contrato confirma upload/associação por 201/envelope e persistência, sem GET independente de painel/capa/ordem. Retomada localiza registro verified, não recupera uma galeria de binários Magazord.

Lacuna central: revogar Blob URLs, remover referências, desmontar/cancelar/próximo livro não excluem objeto Storage. Arquivos confirmados podem permanecer após abandono/falha/sucesso. Mesmo linked não prova descarte global seguro: snapshots, miniaturas e RegistrationImage ainda podem depender do original privado; não existe URL final Magazord retornada pelo contrato atual para substituição automática. Configuração retention_days de infraestrutura não foi confundida com limpeza de fotos. Estados incertos exigem hold/reconciliação, sem descarte por idade ou novo POST.

Recomendação futura: fluxo híbrido reaproveitando transporte/journal, URLs externas em memória e staging temporário quando necessário, sobretudo fotos. Alterações mínimas concentram-se em inventário/vínculos/leases/retenção, resolução de consumidores históricos e coleta restrita com reserva/revalidação/confirmação; não apagar simplesmente ao concluir upload. Retenção e aceite da exibição histórica precisam ser definidos antes de habilitar descarte. Objetos legados exigem levantamento/dry-run autorizado, não exclusão heurística. Nenhum schema, rotina, cron, policy, migration ou mecanismo de limpeza foi criado.

Inspecionados helpers imageUrls, componentes de seleção/retomada/exibição, captura de referências/snapshot, provedores e galeria, server/shared MagazordMedia, runtime/validação binária, SQL local de bucket/predicados MFA/journal e documentação histórica. A skill supabase:supabase, já consultada, foi aplicada somente à leitura local; nenhum acesso remoto. Não se mediram volume/custos reais, não se conferiram policies/grants aplicados, nem disponibilidade/ordem de mídias reais.

Validação documental: referências, links/cercas Markdown, dois diagramas por inspeção (sem renderização externa), whitespace e git diff --check conferidos. Documento novo verificado sem staging; código, testes, SQL, configurações e quatro documentos anteriores preservados. Nenhum teste, TypeScript ou build executado. Mesmo HEAD/branch, índice vazio; estado final contém apenas este relatório rastreado modificado e cinco documentos novos em docs/ (quatro preexistentes e a auditoria Fase 5.1).

Nenhuma consulta Supabase/Magazord/API bibliográfica, upload, associação, exclusão, alteração de políticas/credenciais/configuração, migration, commit, push ou deployment. Produção e Preview preservadas. Auditoria exclusivamente documental encerrada; aguardar avaliação e autorização antes de iniciar implementação ou operações reais.


## Fase 5.3 — implementação local do transporte binário de fotografias

### Ambiente e inspeção

Confirmados C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3 e HEAD b6fa2e9426fefdb1d62931d3beb888dd0be7a97d; índice inicialmente vazio. Preservados este relatório já modificado e os cinco documentos não rastreados da Etapa 2.6, Passo 4.1 e Fase 5.1. Nenhuma publicação ou consulta remota.

Inspecionados rota api/magazord/price.ts, handler/runtime, leitura JSON, autenticação/MFA/origem/loja, obtenção externa e Storage, validação estrutural, payload e SQL do journal. A rota Vercel usa fetch(Request) com módulos Node, maxDuration 30 segundos; orçamento interno 28 segundos. O limite JSON anterior é 8.192 bytes. O SQL admite referência textual até 2.048 caracteres, sem exigir HTTPS; não é necessário mudar esquema. Não foram criadas tabela, migration ou políticas.

Divergência delimitada: o adaptador Vite local tem teto 4.096 bytes e não encaminha mídia ao handler; permanece inalterado. A validação chamou o handler real e testou o dispatcher Vercel com dependências simuladas, sem afirmar execução do runtime remoto. Planejamentos antigos da documentação de imagens foram distinguidos da implementação efetiva. A skill vercel:vercel-functions foi usada para revisão local de runtime/limites; a skill supabase:supabase já consultada orientou somente a inspeção local, sem chamadas a serviços ou documentação remota.

### Contrato, identidade e convergência

Adicionado suporte opcional a POST /api/magazord/price?media=1, Content-Type exatamente application/octet-stream. Uma fotografia por corpo. Metadados fechados em x-isbn-media-registration-id, operation-id, position, reference, format e sha256 (todos com prefixo x-isbn-media-). Requer sessão/MFA/perfil/loja/origem/ambiente existentes e cadastro verified do ator/loja exatos. O cliente futuro obtém operationId por prepare JSON, sem inserir linha. Cabeçalhos extras nesse namespace, parâmetros arbitrários de URL, Content-Encoding, identificadores ou formatos inconsistentes são recusados.

Referência local-photo:v1:<hash-original>:<jpg|png|webp>:<hash-transmitido>, ambos SHA-256 minúsculos. Original é declaração de identidade para futura reseleção; o servidor não afirma comprová-lo. O hash transmitido é calculado dos bytes recebidos e conferido. A referência inteira é persistida no journal e participa do fingerprint existente, sem alterar algoritmo/ordem de campos externos ou UUID por cadastro/posição. Após prepared, trocar conteúdo/referência/formato é recusado; unicidade e CAS impedem duplo POST concorrente. Prepare sem linha não constitui reserva durável.

Novo limite local de 4.000.000 bytes decimais, inclusive. Content-Length, se presente, é validado; a leitura real impõe o mesmo teto e confere o total declarado. Ausência de comprimento não libera limite. Corpos vazios, incompletos, com erro, hash divergente, formato/assinatura/estrutura/resolução incompatíveis são recusados antes da criação de nova linha prepared. Cancelamento/deadline encerram leitura e liberam o reader. Autorização/contexto precedem a leitura; a camada anterior do runtime/proxy pode ter recebido bytes antes de chamar o handler.

Os bytes locais convergem para o mesmo MediaImage, validador estrutural, nome por hash, construtor JSON/Base64, upload Magazord, validação de resposta/ID, persistência e associação POST do Filho já existentes. Não há segundo upload, nova função Vercel ou armazenamento intermediário. Preservados teto legado de 5 MiB, 16 milhões de pixels, orçamento de 28 segundos e timeouts de cada fase. Não se aumentou memória/duração nem se usaram recursos beta. Buffers, Base64 e JSON têm custo transitório; não foi medido pico de memória nem capacidade remota.

uploaded e linked dispensam novo corpo; associação/status seguem JSON e media_id. upload_started/link_started locais bloqueiam reenvio e exigem revisão; status permanece consultivo. Falha antes do POST não vira resultado remoto incerto; prepared permite retry seguro com os mesmos bytes. A resposta antiga do upload legado em link_started foi preservada, sem repetir upload/link. O frontend futuro precisa guardar Blob transmitido e referência congelados: recompressão diferente não substitui silenciosamente operação reservada. Não foi implementado reset ou reconciliador.

### Testes e verificações

Node 24.23.0 local, preload tests/helpers/noNetwork.mjs; Auth, journal, Storage, origens externas e Magazord totalmente simulados, fixtures locais. Sem instalação ou rede real. Seleção final em tests/localPhotoTransport.test.mjs, magazordMediaFlow.test.mjs, magazordMedia.test.mjs, magazordMediaImage.test.mjs, magazordIsolation.test.mjs e mfaSecurityGaps.test.mjs: 194 executados, 193 aprovados, uma falha, zero cancelados/ignorados. Dentro desse total, os 51 testes novos passaram; os outros 142 aprovados são regressões existentes. Não se acumularam execuções intermediárias.

Cobertura nova: três formatos, exatamente 4.000.000 bytes, excesso declarado/real, ausência/inconsistência de tamanho, vazio/stream quebrado/cancelado, MIME/formato/estrutura/pixels/hash, UUID/metadados, sessão/MFA/perfil/loja/ator/origem/cadastro, operação/posição, concorrência, troca de conteúdo em reserva, estados resolvidos/incertos sem releitura, falha pré-POST/retry prepared, resultado remoto perdido, sequência positiva/negativa, JSON e dispatcher. Regressões existentes preservam fontes externas, Storage legado, payload/associação e isolamento.

Falha preexistente comprovada neste checkout: tests/mfaSecurityGaps.test.mjs:152, comparação textual do predicado Storage com CRLF contra expectativa LF. Teste e seus insumos supabase/setup/mfa_storage_baseline.json, mfa_storage_read_predicate.sql e mfa_storage_insert_predicate.sql estão sem diff perante HEAD. Não é regressão do transporte; não foi alterada. Não foi apresentada como um dos onze casos bibliográficos legados conhecidos, que não foram executados/corrigidos. A suíte geral não foi repetida.

TypeScript: node node_modules/typescript/bin/tsc --noEmit, exit 0. Build: node node_modules/vite/bin/vite.js build --outDir dist/qa-stage53, exit 0; 2.077 módulos, 16,03 s. Saída ignorada. Avisos preexistentes de chunk grande e importação estática/dinâmica compartilhada permanecem. O build frontend não é homologação do backend remoto; o handler foi compilado e exercitado nos testes esbuild. git diff --check aprovado, com arquivos novos conferidos sem staging.

### Arquivos, funções e intervalos

- shared/localPhotoTransport.ts: 1–9, LOCAL_PHOTO_MAX_BYTES e parseLocalPhotoReference (novo).
- server/localPhotoTransport.ts: 1–65, LocalPhotoError, localPhotoMetadata e readLocalPhoto (novo).
- server/magazordMedia.ts: 1–2, 27, 147–153, 173–179, 198–206, 227, 308–312, imports/exactReference/createMagazordMediaFunction; entrada/convergência/cancelamento.
- tests/localPhotoTransport.test.mjs: 1–222, fixture e 51 testes novos.
- docs/FASE_5_3_TRANSPORTE_BINARIO.md: documento novo completo, 16 seções; contrato, decisões, evidências, limites e dependências da próxima subetapa.
- RELATORIO_CODEX.md: esta seção acrescentada ao final; histórico e documentos anteriores preservados.

### Limitações e encerramento

Backend pronto para avaliação e planejamento da Fase 5.4, com ressalva explícita do adaptador Vite. Integração File/Blob, processamento quando necessário, envio automático individual/sequencial, reseleção e liberação após linked ainda dependem de autorização. Não foram implementados frontend, transporte operacional no formulário, histórico sem binário, retirada de Storage, limpeza legada ou reconciliação. Perda de Blob antes da confirmação continua limitação a tratar no cliente. Não houve teste de latência/memória/buffering remotos, upload real ou confirmação visual de ordem/capa.

Estado final: mesmo HEAD/branch, índice vazio; server/magazordMedia.ts e este relatório rastreados modificados; quatro novos arquivos desta fase (helper servidor, contrato compartilhado, testes e documento), além dos cinco documentos não rastreados anteriores. Nenhuma alteração em src, APIs/dispatcher, SQL, configuração, credenciais, outros testes ou worktrees. Não houve operação Supabase/Magazord/API bibliográfica, upload/exclusão real, commit, push ou deployment. Pesquisa/concatenação, formulário, Storage legado, produção e Preview preservados. Aguardar avaliação Skynet e autorização do responsável.


## Fase 5.4 — processamento adaptativo isolado de fotografias no navegador

### Ambiente, preservações e arquitetura

Confirmados worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3 e HEAD b6fa2e9426fefdb1d62931d3beb888dd0be7a97d; índice vazio. Preservadas integralmente as alterações locais e a documentação da Fase 5.3, além das etapas anteriores. Consultados auditoria de mídia, documentação/contrato/transporte 5.3, validador servidor e imageUrls. Nenhuma consulta externa.

Criado módulo não importado pela UI: prepareLocalPhoto recebe Blob/File e AbortSignal opcional. Separa inspeção de contêiner/raster, recursos nativos e estratégia adaptativa. Devolve Blob, formato/MIME efetivos, tamanhos, resoluções, dois hashes, referência local, flags preserved/processed e motivos. O resultado e seus metadados são congelados para futura reutilização; não existe envio, fila, persistência ou recuperação de operação.

O teto de bytes e parser são os existentes em shared/localPhotoTransport.ts. O literal de 16 milhões de pixels do validador foi extraído para shared/mediaImageLimits.ts e importado por cliente/servidor, sem mudar valor ou regra. É a única alteração no validador da Fase 5.3; o transporte/journal permanece intacto. O módulo não importa Node/Storage; bundles de testes para navegador confirmam que não exige Buffer/zlib. A inspeção cliente não substitui a validação autoritativa do servidor.

### Preservação, adaptação e privacidade

Calcula SHA-256 original antes de transformação. Valida formato/MIME, contêiner, CRC e raster PNG por DecompressionStream, além da abertura/dimensões pelo decoder nativo. Original conforme e sem necessidade de orientação/privacidade retorna o próprio Blob byte a byte, com hashes iguais e sem Canvas. Não existe teto arbitrário de maior lado para fotos já conformes, ampliação, recorte, filtro ou mudança do original no computador.

Quando necessário, usa uma única fonte decodificada original, orientada nativamente, em todas as tentativas. Primeiro aplica apenas redução proporcional necessária ao teto de 16.000.000 pixels; tenta PNG lossless ou JPEG/WebP em 0,95/0,92/0,88 conforme formato/transparência; encerra assim que há saída válida até 4.000.000 bytes. Sem sucesso, reduz maior lado 15%, preservando proporção, até o menor entre 1.600 e o maior lado inicial, com no máximo 12 escalas. Não recomprime uma tentativa anterior nem reduz qualidade abaixo de 0,88; impossibilidade gera erro claro. Os parâmetros são conservadores, não certificado de qualidade visual.

Transparência potencial restringe saídas a PNG/WebP; JPEG não é solicitado, evitando achatamento/fundo preto. Encoders sem suporte efetivo são detectados pelo MIME/bytes de saída, e alternativas compatíveis são tentadas. Toda saída tem formato, dimensões, tamanho e segmentos de metadados conferidos novamente.

EXIF tem leitura mínima de orientação TIFF 1–8, sem editor ou dependência nova. createImageBitmap usa imageOrientation:from-image; Image.decode é fallback nativo. Não se aplica rotação dupla; eixos decodificados devem corresponder à orientação esperada. Metadados EXIF/XMP/IPTC/COM/APP não essenciais, texto PNG e chunks pessoais WebP exigem processamento mesmo abaixo dos tetos. Saída que ainda contenha os segmentos identificados é recusada. Isso não certifica ausência universal de dados pessoais em pixels/esteganografia nem que encoder real já foi homologado. Metadados técnicos permitidos podem permanecer; cores/perfis dependem do navegador.

Referência local-photo:v1:<original-sha256>:<jpg|png|webp>:<transmitted-sha256> validada pelo parser 5.3. Hash transmitido é do Blob efetivo, não de uma recompressão futura. A resolução original informada é a codificada antes de EXIF; a preparada é orientada. O futuro gerenciador deverá manter Blob/referência retornados congelados durante tentativas seguras.

### Memória, cancelamento e limitações nativas

Web Crypto, File/Blob, createImageBitmap/Image, OffscreenCanvas/Canvas e DecompressionStream nativos; nenhuma dependência ou persistência adicionada. Uma preparação por instância; chamada concorrente recebe erro de ocupação, sem fila de upload. ArrayBuffer original e chunks PNG são desligados após hash/validação. ImageBitmap fecha em finally; fallback limpa src/revoga Object URL; Canvas volta a 1×1 mesmo em erro. O Blob final fica com o chamador.

AbortSignal é verificado entre etapas e após operações assíncronas; raster PNG cancela reader. APIs de hash/codec não são uniformemente canceláveis: resultado tardio é descartado e recursos liberados após resolverem, mantendo o bloqueio de preparação até lá. Não se promete interrupção imediata do codec. Memória de original/decoder/Canvas pode coexistir; não houve medição nem limite adicional inventado para resolução conforme. Fotos extremas continuam sujeitas aos limites do dispositivo/navegador.

### Testes e resultados

Node local 24.23.0, preload tests/helpers/noNetwork.mjs. Novos testes prepareLocalPhoto.test.mjs: 43 aprovados. Hash, parser, CRC, inflate Web Streams no Node e validação de saídas pelo backend são reais; decodificação, Canvas, DOM e createImageBitmap são mocks. PNGs de alta resolução têm raster sintético real; algumas fixtures JPEG de dimensões alteradas são exclusivamente de contrato com decoder mockado. Nenhum navegador real nem avaliação visual foi executado; mocks não comprovam orientação visual, qualidade, legibilidade, cores ou comportamento real de encoder.

Cobertura: JPEG/PNG/WebP preservados, hashes/referência, teto exato e excesso, resolução 16.004.000 pixels em arquivo pequeno, vazio/corrompido/MIME/formato, proporção/sem ampliação, orientações 2–8, transparência, saída dentro dos limites, erro de decoder, cancelamento durante decode/encode, liberação de bitmap/URL/Canvas, MIME fallback, metadados remanescentes recusados, impossibilidade com tentativas finitas e exclusão de concorrência. O arquivo de teste com exatamente 4.000.000 contém metadados e é processado por privacidade, sem motivo size; não foi apresentado como foto real desse tamanho preservada.

Seleção principal: tests/prepareLocalPhoto.test.mjs, localPhotoTransport.test.mjs, magazordMediaImage.test.mjs, magazordMediaFlow.test.mjs, magazordMedia.test.mjs, curitibaGallery.test.mjs, amazonGallery.test.mjs e googleBooksCovers.test.mjs: 256 aprovados, zero falhas/cancelados/ignorados, incluindo 43 novos e as 51 regressões de transporte 5.3.

Seleção adicional com --test-name-pattern em postHomologation.test.mjs para referências, principal/adicionais, seleção manual, File, upload/Storage privado, deduplicação, falha parcial e snapshots: 16 executados, 15 aprovados e uma falha preexistente. A asserção em tests/postHomologation.test.mjs:298–301 espera validação vazia para cadastro sem categoria; a regra existente retorna erro obrigatório de categoria. Teste e fontes draft/imageUrls/formulário estão sem alterações perante HEAD e não importam o novo módulo. Não foi corrigida nem se refez investigação dos onze casos históricos. A falha CRLF/LF do teste estático MFA/Storage não foi reexecutada e permanece documentada.

Total das seleções finais distintas: 272 executados, 271 aprovados e uma falha preexistente. Não se somaram execuções intermediárias. Suíte geral/demais casos legados não executados. TypeScript: node node_modules/typescript/bin/tsc --noEmit, exit 0. Build: node node_modules/vite/bin/vite.js build --outDir dist/qa-stage54, exit 0; 2.077 módulos, 10,52 s. Saída ignorada e avisos anteriores de chunk grande/importação estática-dinâmica preservados. Build não ativa módulo sem import na UI; os testes fizeram bundle separado para navegador. git diff --check aprovado e arquivos novos conferidos sem staging.

### Arquivos, funções e intervalos

- shared/mediaImageLimits.ts: 1–2, MEDIA_IMAGE_MAX_PIXELS (novo).
- server/magazordMediaImage.ts: 1 e 6, importação/alias da constante; validação sem mudança de comportamento.
- src/utils/localPhotoStructure.ts: 1–141, tipos/CRC/orientation/inspectLocalPhoto/validatePhotoPng (novo).
- src/utils/localPhotoBrowser.ts: 1–37, tipos e photoBrowser.hash/decode/encode (novo).
- src/utils/prepareLocalPhoto.ts: 1–88, PreparedLocalPhoto/createLocalPhotoPreparer/prepareLocalPhoto (novo).
- tests/prepareLocalPhoto.test.mjs: 1–169, fixtures e 43 testes (novo).
- docs/FASE_5_4_PROCESSAMENTO_LOCAL_IMAGENS.md: documento novo completo; arquitetura, contrato, estratégia, limites, evidências e roteiro visual.
- RELATORIO_CODEX.md: esta seção acrescentada ao final, sem reescrever o histórico.

### Prontidão e estado final

Módulo pronto para revisão e planejamento da Fase 5.5. Permanece pendente homologação visual em navegador real: capa, contracapa com texto pequeno, lombada, conservação e alta resolução, comparando original/preparado em tamanho, resolução, orientação, cor e legibilidade. Roteiro documentado, incluindo transparência/GPS de teste e EXIF 2–8, sem criar sistema permanente de comparação. PNG depende de DecompressionStream; codecs/Canvas/Web Crypto dependem do navegador. A limitação do adaptador Vite permanece.

Nenhuma integração operacional iniciada, fila/recuperação/journal alterados, upload legado removido, arquivo original/legado excluído ou binário persistido. Pesquisa, concatenação, fontes externas, formulário, timeouts, configuração, credenciais, SQL/RLS e dependências preservados. Nenhuma consulta real Supabase/Magazord/API, upload, commit, push, deployment ou alteração de produção/Preview/outros worktrees.

Estado final: branch/HEAD mantidos e índice vazio. Esta fase acrescenta seis arquivos novos (constante, três módulos cliente, testes e documento) e modifica somente este relatório e a importação da constante no validador; alterações e documentos anteriores permanecem. Aguardar avaliação e autorização antes de integrar ou publicar.


## Fase 5.5 — fila sequencial e recuperação de operações de mídia (retomada e encerramento)

Em 05/12/2026, conferidos worktree C:/Desenvolv/isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3 e HEAD b6fa2e9426fefdb1d62931d3beb888dd0be7a97d; índice vazio. Implementação/testes 5.5 já estavam gravados; documento 5.5 ausente e relatório encerrado na 5.4. Preservadas todas as alterações anteriores. Nesta retomada foram escritos somente docs/FASE_5_5_FILA_ENVIO_RECUPERACAO.md e este acréscimo, sem reimplementar ou alterar código/testes.

### Entrega preservada

createMediaQueue em src/services/mediaQueue.ts (1–189) prepara fotos serialmente, congela referência/metadados, preserva ordem principal/adicionais e executa status → upload seguro → associação → linked antes da próxima posição. Cliente src/services/magazordMedia.ts (1–75) ganhou photo/signal/isCurrent e MediaRequestError, usando Blob application/octet-stream no endpoint existente; demais ações continuam JSON. Handler/journal/CAS das fases anteriores permanecem o caminho único. tests/mediaQueue.test.mjs (1–310) contém os 47 testes finais. Nenhum componente importa/instancia a fila; ativação operacional permanece pendente.

Recuperação consulta journal; uploaded associa sem bytes, linked não repete operações, upload_started/link_started bloqueiam repetição. Reseleção exige mesmo hash original e mesma referência/hash transmitido após preparo. Snapshots exportam somente metadados, sem Blob/bytes/Base64/token; persistência é callback opcional, ainda sem integração com UI/sessão. Cancelamento não comprova interrupção remota; contexto/geração impedem respostas tardias e próximas escritas. Recursos internos são liberados após linked/descarte. Cinco selecionados e três linked são partial; complete exige todos linked, empty não é conclusão. O indicador não certifica conclusão comercial.

### Verificações e evidências reaproveitadas

Recuperados logs locais %TEMP%/isbn-stage55-{new-tests,tests,build,tsc-initial}.log e sequência de comandos/edições da transcrição local anterior. O resultado intermediário informado de 45 testes aprovados é correto; após ele foram acrescentados dois casos. A seleção final comprova 47 novos aprovados, incluindo preparação 5.4/cliente/handler/associação, falha pré-POST e rejeição de hash forjado. Seleção completa: mediaQueue, localPhotoTransport, prepareLocalPhoto, magazordMediaFlow, magazordMediaImage, magazordMedia, magazordIsolation e mfaSecurityGaps: 284 executados, 283 aprovados, uma falha, zero cancelados/ignorados (47 novos + 236 aprovações de regressão). Não somar execuções intermediárias. Nenhum desses testes foi repetido nesta retomada.

Única falha preexistente: tests/mfaSecurityGaps.test.mjs:152, comparação CRLF/LF no contrato estático Storage, já documentada na 5.3. Teste e três insumos SQL/JSON continuam sem diff perante HEAD. Sem correção de legado ou nova execução geral. Auth/journal/fontes/Magazord simulados; codecs/Canvas mockados. Não se afirma homologação visual ou externa.

Build anterior comprovado: dist/qa-stage55, 2.078 módulos, 13,55 s, avisos anteriores de chunk grande/importação compartilhada. Reaproveitado sem repetição: após o build houve somente limpeza semântica neutra de espaços/flag sem uso e adição de testes; a seleção final recompilou os módulos exercitados. Não se afirma build novo posterior. Logs não têm manifesto de hashes; sequência/datas/conteúdo sustentam reaproveitamento, sem prova criptográfica retroativa. Hashes atuais estão no documento 5.5.

Primeiro TypeScript interrompido por heap comprovado; logs posteriores vazios não provavam aprovação. Verificação pendente concluída nesta retomada: node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit, Node 26.13.0, exit 0, sem diagnósticos. Heap ampliado somente no processo; nenhuma configuração permanente alterada. git diff --check aprovado e novos arquivos conferidos sem staging. Manifesto local antes/depois confirma preservação de todos os arquivos anteriores, exceto o acréscimo autorizado ao relatório.

### Limites e estado final

Documento 5.5 detalha contratos, recuperação, progresso, memória e evidências. Persistem limitação do adaptador Vite (4.096 bytes/despacho sem binário), dependência de metadados e recompressão idêntica para recuperar Blob perdido, coexistência dos Blobs preparados em memória e ausência de testes reais de navegador/plataforma/serviços. Integração operacional/gate e homologação visual permanecem pendentes de autorização.

Branch/HEAD e índice vazio preservados. Alterações anteriores 5.3/5.4 mantidas; nesta retomada somente documento novo 5.5 e relatório atualizado. Nenhuma operação externa, alteração Supabase/Magazord/SQL/RLS/credenciais/dependências/configuração permanente, commit, push, deployment ou mudança em produção/Preview. Fase 5.5 encerrada técnica e documentalmente no escopo local, com ressalvas explícitas. Fase 5.6 não iniciada. Aguardar avaliação da Skynet e autorização do responsável para prosseguir.


## Fase 5.6 — ativação do fluxo sustentável de mídia

Em 05/12/2026, worktree C:/Desenvolv/isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD inicial d60532f193ba78d0f4d9967fe1090f6649ffe203 e índice vazio; estado inicial limpo. Tags anotadas dos checkpoints bibliográfico b6fa2e9 e infraestrutura 5.5 d60532f preservadas. Implementação exclusivamente local autorizada no pedido anexado.

### Alterações e pontos de integração

A seleção e revisão habituais usam agora createLocalPhotoSession/useLocalPhotoSession e o preparador 5.4, sem inserir Blob/File no draft. Prévia é temporária; capa/ordem/remoção e referências externas/legadas preservadas. ImagesSection.confirmPhotos confirma somente a seleção em memória. MagazordExistingMedia reutiliza ImagesSection para JPEG/PNG/WebP, bloqueia prévias pendentes e congela a seleção ao iniciar a fila. uploadLocalBookImage foi desativado antes de qualquer acesso ao serviço; nenhum caminho .upload( permanece em src para fotos novas. Download/leitura do bucket legado mantidos, sem exclusão ou alteração de RLS.

MagazordMedia conecta createMediaQueue ao fluxo real existente: uma confirmação inicia status/upload/associação sequenciais, um Blob por requisição binária individual, avançando somente após linked e liberando seus recursos. Clientes/handler/journal/CAS 5.3/5.5 permanecem o mecanismo único. restoredPhoto é um adaptador opcional mínimo para reaproveitar a mesma foto transitória de uma seleção restaurada; não altera reserva/referência e mantém consulta autoritativa antes da escrita.

MagazordRealRegistration preserva snapshots de metadados/diagnóstico antes da criação e só permite Continuar para outro livro após todas as posições linked. Criação, preço, estoque, bibliografia e SEO conservam seus estados. validateRegistrationDraft exige imagem principal em NOVO/USADO/sem ISBN e até vinte posições; não há truncamento silencioso da seleção real. Progresso distingue preparação/envio/associação, falha recuperável, incerteza e reseleção; cinco/três é partial.

Metadados ficam no mecanismo sessionStorage existente, sem fotos, Base64, prévias ou tokens. Restauração respeita também seleção v1 congelada. uploaded/linked não repetem upload; estados incertos bloqueiam; reseleção exige hashes original/transmitido idênticos. Sessão, contexto e geração impedem resultados tardios; renovação da mesma sessão conserva fotos, substituição de sessão as libera. Aviso de saída informa a natureza transitória dos Blobs. Histórico guarda referências/metadados e não tenta renderizar local-photo como URL; leitura legada mantida. Diagnóstico no details do painel development inclui posição, formatos, bytes, resoluções, preservação/processamento/motivos, estado journal/linked e liberação, sem logs sensíveis.

Mapa de arquivos/funções/linhas: localPhotoSession.ts 1–42; useLocalPhotoSession.ts 1–25; operationalMedia.ts/captureMediaSelection 1–17; ImagesSection.tsx 1–145,148–171,200,284–299; ProductRegistrationForm.tsx 1,98,315–317,465–466; MagazordMedia.tsx 1–105; MagazordExistingMedia.tsx 1–93; MagazordRealRegistration.tsx 1–3,21–70,92–106; mediaQueue.ts 17,51,66–68; imageUrls.ts 1,19–54,106–109; draft.ts 232–233; registrationSnapshot.ts 1,26; RegistrationImage.tsx 1–7,22–44; SearchHistoryGroup.tsx 1,97; tests/sustainableMediaUi.test.mjs 1–176. Caminhos completos e responsabilidades no novo docs/FASE_5_6_ATIVACAO_FLUXO_SUSTENTAVEL_MIDIA.md.

### Validação final e limites

Node 26.13.0 disponível, preload tests/helpers/noNetwork.mjs; fixtures e serviços/DOM/codecs mockados. Novo sustainableMediaUi: 29 aprovados. Seleção final de doze arquivos (novo + mediaQueue, localPhotoTransport, prepareLocalPhoto, magazordMediaFlow, magazordMediaImage, magazordMedia, curitibaGallery, amazonGallery, googleBooksCovers, bibliographicLookup e titleBibliographicIntegration): 411 executados/aprovados, zero falhas/cancelados/ignorados; 29 novos + 382 regressões. Integração cliente/handler 5.5 e limites/transporte 5.3/5.4, pesquisa e galerias incluídos. Não somar execuções intermediárias.

TypeScript final: node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit, exit 0, sem diagnósticos; heap somente no processo. Build final: node node_modules/vite/bin/vite.js build --outDir dist/qa-stage56, exit 0; 2.086 módulos, 12,05 s, saída ignorada. Avisos preexistentes de chunk grande/importação estática-dinâmica permanecem. git diff --check aprovado, novos arquivos conferidos sem staging. Nenhum teste real de navegador/plataforma/Magazord ou suíte geral executado. Suítes históricas que esperam Storage, cadastro sem imagem ou confirmação manual por posição não foram re-homologadas integralmente; não são prova do contrato novo. Falhas legadas registradas nas fases anteriores não foram corrigidas nem apresentadas como falhas desta seleção.

Vite permanece incompatível com mídia binária: middleware limitado a 4.096 bytes e despacho sem mídia; nenhuma mudança ou inferência de falha Vercel. Proposta mínima para autorização futura documentada: somente rota de mídia, handler existente, cabeçalhos controlados, leitura limitada e demais despachos/auth preservados. Também permanecem pendentes qualidade/orientação/cores/legibilidade em navegador real, recursos do dispositivo, latência/cancelamento remoto e confirmação de ordem/capa real. A recuperação depende dos metadados e da reprodução exata dos bytes; não existe reconstrução universal.

### Encerramento

Criado docs/FASE_5_6_ATIVACAO_FLUXO_SUSTENTAVEL_MIDIA.md com fluxo, remoção do Storage, contratos, linhas, progresso/conclusão, recuperação, histórico, diagnóstico, testes, limitações e roteiro documental 5.7. Prontidão local para revisão e eventual publicação exclusiva na Preview, condicionada à aprovação do responsável e à homologação subsequente; sem atestar funcionamento remoto.

Mesmo HEAD/branch/tags e índice vazio, alterações locais desta fase. Pesquisa/concatenação bibliográfica, backend/dispatcher, preparador/limites, SQL/RLS/migrations, credenciais/configuração permanente e legado preservados. Nenhum commit, push, deployment, operação externa Supabase/Magazord, exclusão de objetos/bucket ou alteração produção/Preview. Fase 5.6 encerrada localmente; Fase 5.7 não iniciada. Aguardar avaliação e autorização antes de publicar ou prosseguir.

## Fase 5.7.1 — investigação da rejeição de fotografia local (05/12/2026)

### Resultado e escopo

Falha reproduzida e causa comprovada no commit `ebc16275a0aba4284aa6652a75519367fa20d355`, branch `feature/magazord-homologacao-etapa3`, worktree `C:\Desenvolv\isbn-magazord-investigacao`. O preparador rejeita o perfil de cor sRGB técnico gerado pelo encoder nativo: APP2/ICC_PROFILE no JPEG e ICCP no WebP. O booleano `metadata` mistura esses perfis com metadados que devem ser removidos por privacidade; a verificação final exige `metadata === false` e descarta todas as saídas, apesar de válidas e dentro dos limites. A mensagem sobre limites/qualidade é o erro genérico após esgotar as tentativas, sem avaliação específica de qualidade visual.

Somente investigação e esta atualização documental. Nenhum código-fonte/teste/limite/arquitetura alterado; nenhuma suíte completa, commit, push, deployment ou operação em serviços externos. A Preview não foi acessada: a reprodução usou os módulos locais desse mesmo commit, sem autenticação, API da aplicação ou upload. Não foi refeito o percurso visual completo na Preview.

### Reprodução real e integridade

Entrada lida diretamente de `C:\Users\Silveira\Downloads\capa_hp6-2-convertida.jpg`, sem cópia da fotografia no repositório: 183.971 bytes, JPEG, 1000 × 1000, orientação 1, opaco. SHA-256: `13b763fa39ed7099f6b38b9947a3018ca246ff3c8860e1339e50cbef6e8d8fa5`. Comparação dos bytes e data de modificação antes/depois confirmou integridade.

Harness temporário fora do repositório: esbuild empacotou em memória os módulos originais; Playwright executou os navegadores instalados, headless, com perfil isolado: Chrome `158.0.8127.108` e Edge `158.0.4370.61` (ambos Chromium). Página de origem loopback atendida integralmente por interceptação local; demais requisições bloqueadas. Na reprodução instrumentada, a única requisição observada por contexto foi o documento local; nenhum Fetch/XHR ou endereço externo. Bytes da fotografia e saídas ficaram em memória; os JSONs temporários guardam fatos estruturais, sem raster/Base64. Não se afirma auditoria de todo o tráfego interno do processo do navegador.

Reprodução com três caminhos por navegador: (1) createImageBitmap + OffscreenCanvas/convertToBlob, (2) createImageBitmap + HTMLCanvasElement/toBlob, (3) Image.decode + HTMLCanvasElement/toBlob, desabilitando apenas as APIs superiores para selecionar os fallbacks originais. O adapter instrumentado delegou ao decoder/encoder/hash reais, sem substituir codecs por mocks. Uma execução adicional no Chrome com `createLocalPhotoSession()` padrão, sem adapter instrumentado, confirmou a mesma mensagem e ausência de Blob na sessão.

### Inspeção da entrada e processamento obrigatório

`inspectLocalPhoto` aceitou a estrutura original: `{format:'jpg', width:1000, height:1000, alpha:false, orientation:1, metadata:true}`. Segmentos: APP0/JFIF válido; APP1/Exif no offset 20, comprimento declarado 614 (612 bytes de payload); APP1/XMP no offset 636, comprimento 477 (475 de payload = 29 de identificador + 446 de conteúdo); tabelas JPEG, SOF0, SOS e EOI completos. Não há APP2/ICC no original.

O único motivo de processamento é `metadata`, pelos APP1. Não há excesso de bytes ou pixels nem necessidade de orientar/redimensionar. A decodificação nativa confirma 1000 × 1000 em todos os caminhos. `firstLongest = minimumLongest = 1000`: há uma rodada de resolução, seis tentativas, sem redução posterior, por desenho do piso de resolução, não por erro no cálculo de dimensões.

### Saídas efetivas e motivo de cada rejeição

Os dois navegadores produziram os mesmos tamanhos abaixo. Todas as saídas têm MIME correspondente aos bytes, estrutura aceita, 1000 × 1000, orientação 1, sem EXIF/XMP, e `metadata:true` somente pelo perfil de cor. Não houve exceção de encode/inspeção nem falha do teto de 4.000.000 bytes/16.000.000 pixels. Cada uma das 36 saídas das seis execuções instrumentadas foi aceita por `validateMediaImage`, chamado localmente em Node, sem endpoint.

| Formato / qualidade | createImageBitmap + OffscreenCanvas ou Canvas (bytes) | Image.decode + Canvas (bytes) | Causa do descarte |
| --- | ---: | ---: | --- |
| JPEG / 0,95 | 179.581 | 179.408 | APP2/ICC_PROFILE → metadata |
| JPEG / 0,92 | 154.675 | 154.771 | APP2/ICC_PROFILE → metadata |
| JPEG / 0,88 | 134.471 | 134.449 | APP2/ICC_PROFILE → metadata |
| WebP / 0,95 | 159.848 | 158.966 | ICCP → metadata |
| WebP / 0,92 | 124.024 | 123.736 | ICCP → metadata |
| WebP / 0,88 | 96.940 | 96.640 | ICCP → metadata |

JPEG: APP0/JFIF válido seguido de APP2 no offset 20, comprimento declarado 472, payload 470 = identificador ICC_PROFILE de 12 bytes + sequência/total 1/1 + perfil de 456 bytes. WebP: VP8X, ICCP no offset 30 com 456 bytes e VP8; sem EXIF/XMP. As saídas dos caminhos createImageBitmap foram redecodificadas nativamente, confirmando 1000 × 1000. Uma verificação adicional dos fallbacks Image.decode, em ambos os navegadores, confirmou os mesmos tamanhos e a redecodificação nativa de todas as suas seis saídas. Essa repetição corrigiu apenas uma sonda auxiliar do harness, que antes tentava chamar createImageBitmap enquanto essa API estava intencionalmente desabilitada; não houve erro adicional do pipeline.

Controle causal adicional no Chrome: codificar um Canvas sintético preto de 1000 × 1000, sem fotografia ou metadados de entrada, gerou exatamente o mesmo perfil de 456 bytes em JPEG e WebP. SHA-256 do perfil: `12afb4d9953adee0607d347daee5b78b18d6b3cab2d572b88970703f5edb37bc`. Descrição `sRGB`, copyright `Google Inc. 2016`, tags desc/rXYZ/gXYZ/bXYZ/wtpt/rTRC/gTRC/bTRC/cprt. Isso comprova a origem técnica nativa do perfil observado, ausente no original; não autoriza considerar qualquer ICC arbitrário seguro.

### Arquivos, funções e linhas responsáveis

- `src/utils/localPhotoStructure.ts`, `inspectLocalPhoto`: linha 46 marca qualquer JPEG APP1–APP15/COM como metadata, incluindo APP2/ICC_PROFILE; linha 47 aceita apenas a estrutura APP0/JFIF prevista; linha 48 lê orientação EXIF. Linha 109 marca WebP ICCP/XMP como metadata; linha 108 trata EXIF.
- `src/utils/prepareLocalPhoto.ts`, `createLocalPhotoPreparer`: linhas 30–38 inspecionam e definem motivos; 39–43 decodificam/conferem dimensões; 52–63 definem resolução, formatos e qualidades; 65–72 codificam e inspecionam cada saída. Linhas 73–74 descartam por `verified.metadata`; linha 79 encerra a rodada de 1000 pixels. Linha 82 origina literalmente a mensagem relatada. Linha 83 libera o bitmap e o bloqueio.
- `src/utils/localPhotoBrowser.ts`, `photoBrowser`: decode nativo nas linhas 13–23; seleção de Canvas na 26, drawImage na 31, convertToBlob/toBlob nas 33–34. Não remove segmentos após encode; o navegador acrescenta o perfil técnico ao novo contêiner.
- `src/services/localPhotoSession.ts`, `prepare`: linha 22 propaga a rejeição; a criação da prévia por Object URL na 27 nunca é alcançada. `src/components/magazord/ImagesSection.tsx`, `choosePhotos`: linha 120 chama a sessão; 129 recolhe error.message; 131 atualiza a mensagem; 292 a exibe. Isso explica a falha antes da prévia e de qualquer envio.
- `server/magazordMediaImage.ts`, `validateMediaImage`: JPEG 58–86 e WebP 88–107 fazem validação estrutural; linha 104 admite ICCP entre os chunks previstos. O servidor não participa da falha observada; sua aceitação local não comprova upload remoto nem substitui a política de privacidade do cliente.

### Por que os testes anteriores passaram

`tests/prepareLocalPhoto.test.mjs`, fixture nas linhas 32–38: decoder simulado e encoder que retorna JPEG/PNG sintético, sem executar os encoders nativos e sem o perfil ICC emitido por Chromium. O teste das linhas 91–93 verifica rejeição de EXIF reinserido pelo mock, comportamento de privacidade válido, mas não diferencia o perfil técnico. Nos testes dos adapters (125–155), createImageBitmap, OffscreenCanvas, Image e DOM também são mockados; o teste WebP (157–163) usa codecs simulados. Assim verificam contratos/controle de fluxo, não o contêiner real de Canvas. O próprio registro da Fase 5.6 declarava ausência de homologação nativa de navegador; esta evidência fecha uma lacuna dessa validação, sem invalidar as proteções testadas.

### Proposta inicial de correção — SUPERADA pela decisão arquitetural e implementação abaixo

Distinguir metadados privados/desconhecidos de perfil técnico canônico na inspeção das saídas recodificadas. Reconhecer estritamente o perfil sRGB conhecido, validando payload completo (por exemplo, conjunto explícito de perfis canônicos por conteúdo/hash), enquadramento APP2/ICCP, tamanhos e sequência; somente esse caso poderá deixar de causar rejeição na saída. A análise da entrada deve continuar exigindo processamento de ICC arbitrário e de EXIF/XMP. Perfis desconhecidos, payload adulterado, EXIF/GPS, XMP, comentários e demais metadados continuam obrigando processamento ou rejeição conforme o estágio.

Não liberar genericamente APP2/ICCP, não aceitar apenas pelo texto ICC_PROFILE/sRGB, não retirar `verified.metadata` indiscriminadamente e não remover perfil de cor às cegas. Essa opção preserva o gerenciamento de cor do encoder e dispensa alteração de arquitetura, servidor, Storage ou limites. Perfis de outros engines/versões devem ser avaliados explicitamente; a reprodução atual cobre Chromium, não Firefox/WebKit. A implementação final depende de autorização e revisão da política estrita de perfil técnico.

### Regressão recomendada e encerramento

Adicionar teste de navegador real offline com imagem sintética decodificável acrescida de EXIF/XMP, gerada em teste (não a fotografia do operador). Hoje deve reproduzir a mensagem; depois da correção deve preparar/criar prévia, remover metadados privados, manter resolução/orientação e limites, calcular hash dos bytes transmitidos e passar na validação estrutural local do servidor. Cobrir OffscreenCanvas e Canvas; verificar JPEG e WebP nativos, exercitando WebP mesmo quando JPEG passar primeiro. Incluir casos negativos de perfil apenas com assinatura correta, conteúdo extra/adulterado, ICC desconhecido, EXIF/GPS/XMP/COM reinseridos e estruturas inválidas. Preservar testes unitários de privacidade e limites existentes.

Não foram criados testes nem implementada correção. Scripts/evidências de investigação ficaram somente no diretório temporário do sistema (`isbn-571-investigate.mjs`, `isbn-571-evidence.json`, `isbn-571-control.mjs`, `isbn-571-control.json`, `isbn-571-fallback.mjs`, `isbn-571-fallback.json`); não contêm arquivo de fotografia salvo. Aguardar autorização antes de corrigir.


## Fase 5.7.1 — correção autorizada e simplificação da política (05/12/2026)

### Resultado

Implementada localmente a decisão do responsável: preservar arquivos válidos/decodificáveis dentro dos limites, independentemente da presença isolada de EXIF/XMP/ICC. A proposta anterior de catálogo sRGB por hash foi abandonada, sem implementação. Somente tamanho, resolução, orientação operacional ou remoção de metadados pessoais explicitamente solicitada exigem processamento.

Na interface, aviso breve sobre localização/metadados pessoais e uma opção desmarcada por padrão para as próximas fotos. A escolha é capturada uma vez por lote antes de preparar os bytes e congelar referência/hashes; não modifica seleções anteriores. A remoção usa o Canvas existente e verifica ausência dos blocos pessoais/opacos conhecidos. APP2/ICC_PROFILE, iCCP PNG e ICCP WebP são tratados como perfis técnicos, sem catálogo, hashes autorizados ou parser semântico de perfis.

### Arquivos, funções e intervalos atuais

| Arquivo | Funções/linhas | Mudança |
| --- | --- | --- |
| src/utils/prepareLocalPhoto.ts | PhotoPreparationOptions/PreparedLocalPhoto 8–16; createLocalPhotoPreparer 22–88 | Flag removePersonalMetadata=false, motivo metadata condicionado à opção, verificação de blocos pessoais apenas quando solicitada; demais guardas/hashes preservados |
| src/utils/localPhotoStructure.ts | inspectLocalPhoto 30–121, especialmente 47–49, 80, 112–114 | Perfis ICC técnicos deixam de marcar metadata; estrutura/orientação/PNG raster continuam validados |
| src/services/localPhotoSession.ts | createLocalPhotoSession.prepare 18–30 | Passa a escolha antes de criar a referência/prévia; diagnósticos conservam a opção |
| src/components/magazord/ImagesSection.tsx | estado 51; choosePhotos 113–134; interface 285–307 | Opção única por lote, aviso de localização e recompressão, captura antes do preparo |
| src/services/mediaQueue.ts | metadata/capture 32–48; reselect 171–190 | Campo booleano opcional no snapshot local existente; recuperação usa a escolha anterior, sem alterar hash/fingerprint/journal; snapshot legado sem campo usa a política anterior de remoção |
| tests/prepareLocalPhoto.test.mjs | fixture 32–40; casos de política 172–182 | Testes anteriores de privacidade agora explícitos; default preserva EXIF/textos, aceita metadados em saída sem remoção solicitada, evita encode sem necessidade |
| tests/sustainableMediaUi.test.mjs | teste de privacidade 178–187 | Opção do lote antes do preparo; fotos anteriores permanecem inalteradas |
| tests/mediaQueue.test.mjs | integração 290–303; recuperação 314–320 | Bytes originais no transporte real com serviços simulados; recuperação true/false/legado; manutenção de igualdade dos hashes |
| tests/prepareLocalPhoto.browser.mjs | 1–81 | Regressão nativa offline Chrome/Edge, sintéticos e fotografia opcional lida sem persistir imagem |
| docs/FASE_5_4_PROCESSAMENTO_LOCAL_IMAGENS.md | contrato, política seção 9 e verificação seção 17 | Política vigente, requisitos versus decisões ISBN, reprodução e limitações |
| docs/FASE_5_6_ATIVACAO_FLUXO_SUSTENTAVEL_MIDIA.md | nota inicial | Vincula a integração existente à política atualizada |

Não alterados: localPhotoBrowser, server/magazordMediaImage, constantes 4.000.000 bytes/16.000.000 pixels, transporte binário individual/sequencial, journal/SQL/RLS, fingerprints, pesquisa bibliográfica, Storage, dependências ou arquitetura. Recuperação conserva igualdade exata dos hashes e não cria outra reserva para aceitar bytes divergentes. As regressões confirmam liberação apenas após linked; chamada direta de release também testada no navegador.

### Evidência e testes

Chrome 158.0.8127.108 e Edge 158.0.4370.61, headless, codecs reais, UI ImagesSection/sessão reais com autenticação simulada. Documento loopback interceptado, demais requisições bloqueadas, zero requisições externas observadas no contexto e zero pageerrors; nenhuma operação de serviço. Fotografia real lida de Downloads, sem adição ao repositório.

Ambos: 183.971 bytes preservados byte a byte, nenhuma chamada ao encoder, hashes original/transmitido iguais a 13b763fa39ed7099f6b38b9947a3018ca246ff3c8860e1339e50cbef6e8d8fa5, prévia carregada e confirmação local da seleção. Remoção solicitada: JPEG 179.581 bytes, um encode, prévia carregada, EXIF/XMP ausentes conforme scanner, ICC técnico aceito; hash transmitido 799609891a027fc85066c23710a17394d51f37d1d228b5e544ac2f4af2c4c087. Original físico com bytes/data de modificação intactos.

Sintéticos: preservação de EXIF/GPS/XMP/texto JPEG/PNG/WebP, remoção optativa dos blocos conhecidos, ICC nativo isolado preservado sem encode e retido nas saídas JPEG/WebP; OffscreenCanvas/Canvas/Image.decode; corrupção/MIME divergente/GIF recusados; 4.000.001 bytes readequados; 4001×4000 pixels redimensionados a 4000×3999; EXIF 6 normalizado a 48×64. Inspeção de saídas, hashes e redecodificação nativa; validador estrutural do backend executado em Node aceitou todas as saídas válidas, sem endpoint ou escrita externa.

Comandos finais:
- node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=dot tests/prepareLocalPhoto.test.mjs tests/sustainableMediaUi.test.mjs tests/mediaQueue.test.mjs tests/localPhotoTransport.test.mjs tests/magazordMediaImage.test.mjs: 183 aprovados, zero falhas; 47/30/50/51/5 respectivamente. Seleção pertinente, não suíte completa; não somar execuções intermediárias.
- node tests/prepareLocalPhoto.browser.mjs C:\Users\Silveira\Downloads\capa_hp6-2-convertida.jpg: Chrome e Edge, verificações descritas acima. Sem argumento, gera apenas sintéticos.
- node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit: exit 0, sem diagnósticos.
- node node_modules/vite/bin/vite.js build --outDir dist/qa-stage571: exit 0, 2.086 módulos, 7,82 s, saída ignorada; avisos preexistentes de chunk grande e importação estática/dinâmica.
- git diff --check: aprovado. Novo teste de navegador conferido separadamente, sem staging.

Uma asserção intermediária do mock de upload ainda esperava o JPEG sem metadados; foi atualizada para os bytes originais agora preservados. Não era falha de transporte/journal. A verificação final dos cinco arquivos passou integralmente.

### Requisitos comprovados, decisões e limitações

O contrato Magazord registrado localmente em docs/MAGAZORD_IMAGENS_ETAPA6.md comprova o payload de upload Base64/nome/tipo e associação por media_id. Não há evidência local de exigência de remover EXIF/XMP/ICC; tampouco esta execução local comprova aceitação universal desses arquivos no serviço. Os tetos 4.000.000 bytes/16 milhões de pixels e a normalização de orientação são decisões operacionais do ISBN mantidas por autorização; ausência de metadados pessoais tornou-se escolha optativa do ISBN.

ICC permanece opaco, sem inspeção interna, whitelist por navegador ou certificação de ausência de informação pessoal dentro do perfil. Remoção verifica blocos conhecidos, não esteganografia/conteúdo dos pixels. Recompressão, quando necessária ou solicitada, pode alterar cores/qualidade; original conforme permanece idêntico. A prévia/dimensões não substituem avaliação humana da fidelidade visual. Firefox/WebKit/mobile não testados; Chrome/Edge compartilham Chromium. Recuperação de arquivos processados continua dependente de reproduzir exatamente os bytes congelados; versões de codecs podem divergir.

Somente código/testes/documentação locais e build ignorado. Nenhum arquivo original do operador modificado; fotografia não incluída no repositório. Nenhuma operação externa, upload, retorno ao Storage, commit, push, deployment ou alteração de produção/Preview. Aguardar autorização do responsável antes de publicar a correção na Preview.


## Fase 5.7.2 — resolução ESM no runtime Vercel (05/12/2026)

### Causa confirmada antes da correção

Ambiente conferido: worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 5f230d89943a1f2ecf3865a2431d5aac7a16c892, índice/worktree inicialmente limpos. Log remoto fornecido pela Skynet: deployment dpl_9CKnt4kkALrEwfvCWiRCetf37h2Q, Node 24, POST /api/magazord/registration, request 8v8jn-1796486604571-3a726a8e21c8; ERR_MODULE_NOT_FOUND para /var/task/shared/localPhotoTransport, importado por src/utils/imageUrls.js. Não consultei novamente serviços/logs remotos.

Reprodução local antes de alterar o fonte: o teste nativo existente de inicialização falhou com o mesmo módulo ausente no Node 26.13.0. Reforcei o teste para emitir módulos individualmente com TypeScript, sem esbuild/bundler, e executei no Node 24.22.1 disponível localmente: mesmo ERR_MODULE_NOT_FOUND. O teste conferiu que shared/localPhotoTransport.js estava presente no diretório emitido; portanto a falha é reproduzível mesmo com o arquivo incluído. O especificador sem extensão não resolve esse arquivo no Node ESM. Não foi necessário alterar empacotamento/configuração.

Cadeia do cadastro: api/magazord/registration.ts → server/magazordRegistration.ts → shared/magazordRegistration.ts → src/utils/draft.ts → src/utils/imageUrls.ts → shared/localPhotoTransport. O import sem .js foi introduzido em imageUrls.ts pelo commit ebc16275a0aba4284aa6652a75519367fa20d355 (Fase 5.6), contrariando a convenção .js já usada na cadeia e corrigida anteriormente no commit 9e0834b.

### Correção mínima e alcance

Única alteração de aplicação: src/utils/imageUrls.ts, linha 1, import de parseLocalPhotoReference passa de ../../shared/localPhotoTransport para ../../shared/localPhotoTransport.js. Nenhuma função, assinatura, export, validação ou regra foi alterada.

Rastreamento dos imports executáveis após apagar tipos TypeScript: todos os 12 entrypoints sob api, 80 módulos alcançáveis e 168 imports/reexports/imports dinâmicos relativos literais. Antes da correção havia um único especificador executável sem extensão: o citado acima. Após a correção, todos os 168 usam .js e os alvos fonte existem. Imports exclusivamente de tipos e imports apenas do frontend não foram alterados. shared/localPhotoTransport.ts, shared/mediaImageLimits.ts, server/localPhotoTransport.ts e server/magazordMedia.ts já seguem a convenção correta; não exigiram mudança. Isso cobre as dependências server-side das Fases 5.3–5.7.1, sem corrigir indiscriminadamente imports de navegador não envolvidos.

| Arquivo / função | Linhas | Alteração |
| --- | --- | --- |
| src/utils/imageUrls.ts / import de parseLocalPhotoReference | 1 | Extensão .js explícita |
| tests/magazordRegistrationRuntime.test.mjs / teste de grafo e inicialização | 1–71 | Substitui descoberta/transpilação via esbuild por transpileModule do TypeScript, sem bundle, preservando especificadores; verifica os 12 entrypoints, 80 módulos e 168 imports; inicializa entrypoints reais de cadastro e dispatcher de preço/mídia e factories de cadastro/mídia no Node nativo |
| RELATORIO_CODEX.md | esta seção | Diagnóstico, evidências e limites |

O teste cria somente módulos JS/package.json/runner em diretório temporário exclusivo, verifica o caminho antes de removê-lo e não escreve código compilado no repositório. Não usa tsx, loader com resolução flexível, reescrita de extensões ou import de data URL para inicializar os handlers.

### Validação final

Todas as execuções finais abaixo usaram o Node local v24.22.1 em C:\Users\Silveira\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe, compatível com a versão principal nodejs24.x da Vercel:

- --import ./tests/helpers/noNetwork.mjs --test tests/magazordRegistrationRuntime.test.mjs: 1 aprovado. Em módulos JS separados, cadastro GET responde 405; dispatcher real ?media=1 GET responde 400; factories de cadastro e mídia recebem POST sem autenticação com configuração exclusivamente sintética e respondem 401. Zero chamadas de rede. Importação/inicialização concluídas sem ERR_MODULE_NOT_FOUND.
- --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordRegistration.test.mjs tests/magazordMediaFlow.test.mjs tests/localPhotoTransport.test.mjs: 180 aprovados, zero falhas/cancelados/ignorados; handlers/fluxos com serviços simulados. Não somar execuções intermediárias com falha esperada antes da correção. Total final: 181 testes pertinentes aprovados, sem suíte completa ou repetição da homologação fotográfica.
- --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit: exit 0, sem diagnósticos.
- node_modules/vite/bin/vite.js build --outDir dist/qa-stage572: exit 0, 2.086 módulos, 17,76 s, saída ignorada. Avisos preexistentes de chunk grande e importação estática/dinâmica de Supabase; nenhum erro de build.
- git diff --check: aprovado, sem erros de whitespace.

A regressão nativa de cadastro já existia desde 9e0834b, mas não integrou a seleção de 183 testes da Fase 5.7.1. Os testes empacotados resolvem o import sem extensão durante o bundle; o TypeScript do projeto usa moduleResolution=bundler e o build Vite também não comprova a resolução dos módulos server-side no Node nativo. A nova versão do teste deixa essa fronteira explícita e acrescenta a mídia/dispatcher.

### Preservações e limites

Não alterados preparação de fotografias/política de metadados, limites, regras de negócio, journal/fingerprints, Storage, SQL/RLS, variáveis de ambiente, arquitetura, configuração Vercel ou produção. Nenhuma dependência nova. Nenhuma operação real em Magazord/Supabase, commit, push ou deployment.

A evidência é uma reprodução local com Node 24, TypeScript emitindo módulos separados e handlers reais. Não é execução no artefato remoto da Vercel; a confirmação do runtime hospedado e do preview autenticado depende de publicação/homologação futuras autorizadas. Não foram feitas escritas externas para testar essa hipótese. Aguardar autorização para publicar a correção na Preview.


## Fase 5.7.3 — investigação local do HTTP 409 de mídia (05/12/2026)

### Ambiente e origem das evidências

HEAD 5a316a0433c7ce2be0c57c01de53e83dafbfbb30, branch feature/magazord-homologacao-etapa3, worktree C:\Desenvolv\isbn-magazord-investigacao inicialmente limpo. Evidências remotas fornecidas pelo responsável/Skynet, sem nova consulta externa: deployment dpl_3XCEgTWnw95iRR4HhhNQ5i2vjphv; request Vercel ddrcz-1796487622765-48e87def018f; request diagnóstico ad8c96aa-bc1f-4cba-a72e-143e452eecf3. Produto usado LVP031/LVP031f1, ISBN bibliográfico 9788581050379, preço 16,99 e estoque 1 confirmados pelo operador. Nenhuma reexecução de cadastro/preço/estoque.

### Nome do arquivo e hipótese de conflito

Leitura local do original em Downloads: 183.971 bytes, SHA-256 13b763fa39ed7099f6b38b9947a3018ca246ff3c8860e1339e50cbef6e8d8fa5. O backend usa os primeiros 32 caracteres hexadecimais do hash transmitido + extensão, sem Pai, Filho, usuário, posição ou identificador de operação:

**Nome exato: 13b763fa39ed7099f6b38b9947a3018c.jpg.**

É idêntico ao nome informado para a mídia 96. Como os bytes foram preservados, não há diferença entre hash original e transmitido. A montagem local do payload produziu exatamente 245.403 bytes, coerentes com os logs fornecidos. Arquivo original permaneceu intacto, inclusive data de modificação; fotografia não copiada para o repositório.

A mesma sequência de bytes sempre recebe o mesmo nome, inclusive em outro cadastro/operação. O caminho de imagens externas também usa SHA-256 truncado a 32 hexadecimais. O journal evita repetição por cadastro/posição/fingerprint, mas não implementa deduplicação global ou pesquisa/reutilização de mídia remota pelo conteúdo. Portanto há possibilidade de conflito entre uploads de uma foto já cadastrada SE a Magazord exigir nome único no escopo aplicável. Não é necessário supor colisão criptográfica entre arquivos diferentes para explicar essa hipótese.

**Não comprovado localmente:** que unicidade de nome é a causa exata deste 409; que a mídia 96 veio desta tentativa; que já existia antes dela; que seus bytes são iguais ao original. Nome truncado e semelhança visual não bastam para estabelecer identidade/proveniência. O corpo remoto real do 409 e a regra de unicidade da API não foram fornecidos nem consultados. Limites e metadados também não devem ser declarados causa desse conflito sem evidência.

### Tratamento do 409 e diagnóstico duplicado

Depois de preparar o payload, o backend faz CAS prepared → upload_started. Só prossegue ao POST remoto se uma linha for retornada. Qualquer resposta de upload diferente de HTTP 201 é tratada como resultado incerto, sem reconhecer um media_id, sem associação e sem retornar o diário para prepared. O resultado HTTP local é 409 com código media_outcome_uncertain, mesmo quando o status remoto original é outro: o 409 do cliente é uma classificação do ISBN; o evento upload/http_rejected informa o status remoto efetivamente recebido.

A resposta remota só é lida para diagnóstico se JSON, com limite de 16.384 bytes e prazo limitado. safeRemoteCode aceita somente invalid_file, invalid_image, file_too_large, unsupported_media_type, unauthorized, forbidden e validation_error. Não aceita códigos genéricos de duplicidade/conflito; ignora mensagens livres, URLs, payload e IDs. Não existe retorno automático do ID de uma mídia preexistente no caminho HTTP 409. Isso protege contra exposição de dados, mas o diagnóstico disponível pode não distinguir a causa funcional remota.

Achado adicional comprovado no código e no ensaio: no ramo não-201, return fail(...) lança MediaError dentro do try de upload; o catch captura o próprio erro controlado e emite também outcome=transport, ainda com HTTP 409. Assim, UM POST pode produzir upload/http_rejected e upload/transport. O segundo evento não prova falha de rede nem segundo envio.

### Por que a interface mostra journal: not_started

prepare/status antes do upload retornam stage=not_started quando ainda não há linha no journal. A fila armazena esse último resultado. A reserva e o POST acontecem depois, dentro de uma única requisição de upload; a resposta de erro contém apenas code, sem stage. O cliente lança MediaRequestError, accept não é executado e failure muda activity para uncertain sem atualizar item.stage nem consultar novamente o status. O componente rotula lastKnownStage como “journal”, exibindo o estágio antigo.

Logo, uncertain + not_started não significa que a reserva remota falhou: a interface mostra a última observação anterior ao upload. Ao chegar ao POST, o código já exigiu sucesso do CAS; o estágio esperado depois do 409 é upload_started, salvo alteração posterior que só uma leitura autorizada poderá confirmar. released=false é esperado, pois a foto só é liberada após linked. Não há media_id confirmado ou chamada de associação neste caminho.

### Reprodução local isolada, sem serviços externos

Harness temporário %TEMP%\isbn-573-probe.cjs reutilizou apenas as fixtures anteriores à primeira declaração de teste de tests/mediaQueue.test.mjs; nenhuma suíte foi registrada/executada. Cliente, fila, handler e montagem de payload reais; Auth, banco/journal e Magazord substituídos por serviços em memória, com contexto sintético. Fotografia real apenas lida em memória. Resposta 409 sintética com code=duplicate_filename e data.id=96 foi usada para exercitar o ramo; NÃO representa o corpo remoto real.

Resultado: nome/payload acima; um upload simulado, zero associações; journal simulado upload_started/media_id=null; interface imediatamente uncertain/lastKnownStage=not_started; Blob retido. Uma retomada adicional SOMENTE no simulador consultou o status, passou a mostrar upload_started e manteve exatamente um upload e zero associações. O código desconhecido de duplicidade não apareceu no diagnóstico sanitizado. Reproduzidos os dois eventos http_rejected/transport para o mesmo POST. Nenhum diário real foi consultado/modificado.

### Arquivos, funções e linhas responsáveis

| Arquivo / função | Linhas | Evidência |
| --- | --- | --- |
| server/localPhotoTransport.ts / readLocalPhoto | 61–64 | Confere hash/estrutura; nome pelo hash transmitido truncado |
| server/magazordMedia.ts / getImage | 112–117 | Nome determinístico também para imagens externas/legadas |
| shared/magazordMedia.ts / buildMagazordImageUpload | 23–39 | Envia image.name em nomeArquivo e Base64 em midiaFile |
| server/magazordMedia.ts / handler | 179–196; 207–240 | Identidade/fingerprint por cadastro/posição; not_started virtual; criação/reserva da linha |
| server/magazordMedia.ts / ramo upload/catch | 245–272; 307–309; fail 19 | Trata não-201, descarta confirmação de ID, dois logs, erro local sem estágio |
| server/magazordMediaRuntime.ts / safeRemoteCode | 24–29 | Allowlist restrita de códigos; sem corpo/mensagem remota |
| src/services/magazordMedia.ts / magazordMedia | 46–68 | Erro HTTP lança MediaRequestError sem atualizar estágio |
| src/services/mediaQueue.ts / accept/call/refresh/failure/run | 100–117; 132–137; 155–166 | Guarda último stage recebido; falha após envio vira uncertain; bloqueio após observar upload_started |
| src/components/magazord/MagazordMedia.tsx / diagnóstico | 95–101 | Exibe lastKnownStage com rótulo journal |
| shared/localPhotoTransport.ts; shared/mediaImageLimits.ts; shared/magazordMedia.ts; server/magazordMediaImage.ts | 3; 2; 5; 6–8 | Tetos locais, legado e pixels totais |

### Limites: painel versus contrato da API

| Aspecto | ISBN atual | Evidência do painel fornecida |
| --- | --- | --- |
| Foto local transmitida | Até 4.000.000 bytes, decimal | “4 MB”, unidade exata não demonstrada |
| Fontes externas/legadas e helper de mídia | Até 5.242.880 bytes (5 MiB), decisão existente do ISBN | Não comprova teto de 5 MiB da API |
| Dimensões | Até 16.000.000 pixels totais; sem teto de 2000 por eixo | Máximo 2000 × 2000 (até 4.000.000 pixels) |

Há divergência real de critérios: 4000×4000 ou 3000×1000 podem passar no teto de pixels do ISBN e exceder um eixo do painel. Os documentos locais confirmam payload/201/ID e associação da API, não um limite oficial dessa API de 2000×2000 ou ausência de metadados; a interface do painel pode ter regras próprias. A foto investigada (1000×1000, 183.971 bytes) atende a ambos os critérios apresentados, portanto essa divergência não explica o 409 deste caso. Não foram alterados limites. Proposta: obter confirmação documental da API antes de harmonizar tamanho/eixos, sem inferir equivalência entre painel e endpoint.

### Reconciliação segura proposta — não executada

1. Manter a operação bloqueada; preservar referência/hashes/fingerprint e o cadastro LVP031/LVP031f1 já confirmado. Não reenviar, renomear a foto para contornar o conflito, recriar produto, reiniciar journal ou associar a mídia 96 apenas por semelhança.
2. Após autorização específica, fazer SOMENTE leituras: registro verified e linha de mídia no escopo correto de loja/ator/cadastro/posição, operationId, estágio atual e media_id; dados da mídia 96 no mesmo ambiente, data/origem, associações e evidência de conteúdo. O requestId diagnóstico é randomUUID de mediaRuntime; não é necessariamente o operationId determinístico do journal. O ISBN bibliográfico não substitui o Filho LVP031f1 nesta conferência.
3. Comparar hash completo dos bytes originais remotos se disponíveis, não apenas nome/miniatura. Se a Magazord transformar a imagem, buscar evidência autoritativa de ingestão/proveniência; não inferir igualdade por um hash de variante. Confirmar se a reutilização da mídia 96 para esse Filho é permitida. Identificar, por documentação/corpo de erro/auditoria já existente, a causa remota do 409 sem novo POST de upload.
4. Somente com identidade/permissão comprovadas e NOVA autorização de escrita, planejar reconciliação controlada e auditável da operação existente: vincular o ID confirmado ao estágio uploaded mediante condição sobre estado/fingerprint, sem novo upload; depois usar a associação existente para o mesmo Filho, após conferir se já há relação. Não existe ação de reconciliação no handler atual; não executar PATCH/SQL avulso nem fabricar estado como se houvesse recebido 201. Se a identidade não puder ser comprovada, conservar a incerteza e encaminhar à revisão responsável.

Correções mínimas candidatas, dependentes de autorização: distinguir último estado observado de estado atual no diagnóstico e oferecer consulta explicitamente somente leitura após erro; evitar log transport para rejeição HTTP já classificada; reconhecer apenas códigos de conflito oficiais e seguros, se comprovados. Se unicidade de nome for confirmada, avaliar nome por operação em FUTURAS operações não reservadas ou reutilização explícita de mídia, sem alterar a identidade da tentativa incerta nem adicionar reenvio automático. Nenhuma dessas propostas foi implementada.

Somente este relatório foi alterado. Sem consulta externa, envio real de fotografia, produto novo, exclusão/associação de mídia, modificação do diário, aplicação/configuração/limites, testes completos, commit, push ou deployment. A causa remota exata do 409 e a origem temporal da mídia 96 permanecem pendentes de evidência autorizada. Aguardar autorização para consultas ou correções.


## Fase 5.7.3.2 — Evidências de mídia existente e proposta técnica (2026-12-05)

### Ambiente e escopo

Conferidos antes da edição: worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 5a316a0433c7ce2be0c57c01de53e83dafbfbb30. Apenas RELATORIO_CODEX.md já estava modificado. Este acréscimo preserva integralmente seu conteúdo anterior. Não se trabalhou em isbn-layout-claro nesta fase. Análise exclusivamente local; sem chamadas externas, acesso a credenciais, comparação de arquivos de imagem, novas consultas operacionais, código de aplicação, configuração, upload, associação, alteração do diário, commit, push ou deployment. Skill supabase:supabase consultada para análise das regras locais do diário; nenhuma operação remota.

### Evidências consolidadas e alcance

Evidência manual fornecida pelo operador e Skynet, aceita sem repetir a comparação: Download Original no painel Magazord de homologação produziu 13b763fa39ed7099f6b38b9947a3018c.jpg. Esse arquivo e capa_hp6-2-convertida.jpg têm ambos 183971 bytes e SHA-256 completo 13b763fa39ed7099f6b38b9947a3018ca246ff3c8860e1339e50cbef6e8d8fa5. **Identidade binária comprovada**, superando a pendência histórica de mera igualdade de nome. O nome corresponde aos primeiros 32 caracteres do hash transmitido, com extensão jpg.

Mídia x Produtos apresentou um único vínculo: mídia 96, Pai LVP028, Filho 9788568263259, livro Cidade de Dragões — Legado Ranger II, estoque 1, ativo não. LVP031f1 não consta nos vínculos apresentados. Isso descreve o resultado manual informado; não certifica contrato/paginação da API nem ausência global em outros escopos. Diário LVP031f1 continua upload_started/media_id=null. Pai LVP031/Filho LVP031f1, preço e estoque confirmados, HTTP 409 e diagnóstico frontend desatualizado permanecem como checkpoint anterior.

A igualdade dos bytes não prova que a imagem seja editorialmente correta para LVP031 ou LVP028. Como há vínculo com outro título, a adequação ao livro deve ser confirmada explicitamente antes de aprovar reutilização; não corrigir nem desfazer LVP028 por inferência. Também permanecem não comprovadas a origem temporal da mídia 96 e a regra exata que gerou o HTTP 409. Colisão de nome é hipótese consistente com os dados, não causa contratual demonstrada.

### Capacidades comprovadas e lacunas

| Tema | Evidência local disponível | Limite da conclusão |
| --- | --- | --- |
| Nome determinístico | server/localPhotoTransport.ts:64 e server/magazordMedia.ts:112–117 | Nome usa hash truncado; não substitui SHA-256 completo. |
| Upload | shared/magazordMedia.ts e docs/MAGAZORD_IMAGENS_ETAPA6.md:21–26: POST /v2/site/midia/upload, confirmação 201/status success/data.id | Não há busca prévia ou retorno de mídia existente no 409 implementados. |
| Relação por ID | Helper buildMagazordMediaRelation: POST /v2/site/produto/{pai}/derivacao/{filho}/midia com midiaId; documentação local registra adição e preservação de relações omitidas | Isso não comprova que uma mídia já vinculada a outro produto possa ser compartilhada sem transferência/efeitos laterais. |
| Leitura de relações | GET da mesma rota documentado localmente | Envelope, paginação, ordem/capa e comportamento operacional precisam de validação contratual própria. |
| Busca por nome e original | Não há contrato local suficiente de endpoint, filtro exato, detalhe, paginação ou download original pela API | Não inventar rota/parâmetro nem equiparar operação do painel a uma API pública. |
| Reconciliação | Handler atual só aceita lookup/prepare/upload/link/status; não há ação para adotar ID existente | Requer implementação e autorização específicas; não executar SQL/PATCH avulso. |

As referências oficiais já citadas nos documentos locais não foram abertas nesta fase, por proibição de chamadas externas. O POST aditivo documentado preserva relações omitidas no alvo; preservação do vínculo de LVP028 ao compartilhar a mídia 96 continua condicionada à confirmação da semântica entre produtos. Não usar PUT/DELETE, mover mídia ou alterar seu arquivo/metadados globais.

### Proposta técnica para aprovação — não implementada

1. **Consulta prévia pelo nome.** Após validar/preparar a imagem e calcular hash completo dos bytes que seriam transmitidos, buscar o nome determinístico no mesmo tenant de homologação por uma API de leitura oficialmente confirmada. Resultado apenas inicia a seleção de candidatos. Exigir nome/extensão exatos, paginação completa dentro de orçamento limitado e identidade única comprovada; ausência, múltiplos e leitura incompleta são resultados distintos. Sem contrato/API disponível, manter revisão manual, sem automatizar o painel. Zero candidatos só permite seguir o fluxo normal de upload quando a operação ainda não iniciou e houver autorização de envio; nunca desbloqueia upload_started.
2. **Identidade e compatibilidade.** Confirmar hash completo e tamanho dos bytes originais remotos por mecanismo confiável; digest remoto só vale se sua semântica de original estiver comprovada. Validar formato/MIME efetivo, dimensões, tipo de mídia, plataforma/tipo de uso, ambiente/escopo e permissões. URL retornada não pode virar fetch arbitrário: origem permitida, sem redirecionamento, limites de bytes/tempo e sem vazamento de autenticação. Conferir adequação editorial e ordem/capa. Para a mídia 96, reaproveitar a evidência manual já obtida; não repetir a comparação nesta fase nem em etapa futura sem fato novo que invalide a evidência. Nome ou ID recebido em erro remoto não basta.
3. **Reutilização futura.** Habilitar apenas após comprovar compartilhamento entre produtos no contrato Magazord. Exibir candidato, evidência e vínculos existentes para confirmação explícita. Registrar origem reused_existing separada de upload aceito, com evidência auditável ligada à operação, referência/hash, ator, loja e ID. No caminho novo de reutilização desde prepared, revisar o modelo/trigger para transição legítima de disponibilidade de mídia; não fabricar upload_started como se tivesse havido POST. Evitar duas decisões concorrentes por CAS e coordenação persistente por tenant/hash; preservar escopo por ator/loja e não revelar acervo de outros tenants.
4. **Reconciliação unitária de LVP031f1, sem upload.** Somente após aprovação específica e confirmação contratual/editorial: manter o mesmo operationId, registrationId, ator/loja, posição, referência e fingerprint; vincular a evidência da mídia 96 à linha existente mediante CAS exigindo upload_started e media_id IS NULL. Persistir evidência e adoção do ID atomicamente, distinguindo reconciliação de retorno HTTP 201. O DDL local permite upload_started→uploaded com ID positivo, mas não comprova sua origem: é necessário um caminho controlado/auditável, sem ampliar acesso de anon/authenticated ou substituir identidades. Repetição da reconciliação deve devolver a mesma decisão, nunca outra mídia; falha/perda da resposta exige consulta, sem nova escrita automática.
5. **Associação e preservação de LVP028.** A adoção do ID no diário não associa nada. Em etapa posterior autorizada separadamente, consultar somente as relações pertinentes à operação para decidir se a associação já existe. Se ausente e compartilhamento comprovado, reservar link_started por CAS antes de no máximo um POST aditivo ao Filho LVP031f1; conferir posteriormente presença de 96 no alvo e preservação do vínculo informado de LVP028 e das relações preexistentes do alvo, sem alterar LVP028. Presença prévia exige reconciliação auditável, sem novo POST. Timeout, 409 ou confirmação perdida bloqueiam repetição; GET para reconciliar. Ordem/capa não é garantida pelo helper atual: deve ter contrato confirmado; divergência bloqueia conclusão, sem PUT corretivo automático. Comparações detectam divergência, mas não oferecem transação remota contra alterações de terceiros.
6. **Diagnóstico frontend.** src/services/mediaQueue.ts:100–117,132–166 mantém item.stage antigo quando upload/link falham; src/services/magazordMedia.ts:46–68 lança erro sem estágio, e MagazordMedia.tsx:95–101 rotula lastKnownStage como journal. Mostrar “último estágio observado”, horário e indicação de desatualização após tentativa, sem inferir estado atual. Oferecer ação dedicada Consultar estado, que invoca apenas status, atualiza snapshot/diagnóstico e nunca chama run/upload/link. A ação atual Consultar e continuar mídia pode escrever e não serve para diagnóstico isolado. Se adotada atualização imediata após erro, limitar a uma leitura status, com contexto/identidade válidos e orçamento próprio; falha da leitura mantém uncertain e observação antiga explicitamente datada. Não liberar Blob nem marcar linked por consulta inconclusiva; proteger contra respostas tardias e troca de sessão/loja/cadastro.
7. **HTTP 409 futuro.** Distinguir status HTTP local da API ISBN de status remoto Magazord. Corrigir o catch do backend para não emitir transport após http_rejected já classificado (server/magazordMedia.ts:245–272). Manter sanitização: nenhum corpo livre/credencial nos logs; novos códigos de conflito só entram em allowlist após contrato comprovado. 409 remoto não significa sucesso, duplicidade garantida ou autorização para adotar data.id. Fazer apenas resolução de candidato/identidade por leitura, sem retry de upload; se comprovada, exigir decisão de reutilização/reconciliação, se não, manter incerto. A busca prévia não elimina corrida com outro cliente: tratar conflito entre busca e upload do mesmo modo conservador. Sem nomes aleatórios, reset, nova posição/UUID ou novo cadastro para contornar o conflito.

### Limites do diário e validação proposta

supabase/migrations/20261120010000_magazord_media_journal.sql:22–24,30–68 exige início prepared/media_id=null, identidade imutável e sequência monotônica. Não permite prepared→uploaded, nem link_started→linked direto de outro estágio. Acrescentar proveniência na própria linha exigiria revisar o comparador to_jsonb do trigger; alternativa é recibo/evento imutável separado, atomicamente vinculado ao CAS. Nenhuma dessas alterações foi criada/aplicada; o schema remoto não foi inspecionado nesta fase. uploaded deverá ser explicado como mídia disponível à associação, com origem explícita, sem reescrever a história do upload recusado.

Após aprovação de implementação, validar com fixtures: candidato único/idêntico; mesmo nome e hash diferente; múltiplos; paginação incompleta; metadados incompatíveis; uso editorial recusado; permissões/tenant; CAS concorrentes; resposta perdida; preservação de LVP028 e relações do alvo; associação já existente; corrida de upload/409; zero reenvios; diagnóstico status sem escrita e descarte de resposta tardia. Validar trigger/CAS/auditoria em banco isolado e permissões restritas antes de qualquer ensaio operacional autorizado. Testes não foram criados ou executados nesta análise documental.

**Decisão proposta:** aprovar primeiro a correção de diagnóstico somente leitura e o desenho contratual de descoberta/reutilização; manter LVP031f1 bloqueado até comprovar suporte ao compartilhamento e adequação editorial. Identidade binária da mídia 96 está resolvida; reutilização segura ainda não. Esta fase termina com proposta para revisão, sem autorização implícita de implementação ou operação remota.


## Fase 5.7.4 — Diagnóstico operacional e classificação de erros de mídia (2026-12-08)

### Ambiente, preservação e comportamento entregue

Conferidos antes da edição: C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 5a316a0433c7ce2be0c57c01de53e83dafbfbb30. Apenas este relatório tinha alterações preexistentes; seu conteúdo foi preservado integralmente. Alterados quatro arquivos funcionais e quatro testes, além deste acréscimo. Hashes dos demais arquivos rastreados/não ignorados conferidos contra a captura inicial. isbn-layout-claro não foi utilizado nesta fase.

- Interface apresenta último estágio observado, horário local de recebimento da resposta e sinal de desatualização após tentativa/falha. O horário não é updated_at remoto nem comprovação em tempo real. Snapshot restaurado é histórico até nova leitura; snapshots antigos sem horário mostram indisponível. O estado anterior não é apresentado como estado atual após erro.
- Novo botão **Consultar estado** chama consultStatus, que envia exclusivamente action=status para cada referência já preparada. Não chama prepare, processamento de foto, run, upload ou link. Arquivos ainda sem referência são informados como não consultados. A requisição da aplicação continua POST por seu contrato existente, mas Auth/diários no backend são acessados somente por GET; não há chamada Magazord nessa ação. Atualização/persistência de snapshot é somente local na sessão.
- Para a primeira consulta, status aceita operationId omitido e deriva a identidade pelo mesmo cadastro/posição/referência já autorizados. Cadastro verified, ator, loja, MFA, ambiente, fingerprint e demais verificações permanecem. ID fornecido divergente continua recusado; upload/link continuam exigindo ID exato. Não se abre consulta por SKU/ID de mídia arbitrário.
- Consulta bem-sucedida atualiza estágio, horário, atividade e snapshot. upload_started/link_started continuam incertos e bloqueados; uploaded aguarda associação; linked confirma apenas a observação do diário e pode liberar bytes locais. Falha da consulta preserva último estágio/horário, marca desatualização/incerteza e não libera a foto. Respostas tardias após cancelamento, descarte ou mudança de usuário/loja/sessão/cadastro não são aceitas.
- Nenhuma consulta automática após erro: o diagnóstico marca a observação como desatualizada e oferece leitura explícita. O botão de escrita anterior foi renomeado **Continuar envio e associação**, separado de Consultar estado. Consultar estado nunca continua a fila mesmo se retornar uploaded.
- Backend registra somente http_rejected para rejeição HTTP conhecida de upload/associação; o catch não acrescenta transport para o mesmo resultado. Falhas reais sem resposta continuam transport/timeout; corpo inválido após resposta continua invalid_response. O esquema/allowlist de logs foi preservado: httpStatus nos eventos upload/link representa o HTTP recebido da Magazord.
- Erro da aplicação conserva o HTTP ISBN existente e acrescenta somente magazordHttpStatus numérico quando uma resposta remota foi recebida. O cliente registra isbnHttpStatus a partir de Response.status e valida o campo remoto. A interface identifica ambos como dados da última falha; uma consulta posterior não inventa novo HTTP Magazord. Exemplos simulados: ISBN 409/Magazord 409 no upload rejeitado; ISBN 409/Magazord 403 na associação rejeitada; ISBN 409/HTTP Magazord não informado em perda de transporte. Um HTTP Magazord 201 também pode acompanhar resultado ISBN incerto se houve resposta inválida ou falha de persistência; não significa confirmação.

### Arquivos, funções e intervalos finais — linhas inclusivas

| Arquivo | Função/seção | Linhas |
| --- | --- | --- |
| server/magazordMedia.ts | MediaError/fail; identidade status; upload/catch; link/catch; resposta sanitizada | 18–19; 194; 242–272; 283–303; 306–309 |
| src/services/magazordMedia.ts | MediaRequestError; distinção dos HTTPs; validação de status inicial | 12; 68–75 |
| src/services/mediaQueue.ts | Observation/snapshot/progress; restauração histórica; accept/call; persistência e failure | 10–21; 71–73; 84–92; 103–145 |
| src/services/mediaQueue.ts | consultStatus; preservação local ao concluir run | 152–167; 192–198 |
| src/components/magazord/MagazordMedia.tsx | despacho leitura/escrita; botão separado; estágio/horário/HTTPs; diagnóstico local | 61–73; 84–94; 110 |
| tests/magazordMediaFlow.test.mjs | HTTP 409, metadado remoto esperado e evento único, mantendo bloqueios anteriores | 149–183 |
| tests/mediaQueue.test.mjs | fixture de status de associação; 14 casos novos de leitura/erro/contexto/recuperação | 22; 82; 323–397 |
| tests/sustainableMediaUi.test.mjs | três testes de botão, observação desatualizada/atualizada e consulta falha | 190–216 |
| tests/magazordPriceRuntime.test.mjs | grafo com mídia e dispatch nativo ESM sem rede | 8–18 |

### Verificações e resultados

Comando final: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/mediaQueue.test.mjs tests/sustainableMediaUi.test.mjs tests/magazordMediaFlow.test.mjs tests/magazordMedia.test.mjs tests/magazordPriceRuntime.test.mjs. **178 testes aprovados, zero falhas, cancelados ou ignorados**, incluindo 18 casos novos. Rede real recusada pelo preload; todos os cenários de Auth, diário, fonte de foto e Magazord usam fixtures/injeção. Apenas imagens sintéticas dos testes, sem reenviar fotografias reais.

Cobertura: status sem operationId e sem escrita em banco/Magazord; ID errado recusado e escritas sem ID recusadas; ausência de preparo/reprocessamento na leitura; falhas de upload/associação com observação antiga marcada; status recuperando upload_started/link_started e uploaded sem associação; falha no próprio status; nenhum reenvio automático; fotografia retida até confirmação; snapshot restaurado histórico; descarte de respostas tardias por usuário, loja, sessão, cadastro, cancelamento e dispose; HTTPs local/remoto separados; um único evento de rejeição por tentativa; transporte sem status remoto inventado. Testes anteriores de segurança, sequência e bloqueios incluídos na seleção permanecem aprovados.

- ESM: grafo transpilado sem bundle no runtime, target Node 24; import/dispatch price e media executados sem rede. Processo local Node v26.13.0, não homologação efetiva em Node 24 remoto.
- TypeScript final: node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit, usando tsconfig.json original, aprovado, exit 0. A primeira execução de npm run typecheck esgotou o heap padrão de aproximadamente 2 GiB; tentativa ampliada a 8 GiB foi interrompida sem resultado. Checagem adicional de 315 entradas de código sem artefatos dist também passou usando configuração temporária fora do projeto. Após o build, a checagem final acima passou com a configuração original. Nenhum tsconfig, script npm, dependência ou configuração persistente foi alterado para obter aprovação.
- npm run build: aprovado, exit 0; avisos conhecidos de importação estática/dinâmica Supabase e chunk acima de 500 kB. Apenas artefatos locais ignorados em dist; sem publicação.
- git diff --check: aprovado; somente avisos de normalização LF/CRLF. Não foi executada suíte global ou teste remoto/browser conectado. UI verificada por harness de hooks/JSX, sem inspeção visual em navegador real.

### Pendências e limites preservados

Correção somente local, aguardando autorização para publicação. Não foram realizadas operações externas, acesso a credenciais, configuração, schema/migration/trigger/RLS, alteração de journal remoto, commit, push ou deployment. LVP031f1 permanece com seu checkpoint remoto informado, sem nova leitura ou alteração nesta fase; mídia 96 não foi associada. Nenhuma busca/reutilização automática de mídia foi criada; as pendências contratuais/editoriais da Fase 5.7.3.2 continuam. Processamento/limites das fotografias, regras comerciais e bloqueio conservador de resultados incertos permanecem preservados.


## LVP032 — Homologação prática e procedimento SEO existente (2026-12-08)

### Ambiente e resultados informados pelo responsável

Conferidos: worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD d20aedd11836bdbfd79fbfef8ebf5b06001c168e; worktree inicialmente limpo. Investigação exclusivamente local. Nenhuma consulta externa, teste repetido, configuração, variável, código funcional, operação de banco, commit, push ou deployment nesta atividade. Resultados abaixo atribuídos à homologação manual informada pelo responsável em 08/12/2026, sem nova verificação remota.

- Frankenstein, Pai LVP032, Filho 9788594540188: cadastro confirmado, preço R$ 40,00 e estoque de uma unidade confirmados.
- Fotografia: upload HTTP 201 e associação HTTP 201; mídia Magazord 97 confirmada visualmente como principal. Original preservado: JPEG, 165032 bytes, 692 × 1000. Diário linked, released=true.
- Nove características bibliográficas gravadas por PUT HTTP 201 e confirmadas por GET HTTP 200 no Pai e Filho, inclusive visualmente no painel Magazord.
- SEO: SKU 9788594540188, canal 1, página 89; valor anterior exibido Não informado; revisão preservada, gravação bloqueada.

Meta Description revisada, a preservar exatamente:

> Frankenstein, de Mary Shelley. Uma criatura quase humana que deseja ser um de nós, mas só encontra medo, ódio e morte pelo caminho.

Esses resultados não autorizam operações adicionais nem alteram o incidente histórico de LVP031f1/mídia 96.

### Mecanismo já implementado — não é necessária solução nova

Há uma liberação unitária em duas camadas independentes: MAGAZORD_SEO_HOMOLOGATION_RELEASE no backend Preview e write_authorization na MESMA linha de public.magazord_seo_jobs. Não é uma flag booleana. As identidades e os tipos precisam coincidir estritamente. Ausência, campos extras, divergência ou prazo inválido mantêm bloqueio.

A variável contém EXATAMENTE oito campos; formato abaixo é apenas um modelo incompleto, não aplicado. Placeholders devem vir da revisão persistida, nunca ser inventados:

~~~json
{
  "operationId": "UUID_DA_REVISAO_SEO_PRESERVADA",
  "registrationId": "UUID_DO_CADASTRO_LVP032_VERIFIED",
  "storeId": "UUID_DA_LOJA_ISBN",
  "actorId": "UUID_DO_ATOR_DA_OPERACAO",
  "channelId": 1,
  "pageId": 89,
  "fingerprint": "SHA256_EXATO_DA_REVISAO_PERSISTIDA",
  "commitSha": "d20aedd11836bdbfd79fbfef8ebf5b06001c168e"
}
~~~

storeId é UUID da loja ISBN; não equivale ao canal numérico 1. operationId é ID da revisão SEO; não é registrationId, requestId ou ID da página. fingerprint é calculado sobre identidades e snapshot congelado; não é hash apenas do texto nem da fotografia.

O recibo write_authorization exige os mesmos oito campos e mais QUATRO: previewHost (hostname imutável, sem https://), deploymentId, issuedAt e expiresAt (timestamps textuais válidos). Deve valer issuedAt <= agora < expiresAt, com duração positiva de no máximo 15 minutos. Host e deployment são os efetivamente usados, aprovados após a nova Preview existir. Não emitir prazo agora para uso futuro.

### Sequência prevista, dependente de nova autorização operacional

1. Recuperar por leitura autorizada a revisão existente e conferir id, registration_id, store_id, actor_id, fingerprint, stage=prepared/revision=0, canal 1, página 89, Pai/Filho e snapshot. Texto desejado precisa ser o acima, com snapshot.preserved presente e valor anterior congelado. Não preparar outra revisão nem recriar cadastro. Não informado é apresentação da UI; conservar o estado efetivo absent/null do snapshot, sem convertê-lo em texto literal ou vazio. O código admite equivalência absent/null somente na comparação prévia.
2. Conferir a implantação real do diário/permissões/trigger correspondente ao SQL local antes de emitir recibo. Existência de revisão preservada não comprova, por si, igualdade do schema remoto com esse arquivo. Esta investigação não consultou o banco nem validou remotamente os parâmetros faltantes.
3. Após aprovação específica, configurar os oito campos da variável SOMENTE no Preview da branch feature/magazord-homologacao-etapa3, para o SHA revisado. Não aproveitar liberação de outro produto/operação. Como a variável é configuração do deployment, publicar nova Preview do mesmo SHA com esse valor; a Preview já existente não recebe alteração de ambiente retroativamente. Não modificar aliases de produção ou usar promote/--prod. Configuração e publicação continuam não autorizadas nesta investigação.
4. Depois de READY, conferir branch/SHA/projeto e obter hostname/ID imutáveis da NOVA Preview. Como referência histórica, a publicação anterior d20aedd foi dpl_CQUsEaxwt1WAbguXnenuXRTR5BKq, host isbn-i7lfu9o0d-silveira8393-svgs-projects.vercel.app; não copiar esses identificadores para o recibo de outro deployment. O vínculo backend por SHA é conhecido antes do deploy; o recibo de banco por host/ID é emitido depois, evitando circularidade.
5. Proprietário do banco, com current_user=postgres, autoriza apenas a linha prepared/revision=0/fingerprint revisada por alteração de write_authorization. Não alterar snapshot, identidade, estágio ou revisão junto. O DDL local concede à aplicação SELECT/INSERT e UPDATE apenas de stage/revision; service_role não pode autoautorizar essa coluna. anon/authenticated não recebem acesso e RLS permanece ativo. Nenhuma concessão ampla ou SQL de reset faz parte do procedimento.
6. Na URL HTTPS imutável aprovada, com sessão legítima AAL2 do mesmo ator/loja ativos, acionar Consultar revisão SEO. Exigir status=prepared, writeEnabled=true, alvo e conteúdo corretos. O snapshot histórico mantém writeEnabled=false; a liberação aparece no writeEnabled da resposta, sem reescrever o snapshot. Alias de branch ou domínio comercial não satisfazem o vínculo de Origin ao hostname imutável.
7. Confirmar uma única vez no botão existente Confirmar atualização única da Meta Description. O cliente envia POST da aplicação para /api/magazord/price?seo=1 com action=send, registrationId, operationId e fingerprint; não recebe novo texto/página do navegador. Somente então o backend pode tentar PATCH na Magazord: /api/v2/site/paginas/89, exclusivamente com metaDescription do snapshot. Não executar esse envio nesta fase.
8. Confirmar por GET da mesma página o texto e os campos preservados antes de declarar confirmed. Em rejeição, timeout, divergência ou resposta perdida, preservar a operação e usar status/reconcile sem novo PATCH. reconcile é leitura na Magazord, mas pode atualizar estágio/revisão do diário SEO; não é uma operação globalmente sem escrita. Não voltar a prepared nem renovar/resetar uma tentativa. Qualquer limpeza posterior de configuração exige autorização própria; não tentar apagar/modificar recibo após operação iniciada, pois o trigger limita sua alteração a prepared.

### Segurança aplicada e limites

Runtime exige base exclusiva de homologação, VERCEL_ENV=preview, branch exata, SHA Git válido, VERCEL_URL com hostname isbn-{identificador}-silveira8393-svgs-projects.vercel.app, deploymentId válido e Origin HTTPS correspondente. Sessão/MFA, perfil/vínculo/loja ativos, cadastro verified e mapeamento backend de loja para canal são conferidos. Credenciais ficam no servidor; redirects e produção são bloqueados.

Antes do PATCH, o backend reconfirma candidata única por SKU/canal, página/loja, valor anterior e projeção dos outros campos SEO (titleSeo, metaKeywords, title, url_pagina, conteudoEspecifico, relacionamento, opcoes quando presentes). Divergência impede envio. Persiste CAS prepared→attempt_started/revision 1 antes da tentativa, conferindo operação/ator/loja/fingerprint/estágio/revisão. Só um concorrente pode avançar; resposta perdida do CAS interrompe antes do PATCH. Não há retry de escrita. Janela expirada e orçamento insuficiente impedem iniciar; exige ao menos 12 segundos restantes antes da intenção, sob prazo do handler de 28 segundos.

Transporte aceita apenas HTTP 200, application/json, status=success, com corpo limitado; aceite não basta: exige GET posterior exato e campos preservados iguais. Corpo do PATCH contém somente metaDescription; não altera cadastro, mídia, bibliografia ou demais campos SEO. Comparações pré/pós detectam interferência, mas não constituem CAS remoto contra outros sistemas. Nenhum PATCH real foi comprovado nesta investigação. UI limita uma tentativa por operação na montagem; proteção persistente é dada pelo diário e CAS, inclusive após recarga.

### Referências locais e pendências para autorização

| Arquivo | Mecanismo |
| --- | --- |
| server/magazordSeoAuthorization.ts:9–36 | Duas liberações, oito/doze campos, SHA/host/deployment e prazo |
| server/magazordSeo.ts:18–97 | Origem/Auth/loja, revisão existente, writeEnabled e despacho send |
| server/magazordSeoOperation.ts:6–55 | Pré-leitura, CAS, tentativa única e confirmação/reconciliação |
| server/magazordSeoStore.ts:19–35,73–87 | Fingerprint/snapshot e avanço condicionado |
| server/magazordSeoTransport.ts | write e lookup/read: PATCH de um campo e GET restritos |
| supabase/setup/magazord_seo_journal.sql:30–103 | Coluna de autorização, privilégios, proprietário, transições e janela |
| src/components/magazord/MagazordSeo.tsx:24–57; src/services/magazordSeo.ts:4–33 | Botão condicionado e prova enviada sem texto arbitrário |

Faltam para montar uma liberação concreta: operationId, registrationId, storeId, actorId e fingerprint reais da revisão LVP032, confirmação de stage/revision/preserved e schema efetivo, além de host/deployment da Preview que futuramente receberá a configuração. Não foram buscados externamente. A gravação bloqueada informada não identifica qual camada está faltando; não se presume ausência da variável ou do recibo sem leitura autorizada. Nenhum mecanismo novo é proposto: aguardar autorização explícita para coletar os parâmetros e executar a sequência existente. Única alteração desta atividade: este acréscimo documental, preservando o histórico.


## LVP032 — Identificação da operação SEO por leitura autorizada (2026-12-08)

### Ambiente e evidência consultada

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD d20aedd11836bdbfd79fbfef8ebf5b06001c168e. Somente o relatório já tinha alterações; preservadas integralmente. Aplicada a skill supabase:supabase para o acesso conectado. Confirmado o projeto Supabase jcxdkrpmrfbrhzwbzhph na conexão ISBN Livraria Sul, correspondente ao projeto documentado do aplicativo. A leitura foi restrita ao diário SEO de homologação e ao cadastro relacionado; não foi acessada a Magazord, Vercel ou qualquer segredo.

Executado um SELECT pontual em public.magazord_seo_jobs, filtrando parent_code=LVP032, child_code=9788594540188, channel_id=1, page_id=89 e environment=homologation, com LEFT JOIN do cadastro por registration_id, contagem total e limite de três linhas. **Uma única correspondência**. Nenhum INSERT/UPDATE/PATCH, emissão de recibo, RPC de mutação ou teste anterior repetido.

| Identificador/estado | Valor confirmado |
| --- | --- |
| operationId SEO | 125cf424-9adc-467c-8141-56471bd3fd7d |
| registrationId | 17916a3e-4026-4b1f-8c72-715e77af3289 |
| storeId (loja ISBN) | 6058abd1-96e5-465b-a1df-292e5cf76de3 |
| actorId | c551813b-236c-4d24-8778-b748fa6a02cc |
| Ambiente / Pai / Filho | homologation / LVP032 / 9788594540188 |
| Canal / página | 1 / 89 |
| fingerprint | 9347107da209182ac863d321787d63749276a5dd1cd19dfdd098414f13d96585 |
| Diário SEO | prepared, revision=0 |
| Cadastro relacionado | verified; mesmos registrationId, loja, ator, Pai e Filho |
| write_authorization | {} — nenhum recibo emitido nessa linha |
| created_at / updated_at | Ambos 2026-12-09 00:06:59.532105+00, equivalente a 08/12/2026 21:06:59.532105 em America/Sao_Paulo |

Snapshot: before={kind:absent}; desired={kind:text,value: texto abaixo}; writeEnabled=false. preserved contém title=Frankenstein - Frankenstein, opcoes=[] e conteudoEspecifico=false; os demais campos não estão presentes nessa projeção e não se deve alegar que foram capturados.

> Frankenstein, de Mary Shelley. Uma criatura quase humana que deseja ser um de nós, mas só encontra medo, ódio e morte pelo caminho.

O fingerprint foi recalculado localmente com seoFingerprint e a linha validada com assertSeoJob do código existente, sem rede ou arquivos gerados: igualdade exata com o valor persistido. Isso é conferência da evidência, não repetição da suíte de testes. A identidade do cadastro no JOIN também coincide em todos os campos verificados.

### Correspondência com o código publicado

HEAD local confirmado d20aedd11836bdbfd79fbfef8ebf5b06001c168e. A publicação anterior nesta conversa confirmou esse mesmo SHA no remoto e no deployment Preview dpl_CQUsEaxwt1WAbguXnenuXRTR5BKq, READY, host isbn-i7lfu9o0d-silveira8393-svgs-projects.vercel.app. Esses dados de publicação são evidência anterior, não nova consulta externa nesta atividade.

O job SEO não contém SHA de criação; seu fingerprint cobre identidades e snapshot, não o commit Git. Logo, sua validação pelo código d20aedd comprova compatibilidade/integridade, sem provar isoladamente em qual deployment a revisão foi criada. O vínculo explícito ao SHA será aplicado no release/recibo futuros. Nenhuma variável Vercel foi lida; recibo vazio basta para impedir a liberação mesmo que haja variável de outra operação.

### Configuração concreta proposta — NÃO aplicada

Somente na variável MAGAZORD_SEO_HOMOLOGATION_RELEASE, target Preview e branch feature/magazord-homologacao-etapa3, com EXATAMENTE estes oito campos:

~~~json
{
  "operationId": "125cf424-9adc-467c-8141-56471bd3fd7d",
  "registrationId": "17916a3e-4026-4b1f-8c72-715e77af3289",
  "storeId": "6058abd1-96e5-465b-a1df-292e5cf76de3",
  "actorId": "c551813b-236c-4d24-8778-b748fa6a02cc",
  "channelId": 1,
  "pageId": 89,
  "fingerprint": "9347107da209182ac863d321787d63749276a5dd1cd19dfdd098414f13d96585",
  "commitSha": "d20aedd11836bdbfd79fbfef8ebf5b06001c168e"
}
~~~

Esse JSON é vínculo de autorização, não credencial de autenticação, e não habilita outro produto. Não configurar globalmente em Preview, Development ou Production; uma entrada herdada/antiga exige revisão antes de qualquer alteração, sem reaproveitar IDs de outro job.

Recibo futuro write_authorization: copiar esses mesmos oito campos e acrescentar somente previewHost, deploymentId, issuedAt e expiresAt. Host sem https:// e deploymentId devem pertencer à NOVA Preview que efetivamente carregar a variável. Timestamps serão emitidos somente nesse ato, com issuedAt <= agora < expiresAt e duração positiva máxima de 15 minutos. Não há host/ID novos ou prazo emitido nesta fase; não copiar automaticamente os do deployment anterior.

### Sequência operacional exata, ainda não autorizada

1. Após autorização específica, reler a mesma linha por IDs/fingerprint, exigindo prepared/revision=0 e conteúdo idêntico; conferir a estrutura/permissões/trigger reais do diário antes de escrever o recibo. Esta atividade verificou a linha, não fez auditoria do schema remoto. Se a operação tiver mudado, interromper; não recriar, resetar ou atualizar snapshot.
2. Configurar o JSON acima somente no escopo Preview da branch autorizada. Publicar/redeployar a fonte Git imutável d20aedd11836bdbfd79fbfef8ebf5b06001c168e com a configuração atualizada, sem commit adicional ou envio do working tree documental. Configuração não é retroativa para deployments anteriores. Conferir projeto isbn/equipe e target Preview; nunca promover nem alterar produção.
3. Aguardar READY e conferir SHA/branch/runtime; registrar o hostname imutável e deploymentId gerados. Antes do recibo válido, escrita continua bloqueada. Em sessão legítima na nova URL, recuperar a revisão existente conforme abaixo e conferir novamente identidade/conteúdo.
4. Proprietário com current_user=postgres emite recibo de doze campos na ÚNICA linha id=125cf424-9adc-467c-8141-56471bd3fd7d, condicionado também ao cadastro, loja, ator, fingerprint, prepared/revision=0. Exigir exatamente uma linha afetada, sem mudar estágio/revisão/snapshot. A aplicação não pode escrever a autorização. Emitir a janela curta somente quando operador e Preview estiverem prontos; recibo divergente, futuro ou expirado não libera.
5. Na URL HTTPS imutável dessa Preview, com mesmo ator/loja e MFA AAL2, acionar Consultar revisão SEO. Exigir prepared/writeEnabled=true e confirmar página 89, canal 1, Filho e texto exatos. snapshot.writeEnabled=false permanece como histórico da revisão; a elegibilidade é o campo externo da resposta.
6. Confirmar uma única vez no botão existente. A aplicação envia POST /api/magazord/price?seo=1 com action=send, registrationId, operationId e fingerprint acima, usando a sessão/headers existentes, sem texto novo. Backend reconfirma alvo/valor anterior/campos preservados, grava intenção por CAS e tenta no máximo um PATCH /api/v2/site/paginas/89 com somente metaDescription congelada. Não executar esse caminho agora.
7. Aceite de transporte requer HTTP 200/application-json/status success; confirmação exige GET da mesma página e igualdade do texto e projeção preservada. Resultado uncertain/attempt_started exige status e, sob autorização adequada, reconcile; nunca repetir envio. Reconciliação é leitura Magazord, mas pode avançar diário SEO por CAS.
8. Revogação: se a operação ainda estiver prepared, o proprietário pode retirar o recibo (write_authorization={}) com condição sobre a mesma identidade/estado, invalidando imediatamente aquele recibo, inclusive na Preview antiga. Depois de attempt_started/confirmed/uncertain, o trigger local impede alterar o recibo: não forçar sua remoção; a tentativa consumida não pode voltar a prepared e a janela expira. Em qualquer caso, remover depois a variável apenas do escopo autorizado e publicar nova Preview do mesmo SHA sem liberação, mediante autorização própria. Remover variável no projeto não retira a cópia já embutida em deployments anteriores: a proteção destes depende do recibo retirado enquanto prepared, da expiração ou do estado já consumido. Não desabilitar proteções ou apagar o histórico para simular revogação.

### Recuperação na nova Preview sem outra operação

**Suportada pelo código existente.** SessionStorage e autenticação da URL anterior não migram automaticamente para outro hostname. Entrar legitimamente na nova Preview com o ator/loja acima e MFA; não copiar tokens, cookies ou snapshots entre origens.

No painel Retomar imagens de livro já homologado (MagazordExistingMedia), informar Pai LVP032 e Filho 9788594540188 e clicar Localizar cadastro homologado. lookupMagazordMedia consulta o cadastro verified no diário ISBN pelo ator/loja/Pai/Filho e devolve registrationId já existente. Isso não cria produto nem consulta Magazord. O componente monta MagazordSeo com esse registrationId. Na seção SEO, clicar **Consultar revisão SEO**, sem preencher novo texto ou clicar Preservar revisão SEO. O handler action=status localiza a mesma linha por registrationId/storeId/actorId e devolve snapshot, operationId e fingerprint persistidos. Não acionar os botões de envio/continuação de mídia ou etapas comerciais.

Referências: src/components/magazord/MagazordExistingMedia.tsx (lookup e montagem de MagazordSeo); src/services/magazordMedia.ts (lookupMagazordMedia); server/magazordMedia.ts (action lookup); server/magazordSeo.ts (journal.find e action status); server/magazordSeoStore.ts (scope/find); server/magazordSeoAuthorization.ts (oito/doze campos); supabase/setup/magazord_seo_journal.sql (proprietário e revogação limitada a prepared). A disponibilidade desse caminho foi verificada por leitura de código; não foi feito ensaio de navegador nesta atividade.

### Encerramento

Somente identificação/leitura e este acréscimo documental. Nenhuma variável, recibo, diário, código, configuração, Meta Description, produção, commit, push ou deployment foi alterado; nenhuma credencial exposta. LVP031f1 e mídia 96 não foram acessados. Pendências para a próxima autorização: conferir schema/permissões efetivos, configurar a liberação unitária, gerar nova Preview e só então emitir recibo e confirmar a gravação. Aguardar autorização, sem execução antecipada.


## Fase 5.8.1 — Planejamento da autorização operacional SEO (2026-12-08)

### Decisão, ambiente e arquitetura atual

Ambiente conferido: C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD d20aedd11836bdbfd79fbfef8ebf5b06001c168e. Somente este relatório tinha alterações; preservadas integralmente. Investigação local, incluindo orientações da skill supabase:supabase para o desenho do diário, sem consultas externas, execução de testes ou modificação funcional. **Opção B aprovada para planejamento: o procedimento individual anteriormente proposto para LVP032 está suspenso e não deve ser executado.** As seções anteriores permanecem como histórico, não como instrução operacional vigente.

Hoje seoReleaseAllowed exige JSON Vercel de oito campos e recibo de doze campos no job, vinculados a operação/fingerprint/SHA/host/deployment, com janela de até 15 minutos. O handler, store e transporte verificam a liberação; o trigger também bloqueia prepared→attempt_started sem recibo. Além dessa autorização, o fluxo já possui Auth/AAL2, loja/ator/cadastro verified, snapshot/fingerprint, descoberta de página, comparação prévia, CAS, tentativa única e GET posterior. A UI recebe writeEnabled e envia apenas prova da revisão, sem texto/página arbitrários.

O custo por produto decorre da autorização, não do PATCH ou do diário. Recomenda-se substituir somente essa camada e reutilizar a orquestração, transporte, revisão, endpoint e botão existentes.

### Proposta de menor impacto com controle no backend e banco

**Uma política operacional persistente por homologation + store_id + channel_id, ausente/desabilitada por padrão.** Nome candidato: public.magazord_seo_operational_policies. Campos mínimos propostos: chave de escopo, enabled boolean default false, policy_version monotônica, updated_at e identificação administrativa da alteração. Sem curinga de ambiente/loja/canal e sem copiar credenciais para a política. Administração restrita ao proprietário; aplicação apenas SELECT; anon/authenticated sem acesso e RLS ativo. A política complementa os papéis existentes, não concede permissão nova nem altera Auth.

A habilitação administrativa ocorre uma vez para o escopo aprovado, não para cada produto. Para um piloto posterior, o escopo candidato é a loja 6058abd1-96e5-465b-a1df-292e5cf76de3, canal 1, homologation; **nenhuma linha ou habilitação criada agora**. Não criar tela geral de permissões, endpoint administrativo ou configuração Vercel por produto. Ausência de política, enabled=false, indisponibilidade ou versão inválida negam escrita; status e reconciliação continuam disponíveis segundo as regras próprias.

O fluxo proposto é:

1. Manter as guardas de runtime de homologação/Preview, branch, formato do hostname imutável, SHA/deployment válidos e Origin exata; manter Auth/AAL2 e permissões já verificadas no servidor. Produção continua recusada independentemente da política.
2. Resolver a política pelo escopo confiável do cadastro e canal configurado no backend. Um resolvedor comum atende handler/store/transporte, sem três implementações diferentes. Retornar writeEnabled=true somente para revisão íntegra prepared/revision=0, com preserved, usuário autorizado e política habilitada. Nenhum lookup, prepare ou status consome autorização ou dispara PATCH.
3. Ao clique explícito no botão atual, preservar provas, pré-leituras e orçamento existentes. O CAS de início continua condicionado a IDs/ator/loja/fingerprint/estágio/revisão. O trigger consulta e bloqueia a linha da política durante essa transição, confere escopo/cadastro e registra a versão corrente bloqueada como decisão autoritativa. O adaptador advance passa a devolver a linha persistida validada (ou ausência em conflito), em vez de somente boolean; executeSeoOperation usa essa linha, incluindo a evidência automática, em lugar do clone sintético atual. Essa pequena mudança fica restrita às interfaces internas SEO.
4. O próprio BEFORE UPDATE trigger registra automaticamente em NEW.write_authorization a evidência operacional derivada do banco: modo/versionamento do mecanismo, versão da política, IDs do job/cadastro/ator/loja, ambiente/canal/página, fingerprint e horário do CAS. Não há emissão humana, prazo manual ou grant de UPDATE(write_authorization) à aplicação. A evidência é criada atomicamente com attempt_started e não vira token reutilizável. Não emitir recibo durante status/prepare. Preservar as restrições de identidade e as transições posteriores.
5. Revalidar a política por leitura atual antes do PATCH no mesmo fluxo, exigindo enabled e a mesma versão registrada no CAS; sem cache duradouro. Se for desabilitada depois do CAS e antes dessa leitura, não enviar; manter a tentativa consumida/incerta, sem reset. Prosseguir com no máximo um PATCH, GET posterior e comparação já implementados. A evidência do banco comprova o CAS e chega ao transporte pela linha devolvida pelo adaptador; não há recibo manual ou cópia de campos do navegador. Uma desativação seguida de reativação incrementa a versão e não reabilita um intento antigo.

O recibo atual de doze campos deixa de ser a autorização operacional. MAGAZORD_SEO_HOMOLOGATION_RELEASE não será usado como fallback ou flag booleana; sua eventual existência não poderá liberar escrita no modo novo. Para impedir atuação de código legado com recibos antigos, o novo início deve recusar write_authorization legado não vazio em prepared; nenhum recibo histórico será apagado ou convertido em massa. A implementação não manterá dois caminhos concorrentes de liberação. Compatibilidade de jobs históricos iniciados é de leitura/reconciliação, nunca de novo envio.

**Por que não apenas uma variável enabled=true:** ela não fornece revogação central para Previews antigas, e retirar a checagem do recibo no trigger perderia a segunda guarda independente. Reemitir automaticamente o recibo antigo de 15 minutos só deslocaria a complexidade e exigiria novas permissões/RPC. Uma tabela pequena e ajuste do trigger existente mantêm o controle no banco sem nova RPC, novo serviço, fila ou diário paralelo. A escrita de NEW pelo trigger deve ser validada no PostgreSQL isolado sob os privilégios reais, antes de aprovação de migração.

### Proteções atuais versus propostas

| Proteção | Atual | Proposta |
| --- | --- | --- |
| Habilitação | Release por operação + recibo manual curto | Política explícita por homologação/loja/canal; ausente/desligada nega |
| MFA, papéis, vínculo/loja ativos | Autoriza servidor | Inalterados; a política não substitui Auth |
| Cadastro e produto/canal/página | Verified e identidades persistidas | Inalterados; conferência adicional do escopo no início do banco |
| Revisão/fingerprint/valor anterior/preserved | Snapshot íntegro e pré-leitura | Inalterados; nenhuma alteração no algoritmo ou snapshot |
| Concorrência/tentativa única | CAS antes do PATCH | Mesmo CAS, condicionado também à política bloqueada; sem reenvio |
| Estados incertos/GET posterior | Reconciliação sem novo PATCH | Inalterados, inclusive com política desligada |
| Rastreabilidade | Recibo manual, estágio/revisão, deployment | Evidência automática de política no mesmo campo + estágio/revisão; log sanitizado correlaciona operação, modo/versão e SHA/deployment reais |
| Produção | Guards de ambiente/runtime | Mesmas guardas e política exclusivamente homologation; nenhuma habilitação de produção |
| Revogação | Prazo/recibo preparado e novo deployment | Desabilitação central; bloqueia novos inícios e revalidação antes do PATCH, sem depender de deploy por produto |

A retirada de vínculos manuais por operação/SHA/deployment e da janela humana é mudança deliberada do modelo de autorização, não preservação literal desses vínculos. Permanecem validação de runtime e rastreabilidade do código executado. Um administrador ainda precisa aprovar a ativação de cada escopo; o operador confirma cada revisão no botão.

### Banco, arquivos e intervalos que seriam afetados

**Alteração de banco é necessária:** o trigger atual impede o novo fluxo. Migração aditiva versionada criaria a política desabilitada e substituiria apenas a regra de autorização do início no trigger; não recriaria a tabela de jobs, não atualizaria operações existentes e não alteraria seu fingerprint/constraints/uniqueness. Manter RLS/grants do diário, INSERT prepared/revision=0/recibo vazio, imutabilidade, e proibição de reset. DDL definitivo depende da inspeção autorizada futura do schema efetivamente instalado; o arquivo setup local não comprova o estado remoto. Migração deve nascer pelo procedimento/CLI do projeto, não por nome de arquivo inventado ou execução cega de CREATE TABLE existente.

| Arquivo existente | Referência atual inclusiva | Ajuste proposto |
| --- | --- | --- |
| server/magazordSeoAuthorization.ts | 9–36 | Substituir autorização individual por guardas de runtime e validação comum de política; manter SeoError |
| server/magazordSeo.ts | 33–64; 90–98 | Remover dependência da variável por produto; resolver política, calcular writeEnabled e injetar autorização do mesmo fluxo |
| server/magazordSeoStore.ts | 13–17; 37–85, especialmente 44–54 e 76–85 | Leitura estrita da política; advance devolve a linha validada/evidência do CAS; preservar filtros de scope e condições de avanço |
| server/magazordSeoTransport.ts | 138–155 | Trocar assertSeoRelease pela política atual e manter PATCH de um campo/guards/201 não aceito como sucesso |
| server/magazordSeoOperation.ts | 6–15; 27–40 | Consumir a linha real devolvida pelo CAS e aguardar autorização atual; manter lifecycle e sequência existentes |
| supabase/setup/magazord_seo_journal.sql | 30–38; 60–103 | Referência de coluna/grants/trigger para migração pequena; conservar dados, privilégios e fases |
| tests/magazordSeoPreparation.test.mjs; tests/magazordSeoLookup.test.mjs | Fixtures iniciais e casos existentes | Ajustar injeção da política e manter leitura/preparação sem escrita |

Propostos testes novos restritos de autorização/SQL/ciclo de vida onde não houver cobertura no worktree. Novos objetos SQL não possuem linhas locais ainda. **Sem mudança funcional prevista** em shared/magazordSeo.ts:19–70, src/components/magazord/MagazordSeo.tsx:24–57 e src/services/magazordSeo.ts:4–33: revisão, contrato e botão podem ser reaproveitados. api/magazord/price.ts:1–20 permanece o dispatcher existente. Sem editar amazonAuthorization, estrutura geral de permissões, mídias ou etapas comerciais. Ajustes de tipos/interfaces, se necessários para a política, ficam limitados ao grafo SEO e documentados no diff.

### LVP032 e impacto nas demais funcionalidades

A evidência anterior identifica operationId 125cf424-9adc-467c-8141-56471bd3fd7d, registrationId 17916a3e-4026-4b1f-8c72-715e77af3289, ator c551813b-236c-4d24-8778-b748fa6a02cc, loja acima, canal 1/página 89, prepared/revision=0, write_authorization={} e snapshot.preserved presente. **Compatível por desenho**, sem atualizar a linha na migração: o mesmo job/fingerprint/snapshot poderá passar pelo novo CAS após implementação, ativação do escopo e nova autorização de homologação. Não executar esse envio nesta fase.

A conclusão usa a leitura remota anterior; nenhum estado foi consultado novamente agora. Antes do ensaio futuro, reler a linha e a página. Mudança de estágio, valor anterior, identidade ou preserved deve bloquear, sem sobrescrever/resetar/recriar. Revisões antigas sem preserved ou com recibo legado não vazio permanecem bloqueadas; tratar individualmente mediante nova decisão autorizada, sem migração automática de conteúdo ou supressão de evidência histórica.

Pesquisa ISBN/título, integrações bibliográficas, consolidação, layout geral, cadastro, preço, estoque, características, processamento/upload/associação/journal de mídia e Auth não serão modificados. Há compartilhamento do slot price: por isso é obrigatório testar import/dispatch ESM e regressões comerciais pertinentes, sem refatorar esse dispatcher. Recuperação da revisão na nova Preview usa o painel já documentado e Consultar revisão SEO; não exige novo cadastro nem outra revisão.

### Riscos, testes e prevenção

- Política ampla/ativada por engano: chave finita de escopo, default false, proprietário como único administrador, versão monotônica e nenhum curinga. Aplicação não altera política nem autorização diretamente.
- Revogação concorrente: sincronizar política/CAS e reler antes do transporte. Não prometer cancelamento de PATCH já enviado ou eliminar a corrida residual entre última leitura e serviço externo; registrar intento e reconciliar sem retry.
- Previews/código legados: modo novo sem fallback, política ausente nega; início com recibo legado recusa. Publicar primeiro desabilitado e não depender de remoção de variável para invalidar cópias antigas.
- Divergência API/banco, evidência ou privilégio: semântica única de política, trigger autoritativo, invariantes imutáveis e testes reais do trigger com role da aplicação. Não dar acesso a anon/authenticated ou UPDATE de autorização à aplicação.
- Ator/loja/role mudam durante a requisição: preservar verificações existentes e descarte de respostas tardias. Não alegar que o banco valida MFA pelo simples uso de service_role: Auth continua responsabilidade do backend, e o banco verifica escopo/CAS/política.

Plano, **não executado nesta fase**: testar ausência/desativação/erro de política, outro ambiente/loja/canal, AAL1/usuário sem vínculo, produção, Origin divergente, fingerprint e prova adulterados, revisão sem preserved, alvo/pré-leitura divergentes, confirmação GET inválida, concorrência e resposta perdida. Confirmar um único vencedor/um PATCH, recibo automático apenas no CAS, aplicativo sem escrita na política/autorização, registro antigo sem alterações e desativação entre leituras/CAS/PATCH. Testar retomada LVP032 em fixture com o mesmo ID/fingerprint e nenhuma nova reserva; política desligada não impede reconciliação de tentativa histórica. Verificar policy_version/horário e log sem credenciais/corpos livres.

Reutilizar testes SEO citados; adicionar SQL PostgreSQL isolado e concorrência multiconexão antes de homologação remota. Regressão direcionada: mediaQueue/sustainableMediaUi/magazordMediaFlow/magazordMedia e ESM do handler compartilhado, cadastro/preço/estoque/características e Auth/MFA pertinentes. Completar TypeScript/build/diff --check no futuro código final. Não repetir pesquisas/consolidação ou suítes globais sem mudança/falha que justifique ampliar o escopo.

### Checkpoint, publicação isolada, reversão e futuro comercial

1. Aprovar este desenho e só então implementar em checkpoint isolado do worktree correto, sem incluir mudanças alheias. Guardar hashes e histórico integral deste relatório; registrar arquivos/testes/DDL finais para revisão.
2. Inspecionar schema efetivo, produzir e testar migração compatível. Aplicação e migração devem falhar fechadas se uma camada não estiver instalada. Não ativar política nessa preparação; validar que código antigo não inicia escrita pelo modelo legado sob a migração.
3. Publicar somente o pacote SEO revisado em Preview da branch autorizada, com política ausente/desabilitada. Conferir SHA/READY/proteções e testar leituras, import/dispatch e fases homologadas preservadas. Cada publicação/migração/ativação exige autorização própria; nenhuma está autorizada agora.
4. Após aceite técnico, ativar somente o escopo piloto e homologar pelo botão existente, recuperando o mesmo LVP032. Distinguir autorização de implementação de autorização para essa gravação real. Não alterar LVP031f1/mídia 96.
5. Reversão segura começa por desabilitar a política central e observar operações em voo. Não apagar recibos, rebaixar estágio, resetar revisão, reenviar PATCH ou restaurar automaticamente Meta Description. Preferir manter schema aditivo e código compatível com leitura/reconciliação. Se necessário retornar a Preview anterior, só por autorização e com política desligada; o trigger novo deve continuar recusando o início legado. Não fazer rollback destrutivo do banco ou produzir uma falsa reversão de escrita externa.

O desenho permite que futuras ações comerciais usem o mesmo serviço SEO, snapshot, política e CAS, eliminando tarefas administrativas por produto. **Não autoriza automação de envio nesta implementação**: a UI continua exigindo confirmação explícita. Um futuro orquestrador deverá passar pelas mesmas validações e registrar consentimento operacional específico; não receberá bypass de Auth ou de tentativa única. Produção permanece bloqueada e sua eventual habilitação exigirá projeto/aprovação próprios, não simples ativação da política de homologação.

**Checkpoint 5.8.1:** proposta operacional por escopo, com uma tabela pequena e adaptação do trigger existente, sem novo fluxo de envio ou refatoração comercial. Necessária aprovação de implementação antes de criar qualquer arquivo funcional/SQL. Única edição desta etapa: acréscimo em RELATORIO_CODEX.md; nenhum teste, autorização, operação externa, configuração, commit, push, deployment ou rollback executado.


## Fase 5.8.2 — Autorização operacional SEO e encerramento da retomada (2026-12-09)

### Ambiente e preservação

Conferidos na retomada: C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD d20aedd11836bdbfd79fbfef8ebf5b06001c168e. Implementação anterior preservada, sem reescrita ou ampliação. A comparação SHA-256 com a captura inicial isbn-582-baseline.json confirmou alterações somente nos cinco módulos SEO e dois testes existentes abaixo; o relatório inteiro ainda correspondia ao checkpoint antes deste acréscimo. Três arquivos novos completam a implementação/testes/SQL. Total final previsto: onze arquivos, incluindo o relatório. Todos os demais arquivos da captura permaneceram idênticos, inclusive dispatcher, UI, autenticação, configurações, mídias e domínios comerciais. Não se modificou isbn-layout-claro.

### Implementação local preservada

- Política por environment=homologation/store_id/channel_id, sem curingas, ausente/desabilitada nega. Resolvedor e validação comuns ao handler/store/transporte; indisponibilidade bloqueia envio sem impedir consulta histórica.
- Removida a dependência de MAGAZORD_SEO_HOMOLOGATION_RELEASE e do recibo manual como liberação. Nenhum fallback legado. Runtime Preview/homologação, Origin imutável, branch, SHA/deployment, MFA/AAL2, permissões, loja e cadastro verified continuam verificados.
- CAS devolve a linha persistida real, validada, com evidência automática do trigger. Identidade, snapshot/fingerprint, estágio e revisão são preservados; resposta perdida ou evidência inválida interrompem antes do PATCH.
- Transporte relê política antes do PATCH e exige mesma versão da evidência. Revogação/alteração de versão impede envio e conserva a tentativa consumida/incerta. Sem retry, reset ou recriação; GET posterior continua obrigatório. Log sanitizado correlaciona operação/versão/SHA/deployment.
- Botão e contrato existentes reaproveitados, sem alteração de componentes, serviços frontend ou dispatcher. Reconciliação histórica não depende da política habilitada e nunca repete PATCH. A revisão LVP032 foi exercitada por fixture com o mesmo ID/fingerprint/snapshot, sem nova reserva; nenhuma revisão real foi alterada.

### Schema consultado e migração preparada, não aplicada remotamente

Na execução anterior, inspeção exclusivamente de leitura dos catálogos/permissões do Supabase jcxdkrpmrfbrhzwbzhph confirmou diário com RLS, proprietário postgres, 16 colunas, triggers habilitados e privilégios service_role de SELECT/INSERT e UPDATE apenas de stage/revision. Não se repetiu essa consulta na retomada.

supabase/migrations/20261209012138_seo_operational_authorization.sql foi gerada pelo fluxo migration new do Supabase CLI. Cria somente a tabela operacional SEO, default enabled=false, versão positiva limitada ao inteiro seguro do runtime, RLS e SELECT para service_role; sem acesso anon/authenticated. Apenas postgres administra a política. Toda atualização incrementa a versão automaticamente; chave/created_at são imutáveis, DELETE/TRUNCATE recusados para impedir reinício da versão. Nenhuma política é inserida ou habilitada.

Substitui a regra de início na função do trigger existente, sem recriar jobs, alterar registros/snapshots/fingerprints/revisões ou conceder UPDATE de autorização à aplicação. No CAS, exige política e cadastro coerentes e grava onze campos de evidência em NEW.write_authorization. Recibo legado em prepared bloqueia início; tentativas históricas mantêm transições de leitura/reconciliação. Funções SECURITY INVOKER com search_path fixo. Locks consultivos transacionais compartilhados/exclusivos por escopo serializam CAS e administração sem o grant UPDATE que SELECT FOR SHARE exigiria. A versão é conferida novamente no transporte. Existe corrida residual entre última leitura e PATCH externo; desativação não cancela requisição já enviada.

### Arquivos e linhas — intervalos inclusivos no estado atual

Intervalos antigos referem-se ao HEAD; intervalos novos referem-se ao worktree. Faixas agrupadas incluem contexto das funções, não significam reescrita integral.

| Arquivo | Linhas no HEAD → linhas atuais | Conteúdo |
| --- | --- | --- |
| server/magazordSeoAuthorization.ts | 1–36 → 1–45 | SeoPolicy, validação, runtime, evidência e assertSeoOperational |
| server/magazordSeo.ts | 7; 38–40; 50; 62–64; 95 → 7; 38–39; 49; 61–68; 99 | Injeção de política, status/writeEnabled e autorização async |
| server/magazordSeoStore.ts | 5; 13–17; 43–44; 75–87 → 5; 13–18; 44–45; 77–99 | Interface, GET de política, CAS retornando job/evidência |
| server/magazordSeoOperation.ts | 8; 13–14; 29–40 → 8; 13–18; 33–44 | Autorização aguardada, linha persistida, manutenção do ciclo |
| server/magazordSeoTransport.ts | 4; 15; 138–155 → 4; 15; 138–158 | Revalidação antes do PATCH e log sanitizado |
| tests/magazordSeoLookup.test.mjs | 17; 19; 22; 44; 58; 64–65 → mesmas faixas | Fixture alinhada ao handler e contrato existentes |
| tests/magazordSeoPreparation.test.mjs | 18; 38; 178; 211 → mesmas linhas | Política negada e mocks de advance retornando linha |
| tests/magazordSeoOperational.test.mjs | novo → 1–99 | Fixtures LVP032, política, guards, intenção, revogação e incerteza |
| tests/magazordSeoOperationalSql.test.mjs | novo → 1–95 | PostgreSQL real, privilégios, concorrência e legado |
| supabase/migrations/20261209012138_seo_operational_authorization.sql | nova → 1–107 | Política, locks e regra de início no trigger |
| RELATORIO_CODEX.md | histórico integral preservado → este acréscimo | Encerramento e pendências |

### Resultados efetivos reaproveitados, sem repetição de suítes

Os resultados abaixo pertencem à execução anterior, cujo código foi preservado nesta retomada. Não foram executados novamente testes, TypeScript ou build.

1. SEO em memória: **77 aprovados**, reunindo magazordSeoOperational, magazordSeoPreparation e magazordSeoLookup. Inclui política ausente/desligada/habilitada, escopo incorreto, erro de leitura, MFA/permissões/runtime/produção, revisão/fingerprint/preserved, legado recusado, LVP032, divergência prévia, concorrência, resposta perdida, revogação/versão, PATCH 409/201 recusados, GET inconclusivo e nenhum reenvio. Esses 77 estão incluídos na regressão de 464 abaixo; não somar duas vezes.
2. PostgreSQL isolado **17.12: 10 testes aprovados** (teste pai e nove subtestes), sem falhas/skips. Migração preservando linhas anteriores, RLS/grants efetivos, aplicação sem UPDATE de autorização/política, evidência automática, monotonicidade, legado, três conexões com um único vencedor do CAS, revogação bloqueando CAS e CAS bloqueando revogação até fim da transação. Instância loopback temporária encerrada/limpa; não se usou o banco remoto como substituto. Dependências/runtime ficaram em diretório temporário, sem alteração de configuração do projeto ou sistema.
3. Regressões direcionadas: **464 testes, 463 aprovados e uma falha**, sem cancelamentos/skips. TAP preservado em %TEMP%/isbn-seo582-regression.tap. Abrange os três arquivos SEO, mediaQueue, sustainableMediaUi, magazordMediaFlow, magazordMedia, magazordPriceRuntime, magazordRegistrationRuntime, magazordRegistration, magazordRegistrationValidation, magazordPrice, magazordPriceTransport, magazordStock, magazordCharacteristicsFlow, magazordCharacteristicsClient, mfa e mfaSecurityGaps. Handlers ESM e demais casos passaram; rede real bloqueada por tests/helpers/noNetwork.mjs.
4. Falha única: tests/mfaSecurityGaps.test.mjs:152, comparação textual do predicado Storage. Arquivos SQL locais contêm CRLF; a string esperada usa LF. Nesta retomada, inspeção estática confirmou igualdade após normalização CRLF→LF para read e insert. Teste e fixtures correspondem por SHA-256 à captura anterior à implementação SEO. Trata-se de divergência preexistente de terminação de linha, não de alteração MFA introduzida nesta fase; nenhuma correção fora do escopo foi feita. A suíte permanece formalmente com uma falha.
5. Total combinado sem duplicar a suíte SEO: **474 testes contabilizados, 473 aprovados e uma falha** (inclui teste pai PostgreSQL). Não declarar aprovação integral.
6. TypeScript: node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit, **exit 0**. Build: npm run build, **exit 0**, Vite 6.4.3, 2086 módulos; avisos de importação estática/dinâmica Supabase e chunk acima de 500 kB. Artefatos somente locais/ignorados. Não houve ensaio remoto ou gravação SEO.

### Inconsistência identificada e proposta pendente

server/magazordSeoOperation.ts:38 ainda exige apenas 12000 ms restantes antes da segunda autorização/CAS. A introdução de leituras adicionais de política não foi acompanhada de atualização desse orçamento. O handler limita chamadas Supabase a 2000 ms, PATCH a 4000 ms e GET Magazord a 3000 ms; a sequência posterior inclui múltiplas leituras de política, CAS e persistência. Portanto, os 12 segundos não representam margem conservadora para o novo caminho. O deadline geral e os estados incertos continuam protegendo contra repetição, mas pode haver intenção consumida e confirmação/persistência interrompida por prazo insuficiente.

A correção planejada para 18000 ms e seu teste de fronteira **não foram executados**: a revisão automática foi interrompida pelo limite de utilização, antes de executar o comando; não houve rejeição por avaliação de insegurança. Também não foram acrescentados os casos SQL complementares planejados de canal divergente e reconciliação com privilégio SELECT de política revogado. Não apresentar esses casos como validados. Nesta retomada, a inconsistência foi documentada antes de qualquer proposta de mudança, conforme solicitado; nenhum código foi alterado. Proposta para autorização posterior: ajustar orçamento, confirmar sua conta contra os limites reais e acrescentar testes específicos, repetindo apenas os testes afetados e verificações necessárias. O comentário antigo sobre scoped release na linha 5 também pode ser atualizado nessa correção SEO.

### Checkpoint, procedimento futuro e limites

A implementação está local e preservada, mas **não está liberada para publicação/aplicação** enquanto a pendência de orçamento e o aceite da falha de regressão não forem resolvidos explicitamente. Próxima etapa proposta: autorizar correção pontual/testes pendentes, revisar diff final e registrar checkpoint dos arquivos/DDL. Para aplicação futura autorizada: conferir novamente schema efetivo e estado da revisão existente, aplicar somente a migração revisada com política ausente/desabilitada, verificar privilégios e bloqueio legado, publicar Preview isolada e conferir SHA/READY/proteções. Somente após autorização separada criar política inicialmente desligada e habilitar o escopo piloto; recuperar a mesma revisão e homologar uma tentativa pelo botão existente, confirmando por GET. Nunca reaplicar globalmente migrations pendentes sem revisão.

Revogação futura: desabilitar política central (versão incrementada), observar operações em voo e reconciliar sem retry. Manter schema aditivo e histórico; não resetar jobs, apagar evidência ou reverter automaticamente conteúdo externo. Retorno de código exige revisão/autorização própria e política desligada; trigger novo permanece bloqueando início legado.

Nenhuma migração foi aplicada ao Supabase remoto, política habilitada, autorização emitida, variável alterada ou operação Magazord realizada. LVP032 real, LVP031f1 e mídia 96 preservados. Sem commit, push, deployment ou alteração de produção. Nesta retomada, única edição: este relatório. Aguardar autorização para qualquer correção funcional ou alteração remota.

Verificação final da retomada: git diff --check aprovado (exit 0), apenas avisos de normalização LF/CRLF. Conferência final de hashes manteve o conjunto previsto de alterações; histórico anterior do relatório preservado byte a byte.


## Fase 5.8.2.1 — Ajuste final do orçamento SEO (2026-12-09)

### Ambiente, escopo e preservação

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD d20aedd11836bdbfd79fbfef8ebf5b06001c168e. Captura SHA-256 em %TEMP%/isbn-5821-baseline.json antes das edições. Alterados nesta rodada somente server/magazordSeoOperation.ts, tests/magazordSeoOperational.test.mjs, tests/magazordSeoOperationalSql.test.mjs e este acréscimo. Demais arquivos do pacote 5.8.2 preservados, inclusive migração, handler, store, transporte, autorização, frontend/dispatcher/Auth e domínios comerciais. Não se modificou isbn-layout-claro. Histórico deste relatório preservado byte a byte.

### Orçamento adotado e limites reais

Ajustado o mínimo restante de 12000 para **18000 ms**, medido após lookup/pré-leitura e antes da segunda autorização/CAS. O deadline global permanece 28000 ms (server/magazordSeo.ts:27); limites do fetcher permanecem Supabase 2000 ms, PATCH Magazord 4000 ms e GET Magazord 3000 ms (linhas 28–31). Nenhum timeout/configuração foi ampliado.

Conta do caminho de sucesso a partir da verificação: segunda autorização/política 2s + política no advance 2s + CAS 2s + política no transporte 2s + PATCH 4s + GET de confirmação 3s + persistência final 2s = **17s**, acrescidos de **1s de margem**. A trava original de 12s não cobria essa sequência. O limite interno do store de 5s e os limites dos leitores são combinados com os limites mais curtos e deadline do handler, não somados em série. A conta aplica-se ao caminho real montado pelo handler; injeções unitárias sem esse wrapper não redefinem limites de produção do fluxo.

Os 18s são reserva conservadora, não garantia de conclusão sob suspensão do processo, atraso de runtime ou falha externa. Se as pré-leituras consumirem mais de 10s do deadline, o envio é recusado antes da segunda autorização/CAS. Bloqueio conservador, intenção persistida, estados incertos e ausência de retry permanecem. Nenhuma nova consulta ou regra de autorização foi introduzida.

### Arquivos e linhas alterados nesta rodada

Intervalos inclusivos anteriores correspondem ao checkpoint 5.8.2 imediatamente anterior, não ao HEAD publicado.

| Arquivo | Antes → depois | Ajuste |
| --- | --- | --- |
| server/magazordSeoOperation.ts | 5; 38 → 5; 38–39 | Comentário de política/evidência e orçamento 18000 com conta documentada |
| tests/magazordSeoOperational.test.mjs | 5; fim 99 → 5; 100–113 | Exportação de executeSeoOperation para harness; dois casos de fronteira |
| tests/magazordSeoOperationalSql.test.mjs | 28; 31; inserção antes de 91 → 28; 31; 91–105 | Canal parametrizado na fixture e dois subtestes SQL adicionais |
| RELATORIO_CODEX.md | histórico até 5.8.2 → esta seção | Resultados e prontidão técnica |

Nenhuma mudança SQL na migração existente foi necessária. O comentário obsoleto scoped release do lifecycle foi substituído pela descrição da política operacional e evidência persistida do CAS.

### Testes efetivamente executados

Comando: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordSeoOperational.test.mjs tests/magazordSeoOperationalSql.test.mjs tests/magazordSeoPreparation.test.mjs.

**87 testes aprovados, zero falhas/cancelamentos/skips**, exit 0. Composição: 40 testes operacionais, 35 de preparação/ciclo compartilhado e 12 contabilizados no PostgreSQL (teste pai + onze subtestes). Quatro casos novos contabilizados: dois de fronteira e dois SQL. Não se repetiram indiscriminadamente as 474 verificações anteriores; a seleção cobre os consumidores afetados do lifecycle e o harness SQL alterado.

- **17999 ms:** seo_budget_insufficient antes da segunda autorização, zero CAS e zero PATCH; revisão original intacta. **18000 ms:** uma tentativa, CAS de início e confirmação, duas leituras e resultado confirmed; snapshot original intacto. São testes determinísticos do limiar, sem aguardar 18 segundos reais.
- **Canal divergente, PostgreSQL real:** política habilitada no canal 1 não autoriza job criado no canal 2; trigger retorna 23514 e a linha inteira permanece igual. Não se altera canal de revisão existente para fabricar o cenário.
- **Reconciliação sem SELECT da política:** revogação efetiva em service_role comprovada por SELECT recusado com 42501; job histórico avança reconciling→confirmed sem consultar política, preservando autorização, snapshot e fingerprint. Privilégio restaurado no finally somente na instância descartável. Isso valida transições do diário; confirmação real continua exigindo GET pela aplicação.
- PostgreSQL **17.12 isolado**, loopback, com os testes anteriores de privilégios, preservação, CAS entre três conexões, legado e revogação concorrente também aprovados. Instância encerrada e diretório temporário removido pelo harness. Não houve consulta ou escrita remota.
- Rede externa bloqueada pelo preload no processo de testes; Auth/diários/Magazord do harness em memória usam fixtures. Nenhuma Meta Description ou fotografia real enviada.

Verificações finais: node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit **exit 0**; npm run build **exit 0**, Vite 6.4.3, 2086 módulos, mantendo avisos conhecidos de importação estática/dinâmica Supabase e chunk acima de 500 kB. Artefatos apenas locais ignorados. git diff --check aprovado antes da documentação; conferido novamente após este acréscimo. Sem repetição de testes MFA; sua divergência LF/CRLF permanece limitação conhecida explicitamente aceita pelo responsável. Não se declara que a regressão anterior passou integralmente.

### Prontidão e próxima autorização

Pendências pontuais de orçamento e dois casos SQL da Fase 5.8.2 resolvidas. **Pacote tecnicamente pronto para aplicação controlada da migração e publicação em Preview**, considerando a limitação MFA aceita e as verificações operacionais prévias necessárias. Essa conclusão não aplica nem autoriza alterações remotas nesta rodada.

Procedimento futuro, somente após autorização: reconferir schema/revisão e pacote exato; aplicar exclusivamente a migração SEO revisada com política ausente/desligada; validar RLS/grants e bloqueio legado; publicar Preview isolada e conferir SHA/READY/proteções. Habilitação do escopo e gravação real pelo botão exigem autorização própria posterior. Preservar mesma revisão LVP032; não resetar/recriar, alterar LVP031f1 ou associar mídia 96. Em suspensão operacional, desligar política central e reconciliar operações em voo sem reenvio; não desfazer automaticamente conteúdo externo ou remover histórico.

Sem migração remota, política habilitada, operações Magazord, variáveis alteradas, commit, push, deployment ou alteração de produção. Implementação preservada fora dos ajustes autorizados. Aguardar autorização para a próxima etapa.


## Fase 5.8.3 — Migração e publicação SEO (2026-12-09)

### Conferência e aplicação da migração

Worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD anterior d20aedd11836bdbfd79fbfef8ebf5b06001c168e. Conferidos exatamente os onze arquivos do pacote 5.8.2/5.8.2.1: cinco módulos server/magazordSeo*, quatro testes SEO e este relatório, além da migração SQL (cinco + quatro + um + um). Sem alterações funcionais adicionais ou repetição de testes aprovados. Histórico documental integral preservado; checkpoint SHA-256 em %TEMP%/isbn-583-publication-checkpoint.json.

Projeto Supabase confirmado jcxdkrpmrfbrhzwbzhph, ISBN Livraria Sul, ACTIVE_HEALTHY, PostgreSQL 17.11.0.003. Inspeção prévia de colunas/constraints/triggers/RLS/grants confirmou compatibilidade. Vercel isbn, prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e, equipe team_6Mb3ib4RldlG91XsfpCCDvYF, conta Pessoal. O domínio comercial isbn.silveiralab.com.br estava vinculado ao deployment production dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, SHA 0757d19bcae505ca0b78a9c9dd16804e79b5ec52; a produção mais recente listada era dpl_93k31WakVCn6pkdJ8e9hNT1KrDsc, SHA e04d31566d9a4791f019f48c3a16894088d2925c. Leitura desses commits não contém fluxo/diário SEO nem referências a magazord_seo_jobs no código de aplicação. Não identificado impacto funcional fora de SEO. Preview anterior dpl_CQUsEaxwt1WAbguXnenuXRTR5BKq/d20aedd: leituras e reconciliação permanecem; início legado é deliberadamente bloqueado pela migração. Não foi feito ensaio funcional em produção.

Aplicada exclusivamente supabase/migrations/20261209012138_seo_operational_authorization.sql, por Supabase apply_migration, resultado success=true. SHA-256 do arquivo aplicado: 1f91c8c3c25e52a47a2300ee9a6c56aba466ad31682f5f25567fe953f9b4ae07. Registro remoto gerado pelo conector: versão 20261209121633, nome seo_operational_authorization; o timestamp remoto difere do prefixo local 20261209012138. Essa correspondência fica documentada; não renomear arquivo, reaplicar ou reconciliar histórico automaticamente. Nenhuma outra migração pendente executada.

### Verificação posterior exclusivamente por leitura

Consulta às 2026-12-09T12:16:46.897636Z confirmou: tabela operacional com oito colunas, enabled=false e policy_version=1 por padrão; RLS ativo nas duas tabelas, proprietário postgres; service_role somente SELECT na política e UPDATE apenas stage/revision no diário; sem grants anon/authenticated na política. Quatro triggers habilitados, funções invoker/search_path fixo. Corpos remotos das duas funções alteradas correspondem ao SQL aplicado, comparados após normalização apenas de espaços. Guarda de início recusa recibo legado não vazio e ausência/política desabilitada; nenhum UPDATE de ensaio foi executado remotamente para testar recusa. Comportamento operacional já validado nos testes PostgreSQL isolados aprovados.

**Zero linhas de política; zero políticas habilitadas.** Preservação das linhas verificada antes/depois por contagem e digest MD5 da concatenação ordenada do JSONB integral, sem expor o restante do acervo: três jobs SEO, digest e739acc03d1129f23014b1b4569891f8; 26 cadastros, digest 2457524467f437fa9747a8cc282dfa6c, ambos inalterados. Digest usado como conferência de não alteração, não como substituto do fingerprint SHA-256 da revisão.

LVP032 mantém operationId 125cf424-9adc-467c-8141-56471bd3fd7d, registrationId 17916a3e-4026-4b1f-8c72-715e77af3289, loja/ator já documentados, canal 1, página 89, prepared/revision=0, write_authorization={}, snapshot e timestamps inalterados. Fingerprint 9347107da209182ac863d321787d63749276a5dd1cd19dfdd098414f13d96585 e texto Frankenstein preservados. Cadastro permanece verified. Nenhuma operação na Magazord.

### Publicação autorizada — registro de preparação

Após verificação satisfatória da migração, autorizado commit exclusivamente dos onze arquivos e push da branch de homologação, com publicação somente Preview. Mensagem adotada: feat: add scoped SEO operational authorization. Não há alteração de variável de ambiente/configuração, promoção, atribuição manual de alias ou domínio comercial. SSO Protection observada ativa, deploymentType=all_except_custom_domains; Node 24.x preservado. SHA/ID/URL/READY serão registrados abaixo após confirmação real, sem predizê-los neste commit. O registro final posterior ficará documentalmente no worktree, para não criar outra publicação apenas para inserir identificadores que ainda não existiam.

Nenhuma política habilitada, Meta Description gravada, cadastro recriado ou intervenção em LVP031f1/mídia 96. Aguardar autorização posterior para habilitação do escopo e homologação prática.


### Publicação confirmada — resultado final

Commit **3db3901d5618eea8c255c454ad4cc5a492a5b22e**, mensagem feat: add scoped SEO operational authorization, contendo exatamente os onze arquivos autorizados. Push realizado somente para refs/heads/feature/magazord-homologacao-etapa3; git ls-remote confirmou o mesmo SHA. A primeira consulta de ls-remote na sandbox não conectou; a leitura autorizada com acesso de rede confirmou o resultado, sem novo push.

A integração Git publicou automaticamente somente **Preview** (target=null, nunca production), deployment **dpl_8NpHVVjbtJ92SMtCXUzqNqK8JQud**, estado **READY**, SHA/branch correspondentes ao commit local/remoto, source=git, aliasError=null. URL imutável: https://isbn-4qg6f5yox-silveira8393-svgs-projects.vercel.app. Nenhum segundo deployment manual, promoção ou chamada de alteração de aliases foi realizado. A integração manteve sua associação automática normal do alias de branch à Preview; o domínio comercial foi conferido separadamente e permanece no deployment production anterior dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, sem mudança de updatedAt.

Proteções do projeto conferidas antes/depois: SSO ativo em all_except_custom_domains; passwordProtection desabilitada e trustedIps desabilitado conforme configuração preexistente; Node 24.x e lista de domínios preservados, updatedAt do projeto inalterado. Nenhuma configuração ou variável de ambiente foi alterada/lida em segredo. READY confirma publicação, não homologação funcional de escrita SEO. Não foram invocados endpoints da aplicação ou da Magazord para ensaio operacional.

Política SEO permanece **ausente/desabilitada por padrão**: zero linhas, zero habilitações. LVP032 preservado prepared/revision=0, mesmo fingerprint/snapshot e recibo vazio, conforme verificação pós-migração; nenhuma tentativa real. Nenhuma operação em LVP031f1/mídia 96. Sem impedimento operacional nesta publicação; limitação de teste MFA LF/CRLF continua aceita conforme fase anterior.

Este registro final com SHA/ID/URL foi acrescentado após o deployment e permanece **somente como alteração documental local ainda não commitada**, intencionalmente, evitando outro commit/push/deployment para registrar a própria publicação. O commit publicado já contém todo o histórico anterior e o resultado satisfatório da migração. Hashes dos dez arquivos de implementação/testes/migração conferidos contra checkpoint pré-commit, sem alterações posteriores. git diff --check final aprovado, somente avisos de normalização LF/CRLF. Aguardar autorização específica para habilitar política e realizar homologação prática; nenhuma habilitação ou gravação antecipada.


## Fase 5.8.4 — Habilitação operacional SEO (2026-12-09)

### Ambiente e ação autorizada

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, SHA 3db3901d5618eea8c255c454ad4cc5a492a5b22e. Deployment de referência dpl_8NpHVVjbtJ92SMtCXUzqNqK8JQud, Preview já READY conforme fase anterior; nenhuma nova publicação. Apenas RELATORIO_CODEX.md tinha alteração local preexistente, preservada. Aplicado o mecanismo existente, sem implementação nova ou repetição de testes. Conector Supabase ISBN Livraria Sul, projeto jcxdkrpmrfbrhzwbzhph, current_user=postgres confirmado antes da escrita.

Leitura prévia às 12:20:46Z confirmou ausência de políticas e LVP032 íntegro. Em uma transação, com validação do checkpoint e recusa em caso de política preexistente ou mudança da revisão, INSERT da política com defaults enabled=false/policy_version=1, seguido de UPDATE exclusivamente enabled=true no mesmo escopo e versão inicial. Trigger existente gerou versão 2 e dados administrativos; nenhuma escrita direta de evidência no diário. Não foram alterados schema, grants, RLS, funções, código ou configurações.

| Campo | Resultado confirmado |
| --- | --- |
| environment | homologation |
| store_id | 6058abd1-96e5-465b-a1df-292e5cf76de3 |
| channel_id | 1 |
| enabled | true |
| policy_version | 2 |
| created_at | 2026-12-09 12:20:59.345539+00 |
| updated_at | 2026-12-09 12:20:59.347146+00 |
| updated_by | postgres |

### Verificação posterior e proteções

Leitura independente às 2026-12-09T12:21:11.296825Z confirmou exatamente uma política no escopo, uma linha total e zero outros escopos habilitados. Versão válida positiva, abaixo do limite inteiro seguro. A política é operacional para esse escopo, não uma autorização individual exclusivamente para LVP032; cada operação ainda depende de revisão preservada e confirmação manual, além das guardas existentes.

A linha integral LVP032 foi comparada com o checkpoint pré-habilitação e permaneceu idêntica: operationId 125cf424-9adc-467c-8141-56471bd3fd7d, registrationId 17916a3e-4026-4b1f-8c72-715e77af3289, actorId c551813b-236c-4d24-8778-b748fa6a02cc, loja acima, Pai LVP032/Filho 9788594540188, canal 1/página 89, prepared/revision=0, write_authorization={}, snapshot, fingerprint e timestamps preservados. Fingerprint 9347107da209182ac863d321787d63749276a5dd1cd19dfdd098414f13d96585. snapshot.writeEnabled=false permanece histórico; elegibilidade atual só será apresentada na resposta status do backend.

Bloqueio de produção mantido: CHECK da política aceita somente environment=homologation, e seoRuntimeAllowed no código publicado exige base exclusiva de homologação, VERCEL_ENV=preview, branch autorizada, hostname/SHA/deployment válidos e Origin correspondente. Habilitação de política não substitui essas guardas, MFA/AAL2, permissões, ator/loja/cadastro verified, provas de identidade, fingerprint, comparação prévia, CAS/tentativa única, revalidação de versão e confirmação GET. Não foi realizado envio em produção para testar bloqueio; o mecanismo e os testes aprovados permanecem inalterados.

### Recuperar LVP032 na Preview e homologar manualmente

1. Abrir https://isbn-4qg6f5yox-silveira8393-svgs-projects.vercel.app e cumprir legitimamente a proteção Vercel. Entrar no ISBN com o mesmo ator/loja da revisão e MFA/AAL2; sessão de outro hostname pode exigir novo login. Não copiar tokens/cookies/snapshots entre origens.
2. Em **Retomar imagens de livro já homologado**, informar Pai **LVP032** e Filho **9788594540188** e clicar **Localizar cadastro homologado**. Esse lookup recupera o cadastro verified existente; não recria produto. Não acionar continuação/envio de imagens ou outras etapas comerciais.
3. Na seção SEO, clicar **Consultar revisão SEO**, sem preencher novo texto nem clicar Preservar revisão SEO. Conferir a mesma operação, canal 1, página 89, status prepared e writeEnabled=true (refletido no botão de confirmação habilitado). A disponibilidade efetiva na interface ainda será homologada pelo operador; nenhuma chamada status foi feita nesta etapa.
4. Conferir o texto congelado exatamente: Frankenstein, de Mary Shelley. Uma criatura quase humana que deseja ser um de nós, mas só encontra medo, ódio e morte pelo caminho. O valor anterior é ausência preservada, não o texto literal Não informado.
5. O operador realizará manualmente uma única confirmação em **Confirmar atualização única da Meta Description**. A aplicação mantém suas pré-leituras, CAS/evidência automática, no máximo um PATCH e GET posterior. Não realizar gravação direta por API. Se houver bloqueio, divergência ou resultado incerto, não criar nova revisão, resetar ou repetir envio; registrar o diagnóstico e comunicar o resultado para avaliar a reconciliação existente.

Referências de recuperação: src/components/magazord/MagazordExistingMedia.tsx:48–88 e src/components/magazord/MagazordSeo.tsx:51–54; guardas de produção em server/magazordSeoAuthorization.ts:12–18.

### Encerramento

Política habilitada, sem qualquer gravação Meta Description pelo agente. Nenhum endpoint Magazord foi chamado, revisão alterada, cadastro recriado, variável modificada, commit/push/deployment realizado ou produção alterada. LVP031f1/mídia 96 não foram acessados. Apenas esta atualização documental local foi acrescentada; histórico anterior e registro pós-publicação ainda não commitado preservados. git diff --check final conferido após o acréscimo. Aguardar homologação prática pelo operador.


## Encerramento da Fase 5.8 — SEO homologado (2026-12-09)

### Homologação prática informada pelo responsável

Preview SHA 3db3901d5618eea8c255c454ad4cc5a492a5b22e, deployment dpl_8NpHVVjbtJ92SMtCXUzqNqK8JQud. O responsável informou recuperação da revisão preservada de Frankenstein, Pai LVP032/Filho 9788594540188, canal 1/página 89, sem recadastro. Política operacional habilitou o botão, acionado uma única vez. Resultado exibido pelo ISBN: **Texto confirmado por leitura da página preservada.** Meta Description confirmada visualmente no painel Magazord, indicador 131/160 caracteres, conforme relato do operador.

Também conferidos visualmente pelo responsável: dados do Pai e Filho, tributação, peso e dimensões da derivação, fotografia principal ID 97, nove características bibliográficas, descrição geral/resumida e preço R$ 40,00. Essas verificações são evidências manuais fornecidas, sem repetição pelo agente ou novas consultas à Magazord.

### Confirmação técnica por leitura pontual do diário

Ambiente local conferido: C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, SHA acima. Apenas o relatório tinha alterações preexistentes, integralmente preservadas. Executado exclusivamente SELECT no diário SEO do projeto Supabase jcxdkrpmrfbrhzwbzhph, conector ISBN Livraria Sul, filtrado por operação/cadastro/loja/ambiente/Pai/Filho/canal/página; uma correspondência. Nenhum comando de mutação, status/reconcile da aplicação ou chamada Magazord nesta atividade.

| Campo | Estado final confirmado |
| --- | --- |
| operationId | 125cf424-9adc-467c-8141-56471bd3fd7d |
| registrationId | 17916a3e-4026-4b1f-8c72-715e77af3289 |
| storeId / actorId | 6058abd1-96e5-465b-a1df-292e5cf76de3 / c551813b-236c-4d24-8778-b748fa6a02cc |
| Ambiente / Pai / Filho | homologation / LVP032 / 9788594540188 |
| Canal / página | 1 / 89 |
| Diário | **confirmed, revision=2** |
| fingerprint | 9347107da209182ac863d321787d63749276a5dd1cd19dfdd098414f13d96585 |
| Evidência automática | mode=seo_operational_v1, policyVersion=2 |
| authorizedAt | 2026-12-09T12:26:01.410548+00:00 |
| created_at | 2026-12-09 00:06:59.532105+00 |
| updated_at | 2026-12-09 12:26:02.260423+00 |

Evidência contém os onze campos previstos e coincide com a operação, cadastro, ator, loja, ambiente, canal, página e fingerprint; data válida e versão 2, correspondente à habilitação anterior. Snapshot mantém before={kind:absent}, desired com o mesmo texto e preserved={title:Frankenstein - Frankenstein,opcoes:[],conteudoEspecifico:false}; snapshot.writeEnabled=false continua histórico, sem representar a elegibilidade operacional atual.

Texto confirmado da revisão: Frankenstein, de Mary Shelley. Uma criatura quase humana que deseja ser um de nós, mas só encontra medo, ódio e morte pelo caminho.

O estado confirmed/revision=2 é coerente com a sequência prepared/0→attempt_started/1→confirmed/2 do código publicado: evidência gerada no CAS e confirmação por GET exigida pelo fluxo. A linha final não é log HTTP bruto nem contador independente de chamadas; o acionamento único e a confirmação visual são atribuídos ao operador. Identidades, fingerprint e revisão original foram reaproveitados sem recriação.

### Conclusão e limites

**Fase 5.8 encerrada com homologação prática e estado técnico confirmado.** Política operacional de homologação mantida sem alteração para os próximos cadastros, no escopo environment=homologation/storeId=6058abd1-96e5-465b-a1df-292e5cf76de3/channelId=1. Última verificação da política na Fase 5.8.4: enabled=true, policy_version=2 e nenhum outro escopo habilitado; não se repetiu sua consulta nem se ampliou escopo nesta etapa. Bloqueios de produção permanecem no código/schema inalterados. A limitação conhecida do teste MFA LF/CRLF permanece registrada, sem impedir o aceite já concedido.

Única edição desta atividade: acréscimo documental neste relatório, sem commit. Sem código, banco, configuração, variáveis, produção, novas gravações, push ou deployment; nenhum teste repetido. Histórico anterior preservado byte a byte e diff --check final conferido após o acréscimo. Aguardar autorização para a próxima fase.


## Fase 5.9.1 — Diagnóstico de imagem online LVP033 (2026-12-09)

### Ambiente, leituras e operação preservada

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 3db3901d5618eea8c255c454ad4cc5a492a5b22e. Somente o relatório tinha alterações anteriores, preservadas integralmente. Investigação sem implementação, testes de regressão, alteração de código/configuração, escrita remota, commit/push/deployment. Cadastro, preço e estoque confirmados são evidências fornecidas pelo operador; não foram novamente consultados.

SELECT pontual no diário de mídia do Supabase jcxdkrpmrfbrhzwbzhph, limitado a LVP033/9786555342956/homologation/loja autorizada, retornou uma linha: operationId c76894a2-9090-49ac-bcaa-9ad3a279393e, registrationId b1149e22-8473-4236-8ddc-f521993e8ed7, posição 0, **upload_started/media_id=null**. Fingerprint f0244be2d892ac2bd94d32cebcc12a4c15094edb60840967b171454888f3e4c2; created_at 2026-12-09 12:33:36.166549+00, updated_at 12:33:36.460916+00. Nenhuma associação confirmada por essa linha; não se fez GET Magazord de vínculos nem se concluiu ausência global de mídia remota. LVP031/LVP032 não foram consultados ou alterados.

Referência exata persistida: **https://m.media-amazon.com/images/I/919HX7Tfw8L.jpg**. Não é fotografia local nem URL convertida em local-photo. A origem anterior da descoberta bibliográfica não é registrada no diário; o host comprova referência Amazon, não qual serviço de pesquisa a selecionou.

### Logs e arquivo atual

Consulta exclusivamente de leitura dos logs Vercel, deployment dpl_8NpHVVjbtJ92SMtCXUzqNqK8JQud, janela 12:32–12:35Z, confirmou requestId da aplicação 66465160-9e6b-4bcd-8cbd-b378bc08fd3c (invocação Vercel 4b776-1796819615729-431e9cbf6b2a, Node 24.x). Eventos: source HTTP 200/JPG/765937 bytes/191ms; preparation ok/765937 bytes/payload 1021359 bytes/17ms; reserva CAS HTTP 200/82ms; upload HTTP 400/http_rejected/1383ms. Também há INSERT inicial do diário HTTP 201/110ms. A reserva HTTP 200 é Supabase, não aceite da Magazord. HTTP ISBN 409 foi informado pelo operador e corresponde ao catch conservador do código; HTTP remoto comprovado no log é 400. Não houve evento duplicado transport para a rejeição.

GET público da referência exata, sem autenticação/redirecionamento, limitado a 5 MiB/12s, retornou HTTP 200, Content-Type image/jpeg, Content-Length 765937 e Last-Modified Mon, 21 Aug 2023 11:50:59 GMT. Cópia diagnóstica somente em %TEMP%/isbn-591-919HX7Tfw8L.jpg; nenhum arquivo original foi editado, convertido ou reenviado.

| Fato do arquivo atual | Resultado |
| --- | --- |
| Formato real | JPEG progressivo, SOF2 (0xC2), 8 bits, três componentes |
| Dimensões/pixels | 1737 × 2560; 4.446.720 pixels |
| Tamanho | 765937 bytes |
| SHA-256 | 24f0bba35d7c5ca3ff16f33b7b5c32c4f6410b7a2de4a1019d3220be40816433 |
| Estrutura | JFIF + EXIF, scans progressivos; EOI no final, zero bytes posteriores |
| Inspeção localPhotoStructure | jpg, alpha=false, orientation=1, metadata=true |
| Integridade | validateMediaImage aprovado; decodificação System.Drawing/GDI+ bem-sucedida, bitmap RGB 24 bits |
| Conteúdo visual | Capa Rangers — Ordem dos Arqueiros, Ruínas de Gorlan, Livro 1, John Flanagan/Fundamento |

O scanner independente de marcadores e o validador do próprio projeto concordam; a abertura/decodificação nativa e inspeção visual não mostraram corrupção. Pillow não estava instalado; usado decoder Windows já disponível, sem instalar dependências. Não houve criação de imagem derivada. Integridade confirmada para os bytes baixados agora, não certificação de compatibilidade de todos os decoders.

**Limite temporal:** URL externa é mutável. Igualdade de tamanho e tamanho do payload com os logs é forte correspondência, mas não prova igualdade binária com o upload histórico: os logs não registram SHA-256 da imagem, e o fingerprint do diário vincula identidade/referência, não digest dos bytes remotos. O hash acima é do GET atual; não apresentá-lo como hash histórico comprovado.

### Comparação dos fluxos e payloads

| Etapa | Online | Fotografia local |
| --- | --- | --- |
| Entrada frontend→ISBN | JSON com referência HTTPS | Blob application/octet-stream + headers de referência/hash |
| Preparação | Fila com referência existente não chama prepareLocalPhoto; backend faz GET limitado/MIME/assinatura | Inspeção/hash, decode navegador; preserva original ou reencoda se tamanho/pixels/orientação/privacidade exigirem |
| Limites operacionais | 5 MiB e validação estrutural de até 16 milhões de pixels | Saída até 4.000.000 bytes/16 milhões de pixels; backend verifica tamanho/hash/estrutura |
| Transformação | Não redimensiona, reencoda ou remove EXIF | Condicional; não há lado máximo universal nem normalização obrigatória de todo JPEG |
| ISBN→Magazord | Mesmo buildMagazordImageUpload | Mesmo buildMagazordImageUpload |

Ambos usam POST /api/v2/site/midia/upload com JSON contendo exatamente tipo=6, plataforma=1, tipoMidia=1, midiaFile=Base64 e nomeArquivo=32 primeiros hexadecimais de SHA-256 dos bytes transmitidos + extensão. Não há diferença de contrato externo baseada na origem. O transporte binário local é apenas navegador→ISBN; não é multipart na Magazord.

Reconstrução exclusivamente em memória com o helper existente e arquivo atual: nome 24f0bba35d7c5ca3ff16f33b7b5c32c4.jpg; Base64 com 1.021.252 caracteres; JSON com **1.021.359 bytes**, exatamente o log. SHA-256 desse JSON reconstruído: 512331cbe1b5da0c4fd5e092a25bc88b747510f5cb143fb603b04cb68df678e0. Nenhum corpo foi enviado. Mesmo conjunto de bytes no fluxo local produziria o mesmo payload; não se comparou com fotografias reais de outros produtos.

A imagem está abaixo de ambos os limites de bytes e do teto de pixels, orientation=1. Na preparação local padrão (removePersonalMetadata=false), passaria pela decodificação e poderia ser preservada sem recompressão. Se a opção explícita de remoção de metadados estivesse ativa, metadata=true motivaria transformação. Portanto, simplesmente reaproveitar o preparador local no caminho online não garante normalizar este JPEG progressivo nem resolver o 400.

### Causa comprovada versus hipóteses

**Comprovado:** uma resposta HTTP 400 foi recebida no POST de mídia após fonte e preparação aprovadas. Não é timeout/transporte, falha de obtenção da capa, excesso dos limites implementados ou erro de associação. O diário foi conservadoramente mantido upload_started sem ID; 400 não autoriza reset/retry nem prova inexistência de efeito remoto. Não se demonstrou erro na serialização Base64/JSON ou campos diferentes entre os fluxos.

A [documentação oficial Adicionar Mídia](https://docs-v2.api.magazord.com.br/api/post-midia/) consultada descreve 400 genericamente como parâmetros ausentes/incorretos; a página acessível não estabeleceu restrições específicas para JPEG progressivo, EXIF, lado de 2560 pixels ou teto de corpo que expliquem o caso. A documentação local também não comprova exigência de remover metadados ou um lado máximo Magazord.

**Não comprovadas:** incompatibilidade do decoder remoto com codificação/metadados; limite remoto adicional de dimensão/arquivo/corpo; validação de nome ou outro campo; condição específica de serviço/tenant. O fato de o JPEG ser progressivo ou conter EXIF não os torna causa. O payload ultrapassa 1.000.000 bytes, mas isso só seria relevante se tal teto remoto fosse comprovado; não se deve inventá-lo nem reduzir imagem por essa suposição. Também não confundir este 400 com o 409 remoto do incidente LVP031.

O evento remoto não contém remoteCode. safeRemoteCode conserva apenas allowlist de sete códigos e descarta mensagens/corpos livres; ausência pode significar outro envelope/código, resposta não JSON ou leitura diagnóstica inconclusiva. O corpo de erro histórico não foi armazenado e não pode ser reconstruído por novo upload. **Causa específica do 400 permanece indeterminada.**

### Menor próximo ajuste proposto, não implementado

Não há base para corrigir tamanho/formato/encoding ou arquitetura de upload como causa confirmada. Menor melhoria candidata é diagnóstica: registrar fatos técnicos limitados da imagem (dimensões/subtipo JPEG/presença de metadados) e categoria validada do erro remoto, estendendo somente códigos/envelope oficialmente comprovados; nunca registrar corpos livres, Base64, credenciais ou detalhes pessoais. Isso ajuda operações futuras, mas não recupera a mensagem do 400 passado.

Antes de qualquer normalização obrigatória, obter por leitura legítima com o administrador/suporte Magazord o motivo histórico da requisição de 09/12/2026 09:33:36–37 America/Sao_Paulo (12:33:36–37Z), endpoint de upload, e a regra de validação aplicável. RequestId citado é do ISBN, não comprovadamente ID recebido pela Magazord; usar horário/tenant e eventual correlação disponibilizada pelo fornecedor, sem reenviar credenciais/corpos no chat. Um novo ensaio de upload, inclusive da mesma imagem convertida, exigiria etapa expressamente autorizada e não é proposto como investigação sem efeitos.

Se restrição específica for confirmada, alterar apenas a preparação do caso incompatível, reaproveitando limites/validadores e preservando proporção, qualidade e rastreabilidade de bytes originais/transmitidos. Sem alteração do contrato externo comum ou reenvio automático. A operação atual LVP033 permanece bloqueada; sua eventual resolução exige autorização própria, sem trocar referência, resetar diário ou recadastrar.

### Referências locais e encerramento

| Arquivo/linhas inclusivas | Evidência |
| --- | --- |
| server/magazordMedia.ts:24–39; 91–121 | Allowlist e GET online/MIME/hash/nome, sem transcoder |
| server/magazordMedia.ts:198–205; 220–272 | Entrada local, preparação comum, CAS/upload e rejeição HTTP |
| server/magazordMediaImage.ts:5–9; 57–83 | Teto de pixels e scanner JPEG estrutural |
| shared/magazordMedia.ts:5; 24–39 | Limite online e construtor único JSON/Base64 |
| server/localPhotoTransport.ts:27–64 | Leitura binária local/hash/validação/nome |
| src/services/magazordMedia.ts:24–42 | JSON online versus Blob local na entrada ISBN |
| src/services/operationalMedia.ts:7–20; src/services/mediaQueue.ts:130–134 | Seleção referência/local e atalho de preparação |
| src/utils/prepareLocalPhoto.ts:24–85 | Motivos condicionais, decode, preservação/reencode |
| src/utils/localPhotoStructure.ts:34–63; src/utils/localPhotoBrowser.ts:13–36 | Scanner/orientação/metadados e decode/encode nativos |
| shared/localPhotoTransport.ts:3; shared/mediaImageLimits.ts:2 | 4.000.000 bytes locais / 16.000.000 pixels |
| server/magazordMediaRuntime.ts:17–29 | Logs sanitizados e allowlist remoteCode |
| docs/MAGAZORD_IMAGENS_ETAPA6.md:20–26; docs/FASE_5_4_PROCESSAMENTO_LOCAL_IMAGENS.md:49–59,99 | Contrato e limites documentados, sem lado máximo imposto |

Investigação concluída quanto à referência, fatos do arquivo, diferença de preparação e equivalência do payload. Causa remota específica pendente de evidência adicional, sem hipótese promovida a conclusão. Única edição: este acréscimo no relatório, preservando todos os bytes anteriores. Nenhum acesso a credenciais, alteração de diário/referência, upload, associação, cadastro, operação de escrita Magazord/Supabase, código/configuração/produção, commit/push/deployment. Não foram repetidas suítes de testes; executadas apenas inspeções do arquivo e reconstrução pura do payload. git diff --check final conferido após o acréscimo. Aguardar autorização.


## Fase 5.9.2 — Adequação automática de imagens e encerramento da retomada (2026-12-09)

### Ambiente, evidência e solução preservada

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD 3db3901d5618eea8c255c454ad4cc5a492a5b22e. Implementação da execução anterior preservada, sem reinício, reescrita ou ampliação nesta retomada. Comparação com %TEMP%/isbn-592-baseline.json: dezesseis arquivos rastreados funcionais/testes alterados na implementação e quatro novos; demais arquivos da captura idênticos. O relatório ainda tinha exatamente o hash do checkpoint anterior antes deste acréscimo; histórico integral preservado. Total do pacote: **21 arquivos**, incluindo este relatório. isbn-layout-claro não foi modificado.

Evidência adicional do operador: painel Magazord de homologação informa upload máximo 4MB e dimensões máximas 2000 × 2000. A imagem de 1737 × 2560 do LVP033 excede a altura permitida; isso comprova incompatibilidade dimensional com a regra informada, sem comprovar isoladamente a causa histórica do HTTP 400. As conclusões da Fase 5.9.1 permanecem como histórico anterior à nova evidência.

Reutilizado o preparador existente, com saída conservadora de **4.000.000 bytes, largura e altura até 2000**. Se compatível e sem necessidade de orientação/privacidade, mantém o próprio Blob e hashes idênticos. Se necessário, reduz proporcionalmente, sem corte/ampliação/deformação; reaproveita as estratégias existentes de formato/qualidade e valida novamente contêiner, dimensões, tamanho, orientação e metadados de saída. Procedimentos informados derivam dos resultados: redimensionamento, compressão, conversão, orientação e remoção de metadados efetiva, inclusive a decorrente de reencode necessário. A opção de privacidade existente permanece; não foi criada remoção obrigatória para originais compatíveis.

Fontes online usam nova action=source **somente de leitura no handler de mídia existente**, sem nova rota/dispatcher/serviço. Justificativa: acesso aos bytes no navegador pode depender de CORS; o caminho anterior exigia cadastro verified e obtinha a fonte durante upload, tarde demais para revisão. A ação mantém autenticação/AAL2/permissões/loja/base de homologação, Origin exata, allowlist HTTPS, ausência de redirects e limites existentes de leitura. Não consulta/reserva diário, grava Storage ou chama Magazord. URLs fora da allowlist continuam recusadas com orientação para remover/substituir; não se criou proxy arbitrário.

Aquisição online limitada a 5 MiB, deadline servidor/fonte existente e leitura cliente de até 15s. Preparador local limita entrada a 20.000.000 bytes e decodificação a 40 milhões de pixels antes de abrir o raster; obtenção online mantém o validador estrutural anterior de até 16 milhões de pixels. São limites de segurança de entrada, distintos do contrato de saída. Imagem fora desses limites pode ser bloqueada, mesmo que teoricamente redimensionável. Sem dependência, infraestrutura ou migração nova.

### Revisão, congelamento dos bytes e operação

PreparedImagesReview é montado automaticamente na revisão do cadastro, antes da confirmação real existente. Prepara sequencialmente URLs e reutiliza fotografias locais já preparadas, sem acrescentar botão/confirmação intermediária. O botão real e seu handler exigem imagens prontas; imagem impossível ou indisponível permanece bloqueada, identificada por número e mensagem Remova ou substitua esta imagem. Resultados com mesmo hash transmitido também bloqueiam confirmação para evitar envio duplicado. Simulador mantém suas regras anteriores.

Mensagem informativa exibida somente para imagens modificadas: As imagens [números] passaram por adequações automáticas para atender aos requisitos de envio à Magazord. Lista individual informa capa principal/adicionais, procedimentos efetivos e dimensões/bytes antes/depois. Originais compatíveis aparecem como preservados, sem alerta de transformação. Prévia passa a usar o Blob preparado, inclusive após erro anterior da URL de exibição.

A sessão em memória associa URL de origem à referência local-photo:v1 com hashes original/transmitido. captureMediaSelection usa essa associação ao congelar a fila, mantendo a ordem. O envio posterior utiliza o mesmo Blob via transporte binário já existente; não faz novo GET da URL nem processa novamente os bytes revisados. Metadados/procedimentos podem integrar snapshot, sem Blob/Base64/credenciais. O backend confirma hash transmitido e aplica também limites de saída antes de upload_started; o hash original permanece declarativo no protocolo existente. Contrato JSON/Base64 Magazord, CAS, envio sequencial, associação, estado incerto, liberação após linked e recuperação por identidade não foram substituídos.

Operações históricas não são migradas ou convertidas automaticamente. O caminho legado de referência continua com validação final dos novos limites; imagem incompatível é recusada antes da intenção de upload. Nenhuma operação real LVP031/LVP032/LVP033 ou mídia 96 foi lida, reiniciada, alterada ou reenviada nesta implementação/retomada.

### Arquivos e intervalos inclusivos

Antes = HEAD de referência (arquivos funcionais estavam inalterados no início desta fase); depois = worktree final. Faixas agrupadas incluem contexto da função.

| Arquivo | Antes → depois | Conteúdo |
| --- | --- | --- |
| shared/mediaImageLimits.ts | 2 → 2–8 | Limites comuns de saída/entrada/decodificação |
| shared/localPhotoTransport.ts | 3 → 3 | Reexport do mesmo limite de bytes |
| shared/magazordMedia.ts | 24–39 → 5; 25–40 | Limite preparado no construtor, campos externos preservados |
| server/magazordMediaImage.ts | 1–9; 18 → 1–19 | Distinção fonte/preparado e largura/altura/bytes |
| server/localPhotoTransport.ts | 63 → 63 | Validação dos bytes locais preparados |
| server/magazordMedia.ts | 154–155; 230 → 154–164; 239 | source sem escrita; validação antes da intenção |
| src/utils/prepareLocalPhoto.ts | 2; 8–85 → 2; 8–89 | Limites, redução proporcional e procedimentos reais |
| src/services/localPhotoSession.ts | 8–40 → 9–60 | Mapeamento URL/bytes, cache transitório, cancelamento e descarte |
| src/services/operationalMedia.ts | 8 → 8 | Congelar referências preparadas na ordem existente |
| src/services/mediaQueue.ts | 39–43 → 40–46 | Validação/serialização limitada de procedimentos |
| src/components/dashboard/RegistrationImage.tsx | 23 → 23–25 | Mostrar/resetar estado da prévia preparada |
| src/components/magazord/ProductRegistrationForm.tsx | 84; 135; 317 → 1; 85; 137; 319–320 | Preparação automática na revisão e sinal de prontidão |
| src/components/magazord/MagazordRealRegistration.tsx | 21; 49; 86–88 → 21–22; 51; 88–90 | Bloqueio de confirmação real antes da preparação |
| src/components/magazord/PreparedImagesReview.tsx | novo → 1–33 | Preparação e mensagens individuais, sem novos botões |
| src/services/prepareOnlineImage.ts | novo → 1–21 | Leitura autenticada limitada de fontes |
| src/utils/imagePreparationReview.ts | novo → 1–10 | Rótulos e medidas antes/depois |
| tests/prepareLocalPhoto.test.mjs | acréscimo após 182 → 183–193 | Limites exatos, proporção, segurança e metadados |
| tests/magazordMediaFlow.test.mjs | acréscimo após 395 → 396–404 | Fonte sem intenção, MFA/origem/allowlist/corrupção e legado |
| tests/sustainableMediaUi.test.mjs | 14; 19; 128; fim 216 → 15–16; 21–22; 131; 220–241 | Fixtures prontas, revisão mista, mensagens/erros/cancelamento/duplicatas |
| tests/imagePreparationBrowser.test.mjs | novo → 1–25 | Decode/reencode nativos no Edge offline |
| RELATORIO_CODEX.md | histórico anterior preservado → este acréscimo | Resultado e pendências |

### Verificações comprovadas, reaproveitadas nesta retomada

**300 casos distintos aprovados, zero falhas/cancelamentos/skips nos resultados finais correspondentes.** Não se executou novamente uma suíte de 300 nesta retomada. Base: seleção de 298 aprovada em %TEMP%/isbn-592-final.tap; depois, um caso adicional de duplicatas da revisão e um caso adicional de remoção efetiva de metadados foram aprovados nas suítes afetadas: 39 em isbn-592-ui-final.tap e 58 em isbn-592-preparer-final.tap. Os demais casos repetidos nesses dois arquivos não são somados outra vez. Foram acrescentados 24 casos nesta fase; a seleção também inclui um teste ESM preexistente.

Seleção: prepareLocalPhoto, localPhotoTransport, mediaQueue, sustainableMediaUi, magazordMediaFlow, magazordMedia, magazordPriceRuntime e imagePreparationBrowser. Executados com node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap e os arquivos pertinentes. Sem rede real nas integrações: Auth, diários, fonte e Magazord injetados por fixtures.

Cobertura: originais byte a byte; 2000 × 2000 e limites por eixo; 4.000.000/4.000.001 bytes; imagem 1737 × 2560→1357 × 2000; excesso local por eixo; compressão/fallback quando necessário; orientação/privacidade, transparência e corrupção; limite antes de decode; fontes recusadas sem diário/intenção; seleção mista e ordem/capa; cache sem nova obtenção de URL; liberação/cancelamento/respostas tardias; mensagens individuais e zero botões adicionais; imagem impossível e duplicata bloqueadas. Testes de fila/transporte existentes permaneceram aprovados, inclusive HTTPs, incerteza e ausência de retry.

**Edge nativo offline aprovado**, Playwright já disponível no cache do ambiente, sem instalação ou alteração package/lockfile. Requisições interceptadas; nenhum acesso remoto inesperado. Casos sintéticos reais de Canvas/Blob/createImageBitmap: 600 × 900 e 2000 × 2000 preservados com mesmo Blob/hash; 1737 × 2560→1357 × 2000; 2001 × 1600→2000 × 1599, saída decodificada/inspecionada e abaixo de 4.000.000 bytes. Isso valida o pipeline nativo com imagens sintéticas, não um novo upload da capa LVP033. Mensagens de revisão verificadas pelo harness hooks/JSX e ligação no formulário; não se realizou ensaio visual completo da aplicação conectada.

**TypeScript final aprovado**, exit 0: node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit. **Build final aprovado**, exit 0: npm run build; Vite 6.4.3, 2089 módulos, bundle index-CQa_X3pt.js. Avisos conhecidos de importação estática/dinâmica Supabase e chunk acima de 500 kB; somente artefatos locais ignorados. Os dois resultados são da execução anterior concluída nesta conversa, após os últimos ajustes funcionais, e foram reaproveitados sem repetição.

Revisão de componentes conforme skill vercel:react-best-practices: fluxo/cancelamento por identidade, mensagens com role=status/alert, ausência de novas confirmações, imports locais sem nova biblioteca e callbacks de sessão limitados ao formulário. Não foi necessária refatoração estrutural. git diff --check final conferido após este acréscimo.

### Preservação, limites e prontidão

Hashes confirmam preservação dos demais arquivos rastreados, inclusive SEO homologado, Auth/MFA, dispatcher, cadastro/preço/estoque/características, pesquisas/consolidação, migrations/configurações e dependências. Os componentes de cadastro receberam apenas a integração/guarda de preparação das imagens; nenhum contrato comercial foi refeito. Preservação remota decorre de ausência de chamadas remotas nesta fase, não de nova auditoria ao banco.

Blobs existem somente em memória da sessão. Fechar/recarregar ou trocar sessão pode exigir recuperar/reselecionar o original e conferir novamente os mesmos hashes pelo mecanismo existente; não há redownload silencioso para substituir uma operação congelada. Fontes fora da allowlist ou dos limites seguros são bloqueadas; não se introduziu proxy irrestrito, Storage adicional ou garantia de recuperação sem os bytes originais. A implementação não resolve nem libera o upload_started histórico do LVP033 e não comprova a causa específica do 400.

**Pacote pronto para revisão/publicação em Preview mediante autorização**, sem impedimento técnico pendente identificado nas verificações realizadas. Homologação prática conectada e aceite visual final permanecem posteriores à publicação autorizada, com novo cadastro/ensaio permitido expressamente; não usar operações históricas para contornar bloqueios. Nesta retomada, somente este relatório foi editado; nenhum teste/TypeScript/build repetido porque os resultados finais já estavam comprovados. Sem upload real, Supabase remoto, produção, commit, push ou deployment. Aguardar autorização para publicação.


## Fase 5.9.3 — Publicação da adequação de imagens (2026-12-09)

### Conferência e preparação da publicação

Conferidos worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3 e HEAD 3db3901d5618eea8c255c454ad4cc5a492a5b22e. Pacote restrito aos 21 arquivos abaixo, incluindo documentação anterior integralmente preservada. Checkpoint SHA-256 em %TEMP%/isbn-593-publication-checkpoint.json. Implementação não modificada nesta etapa; reaproveitados os 300 casos, TypeScript e build aprovados da Fase 5.9.2, sem repetição.

Arquivos incluídos:

- RELATORIO_CODEX.md
- server/localPhotoTransport.ts
- server/magazordMedia.ts
- server/magazordMediaImage.ts
- shared/localPhotoTransport.ts
- shared/magazordMedia.ts
- shared/mediaImageLimits.ts
- src/components/dashboard/RegistrationImage.tsx
- src/components/magazord/MagazordRealRegistration.tsx
- src/components/magazord/PreparedImagesReview.tsx
- src/components/magazord/ProductRegistrationForm.tsx
- src/services/localPhotoSession.ts
- src/services/mediaQueue.ts
- src/services/operationalMedia.ts
- src/services/prepareOnlineImage.ts
- src/utils/imagePreparationReview.ts
- src/utils/prepareLocalPhoto.ts
- tests/imagePreparationBrowser.test.mjs
- tests/magazordMediaFlow.test.mjs
- tests/prepareLocalPhoto.test.mjs
- tests/sustainableMediaUi.test.mjs

Alterações funcionais restritas aos limites, preparação, transporte dos bytes preparados e revisão de imagens nos componentes existentes. Sem alteração de dispatcher, Auth, SEO, regras comerciais, dependências ou schema. Nenhuma operação na Magazord, Supabase ou Storage, nem acesso a LVP031/LVP032/LVP033/mídia 96.

Projeto Vercel isbn/prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e, equipe team_6Mb3ib4RldlG91XsfpCCDvYF, conta Pessoal. Conferência prévia: SSO ativo all_except_custom_domains; passwordProtection e trustedIps desabilitados conforme configuração preexistente; Node 24.x. Domínio comercial isbn.silveiralab.com.br no deployment production dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, updatedAt 1794914128384. Nenhuma configuração ou variável será alterada.

Commit autorizado: feat: prepare and review images before registration. Push somente da branch indicada; integração Git publicará Preview. SHA/ID/URL/READY serão registrados após confirmação real, em acréscimo documental local posterior, evitando outra publicação apenas para registrar os próprios identificadores. Não promover nem atribuir aliases/domínio manualmente. Homologação prática permanece a cargo do operador após a publicação.

### Publicação confirmada

Commit **ec8b2aba61077e1e43d43f58567e1eee1e6f0e7f**, mensagem feat: prepare and review images before registration, contém exclusivamente os 21 arquivos listados. Push realizado somente em refs/heads/feature/magazord-homologacao-etapa3; git ls-remote confirmou o mesmo SHA. SHA local, remoto e metadata do deployment coincidem, com a branch correta.

Integração Git gerou deployment **dpl_Bv7W7TwBzEcCDVZPvRiVdeNWpySp**, source=git, target=null (**Preview**), estado **READY**, aliasError=null. URL imutável: **https://isbn-2xeggp52f-silveira8393-svgs-projects.vercel.app**. Não houve segundo deployment manual, promoção ou atribuição manual de aliases. A integração manteve o alias automático normal da branch; domínio comercial permanece em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, updatedAt 1794914128384 inalterado.

Proteções conferidas antes/depois: SSO ativo all_except_custom_domains, demais opções preexistentes preservadas; Node 24.x, domínios e updatedAt do projeto inalterados. Nenhuma variável de ambiente/configuração alterada. READY confirma publicação; aceite visual e homologação funcional conectada ainda dependem do operador. Não foram invocados endpoints da aplicação ou da Magazord para ensaio.

Hashes dos vinte arquivos de implementação/testes conferem com checkpoint pré-commit; histórico documental anterior preservado byte a byte. Nenhuma alteração adicional de implementação, teste repetido, operação Magazord/Supabase/Storage, política SEO, LVP031/LVP032/LVP033/mídia 96 ou produção. isbn-layout-claro não foi modificado. Sem impedimento identificado na publicação.

Este resultado final com SHA/ID/URL permanece somente como acréscimo documental local não commitado, seguindo o procedimento anterior, sem novo push/deployment para registrar os próprios identificadores. git diff --check final aprovado, apenas avisos de normalização LF/CRLF. Aguardar homologação manual pelo operador.


## Fase 5.9.4 — Nomenclatura individual de imagens (2026-12-09)

### Implementação e marco durável

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD ec8b2aba61077e1e43d43f58567e1eee1e6f0e7f. Relatório preexistente preservado integralmente. Captura SHA-256 anterior em %TEMP%/isbn-594-baseline.json. Somente três arquivos existentes funcionais/testes alterados e dois novos, além deste acréscimo documental. Nenhuma consulta ou escrita remota nesta fase.

Nome efetivamente enviado definido no ponto comum do backend, após validação da imagem e antes da serialização/CAS: Código Filho persistido + _ + posição persistida acrescida de 1, com dois dígitos (01–20) + _ + 32 primeiros hexadecimais SHA-256 dos bytes transmitidos + extensão real validada. Mesmo caminho para binário local e URL online. Os leitores mantêm seus nomes internos anteriores, mas somente a decisão comum alimenta nomeArquivo; bytes, formato e demais campos do contrato não mudam.

Marco fixo **2026-12-09T20:41:00Z (17:41:00 America/Sao_Paulo)**, capturado antes da implementação. Usado created_at devolvido pelo diário, já persistido e imutável pelo trigger existente: anterior ao marco mantém hash32.ext; igual/posterior usa a nova convenção quando executado por este código. Não avançar o marco em futuras publicações. Não usar horário do navegador, hora da requisição ou variável transitória para escolher a convenção. Timestamp ausente/inválido bloqueia antes do CAS, sem escolher silenciosamente outra convenção. Nenhuma nova coluna ou alteração de fingerprint.

O marco classifica operações, não registra quando o novo código foi publicado. A Preview atualmente publicada continua com a convenção anterior até publicação autorizada; nenhum código antigo é alterado retroativamente. Jobs anteriores ao marco preservam nome na retomada. Jobs já iniciados, de qualquer data, continuam sem nova tentativa; prepared criado depois do marco ainda não enviou mídia e adotará a convenção nova ao ser iniciado neste código. Não há renomeação, migração ou resolução de upload_started histórico.

Códigos ASCII alfanuméricos com ponto/hífen permanecem literais, inclusive ISBN, sufixos de usado e códigos sem ISBN. Demais códigos aceitos são representados por prefixo reservado _ seguido do hexadecimal UTF-8 integral. Como códigos literais nunca começam por _, os domínios são disjuntos. Sem remover espaços, acentos, pontuação, alterar caixa ou normalizar Unicode; representação reversível sem colisões introduzidas por sanitização. Se o resultado exceder 100 caracteres, bloqueia sem truncar código/hash. Códigos Unicode longos podem exigir futura decisão específica; não há fallback lossy. O erro interno de nomenclatura permanece sanitizado pelo tratamento existente media_source_invalid/preparation invalid_image.

### Arquivos e linhas inclusivas

| Arquivo | Antes → depois | Alteração |
| --- | --- | --- |
| server/magazordMediaName.ts | novo → 1–25 | Helper de nomenclatura, marco, hash, codificação e limite |
| server/magazordMedia.ts | 1; 17; 240 → 1; 18; 241 | Import, tipo created_at e decisão comum de nome antes do CAS |
| tests/magazordMediaName.test.mjs | novo → 1–17 | Determinismo, produtos/conteúdos/posições, códigos e histórico |
| tests/magazordMediaFlow.test.mjs | 23; 42; 72; fim 404 → 1; 24; 43; 74–75; 409 | Timestamp persistido na fixture, nomes antigos/novos e fluxo online |
| tests/localPhotoTransport.test.mjs | 24; 43; 73; fim 222 → 24; 43; 74–75; 226 | Fixture histórica, nome binário e incerteza sem reenvio |
| RELATORIO_CODEX.md | histórico preservado → este acréscimo | Resultados e limites |

### Verificações efetivas

Comando: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordMediaName.test.mjs tests/magazordMediaFlow.test.mjs tests/localPhotoTransport.test.mjs tests/magazordMedia.test.mjs tests/magazordPriceRuntime.test.mjs. **157 aprovados, zero falhas/cancelamentos/skips**. TAP em %TEMP%/isbn-594-tests.tap. Seleção direcionada; não repetida a suíte de 300.

Comprovados: mesmo conteúdo/Filhos distintos gera nomes distintos; mesmo Filho/posição/bytes é determinístico; conteúdo e posição diferentes distinguem nomes; posições 01/20; livros novos/usados/sem ISBN; caracteres especiais, identidades inválidas e limite de comprimento; fronteira histórica e recuperação determinística; ausência de timestamp bloqueada; uploads simulados online e binário com nome aprovado; resposta perdida mantém upload_started e um único POST. Fixtures históricas continuam validando nome hash32.ext; demais cenários existentes de CAS, associação, rejeição e recuperação incluídos passaram. ESM do dispatcher compartilhado aprovado sem alteração nele. Rede real bloqueada; nenhuma fotografia ou produto real utilizado para upload.

TypeScript: node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit, **exit 0**. Build: npm run build, **exit 0**, 2089 módulos; avisos conhecidos Supabase estático/dinâmico e chunk acima de 500 kB. Bundle frontend index-CQa_X3pt.js mantido; artefatos apenas locais ignorados. git diff --check final conferido após este acréscimo.

### Preservação, limitações e próxima etapa

Comparação dos hashes confirma que todos os demais arquivos da captura permaneceram idênticos, inclusive preparação/compressão, revisão/mensagens, componentes/frontend, fila, liberação de bytes, fingerprint/CAS, SEO, Auth, regras comerciais, dependências/configurações e SQL. Histórico do relatório preservado byte a byte. Não se modificou isbn-layout-claro. Nenhuma operação em LVP031 a LVP035/mídia 96, banco/schema, mídia existente ou produção. Sem commit/push/deployment.

A nomenclatura distingue arquivos no payload; não comprova que a Magazord permita mídia distinta para bytes iguais caso deduplique pelo conteúdo ou normalize nomes. Limite de 100 e conjunto de caracteres são guardas locais; nenhuma nova regra remota foi presumida. Não há reaproveitamento de mídias, similaridade visual ou liberação de operações incertas.

Implementação local e verificações concluídas, pronta para revisão/publicação em Preview mediante autorização. Homologação futura deverá conferir aceite do nome e independência das mídias; nenhuma garantia remota foi inferida dos testes simulados. Aguardar autorização para publicação.


### Fase 5.9.4 — Revisão final e publicação em Preview (2026-12-09)

Diff final conferido: somente seis arquivos autorizados: RELATORIO_CODEX.md, server/magazordMedia.ts, server/magazordMediaName.ts, tests/localPhotoTransport.test.mjs, tests/magazordMediaFlow.test.mjs, tests/magazordMediaName.test.mjs. Nenhuma mudança no código validado; 157 testes, TypeScript e build anteriores reaproveitados sem repetição. Marco fixo confirmado 2026-12-09T20:41:00Z, seleção por created_at persistido. Operações anteriores mantêm hash32.ext; bloqueios de upload_started/link_started permanecem antes da montagem/envio, sem retry ou reset. Fingerprint, CAS e demais fluxos preservados. Checkpoint SHA-256 em %TEMP%/isbn-594-publication-checkpoint.json.

Aplicada a skill vercel:deployments-cicd para publicação pela integração Git existente. Projeto isbn/prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e, equipe team_6Mb3ib4RldlG91XsfpCCDvYF, conta Pessoal conferidos. SSO all_except_custom_domains e Node 24.x preservados; domínio comercial em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb/updatedAt 1794914128384 antes da publicação. Commit somente deste pacote, push somente da branch feature/magazord-homologacao-etapa3; Preview automática, sem promoção, alteração manual de alias, configuração, credencial, banco ou registros. Resultado SHA/ID/URL será acrescentado localmente após READY, sem segundo push apenas para documentar os próprios identificadores.

#### Resultado confirmado da publicação

Commit **fcc8dc55fad1f898e9d9bb5fdd756e03b69c1629**, feat: scope new media filenames to child and position, exclusivamente seis arquivos autorizados. Push somente da branch feature/magazord-homologacao-etapa3; git ls-remote confirmou o mesmo SHA local. Deployment **dpl_GofsPyW3dg9Eyy9J13wCD1g6L87u**, **READY**, source=git, target=null (Preview), aliasError=null, SHA/branch correspondentes. URL: **https://isbn-18yqftohp-silveira8393-svgs-projects.vercel.app**.

Proteções do projeto, Node 24.x, domínios e updatedAt preservados. Domínio comercial continua em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb com updatedAt 1794914128384, sem promoção ou alteração manual de aliases. Integração Git mantém sua associação automática normal do alias da branch à Preview. Sem acesso a credenciais, alteração de variáveis, banco, registros, produção ou operações Magazord. Não se modificou isbn-layout-claro.

Hashes dos cinco arquivos funcionais/testes conferidos contra checkpoint; histórico documental anterior preservado byte a byte. Código validado inalterado; testes não repetidos. Marco de adoção permanece 2026-12-09T20:41:00Z, com nomes históricos e bloqueios de operações incertas preservados. git diff --check final aprovado, apenas avisos LF/CRLF. Sem impedimentos na publicação; READY não substitui homologação manual.

Registro final pós-deployment permanece somente documental local não commitado, evitando novo push/deployment para registrar os próprios identificadores. Aguardar homologação pelo operador.


## Investigação pontual — HTTP 409 de mídia LVP037 (2026-12-09)

Ambiente conferido C:\Desenvolv\isbn-magazord-investigacao, HEAD fcc8dc55fad1f898e9d9bb5fdd756e03b69c1629. Lido relatório a partir de 4575. Somente relatório já tinha alterações, preservadas. Investigação local sem novos testes, consultas remotas ou operação na LVP037.

### Evidências fornecidas e tratamento comprovado no código

Operador informa: LVP036 com três imagens associadas (104/105/106), nova nomenclatura confirmada visualmente; LVP037/Filho LVP0371 com primeira imagem online de 255.904 bytes, mesma imagem do LVP036, rejeitada; 72 registros no banco de mídias, diário upload_started, log upload/http_rejected/HTTP 409/661 ms, requestId 4d6b28a0-77ce-4acd-9b19-8467329028fd. São evidências relatadas, não novas verificações remotas. Igualdade de conteúdo, contagem estável e HTTP 409 são compatíveis com conflito, mas não comprovam deduplicação por conteúdo, nome ou outra regra. Nova nomenclatura aceita no LVP036 não demonstra independência remota para bytes iguais.

No upload, qualquer HTTP diferente de 201, inclusive 409, entra na mesma rejeição (server/magazordMedia.ts:260–265). Se Content-Type corresponde a application/json, tenta consumir o corpo em memória: até 16.384 bytes, JSON/UTF-8 válidos e prazo diagnóstico de no máximo 500 ms, também limitado pelo sinal da tentativa e reserva global de 5s. Não é garantida a leitura: prazo esgotado, corpo grande, inválido, vazio ou stream falho são ignorados pelo catch diagnóstico. Outros Content-Types têm o corpo cancelado sem leitura; application/problem+json não corresponde à expressão atual. readLimitedJson cancela em erro e não persiste os chunks (server/amazonAuthorization.ts:7–34).

Do JSON, safeRemoteCode considera somente code ou error.code (o primeiro não nulo prevalece). Conserva exclusivamente invalid_file, invalid_image, file_too_large, unsupported_media_type, unauthorized, forbidden e validation_error. Mensagem, eventual ID de mídia e outros campos não são extraídos. Código diferente ou envelope diferente desaparece; ausência de remoteCode não prova ausência de informação na resposta (server/magazordMediaRuntime.ts:24–29).

Evento console.info registra campos fixos: requestId, fase, duração, outcome, HTTP e remoteCode permitido; não contém corpo, mensagem, ID existente ou nomeArquivo (runtime:5–18). httpRejected impede evento transport duplicado para essa rejeição. Handler retorna erro ISBN 409/media_outcome_uncertain com magazordHttpStatus=409, sem repassar corpo remoto (handler:279–282,316–318). Diário já recebeu intenção por CAS; só a resposta de sucesso 201 passa pela validação de ID/persistência uploaded (247–249,267–276). Corpo do erro não é armazenado no diário nem entregue ao frontend.

### Recuperabilidade histórica

O código publicado não conserva uma cópia recuperável do corpo: somente eventual remoteCode filtrado pode sobreviver nos logs. Não há arquivo, coluna de resposta, Storage ou cache de corpo nesse caminho. RequestId é gerado pelo ISBN, não um identificador comprovadamente recebido pela Magazord. Reconsultar status do diário não recupera o corpo e reenviar criaria outra resposta, além de ser proibido e bloqueado.

Portanto, a mensagem/ID originais não podem ser recuperados pelos mecanismos existentes do ISBN. Possibilidade externa depende de captura independente já existente ou logs do fornecedor, sob acesso legítimo e retenção disponível; não se presume que a Vercel tenha arquivado automaticamente o corpo remoto. Não foram consultados logs adicionais ou suporte nesta atividade. O extrato informado sozinho não determina se a leitura JSON ocorreu ou por que remoteCode não apareceu.

### Instrumentação mínima proposta — não implementada

Reutilizar a leitura limitada já existente e o mesmo evento http_rejected, sem novo serviço, schema, retry ou consulta Magazord. Alterar futuramente apenas a extração diagnóstica no handler e a allowlist/tipo de evento do runtime:

- Acrescentar resultado técnico da leitura: json_ok, non_json, invalid_json, too_large, timeout ou read_failed; distinguir resposta 409 de diagnóstico inconclusivo. Manter limites e não deixar diagnóstico mudar o resultado da operação.
- Extrair código e mensagem somente de caminhos explícitos do envelope aprovado. Código em allowlist; mensagem convertida a texto fixo de template reconhecido, com variáveis omitidas. Mensagem desconhecida fica omitida/categorizada unknown. Apenas truncar ou remover quebras de linha não impede vazamento de segredos ou dados pessoais; não registrar texto livre bruto. Para ampliar templates, obter contrato/exemplos sanitizados do fornecedor antes.
- Extrair eventual existingMediaId somente de campo explicitamente identificado como mídia existente no contrato; validar inteiro positivo seguro. Não interpretar qualquer id genérico como mídia. Campo ausente/ambíguo é omitido. Valor é somente evidência diagnóstica não confiável, jamais usado para link, reutilização, avanço de estágio ou desbloqueio.
- Acrescentar transmittedName a partir do payload local efetivamente enviado, validado no padrão/limite de 100 caracteres e autorizado apenas para códigos de produto sem dados pessoais; omitir se houver classificação sensível. Não usar nome devolvido livremente pelo servidor. Usar requestId existente para correlação.

Não serializar payload/resposta completos, erros livres, headers, Authorization, credenciais, Base64, URLs, tokens ou identificadores pessoais. Se a mensagem real não corresponder a template seguro, o diagnóstico mínimo continuará sem seu texto literal: captura integral não pode ser prometida junto da restrição de não expor dados sensíveis. Testar sanitização/limites e ausência de efeitos apenas com fixtures antes de eventual teste controlado em operação nova expressamente autorizada. Nunca usar LVP037 para reenviar; upload_started permanece bloqueado.

Arquivos candidatos: server/magazordMedia.ts:252–265 (uma leitura/extração e evento da rejeição; nome efetivo montado em 241), server/magazordMediaRuntime.ts:5–18,24–29 (campos/allowlist). Helper readLimitedJson existente pode ser reaproveitado sem mudar seus consumidores; sem refatorar Auth. Testes pertinentes: tests/magazordMediaFlow.test.mjs e tests/localPhotoTransport.test.mjs. Nenhuma implementação nesta investigação.

Conclusão: HTTP remoto 409 comprovado pelo log fornecido, causa específica indeterminada. Corpo potencialmente lido, mas descartado exceto código permitido; mensagem/ID/nome não preservados pelo diagnóstico atual. Única edição desta atividade: este acréscimo, histórico preservado byte a byte. Sem código, banco, configuração, uploads, alteração LVP037, commit/push/deployment ou produção. git diff --check conferido após o acréscimo. Aguardar autorização.


## Fase 5.9.5 — Diagnóstico sanitizado do HTTP 409 (2026-12-09)

### Ambiente e implementação

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD fcc8dc55fad1f898e9d9bb5fdd756e03b69c1629. Relatório preexistente integralmente preservado; checkpoint de hashes anterior %TEMP%/isbn-595-baseline.json. Mudança funcional limitada ao diagnóstico de HTTP 409 no upload, no evento http_rejected já existente. Sem novo evento duplicado, rota, serviço, dependência ou migração.

Campos novos: bodyRead (json_ok/non_json/invalid_json/too_large/timeout/read_failed), remoteMessage por template fixo, returnedMediaId e returnedMediaIdField como candidatos diagnósticos, transmittedName permitido e transmittedSha256 completo dos bytes enviados. remoteCode mantém a allowlist anterior de sete valores, sem liberar códigos arbitrários. Não adicionados campos novos em rejeições de outros HTTPs ou na associação; seu tratamento anterior permanece.

Mesma leitura única de até 16.384 bytes pelo helper existente; sinal de 500 ms combinado ao sinal da tentativa, reserva de 5s e deadline existentes. Falha ao obter orçamento também categorizada timeout. Não se ampliou prazo para capturar diagnóstico; non_json cancela corpo sem ler, inclusive application/problem+json conforme contrato anterior. Erros nunca serializados. Hash calculado no backend sobre image.bytes, nome retirado da mesma variável que alimenta o payload, sem reprocessar/reobter a imagem.

Mensagens aceitas por igualdade exata em message ou error.message: Invalid image, Arquivo já existe, File already exists e Imagem já cadastrada; saída sempre constante local, sem interpolação ou extração de variáveis. São templates diagnósticos suportados, não evidência de que a Magazord tenha retornado algum deles no incidente. Mensagens desconhecidas, com tokens/URLs/dados pessoais, são omitidas. Corpo bruto, Base64, credenciais, headers, texto livre e exceções não são registrados.

ID aceito somente de existingMediaId, data.id ou data.midiaId; número inteiro positivo seguro ou representação decimal canônica. ID inválido ou campos conflitantes são omitidos. returnedMediaIdField preserva a origem: data.id não é prova de mídia preexistente e nem os demais campos são confiáveis para decisão operacional. IDs não entram em media_id do diário, resposta cliente, associação ou avanço.

Para nomes, allowlist de formatos de produto sem texto pessoal: hash32.ext histórico, ou ISBN numérico/LVP numérico (sufixo -USADO opcional), sequência/hash32/extensão. Limite 100. Nomes fora desse recorte são omitidos exclusivamente do log, inclusive códigos arbitrários/hexadecimal de códigos especiais; upload e nomenclatura continuam intactos. Essa restrição diagnóstica é deliberada para não tornar o Código Filho livre um canal de exposição pessoal. SHA-256 continua disponível para comparação.

### Arquivos e intervalos inclusivos

| Arquivo | Antes → depois | Conteúdo |
| --- | --- | --- |
| server/magazordMediaConflict.ts | novo → 1–52 | Leitura limitada, classificação, templates, candidatos de ID, nome e hash |
| server/magazordMedia.ts | 1; 238–242; 261–265 → 1; 239–244; 263–274 | Nome efetivo em variável e diagnóstico somente status 409 |
| server/magazordMediaRuntime.ts | 1; 5–6; 15 → 1; 6–7; 16 | Tipagem e campos fixos adicionais no evento existente |
| tests/magazordMediaConflict.test.mjs | novo → 1–21 | Sanitização, limites, ID, cancelamento e falhas |
| tests/magazordMediaFlow.test.mjs | fim 409 → 411–428 | Seis cenários 409 integrados sem link/reenvio |
| RELATORIO_CODEX.md | histórico preservado → este acréscimo | Implementação, evidências e limites |

### Testes e verificações efetivas

Comando: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordMediaConflict.test.mjs tests/magazordMediaFlow.test.mjs tests/localPhotoTransport.test.mjs tests/magazordPriceRuntime.test.mjs. **164 aprovados, zero falhas/cancelamentos/skips**, exit 0. TAP %TEMP%/isbn-595-tests.tap. Sem rede real; fonte/Auth/diários/Magazord por fixtures. Não se repetiu suíte global.

Cobertura: 409 com ID e sem ID; ID inválido/inseguro/conflitante e origem do candidato; templates exatos e texto desconhecido omitido; JSON inválido/UTF-8 inválido; conteúdo não JSON cancelado; 16.384 bytes aceitos e 16.385 recusados; stream bloqueado cancelado sob 500 ms; orçamento indisponível e falha de stream; conteúdo sensível não aparece no log; nome arbitrário omitido; hash completo exato. Nos seis cenários integrados, resposta ISBN permanece 409/media_outcome_uncertain/magazordHttpStatus=409, único evento de rejeição, diário upload_started/media_id=null, nenhum link e nenhum segundo upload. Regressão binária/local e dispatcher ESM existentes aprovados, além de rejeições não 409 com allowlist antiga de eventos.

TypeScript: node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit, **exit 0**. Build: npm run build, **exit 0**, Vite 6.4.3/2089 módulos, bundle frontend index-CQa_X3pt.js preservado. Avisos conhecidos de importação estática/dinâmica Supabase e chunk acima de 500 kB; artefatos somente locais ignorados. git diff --check final conferido após este acréscimo.

### Preservação e pendências

Hashes comprovam que todos os outros arquivos da captura permanecem idênticos, inclusive nomenclatura/marco, preparador, transporte local, revisão, fila, SEO, autenticação, dispatcher, regras comerciais, SQL e configurações. Histórico do relatório preservado byte a byte. Fingerprint/CAS/estágios não alterados. Não se modificou isbn-layout-claro.

Nenhuma operação remota, upload real, banco, registro, configuração, produção, commit/push/deployment ou intervenção na LVP037. Operação incerta permanece bloqueada; nenhum reaproveitamento foi implementado. Corpo histórico continua irrecuperável pelo ISBN. Envelopes/IDs não previstos e mensagens desconhecidas continuam omitidos; nenhuma causa de duplicidade é inferida por esse diagnóstico. Implementação local validada, aguardando autorização para publicação e eventual novo teste controlado, sem reenviar LVP037.


### Fase 5.9.5 — Revisão final da allowlist e publicação (2026-12-09)

Conferência: LVP0371 já contemplado; LVP036F1 não era aceito pelo recorte numérico. Ajustada exclusivamente a expressão da allowlist diagnóstica em server/magazordMediaConflict.ts:26 para LVP numérico com sufixo opcional F numérico. Sequência, hash, extensão, limite 100 e omissão de códigos arbitrários permanecem. Nenhuma alteração de nomenclatura/transporte; a restrição afeta somente transmittedName do log. Acrescentados três testes em tests/magazordMediaConflict.test.mjs:23–24 (dois códigos e rejeição de variantes sensíveis/nomes excessivos).

Testes afetados: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordMediaConflict.test.mjs tests/magazordMediaFlow.test.mjs: **114 aprovados, zero falhas/cancelamentos/skips**, exit 0, TAP %TEMP%/isbn-595-publication-tests.tap. Não repetida indiscriminadamente a seleção de 164. Reaproveitados os demais resultados aprovados da fase; build final da Preview será confirmado pela integração Git.

Diff final revisado: exatamente seis arquivos: RELATORIO_CODEX.md, server/magazordMedia.ts, server/magazordMediaConflict.ts, server/magazordMediaRuntime.ts, tests/magazordMediaConflict.test.mjs, tests/magazordMediaFlow.test.mjs. Sem outras alterações funcionais. Diário/CAS/fingerprint/bloqueios e operações históricas preservados; sem operação na LVP037 ou consulta/escrita remota de negócio. Histórico documental preservado; checkpoint %TEMP%/isbn-595-publication-checkpoint.json.

Publicação conforme skill vercel:deployments-cicd já aplicada, projeto isbn/prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e/equipe team_6Mb3ib4RldlG91XsfpCCDvYF, conta Pessoal. Preview pela integração Git da branch feature/magazord-homologacao-etapa3, sem promoção ou alteração manual de aliases. Antes: SSO all_except_custom_domains, Node 24.x; domínio comercial no dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb/updatedAt 1794914128384. Sem alteração de credenciais, proteções, banco ou produção. Resultado SHA/ID/URL será acrescentado após confirmação READY, somente documental local, sem segundo push para registrar os próprios identificadores.

TypeScript final após o ajuste: node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit, exit 0. diff --check aprovado, somente avisos LF/CRLF.

#### Fase 5.9.5 — Publicação confirmada

Commit **c2503e18188df80cc23ec4ad0b11a1f2b631d90f**, feat: add sanitized media upload conflict diagnostics, somente os seis arquivos autorizados. Push exclusivamente da branch feature/magazord-homologacao-etapa3; git ls-remote confirmou SHA local/remoto. Deployment **dpl_5xaTTUBcFrRFa211kMzyjBUCQ4be**, **READY**, source=git, target=null (Preview), aliasError=null, mesma branch/SHA. URL: **https://isbn-dd7fqyzil-silveira8393-svgs-projects.vercel.app**.

Allowlist final contempla LVP036F1 e LVP0371 com sequência/hash32/extensão; ajuste apenas diagnóstico. Testes afetados 114/114 aprovados, TypeScript exit 0; build da integração Git concluído em READY. Sanitização, 16 KiB/500 ms e bloqueios preservados. Sem reenvio, leitura ou alteração da LVP037; nenhum upload real ou operação de banco. Sem produção, credenciais, variáveis ou proteções alteradas.

Conferência posterior: SSO all_except_custom_domains, Node 24.x, domínios/updatedAt do projeto inalterados; domínio comercial permanece dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb/updatedAt 1794914128384. Nenhuma promoção ou alteração manual de aliases. Integração Git conserva sua associação automática normal do alias de branch à Preview.

Hashes dos cinco arquivos funcionais/testes permanecem iguais ao checkpoint revisado; histórico do relatório preservado byte a byte. git diff --check final aprovado, avisos LF/CRLF apenas. Registro final pós-deployment somente documental local não commitado, sem outro push/deployment para registrar seus próprios identificadores. Aguardar homologação manual controlada em nova operação autorizada; não reenviar LVP037.


## Fase 5.9.5.1 — Complemento diagnóstico de duplicidade (2026-12-09)

### Ambiente, evidências e limite de conclusão

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD c2503e18188df80cc23ec4ad0b11a1f2b631d90f. Consultado histórico desde 4586, incluindo publicação em 4676. Somente relatório tinha alterações anteriores, preservadas integralmente. Captura SHA-256 inicial em %TEMP%/isbn-5951-baseline.json. Sem consultas remotas ou novos ensaios de upload.

Evidências atribuídas ao operador: LVP038 recebeu HTTP 409/bodyRead=json_ok, nome/SHA confirmados, sem mensagem/ID reconhecidos; LVP039, com comentário JPEG adicional de 33 bytes e pixels preservados, teve upload/associação bem-sucedidos, mídia independente 107. Inclusão manual dos mesmos bytes do LVP039 com outro nome foi recusada no painel por duplicidade. Resposta capturada pelo operador: success=false, msg="Já existe uma mídia cadastrada no sistema. Verifique a Mídia com o id [107].", exceptionCode=0.

A mensagem confirma o diagnóstico apresentado pelo painel nesse ensaio. Não comprova que a API pública use o mesmo envelope, nem revela o algoritmo remoto de comparação. A ausência de mensagem na LVP038 não demonstra que msg estivesse presente: corpo histórico não foi preservado. O teste com comentário é evidência fornecida, não procedimento implementado ou proposto como contorno. Nenhum metadado ou imagem foi modificado nesta fase.

### Complemento implementado e sanitização

Somente o helper de diagnóstico passou a reconhecer msg, além de message/error.message. Padrão de duplicidade exige a frase inteira exatamente como capturada, com acentuação, espaços, pontuação e um único grupo numérico entre colchetes. Âncoras estritas recusam prefixos, sufixos e até quebra de linha final; sem extração genérica de números de texto livre. ID precisa ser decimal canônico, positivo e inteiro seguro, até Number.MAX_SAFE_INTEGER. Zero, sinal, fração, notação exponencial, zeros iniciais e excesso são recusados.

remoteMessage recebe exclusivamente constante local: Já existe uma mídia cadastrada no sistema. Verifique a Mídia com o id [ID]. O número fica separado em returnedMediaId; origem em returnedMediaIdField=msg quando somente esse campo fornece o candidato. Mesmo padrão também é reconhecido nos dois campos de mensagem anteriores. Templates fixos anteriores continuam aceitos; desconhecidos omitidos. exceptionCode=0 não é novo remoteCode permitido. exceptionTrance, stack, corpo bruto, campos adicionais, headers, Base64 e segredos não são registrados.

Candidatos extraídos das mensagens participam da mesma validação conjunta com existingMediaId/data.id/data.midiaId. Se divergem, returnedMediaId e sua origem são omitidos; template fixo pode permanecer. Se coincidem, a origem registrada é o primeiro candidato conforme ordem determinística (campos estruturados antes das mensagens). Candidato numérico malformado reconhecido no padrão também impede aceitar outro candidato como se não houvesse divergência. Não há seleção automática de mídia, associação ou gravação no diário a partir do ID.

Leitura 16 KiB/500 ms, Content-Type, nome/hash, preparação, transporte, nomenclatura/marco, handler HTTP 409, fingerprint/CAS e bloqueios não alterados. Não se ampliou o diagnóstico para outros HTTPs. O parser suporta o envelope observado caso ele futuramente seja recebido no caminho autorizado; não presume igualdade entre painel e API.

### Arquivos e intervalos inclusivos

| Arquivo | Antes → depois | Alteração |
| --- | --- | --- |
| server/magazordMediaConflict.ts | 8; 16; 37–46 → 8; 16–19; 39–57 | Origem em mensagens, padrão/template e validação conjunta dos candidatos |
| tests/magazordMediaConflict.test.mjs | fim 24 → 26–35 | msg e campos anteriores, ID seguro/inválido, conflitos e texto sensível |
| tests/magazordMediaFlow.test.mjs | fim 427 → 429–435 | Envelope do painel simulado como 409, sem associação ou retry |
| RELATORIO_CODEX.md | histórico preservado → este acréscimo | Evidências, resultados e limites |

### Verificações efetivas e preservação

Comando: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordMediaConflict.test.mjs tests/magazordMediaFlow.test.mjs. **139 aprovados, zero falhas/cancelamentos/skips**, exit 0; 25 casos adicionais sobre os 114 da seleção anterior. TAP %TEMP%/isbn-5951-tests.tap. Somente testes afetados, sem suíte global ou rede real.

Cobertura nova: mensagem exata e origem msg/message/error.message; template sem interpolar ID; limite inteiro seguro; IDs inválidos; espaços/caixa/acentos alterados, dados sensíveis, prefixos/sufixos/quebra final recusados; divergência com cada campo estruturado e outras mensagens; IDs coincidentes e candidato inválido; msg reconhecido mesmo com message desconhecido. Integração simulada mantém ISBN 409/media_outcome_uncertain, upload_started/media_id=null, um único upload e zero associação/reenvio. Campos exceptionTrance e conteúdos sensíveis ausentes dos eventos. Testes anteriores do helper preservam limites de leitura, timeout e allowlist de nome.

TypeScript: node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit, **exit 0**. Build: npm run build, **exit 0**, 2089 módulos, index-CQa_X3pt.js preservado; avisos conhecidos Supabase estático/dinâmico e chunk acima de 500 kB. Artefatos somente locais ignorados. git diff --check final conferido após documentação.

Hashes confirmam preservação de todos os demais arquivos da captura, inclusive runtime/handler, nomenclatura, diário/CAS, preparador, frontend, Auth, SEO, configurações e SQL. Histórico anterior do relatório preservado byte a byte. isbn-layout-claro não modificado. Nenhum banco/produção/operação histórica alterado; LVP037/LVP038/LVP039 não consultados nem reenviados. Sem upload real, modificação de metadados, reaproveitamento, automatização de envio, commit/push/deployment. Implementação local validada; aguardar autorização para próxima etapa.


### Fase 5.9.5.1 — Revisão final e publicação em Preview (2026-12-09)

Consultado relatório desde 4687; conferidos branch feature/magazord-homologacao-etapa3 e HEAD anterior c2503e18188df80cc23ec4ad0b11a1f2b631d90f. Diff final restrito a quatro arquivos: RELATORIO_CODEX.md, server/magazordMediaConflict.ts, tests/magazordMediaConflict.test.mjs, tests/magazordMediaFlow.test.mjs. Implementação aprovada preservada sem nova alteração; 139 testes e verificações TypeScript/build anteriores reaproveitados, sem repetição. Complemento estritamente diagnóstico: msg/template/ID candidato e conflitos, sem reutilização, individualização de metadados, reenvio ou mudança de handler/CAS/diário/nomenclatura. Checkpoint SHA-256 %TEMP%/isbn-5951-publication-checkpoint.json.

Publicação com skill vercel:deployments-cicd já aplicada, integração Git do projeto isbn/prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e/equipe team_6Mb3ib4RldlG91XsfpCCDvYF, conta Pessoal conferida. SSO all_except_custom_domains, Node 24.x e demais proteções preexistentes mantidos. Domínio comercial no dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb/updatedAt 1794914128384 antes do push. Commit somente do pacote, push somente da branch autorizada e Preview automática, sem promoção/alteração manual de aliases. Nenhuma operação de banco, Magazord, produção, credenciais ou operações anteriores. Resultado SHA/ID/URL será registrado depois de READY somente como acréscimo documental local, sem outra publicação para registrar os próprios identificadores.

#### Fase 5.9.5.1 — Publicação confirmada

Commit **f40bfabcae8b7a0db1f8ced01201cb53cbb775f3**, feat: recognize strict media duplicate diagnostic message, somente quatro arquivos autorizados. Push exclusivamente da branch feature/magazord-homologacao-etapa3; git ls-remote confirmou mesmo SHA local/remoto. Deployment **dpl_J18qYHnpRjPefp7ouRUu15HKjfC1**, **READY**, source=git, target=null (Preview), aliasError=null, mesma branch/SHA. URL: **https://isbn-gdb6tf8nx-silveira8393-svgs-projects.vercel.app**.

Conferência posterior: proteções preexistentes, SSO all_except_custom_domains, Node 24.x, domínios e updatedAt do projeto preservados. Domínio comercial permanece em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb/updatedAt 1794914128384. Sem promoção/alteração manual de aliases; associação automática normal do alias da branch mantida pela integração Git. Sem banco, credenciais, configurações, produção ou operações anteriores alterados; nenhum upload, reaproveitamento ou individualização de metadados. isbn-layout-claro não modificado.

Hashes dos três arquivos funcionais/testes conferem com checkpoint; histórico do relatório preservado byte a byte. Os 139 testes não foram repetidos, pois o código validado permaneceu idêntico. diff --check final aprovado, avisos LF/CRLF apenas. READY confirma publicação, não nova homologação funcional. Resultado final pós-deployment somente documental local não commitado, evitando outra publicação para registrar os próprios identificadores. Aguardar operador.


## Fase 5.9.6.1 — Investigação do reaproveitamento de mídias (2026-12-09)

### Ambiente, decisão e evidência nova

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD f40bfabcae8b7a0db1f8ced01201cb53cbb775f3. Consultado relatório desde 4687, incluindo publicação 4733. Somente relatório já alterado; histórico integral preservado. Estratégia de individualização de metadados suspensa por decisão do responsável; prioridade passa a reaproveitamento condicionado, ainda não implementado/autorizado operacionalmente.

Evidência fornecida pelo responsável, não consultada novamente: LVP040F1 em 09/12/2026 21:29:41 Brasília (10/12/2026 00:29:41Z), deployment dpl_J18qYHnpRjPefp7ouRUu15HKjfC1, requestId 99453d62-70af-46c1-a762-413dbe9eb9a5: upload/http_rejected/409/1015ms, bodyRead=json_ok, nome LVP040F1_01_36dfdcdeb24fa667ca35086638605167.jpg, SHA-256 **36dfdcdeb24fa667ca3508663860516712a89c3d12511f99e47d85af6d324994**, template de duplicidade, returnedMediaId=104/origem message. Confirma que a API pública também informa candidato existente; painel observado usa msg, API observada usou message. Não confirma ainda igualdade dos bytes atuais da mídia 104 nem compartilhamento entre Pais.

### Contratos oficiais consultados por GET público

Fontes: [OpenAPI oficial v1](https://docs-v1.api.magazord.com.br/schemas/openapi.yaml), [consulta de mídias](https://docs-v2.api.magazord.com.br/api/list-midia/), [GET de vínculos](https://docs-v2.api.magazord.com.br/api/get-midia-relaciona-produto-yaml/), [POST de vínculo](https://docs-v2.api.magazord.com.br/api/post-midia-relaciona-produto-yaml/), [PUT de vínculo](https://docs-v2.api.magazord.com.br/api/put-midia-relaciona-produto-yaml/), [remoção de vínculo](https://docs-v2.api.magazord.com.br/api/delete-midia-relaciona-produto-yaml/), [exclusão global](https://docs-v2.api.magazord.com.br/api/delete-midia/). OpenAPI baixado somente como texto em %TEMP%/isbn-5961-official-openapi.yaml, SHA-256 030e410571dc3fe9a10ffa5ae3e6dee2e1819c19087f86fdcbd8d976486012a2; não executado código do fornecedor.

| Necessidade | Contrato observado | Limite/evidência pendente |
| --- | --- | --- |
| Consultar ID 104 | GET /v2/site/midia com filtro id_midia, paginação limit/page | Proposta: ?id_midia=104&limit=2&page=1; exigir uma correspondência de id=104. Schema enum do filtro contém literal id_midia, incongruente com descrição de filtro por ID: confirmar interpretação no tenant, não aceitar primeira linha arbitrária |
| Atributos e original | data.items com id, nomeArquivo/nomeArquivoOriginal, alt/title, mimeType, tipo/tipoMidia, path, dataInclusao, urlOriginal e opcoes.original.width/height/size | Sem SHA-256 remoto documentado; URL declarada original não comprova bytes idênticos |
| GET singular /midia/104 | Não consta método GET em /v2/site/midia/{id} no OpenAPI consultado; somente DELETE | Não inventar consulta singular; usar filtro documentado |
| Vínculos do Filho | GET /v2/site/produto/{pai}/derivacao/{filho}/midia | Retorno referenciado inclui midia, loja, ordem, principal, urlOriginal, produtoDerivacaoCodigo; paginar e filtrar Filho exato; não confundir ordem de consulta por id com ordem visual |
| Vínculos do Pai | GET /v2/site/produto/{pai}/midias | Lista relações, útil para conferir efeitos sobre outros Filhos do mesmo Pai |
| Associar | POST /v2/site/produto/{pai}/derivacao/{filho}/midia, JSON {midiaId:[104]}, resposta 201/status | Usar Filho exato; código Pai no parâmetro filho pode replicar em todas as derivações, conforme schema |

OpenAPI linhas 15475–15623 sustentam consulta/atributos; 12374–12624, GET/POST/PUT/DELETE de relação; projeção de relações no bloco /produto/{pai}/midias. Consulta v3 de mídia principal usa POST e não foi executada: mesmo sendo consulta, não atende à restrição desta fase. Nenhum endpoint Magazord autenticado foi chamado. Não há conector específico Magazord disponível, e o worktree não disponibiliza configuração local autenticada ao diagnóstico; não foram buscados segredos em deployments ou outras fontes. Leituras tenant e hash original ficam pendentes, sem pedir credenciais no chat.

### Compartilhamento, ordem e ciclo de vida

Documentado: POST aceita IDs de mídias e permite replicação entre derivações do mesmo Pai/agrupador. Não foi encontrada proibição explícita de compartilhar entre Pais distintos, mas também não uma garantia explícita. Estrutura por IDs sugere viabilidade; homologação cruzada 104/LVP036F1→LVP040F1 ainda necessária. Não se conclui suporte apenas porque existe mídia global.

O documento local docs/MAGAZORD_IMAGENS_ETAPA6.md:10–11,23–25,38 registra POST aditivo preservando relações não informadas. Contudo, os schemas oficiais atuais consultados apenas diferenciam relacionar (POST) e alterar (PUT), compartilham corpo midiaId e não explicitam algoritmo de preservação/substituição, ordem do array ou escolha de principal. Portanto, essa afirmação local é histórico de evidência anterior, não confirmação renovada da semântica atual. Não inferir comportamento apenas pelo verbo HTTP. Corpo documentado não oferece ordem/principal por item; GET expõe ambos. PUT múltiplo documenta que lista vazia remove relações; não será usado no piloto.

DELETE da relação é distinto de DELETE /midia/{id}. Desrelacionar o Filho exato deve ser tratado como operação de vínculo; usar Pai/agrupador amplia o alcance conforme o contrato. Exclusão global documenta remoção da mídia, sem esclarecer bloqueio por referências, cascata, preservação de outros produtos ou arquivos CDN. Não é rollback seguro do reaproveitamento. Edição de arquivo/metadados compartilhados pode afetar todos os consumidores (risco, não efeito universal confirmado); não foi encontrado contrato público de edição de mídia que delimite essa propagação. Não habilitar edição/exclusão global pelo ISBN nesse desenho. Ações de painel/outros sistemas continuam interferência externa possível. Ensaio de destruição/edição exigiria mídia descartável e autorização separada, jamais 104.

### Identidade por bytes, sem acervo paralelo

Proposta: usar ID da resposta somente como candidato. Reconsultar metadados no mesmo tenant homologado, exigir mídia de imagem e alvo exato; obter urlOriginal declarada pelo servidor. Baixar original por GET HTTPS somente de host/CDN previamente aprovado, sem redirecionamentos, com limites de bytes/tempo/MIME/assinatura, sem encaminhar Basic Auth ou cookies para CDN. Calcular SHA-256 incremental em memória e descartar bytes; nada em Storage, bucket, tabela de catálogo ou arquivo persistente. Não usar thumbnail, renderização, pixels, nome do arquivo ou hash32 do nome como substituto de digest completo.

Comparar exatamente com SHA-256 dos bytes preparados/transmitidos, vinculado à operação e referência congeladas. Para LVP040, alvo esperado é 36dfdcdeb24fa667ca3508663860516712a89c3d12511f99e47d85af6d324994; o log fornecido orienta a conferência, não substitui evidência vinculada recuperável pelo backend. É necessário confirmar que a referência persistida contém o transmittedHash correspondente; URL legada sem digest exige prova adicional dos bytes da tentativa, sem redownload silencioso que redefina o original. URL indisponível, original recodificado, digest divergente, acesso fora do escopo ou resposta ambígua bloqueiam reaproveitamento. Comparação visual pode complementar, nunca liberar.

Revalidar identidade/arquivo tão perto da associação quanto o orçamento permitir e confirmar novamente depois. Permanece corrida residual se fornecedor/outro operador editar mídia entre GET e associação: sem CAS remoto/versão imutável documentada, não prometer atomicidade externa.

### Adaptação mínima candidata no ISBN — não implementada

server/magazordMedia.ts:191–207 constrói identidade/fingerprint e status; 211–215,232–234 bloqueiam tentativas incertas; 250–285 reservam upload e só aceitam ID via HTTP 201; 292–320 associam sob novo CAS, mas marcam linked com 201/status sem GET posterior. server/magazordMediaConflict.ts:39–57 conserva candidato apenas no log. src/services/mediaQueue.ts:180–195 bloqueia started e exige uploaded para continuar. SQL local supabase/migrations/20261120010000_magazord_media_journal.sql:15–23,49–63 admite upload_started→uploaded com ID, imutabilidade e sequência; não guarda prova de reaproveitamento.

Não basta copiar returnedMediaId do log para media_id ou retirar o bloqueio. Menor desenho seguro: verificação explícita server-side do candidato/bytes, autorização operacional vinculada ao mesmo cadastro/loja/ator/posição e CAS único de resolução sem novo upload. Preservar IDs, referência e fingerprint atual; prova de resolução fica separada, vinculada ao fingerprint e digest completo. Reutilizar estados e transporte de associação, documentando uploaded como mídia disponível com origem reused, sem afirmar que a operação fez upload bem-sucedido.

Para rastreabilidade durável recomenda-se extensão pequena no PRÓPRIO diário (por exemplo coluna nullable de evidência: origem, ID, SHA esperado/observado, horário e autorização), com ajuste restrito do trigger para gravar essa prova atomicamente apenas na resolução permitida e torná-la imutável depois. Não criar diário/catálogo paralelo, não alterar snapshots/fingerprints de linhas antigas, não conceder escrita de prova ao navegador. Schema atual permite a transição simples, mas não representa sua evidência; dispensar mudança SQL perderia esse registro durável e não é a recomendação. DDL efetivo/permissões precisariam de inspeção/autorização própria antes de implementar migração. Skill supabase:supabase aplicada ao desenho local, sem acesso ao banco; changelog consultado sem alteração de plataforma.

Preservar CAS uploaded→link_started e tentativa única de vínculo. Acrescentar pré-GET de vínculos e pós-GET exato antes de linked: confirmar presença de 104, ausência de perda dos vínculos anteriores, ordem/principal esperados e preservação do produto fonte. Se vínculo já existir, confirmar por leitura, sem novo POST. Resposta perdida/GET inconclusivo mantém link_started e exige reconciliação exclusivamente de leitura, sem retry. O atual status lê só o diário, portanto reconciliação remota precisará de caminho explícito; não tratá-la como capacidade já implementada. Novas leituras exigem conta de orçamento/deadline, cancelamento e testes de concorrência/perda de resposta. Não ampliar automaticamente fallback para qualquer 409 ou ID arbitrário do cliente.

### Ensaio controlado proposto, ainda não autorizado para escrita

1. Obter acesso legítimo de leitura no tenant homologado, conferir mídia 104, cadastro/diário da operação LVP040 e as identidades exatas de Pai/Filho; LVP040F1 é o Filho informado, Pai deve ser confirmado, não inferido pelo prefixo. Confirmar stage=upload_started/media_id=null e digest vinculado, sem reset. GET de vínculos LVP036F1/LVP040F1 e dos respectivos Pais, guardar somente checkpoint mínimo de IDs/ordem/principal. Identidade do Pai fonte também deve ser verificada.
2. GET do original da 104 e SHA completo igual ao esperado. Se falhar, parar. Confirmar direitos de uso e isolamento de tenant/loja; o candidato não abre busca/reutilização global de qualquer acervo.
3. Após aprovação do desenho, implementação/testes e autorização operacional separadas, resolver o MESMO job via CAS/evidência e enviar UMA associação {midiaId:[104]} somente ao Filho LVP040F1, sem upload ou alteração do arquivo 104. Não fazer POST manual agora nem alterar diretamente o diário para contornar a aplicação.
4. GET posterior de ambos os produtos: 104 no destino e ainda no fonte, listas anteriores preservadas, contagem de mídias globais sem novo registro, ordem/principal e exibição visual conferidos. Destino sem imagens pode comprovar compartilhamento, mas não comprova que POST preserve seleção preexistente: isso requer outro caso descartável previamente autorizado. Não usar LVP036 como alvo de experimentos de ordem/substituição.
5. Se houver incerteza, parar/reconciliar por leitura; sem repetir associação/upload. Se efeito inesperado exigir desfazer, nova autorização para remover apenas o vínculo de destino, depois de confirmar semântica. Não excluir/editar mídia global nem restaurar seleção via PUT cego.

### Pendências e encerramento

Confirmado nesta investigação: contratos documentais, projeções/URL original, limitações do fluxo local e proposta de controle. Confirmado pelo operador: candidato 104 em message na API e referência ao LVP036F1. Pendente no tenant: GET por ID e interpretação do filtro, SHA original, vínculos cruzados, aditividade efetiva, ordem/capa e consequências reais de edição/remoção. Nenhuma dessas pendências foi convertida em conclusão.

Única edição desta atividade: este acréscimo documental, preservando bytes anteriores. GETs executados apenas em documentação pública; nenhum GET autenticado a mídia/produto/banco, nenhuma escrita remota, reconciliação, upload, alteração de metadados, código/schema, operação histórica, produção, commit/push/deployment. Nenhum teste repetido. isbn-layout-claro não modificado. git diff --check final conferido. Aguardar autorização para a próxima etapa.


## Fase 5.9.6.2 — Validação prática por leitura para reaproveitamento (2026-12-10)

### Ambiente e acessos efetivamente disponíveis

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD f40bfabcae8b7a0db1f8ced01201cb53cbb775f3. Consultado relatório desde 4742; investigação documental anterior não repetida. Somente relatório tinha alterações preexistentes, preservadas integralmente. Individualização de metadados continua suspensa.

Conector ISBN Livraria Sul disponível e projeto jcxdkrpmrfbrhzwbzhph confirmado ACTIVE_HEALTHY; aplicada skill supabase:supabase já consultada. Executados somente SELECT pontual dos dois jobs de posição 0, com JOIN dos cadastros, e SELECT de nomes/tipos de colunas do diário. Sem leitura de segredos ou SQL de mutação.

Computer Use encontrou janela Chrome Magazord - Homologação Silveira Lab, no host homologacaosilveiralab.painel.magazord.com.br, com Consulta de Mídias aberta e sessão de painel existente. Contudo, exibiu aviso SQLSTATE[08P01]/FATAL: remaining connection slots are reserved for roles with the SUPERUSER attribute, além de falha de login de conexão do serviço. Isso é erro observado do backend do painel, não indicação de senha inválida do operador. A lista já carregada não comprova estado atual. Não foi pressionado Atualizar, aberto formulário de edição ou executado comando no DevTools.

O host de automação de abas informou The browser access host is unavailable; apenas leitura nativa da janela estava disponível. Não há conector Magazord específico nem cliente de API autenticado exposto à sessão do agente. A sessão administrativa não equivale automaticamente a Basic Auth da API pública. Não foram extraídos cookies/tokens, lidos headers nem buscadas credenciais em Vercel, ambiente ou outro local. Nenhum GET autenticado à API Magazord foi realizado.

### Diário e identidade confirmados no Supabase

Filtro: loja 6058abd1-96e5-465b-a1df-292e5cf76de3, environment=homologation, Filho em LVP036F1/LVP040F1, image_position=0; duas correspondências. Mesmo ator c551813b-236c-4d24-8778-b748fa6a02cc. Os dois cadastros estão verified e coincidem com loja/ator/Pai/Filho do respectivo job.

| Campo | Fonte LVP036F1 | Destino LVP040F1 |
| --- | --- | --- |
| Pai confirmado no cadastro/diário | LVP036 | LVP040 |
| operationId | ac923894-39e4-43b8-a5d5-92a8014241e7 | 5e26f37e-9f93-4b9e-abcf-6e95fc87edff |
| registrationId | a0747214-0a18-4296-9812-3529e3c87ce9 | 9f73e819-b1a4-456a-9ac7-886fd72e4db3 |
| stage / media_id | linked / 104 | upload_started / null |
| image_position | 0 | 0 |
| fingerprint | 397ca7ba3cfab137a6ee5f462bf6729d26340766b37437b67a4a9e446f3f65c0 | 9db8453726378e52fdd874a0890487dae4bfa3149a3dc7ed21f70998af2d36c8 |
| created_at UTC | 2026-12-09 21:12:01.552683+00 | 2026-12-10 00:29:42.474437+00 |
| updated_at UTC | 2026-12-09 21:12:03.957657+00 | 2026-12-10 00:29:42.554071+00 |

Nos dois jobs, image_reference é **local-photo:v1:36dfdcdeb24fa667ca3508663860516712a89c3d12511f99e47d85af6d324994:jpg:36dfdcdeb24fa667ca3508663860516712a89c3d12511f99e47d85af6d324994**. Assim, SHA original e transmitido declarados são iguais ao SHA alvo; o hash transmitido está persistido, não apenas no log. Fingerprints recalculados localmente pela ordem/algoritmo atuais do handler coincidiram exatamente com os dois registros. Conferência pura em memória, não repetição de suíte.

A associação de 104 ao fonte está confirmada no diário histórico linked; não é um GET atual de vínculos na Magazord. image_position=0 não comprova ordem/principal remotas. O backend vigente confere bytes locais contra o transmittedHash antes da tentativa; referência válida e log anterior fornecido corroboram identidade da tentativa. Ainda não comprovam quais bytes o servidor Magazord entrega hoje como original da 104.

SELECT do catálogo às 2026-12-10 11:35:56.583875Z confirmou 14 colunas do diário: id, registration_id, store_id, actor_id, environment, parent_code, child_code, image_position, image_reference, fingerprint, stage, media_id, created_at, updated_at. Não há coluna de candidato retornado, corpo de rejeição ou prova de verificação/reaproveitamento. Não foi repetida auditoria de grants/triggers nesta etapa.

**Suficiência:** há identidade persistida, vínculo cadastral verified e SHA esperado suficientes para iniciar uma verificação segura; não há prova suficiente para resolver/liberar LVP040 agora. Faltam GET atual da mídia/original e igualdade do SHA observado, vínculos atuais e autorização/evidência durável da resolução. O ID 104 vem do log informado e do job fonte, não de media_id do destino. Não preencher esse campo diretamente nem interpretar upload_started como uploaded.

### Leituras Magazord pendentes — roteiro exato para operador

Utilizar cliente HTTP/API já legitimamente configurado para homologação ou mecanismo de leitura server-side aprovado que mantenha suas credenciais no servidor. Não copiar cookies do painel, criar bypass, expor chave no chat ou usar POST de consulta. Todos os caminhos abaixo têm base exclusiva **https://homologacaosilveiralab.painel.magazord.com.br/api**:

1. GET /v2/site/midia?id_midia=104&limit=2&page=1. Exigir HTTP 200, envelope válido e uma correspondência exata id=104; confirmar que o filtro foi respeitado. Retornar somente id, tipo/tipoMidia, mimeType, dimensões e size em opcoes.original, nomes técnicos e urlOriginal. Não aceitar nome como prova criptográfica. Nenhum desses atributos foi confirmado remotamente nesta etapa.
2. GET da urlOriginal efetivamente retornada, após conferir HTTPS/host/CDN legítimo. Sem redirecionamento ou envio de Basic Auth/cookies ao host do arquivo. Ler bytes sob limite conservador de 5 MiB e prazo limitado, calcular SHA-256 incremental em memória, descartar buffer/stream ao final. Não baixar fotografia para disco nem salvar resposta binária/HAR. Registrar só status, MIME, dimensões/tamanho observados e digest. Exigir igualdade completa com **36dfdcdeb24fa667ca3508663860516712a89c3d12511f99e47d85af6d324994**. Se URL for pública e não sensível, ela pode ser disponibilizada para GET direto em memória pelo agente; isso dispensa compartilhar qualquer credencial.
3. GET /v2/site/produto/LVP036/derivacao/LVP036F1/midia?limit=100&page=1 e GET /v2/site/produto/LVP040/derivacao/LVP040F1/midia?limit=100&page=1. Percorrer páginas se necessário; registrar midia/loja/ordem/principal/produtoDerivacaoCodigo e estado vazio explícito quando aplicável. Não confundir lista já carregada no painel com resposta atual.
4. Complementar com GET /v2/site/produto/LVP036/midias?limit=100&page=1 e GET /v2/site/produto/LVP040/midias?limit=100&page=1 para detectar vínculos a irmãos/Pai e formar checkpoint de preservação. Usar códigos Pai/Filho acima agora confirmados, sem inferência por prefixo.

Não foram executadas essas consultas por falta de acesso API autenticado disponível ao agente e falha observada no painel. Não há resultado inventado de MIME, dimensões, tamanho, urlOriginal, ordem/principal ou igualdade do original remoto. O número de bytes citado em fases anteriores não substitui a leitura atual.

### Proposta mínima de implementação e homologação

Manter o mesmo job, registrationId, referência e fingerprint do LVP040. Depois de prova server-side por GET e SHA idêntico, resolução explícita, autorizada e única por CAS de upload_started para mídia disponível, sem novo upload. O candidato 104 não deve entrar como ID arbitrário do navegador nem ser tratado como autorização automática. Não usar extração de mensagem para contornar indiscriminadamente todo estado incerto.

Recomendada migração aditiva pequena no próprio magazord_media_jobs, sem tabela/bucket paralelo: coluna nullable de evidência de resolução (origem reused, candidato, SHA esperado/observado, momento, identidade/autorização). Atualizar trigger/grants estritamente para escrita atômica dessa prova no CAS permitido e imutabilidade posterior; preservar linhas anteriores sem backfill e não alterar fingerprints. Schema/permissões efetivos e PostgreSQL isolado deverão fundamentar o DDL futuro. Nenhuma migração criada ou aplicada agora.

Reutilizar associação/CAS/tentativa única, adicionando checkpoint prévio e GET posterior antes de linked, com confirmação de ordem/principal e preservação de vínculos do fonte. Perda de resposta mantém bloqueio e só permite leitura de reconciliação; nunca retry automático. Recalcular orçamento do handler para os GETs adicionais ou separar leitura/validação de confirmação explícita sem enfraquecer validade da prova. Mídia compartilhada não pode ser editada/excluída globalmente pelo fluxo de reaproveitamento.

Homologação futura, sob autorização separada: primeiro concluir os GETs acima; implementar/testar prova/CAS/concorrência e isolamento; então uma única associação de 104 ao LVP040F1, sem alterar arquivo ou LVP036F1, seguida de GET de ambos e inspeção visual. Preservação de seleção preexistente, efeitos de remoção e compartilhamento entre Pais continuam sem ensaio real; não declarar aditividade/ordem/principal por inferência. Não habilitar escrita enquanto a etapa de leitura permanecer incompleta.

### Encerramento e impedimentos

Avanço confirmado: Pai/Filho, identidade dos dois cadastros/jobs, hash transmitido persistido e integridade dos fingerprints; ausência de evidência de resolução no diário atual. Impedimento objetivo: acesso à API pública autenticada não disponível ao agente; painel autenticado aberto, mas com erro de conexão do serviço. Validação prática completa do reaproveitamento permanece pendente das leituras de mídia/original/vínculos.

Única edição local: este acréscimo, histórico preservado byte a byte. Nenhuma fotografia armazenada, credencial buscada/exposta, operação histórica/diário alterado, upload/associação/exclusão/metadado, código/schema/configuração/produção, teste repetido, commit/push/deployment. Navegador apenas inspecionado; nenhum endpoint de negócio acionado. isbn-layout-claro não modificado. git diff --check final conferido. Aguardar acesso legítimo de leitura ou resultados mínimos do roteiro, sem antecipar implementação.


### Complemento da Fase 5.9.6.2 — GET da URL candidata da mídia 104 (2026-12-10)

Evidências adicionais atribuídas ao operador: mídia 104 localizada no Banco de Mídias, tipo 6 (Derivação)/tipoMidia 1 (Imagem), total 73 mídias; consulta administrativa Mídia x Produtos apresentou exatamente um vínculo Pai LVP036/Filho LVP036F1; URL candidata abriu no Chrome com capa correta. Não foram repetidas essas consultas administrativas nem convertidas em GET atual de vínculos pela API.

Executado exclusivamente GET da URL autorizada: https://homologacaosilveiralab.cdn-b.magazord.com.br/img/2026/12/derivacao/104/lvp036f1-01-36dfdcdeb24fa667ca35086638605167.jpg . Método GET, credentials=omit, redirect=error, sem Authorization/cookies, limite de 5 MiB (5.242.880 bytes), timeout de 12.000 ms abrangendo resposta/corpo. Dois GETs ao mesmo endereço: primeira inspeção recusou pressuposto JPEG pela extensão; segunda identificou formato real e apurou todos os resultados abaixo. Nenhum outro endereço/variante, header de conversão ou transformação foi testado.

| Verificação | Resultado observado |
| --- | --- |
| Horário do resultado completo | 2026-12-10T11:50:00.389Z (08:50:00.389 Brasília) |
| HTTP | 200 |
| Content-Type / formato real | image/webp / WebP, contêiner RIFF/WEBP |
| Content-Length / bytes lidos | 139048 / **139.048 bytes** |
| Dimensões estruturais | **1150 × 1685 pixels** |
| SHA-256 calculado | **eca8849ad2aa3a294e50cdb5f5a352b970b5120a85bc9b36c55fa41a3c0c01ec** |
| SHA-256 esperado do diário | **36dfdcdeb24fa667ca3508663860516712a89c3d12511f99e47d85af6d324994** |
| Comparação | **DIVERGENTE** |
| Redirecionamento | Não ocorreu |

Hash incremental dos bytes recebidos e inspeção de dimensões inteiramente em memória. inspectLocalPhoto e validateMediaImage existentes aprovaram estrutura WebP; módulos transpilados somente em memória (write=false). Nenhuma decodificação/recompressão/modificação da imagem. Não houve gravação de fotografia, Base64, HAR ou resposta binária em disco/Supabase. Dimensões correspondem ao contêiner recebido, não a prova do original armazenado no fornecedor.

Conclusão: este GET não fornece os bytes idênticos aos transmitidos pelo LVP040. A URL termina em .jpg e contém prefixo do SHA esperado no nome, mas entrega WebP com outro digest. Conversão/otimização pela CDN é hipótese compatível, não mecanismo confirmado nesta leitura; não concluir que o arquivo original cadastrado difere nem que é visualmente diferente. Nome, extensão e capa visual não substituem igualdade SHA-256. **Identidade byte a byte da mídia original permanece pendente; resultado não autoriza resolução/reaproveitamento ou alteração do diário.** Eventual acesso ao original sem transformação precisa de mecanismo oficial/evidência do fornecedor em etapa autorizada, sem inventar parâmetros de CDN.

Única edição local: este complemento documental; histórico anterior preservado byte a byte. Worktree/HEAD mantidos f40bfabcae8b7a0db1f8ced01201cb53cbb775f3. Sem código, banco, diário, imagens, vínculos, credenciais, configuração, produção, upload, commit/push/deployment. git diff --check conferido após o acréscimo.


## Fase 5.9.6.3 — Reaproveitamento local, desabilitado (2026-12-10)

### Escopo e bloqueio operacional

Conferidos C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD f40bfabcae8b7a0db1f8ced01201cb53cbb775f3. Consultado relatório desde 4806, inclusive resultado WebP da CDN. Captura inicial %TEMP%/isbn-5963-baseline.json; relatório anterior preservado byte a byte. Implementação e validação locais; nenhum endpoint remoto de negócio consultado nesta fase.

Individualização de metadados continua suspensa. Não retomada investigação de algoritmos/conversão. SHA da CDN não é usado como prova de identidade; SHA persistido nesta implementação identifica os bytes da tentativa ISBN, não bytes originais verificados na Magazord. Confiabilidade do ID de duplicidade permanece dependente do fornecedor e de homologação.

**Recurso desabilitado por constante no backend (mediaReuseEnabled retorna false).** Nenhuma variável, flag de navegador, ID do cliente ou autorização no diário habilita esta versão. Nesse estado, não são executados os novos GETs/CAS/associação, nem persistida evidência nova de duplicidade; HTTP 409 continua incerto e bloqueado. Nenhuma interface de ativação ou autorização criada. Alteração futura dessa constante exige etapa própria aprovada, confirmação do fornecedor, revisão/aplicação autorizada da migração e autorização por operação.

### Caminho preparado e controles

Somente HTTP 409, JSON lido, template exato de duplicidade e candidato positivo seguro sem conflitos geram evidência elegível. Reaproveitado o parser sanitizado existente; limites de 16 KiB/500 ms e demais mensagens/códigos não modificados. Quando futuramente autorizado e habilitado, essa observação será gravada uma única vez no próprio job em upload_started, com fingerprint, SHA transmitido, candidato, origem do campo e horário. Ela não autoriza avanço.

A ação interna reuse recebe apenas a identidade operacional já existente, sem ID arbitrário do navegador. Exige autorização específica no diário, emitida pelo proprietário, vinculada a operação/fingerprint/ator/loja/ambiente/candidato/SHA, confirmação do fornecedor e validade máxima de 15 minutos. service_role não pode emitir/alterar essa coluna. Fonte deve possuir job linked do ISBN, no mesmo ator/loja/homologação, outro Pai e mesmo hash transmitido persistido; seu cadastro deve continuar verified. Sem essa origem comprovada, bloqueia. URLs legadas sem hash transmitido persistido também bloqueiam.

GET filtrado por id_midia exige uma única correspondência exata, tipo=6, tipoMidia=1 e MIME de imagem permitido. Host/ambiente permanecem fixos na homologação. GETs dos Filhos e dos respectivos Pais conferem vínculo fonte e fotografam somente IDs/ordem/principal/Filho/loja. Projeções inconsistentes, duplicatas, paginação incompleta, 100 ou mais relações, ordem/capa ambíguas ou destino incompatível com a posição bloqueiam. Nenhum arquivo/CDN é obtido; nenhum corpo bruto, URL, imagem, Base64 ou credencial entra na evidência.

Resolução usa CAS upload_started→uploaded no MESMO job, com origem reused e prova imutável, sem novo upload e sem alterar referência/fingerprint. Ação link de job reutilizado revalida mídia/origem/checkpoints, exige orçamento restante conservador e reserva uploaded→link_started antes de UMA associação. GETs posteriores devem confirmar única adição no destino, capa esperada, acréscimo após posições existentes e preservação exata de todos os vínculos/ordens/capas anteriores dos Pais e Filhos fonte/destino. Somente então grava linked com horário de confirmação.

Perda de resposta, rejeição ou divergência deixa link_started, sem segundo POST/reset/rollback automático. Ação interna reuse_reconcile faz somente GETs na Magazord e, se a prova coincidir integralmente, CAS final no diário; pode confirmar efeito já autorizado depois da expiração da autorização, mas não repetir associação. Falha de confirmação/persistência continua bloqueada. Nenhum novo caminho modifica/exclui mídia compartilhada.

### Migração apenas preparada

Aplicada a skill supabase:supabase ao desenho/validação local. Arquivo criado pelo comando local do CLI migration new, sem aplicar em homologação: 20261210115728_media_reuse_evidence.sql. Três colunas nullable no diário existente: duplicate_evidence (observação), reuse_authorization (autorização exclusiva do proprietário) e reuse_evidence (verificação/confirmacão). Sem tabela/bucket/catálogo, backfill ou ativação. Guardas de inserção/progresso mantêm identidade e evidências imutáveis; grant UPDATE do serviço limitado às colunas necessárias. Estados/fingerprint/CAS existentes preservados, com prova adicional obrigatória para resolução por reaproveitamento. Linhas históricas permanecem sem evidência nova; nenhuma resolução/importação automática de logs implementada.

### Arquivos e linhas inclusivas

| Arquivo | Linhas finais | Alteração |
| --- | --- | --- |
| server/magazordMediaReuse.ts | 1–141 | Bloqueio fixo, elegibilidade, autorização, GETs/checkpoints, resolução, vínculo e reconciliação |
| server/magazordMedia.ts | 1; 20; 157; 210–247; 312–319 | Integração desabilitada e captura futura de observação sem alterar upload normal |
| server/magazordMediaConflict.ts | 17 | Exportação do mesmo template fixo; parser inalterado |
| supabase/migrations/20261210115728_media_reuse_evidence.sql | 1–119 | Migração local aditiva, grants e guardas |
| tests/magazordMediaReuse.test.mjs | 1–85 | Elegibilidade, escopo, autorização, identidade, vínculos, concorrência, orçamento e perdas |
| tests/magazordMediaReuseSql.test.mjs | 1–112 | PostgreSQL isolado: preservação, privilégios, triggers, CAS e integração do motor |
| tests/magazordMediaFlow.test.mjs | 436–446 | Gate real do handler: 409 continua bloqueado, sem prova/novo upload/link |
| RELATORIO_CODEX.md | este acréscimo | Resultado, limites e pendências |

### Verificações efetivas

Seleção afetada: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordMediaReuse.test.mjs tests/magazordMediaConflict.test.mjs tests/magazordMediaFlow.test.mjs tests/localPhotoTransport.test.mjs tests/magazordMediaReuseSql.test.mjs. **241 aprovados, zero falhas/cancelamentos/skips**, exit 0, %TEMP%/isbn-5963-final.tap. Mais **1 teste ESM do dispatcher aprovado** em tests/magazordPriceRuntime.test.mjs (%TEMP%/isbn-5963-esm.tap). Total reportado pelo Node: 242, incluindo grupo/subtestes SQL; nenhuma suíte global repetida.

Cobertos: ausência/expiração/escopo da autorização; metadados/ID/MIME/tipo divergentes; candidato sem fonte ou hash persistido; envelope/paginação inconclusivos; resolução sem upload; disputa concorrente de resolução e associação; perda de confirmação SQL e resposta remota; GET inconclusivo; remoção/troca de capa/ordem e vínculo de irmão alterado; reconciliação só por leitura remota. Regressões do parser preservam conflito de IDs, sanitização, 16 KiB/500 ms; fluxos online/binário e novo upload normal permanecem aprovados.

Migração executada somente em PostgreSQL **17.12 isolado temporário, loopback**, usando runtime já disponível, sem instalar dependências. Oito subtestes SQL e grupo pai incluídos nos 241: dados históricos idênticos, RLS/grants efetivos, serviço impedido de emitir autorização ou inserir prova inicial, transições normais, prova/autorização imutáveis, três conexões independentes com um vencedor CAS e perda de resposta seguida de GET/CAS final. Diretório temporário de banco removido pelo harness. Não foi utilizada conexão Supabase remota.

TypeScript final: node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit, **exit 0** (%TEMP%/isbn-5963-tsc-final.txt). Build final: npm run build, **exit 0**, 2089 módulos, index-CQa_X3pt.js preservado (%TEMP%/isbn-5963-build-final.txt). Avisos preexistentes Supabase estático/dinâmico e chunk >500 kB. git diff --check final conferido após documentação; avisos de normalização LF/CRLF apenas.

### Limitações e encerramento

A segurança remota ainda depende de confirmação do fornecedor sobre ID/envelopes, compartilhamento entre Pais e semântica aditiva. GETs detectam perda de vínculos/ordem/capa; não tornam a operação remota atômica nem impedem edição concorrente externa. Divergência após POST não é desfeita automaticamente. Projeções estritas e orçamento original de 28 s podem bloquear a operação sob latência ou resposta diferente; isso exige homologação, não relaxamento automático. A migração/grants efetivos precisam de revisão própria antes de qualquer aplicação remota.

LVP040 e demais operações antigas continuam intactos e bloqueados quando incertos: não recebem prova retroativa ou liberação. Futuro piloto histórico exige autorização/procedimento específico para estabelecer evidência durável, sem reset/reenvio. Nenhuma homologação real, confiança nova no ID ou compatibilidade remota foi presumida pelos testes simulados.

Hashes dos demais arquivos rastreados conferem com captura inicial; somente os três arquivos existentes de código/teste acima mudaram, além de quatro novos e deste relatório. Preparação/compressão/transporte/nomenclatura/marco, frontend/revisão/fila/liberação de bytes, SEO, Auth, cadastro/preço/estoque/bibliografia, dependências e configurações preservados. isbn-layout-claro não modificado. Sem acesso remoto de negócio, armazenamento de fotografias, alteração de registros históricos/metadados/produção, migração remota, upload/associação real, commit/push/deployment. Implementação local validada e operacionalmente desabilitada; aguardar autorização para próxima etapa.


## Fase 5.9.6.3.1 — Simplificação do reaproveitamento (2026-12-10)

Consultada Fase 5.9.6.3, linha 4894. Worktree/branch/HEAD mantidos: isbn-magazord-investigacao, feature/magazord-homologacao-etapa3, f40bfabcae8b7a0db1f8ced01201cb53cbb775f3. Confirmação expressa do suporte, repassada pelo responsável: ID da duplicidade corresponde ao arquivo rejeitado; mídia pode atender produtos/Pais distintos; remover vínculos ou excluir produtos não exclui a mídia dos demais; mecanismo evita duplicidades. Não houve novo contato com o fornecedor nesta etapa.

Removidos job/cadastro/vínculos fonte e autorização individual de 15 minutos. Mídias preexistentes são elegíveis pelo ID estrito do 409 e GET cadastral no mesmo tenant homologado. Autorização passa pelo gate operacional do backend e pelas permissões/AAL2/cadastro verified/ator/loja existentes. Quando futuramente habilitado, o próprio upload com 409 elegível grava a observação, valida candidato e resolve o mesmo job por CAS, retornando uploaded para o fluxo comercial continuar sem aprovação adicional ou segundo upload. Histórico sem evidência permanece bloqueado; nenhuma importação/liberação retroativa.

Sem GET binário, comparação remota de SHA, catálogo ou armazenamento. Hash calculado na tentativa e fingerprint continuam vinculados ao diário; referência local, quando presente, deve concordar com o digest. Preservados parser/template/ID sem conflitos, 16 KiB/500 ms, existência/tipo/MIME, ambiente/isolamento, ordem/capa/vínculos prévios do destino e irmãos, tentativa única e GET antes de linked. Incerteza mantém bloqueio; reconciliação faz apenas GET remoto e CAS final. **mediaReuseEnabled continua false**, sem habilitação por cliente/variável; homologação ainda depende de autorização.

Migração local ainda não aplicada, revisada no mesmo arquivo: somente duplicate_evidence e reuse_evidence nullable, sem reuse_authorization, dependência de fonte ou backfill; mantidos grants restritos, imutabilidade e guardas CAS. Arquivos desta simplificação: server/magazordMediaReuse.ts, server/magazordMedia.ts, supabase/migrations/20261210115728_media_reuse_evidence.sql, tests/magazordMediaReuse.test.mjs, tests/magazordMediaReuseSql.test.mjs, tests/magazordMediaFlow.test.mjs e este relatório.

**129 testes afetados aprovados, zero falhas/skips/cancelamentos**, exit 0: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordMediaReuse.test.mjs tests/magazordMediaReuseSql.test.mjs tests/magazordMediaFlow.test.mjs (%TEMP%/isbn-59631-final.tap). Incluem PostgreSQL 17.12 isolado, preservação histórica/grants/CAS concorrente, mídia sem job fonte, autorização operacional negada, identidade divergente, ordem/capa/irmãos, perdas e reconciliação. Integração habilitada somente em bundle de teste em memória comprova continuação automática sem recibo do operador; código real permanece desabilitado. Sem rede real nos testes, além do loopback do PostgreSQL temporário.

TypeScript --noEmit e npm run build: **exit 0** (%TEMP%/isbn-59631-tsc.txt e isbn-59631-build.txt); frontend index-CQa_X3pt.js preservado, avisos preexistentes Supabase/chunk. git diff --check aprovado após documentação. Hashes confirmam demais arquivos e histórico documental preservados. Sem alteração remota, aplicação de migração, imagem/metadado, operação histórica, produção, commit/push/deployment; isbn-layout-claro preservado. Aguardar autorização de homologação; aditividade/ordem/capa continuam sujeitas ao ensaio controlado.


## Fase 5.9.6.4 — Migração e publicação Preview do reaproveitamento (2026-12-10)

Consultada linha 4952; worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3, HEAD inicial/local/remoto f40bfabcae8b7a0db1f8ced01201cb53cbb775f3. Pacote final restrito a oito arquivos: RELATORIO_CODEX.md, server/magazordMedia.ts, server/magazordMediaConflict.ts, server/magazordMediaReuse.ts, supabase/migrations/20261210115728_media_reuse_evidence.sql, tests/magazordMediaFlow.test.mjs, tests/magazordMediaReuse.test.mjs e tests/magazordMediaReuseSql.test.mjs. Nesta etapa, somente gate/integração e seus testes mudaram; demais implementação e migração aprovadas preservadas.

Supabase ISBN Livraria Sul/jcxdkrpmrfbrhzwbzhph ACTIVE_HEALTHY, PostgreSQL 17.11: 14 colunas iniciais, owner postgres, RLS, constraints/triggers compatíveis, CHECK environment='homologation' validado. service_role tinha ALL preexistente, sem ACLs explícitos por coluna ou heranças; migrar restringe UPDATE sem ampliar privilégios. Aplicado exclusivamente o SQL local aprovado, SHA-256 6f7bd28e831d0a49dce2d8fc66dae4b926f82216a1fa2d33497e3e1a480ff02f, pelo conector apply_migration; nome media_reuse_evidence, versão remota gerada pelo conector **20261210123903** (mapeia o arquivo local 20261210115728_media_reuse_evidence.sql). Nenhuma outra migração/push de banco executado.

Pós-verificação por SELECT: duas colunas jsonb nullable sem default, zero linhas com evidência; 21 linhas e digest dos campos anteriores idênticos antes/depois: **1c04da28f60d2b06e5f36fa2b3846f774e11292caee24333c447ebebde574ab1**. Sem backfill, mudança de estágio/media_id ou liberação de LVP040. RLS e CHECK homologation preservados; anon/authenticated sem SELECT/EXECUTE do novo trigger; service_role sem UPDATE de tabela/identidade, com UPDATE somente stage/media_id/duplicate_evidence/reuse_evidence. Demais permissões preexistentes não ampliadas. Advisors antes/depois sem novos achados; informação preexistente de RLS sem policy é coerente com diário exclusivo do serviço ([referência](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)); avisos globais fora do escopo não alterados.

mediaReuseEnabled agora exige conjuntamente: VERCEL_ENV=preview, VERCEL_GIT_COMMIT_REF=feature/magazord-homologacao-etapa3, base Magazord homologada e loja configurada/requisitada **6058abd1-96e5-465b-a1df-292e5cf76de3**. Ausência/divergência, production/development, outra branch/base/loja bloqueiam. Gate é aplicado ao caminho de resolução, vínculo reutilizado e captura do 409; autenticação/AAL2/cadastro verified e fingerprint/CAS mantidos. Nenhuma variável/credencial/configuração remota alterada. Testes usam o próprio gate real com fixtures de escopo, sem substituir código em bundle.

**121 testes afetados aprovados, zero falhas/skips/cancelamentos**, exit 0: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordMediaReuse.test.mjs tests/magazordMediaFlow.test.mjs (%TEMP%/isbn-5964-tests.tap). Cobrem isolamento da habilitação, operação normal, reutilização elegível simulada sem segundo upload, candidatos inválidos e bloqueios. Não repetida a seleção SQL/129 anterior: migração e motor fora do gate inalterados, validação SQL isolada anterior reaproveitada e schema/grants remotos inspecionados. TypeScript --noEmit e npm run build: **exit 0**, %TEMP%/isbn-5964-tsc.txt/isbn-5964-build.txt; index-CQa_X3pt.js preservado, avisos conhecidos. diff --check aprovado.

Aplicadas skills supabase:supabase e vercel:deployments-cicd. Projeto isbn/prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e, equipe team_6Mb3ib4RldlG91XsfpCCDvYF, conta Pessoal: Node 24.x, SSO all_except_custom_domains e proteções preexistentes conferidos. Domínio comercial antes do push em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, alias updatedAt 1794914128384. Commit/push somente do pacote/branch autorizados; Preview pela integração Git, sem promoção ou alteração manual de aliases. Resultado SHA/ID/URL será registrado após READY como acréscimo documental local, sem nova publicação só para registrar seus identificadores. Nenhum endpoint de mídia/aplicação acionado, upload/associação real, alteração histórica/metadado, credencial, produção ou isbn-layout-claro.

Revisão staged: removida exclusivamente uma linha em branco excedente no EOF da migração, sem alteração SQL semântica. SHA do arquivo final normalizado: **03c5d1d906db1373cc5db40a7785feba3a46ef4de72bede7dda7e0690565f0f8**; SQL aplicado/registrado pelo conector conserva SHA 6f7bd28e831d0a49dce2d8fc66dae4b926f82216a1fa2d33497e3e1a480ff02f, cuja igualdade com o arquivo na aplicação foi confirmada por SELECT. Nenhuma reaplicação ou mudança de registros. diff --check do pacote completo conferido após a normalização.


## Fase 5.9.6.5 — Encerramento da homologação de imagens (2026-12-10)

Consultada linha 4967. Evidências abaixo confirmadas pelo responsável, por logs Vercel/painel Magazord e auditoria independente, conforme informado; não repetidas nesta etapa documental. Publicação confirmada independentemente pela integração Vercel: commit **cd85a383090c9db1a1b7f56bc587fce2f77ac938**, deployment **dpl_89oDB4vnDGpdpmDQJZDrzAmovUPv**, **READY**, Preview https://isbn-bxji1j4xr-silveira8393-svgs-projects.vercel.app . Produção permaneceu em deployment distinto.

| Teste real em 10/12/2026 | Resultado confirmado pelo operador |
| --- | --- |
| LVP041F1 — 21:58:38 | Mídia 104 reaproveitada como capa |
| LVP042F1 — 22:11:25 | Mídia 104 reaproveitada como capa; mídia 109 criada como adicional |
| LVP043F1 — 22:28:49 | Mídia 110 criada como capa; 104 e 109 reaproveitadas como adicionais; ordem/capa 110, 104, 109 confirmadas |

**6/6 associações, quatro reaproveitamentos, duas mídias novas, zero operações incertas; nenhum reenvio observado.** Banco de Mídias: 73→75 registros. Mídia 104 vinculada a LVP036F1/LVP041F1/LVP042F1/LVP043F1; mídia 109 a LVP042F1/LVP043F1. LVP036 preservado: 104 principal e 105/106 adicionais. Arquivos compatíveis preservados; memória da sessão liberada. LVP044, sem envio real: fotografia repetida ignorada e JPEG corrompido rejeitado, mantendo a seleção anterior.

Auditoria independente de leitura do Supabase Storage, informada pelo responsável: projeto jcxdkrpmrfbrhzwbzhph, bucket isbn-registration-images privado, quatro objetos preexistentes, zero objetos criados desde 09/12/2026 e última criação/modificação em 20/11/2026. Nenhuma nova consulta ao Storage pelo agente.

**Homologação de imagens aprovada nos cenários testados.** Pendências visuais para futura unificação comercial: mensagens amigáveis com nome do arquivo, limites corretos de resolução, ocultação de diagnósticos técnicos e simplificação dos controles. Apenas registradas, sem implementação nesta etapa.

Única alteração: este acréscimo documental local, preservando integralmente os bytes anteriores. Sem repetição de testes/investigações, consultas remotas, mudança de código/banco/produção/operações históricas, commit/push/deployment. Encerramento registrado; nenhuma liberação adicional de operações ou ambientes.

## Fase 5.9.7 — Validação preventiva de EAN comercial (2026-12-11)

Consultado o fluxo real e este relatório desde a linha 4967. Branch feature/magazord-homologacao-etapa3, HEAD cd85a383090c9db1a1b7f56bc587fce2f77ac938; acréscimos documentais preexistentes preservados. Evidência fornecida pelo responsável: Pai LVP044 criado, Filho 9788576767480 rejeitado com HTTP 400 e consulta administrativa identificando o EAN em LVP039F1. A causa específica do 400 permanece não confirmada.

Confirmado na [documentação oficial](https://docs-v2.api.magazord.com.br/api/list-produtos/) o GET /v2/site/produto?ean=, já usado por createProductLookup. Reaproveitada a consulta sem cache nem filtro de ativo, incluindo ativos/inativos, com confirmação literal do EAN principal/alternativo nas derivações. Opção interna exactEan preserva a consulta bibliográfica anterior. Preview e criação em prepared bloqueiam antes de parent_started/POST do Pai: 409 com EAN/códigos/nomes existentes; falha, resposta inválida, candidato não verificável ou ausência incompleta retornam 503. Mensagens apresentadas pelo serviço do frontend. A reserva existente no diário pode permanecer prepared; nenhuma criação Magazord começa. Retomadas já iniciadas mantêm reconciliação e tentativa única. Consulta usa o EAN efetivamente enviado no payload; sem EAN comercial, fluxo e regras NOVOS/USADOS preservados. Nenhuma atualização de estoque ou vinculação implementada. Consulta preventiva não constitui reserva atômica de EAN no fornecedor.

**66/66 testes aprovados**, zero falhas/skips/cancelamentos: magazordRegistration, magazordRegistrationValidation e magazordRegistrationRuntime, com noNetwork (%TEMP%/isbn-ean-affected.tap). Cobrem duplicidade ativa/inativa, EAN principal/alternativo, preview/create, ausência, HTTP/timeout/transporte/JSON/paginação/identidade/nome inconclusivos, equivalência ISBN sem igualdade literal, ausência de EAN, mensagens e reconciliação sem segundo envio. Seleção inicial adicional: Products 21/22 e UI 1/6; uma comparação histórica de src/utils/draft.ts e cinco testes UI falharam também em cópia isolada do HEAD anterior, sem correção fora do escopo (%TEMP%/isbn-ean-products-baseline.tap e isbn-ean-baseline.tap). Não se declara a seleção inicial integralmente aprovada.

TypeScript --noEmit e npm.cmd run build: **exit 0** (%TEMP%/isbn-ean-tsc.txt e isbn-ean-build.txt), avisos conhecidos Supabase/chunk. diff --check aprovado. Alterados somente server/magazordProducts.ts, server/magazordRegistration.ts, src/services/magazordRegistration.ts, dois testes de cadastro e este acréscimo. Sem consulta autenticada ou alteração remota, commit/push/deployment; LVP039/LVP044, integração de imagens e produção preservados.

## Fase 5.9.7.1 — Publicação Preview do bloqueio de EAN (2026-12-11)

Autorização condicionada conferida por revisão do diff e dos TAPs anteriores, sem novos testes/investigação/correção: a falha Products é comparação com baseline histórico e não exercício da consulta; os cinco casos UI usam mock de submitMagazordRegistration, sem executar os módulos alterados. Componentes, regras compartilhadas e arquivos comparados permanecem iguais ao HEAD. As seis falhas também constam nos registros do HEAD anterior; não comprometem a validação implementada, coberta pelos 66 testes aprovados de cadastro/mensagens/runtime e 21 casos funcionais Products. Isso não declara aprovada a suíte UI nem uma nova homologação real.

Código/testes inalterados desde as verificações anteriores; reaproveitados TypeScript/build e testes, sem repetição. Escopo revisado: somente os cinco arquivos funcionais/testes listados na Fase 5.9.7 e este relatório, incluindo seus acréscimos anteriores preservados. Checkpoint SHA-256 em %TEMP%/isbn-ean-publication-hashes.json. Branch local/remota feature/magazord-homologacao-etapa3 no SHA inicial cd85a383090c9db1a1b7f56bc587fce2f77ac938; diff --check aprovado.

Aplicada skill vercel:deployments-cicd. Conta Pessoal, projeto isbn/prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e e equipe team_6Mb3ib4RldlG91XsfpCCDvYF conferidos; Node 24.x e SSO all_except_custom_domains preservados. Antes da publicação, alias comercial isbn.silveiralab.com.br em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, updatedAt 1794914128384. Commit/push restritos ao pacote/branch, Preview automática pela integração Git, sem promoção ou alteração manual de aliases/configurações/credenciais/banco/operações históricas. SHA/deployment/URL/READY serão acrescentados após confirmação, somente no relatório local, sem outra publicação para registrar os próprios identificadores.

Publicação confirmada: commit **38625fa31f098dfa6dfecc94239ea3b1b33babbf**, igual no HEAD local, refs/heads/feature/magazord-homologacao-etapa3 remoto e meta.githubCommitSha da Vercel; source=git, branch exata, target=null (Preview), projeto correto. Deployment **dpl_23AWo5q9NLUXKmevZQZTM49p7AUA**, **READY**, URL https://isbn-5gyzq1atw-silveira8393-svgs-projects.vercel.app ; build remoto em aproximadamente 26 s. Cinco hashes SHA-256 do checkpoint preservados e arquivos iguais ao commit. Alias comercial continuou em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, updatedAt 1794914128384; Node/SSO/domínios/configuração do projeto inalterados. Somente alias automático da Preview gerenciado pela integração Git, sem alteração manual. Nenhum endpoint operacional acionado; banco, credenciais, produção e operações históricas preservados. Este resultado pós-READY permanece como acréscimo documental local não commitado, evitando nova publicação somente para registrar os identificadores. diff --check final aprovado; nenhum teste repetido.

## Fase 5.9.7.2 — Antecipação da consulta de EAN (2026-12-11)

Consultada linha 5020. Homologação manual informada pelo responsável: Preview 38625fa31f098dfa6dfecc94239ea3b1b33babbf identificou EAN 9788576767480 em LVP039F1 sem criar Pai; Marcos confirmou expressamente a proibição de EAN comercial duplicado. Branch/HEAD mantidos, histórico documental preservado.

Formulário consulta automaticamente quando NOVO possui EAN comercial válido, inclusive no primeiro carregamento, usando a mesma seleção/normalização do payload. Alteração de EAN/condição/usuário/loja invalida imediatamente o resultado; AbortController e chave de identidade descartam respostas antigas. Pendência, conflito e consulta inconclusiva bloqueiam revisão/avanço e controles de imagens (inclusive drop), mantendo campos de correção disponíveis. Mensagem imediata com EAN/código/nome e botão de nova consulta. USADOS e NOVOS sem EAN comercial não consultam nem recebem esse bloqueio. Operações já preservadas mantêm retomada pelo fluxo existente; leitor/chave da sessão extraídos sem mudar validação ou conteúdo persistido.

Reutilizado GET autenticado /api/magazord/products com exactEan=1 restrito a consultas EAN, sem cache e após os mesmos gates de sessão/AAL2/permissões/loja/origem. Motor createProductLookup preservado, incluindo ativos/inativos e confirmação literal principal/alternativa. Decisão e mensagens compartilhadas entre antecipação e validação final; backend continua obrigatoriamente reconsultando antes de parent_started/POST do Pai. Consulta bibliográfica comum mantém comportamento anterior. Nenhuma atualização de estoque/vinculação, mudança de schema ou pipeline de imagens. Aplicada checklist vercel:react-best-practices nos dois componentes.

**74 testes centrais aprovados**: 66 cadastro/validação/runtime e oito casos de antecipação em tests/commercialEanEarly.test.mjs (harness local de hooks/formulário e serviço), com noNetwork. Cobrem bloqueio inicial, mensagens, alteração de EAN/condição/loja/sessão, resposta obsoleta, cancelamento, retry, vazio/inválido/ISBN-10, USADOS, retomada, campos/imagens/drop e transporte autenticado sem cache. Products: **23/24**, com a única falha histórica de comparação de src/utils/draft.ts já documentada. Cadastro manual: **16/28**, mesmas 12 falhas reproduzidas na cópia isolada anterior cd85a38 (formulário/draft/teste manual iguais ao HEAD inicial desta etapa), sem correção fora do escopo. Não se declara a seleção completa aprovada. Logs: %TEMP%/isbn-ean-early-final.tap, isbn-ean-early-ui-final.tap, isbn-ean-early-form.tap e isbn-ean-early-manual-baseline.tap.

TypeScript --noEmit e npm.cmd run build: **exit 0** (%TEMP%/isbn-ean-early-tsc.txt e isbn-ean-early-build.txt); avisos conhecidos Supabase/chunk. diff --check aprovado. Sem ensaio manual conectado, acesso/alteração remota, banco, credenciais, commit/push/deployment; produção, LVP039/LVP044 e integração de imagens preservados. Alterações somente locais em consulta/cadastro compartilhados e serviços, dois componentes, hook useCommercialEan, helper registrationSession, testes relacionados e este relatório.

## Fase 5.9.7.3 — Publicação Preview da antecipação de EAN (2026-12-11)

Consultada linha 5022 e revisados diff, escopo e TAPs existentes. Código/testes inalterados desde a Fase 5.9.7.2; nenhuma repetição de testes, TypeScript ou build. Falhas preexistentes não comprometem o fluxo alterado: Products falha somente na comparação histórica de draft.ts; cadastro manual mantém os mesmos 12 casos/erros anteriores (mocks incompletos de Auth, acesso a props ausentes e expectativas de validação), sem falha nova atribuída à antecipação. Os 74 testes centrais aprovados exercitam bloqueio/retomada/mensagens/backend e os 23 casos funcionais Products cobrem consulta e isolamento. Essa confirmação é restrita ao escopo testado, sem declarar aprovada a suíte antiga nem uma homologação manual da antecipação.

Pacote revisado de 13 arquivos: este relatório; server/magazordProducts.ts e magazordRegistration.ts; shared/magazordProducts.ts e magazordRegistration.ts; componentes ProductRegistrationForm.tsx e MagazordRealRegistration.tsx; serviços magazordProducts.ts, magazordRegistration.ts e registrationSession.ts; hook useCommercialEan.ts; testes magazordProducts.test.mjs e commercialEanEarly.test.mjs. Checkpoint SHA-256 dos 12 arquivos não documentais em %TEMP%/isbn-ean-early-publication-hashes.json. Acréscimos anteriores do relatório preservados; diff --check aprovado. Branch local/remota feature/magazord-homologacao-etapa3 no SHA inicial 38625fa31f098dfa6dfecc94239ea3b1b33babbf.

Aplicada skill vercel:deployments-cicd. Conta Pessoal, projeto isbn/prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e, equipe team_6Mb3ib4RldlG91XsfpCCDvYF, Node 24.x e SSO all_except_custom_domains conferidos. Alias comercial antes da publicação em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb/updatedAt 1794914128384. Commit/push apenas do pacote na branch autorizada e Preview pela integração Git; sem promoção, alteração manual de aliases, banco, credenciais ou operações históricas. Identificadores e READY serão registrados após confirmação, somente em acréscimo documental local, sem nova publicação para registrar o resultado.

Resultado confirmado: commit **ab8fc06362229e4504c9d760c5f780df1e64dde9**, idêntico no HEAD local, ref remoto da branch autorizada e meta.githubCommitSha da Vercel; branch exata, source=git, target=null (Preview), projeto correto. Deployment **dpl_EcTmnE5ESz8yvyHZEFUdUnHwSNcm**, **READY**, URL https://isbn-frfvaf6ij-silveira8393-svgs-projects.vercel.app ; build remoto em aproximadamente 21 s. Checkpoint dos 12 arquivos não documentais preservado, sem alteração funcional após os testes. Alias comercial após READY segue em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb/updatedAt 1794914128384; Node/SSO/domínios/configuração inalterados. Somente alias automático de Preview gerenciado pela integração, sem intervenção manual. Nenhum endpoint operacional acionado, mudança de banco/credenciais/produção/operações históricas ou teste repetido. Resultado pós-READY registrado somente neste acréscimo local não commitado; diff --check final aprovado.

## Fase 6.1 — Preparação do fluxo comercial único (2026-12-12)

Levantamento local direcionado, sem implementação. Conferidos worktree isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3 e HEAD ab8fc06362229e4504c9d760c5f780df1e64dde9; consultado registro da linha 5042. Somente relatório já modificado; histórico preservado. Aplicada skill supabase:supabase como referência de preservação de autenticação/diários, sem acesso ao banco.

### Homologação manual de 11/12/2026 informada pelo responsável

Antecipação do EAN aprovada: 9788576767480 identificado em LVP039F1, Revisar cadastro bloqueado; trocar NOVO para USADO liberou revisão, preservando ISBN bibliográfico e deixando EAN comercial vazio. NOVO com EAN disponível aprovado. Marcos confirmou expressamente que não pode haver EAN comercial duplicado.

LVP046, Cerco a Macindaw, Filho/EAN 9788576768937: Pai/Filho, preço R$ 49,90 e entrada inicial de uma unidade confirmados. Quatro imagens conferidas no painel: novas 111/112/113 e reaproveitada 105 (também vinculada a LVP036F1), capa/ordem preservadas. **Concluída a homologação manual do envio e reaproveitamento de imagens para NOVOS e USADOS**, conforme orientação recebida.

Característica Autor não estava vinculada à subcategoria; operador corrigiu a configuração no painel de homologação. Depois: PUT 201, IDs 5–12 atualizados, GET Pai/Filho 200 e oito valores/tipos conferidos visualmente. A interface mostrou incerteza; confirmação manual não será convertida em confirmação automática do diário. Sem investigação isolada, reenviar ou reconciliar LVP046 nesta etapa; observar os mecanismos atuais no futuro piloto único. Meta Description de LVP046 confirmada pela leitura informada da página SEO 101.

Descrição geral já compõe POST do Pai em produtoLoja[].descricao, via registrationInput/buildFinalDescription e registrationPayload; resumida opcional em descricaoResumida. Preservar compositor HTML strong/br, conservação destacada de USADOS e contratos atuais. A Fase 5.8, linha 4285, registra descrição geral/resumida conferidas manualmente no painel para LVP032. Não há serviço separado de publicação da descrição a implementar; não atribuir essa confirmação específica a LVP046 sem evidência. O GET de confirmação cadastral atual valida identidade/vínculo, não comparação integral dos campos da descrição.

### Matriz de reutilização e dependências

| Operação | Recurso existente / endpoint ISBN | Dependência e confirmação |
| --- | --- | --- |
| EAN antecipado e final | useCommercialEan, lookupMagazordProducts/exactEan, commercialEanDecision; /api/magazord/products e server/magazordRegistration.ts | NOVO com EAN; ativos/inativos, igualdade literal. Consulta inconclusiva bloqueia. Repetir no backend antes do Pai. USADO não envia EAN comercial. |
| Pai/Filho + descrição/fiscal/medidas | submitMagazordRegistration; POST /api/magazord/registration (preview/create) | Cadastro validado e imagens revisadas; POST Pai, GET, POST derivação, GET de identidade/relação; diário prepared→parent_started→parent_confirmed→child_started→verified, CAS/fingerprint e ator/loja. Pais/Filhos permanecem inativos. |
| Preço | prepareMagazordPrice, submitMagazordPrice; /api/magazord/price | registration verified; tabela Padrão 1, preço em centavos; prepared→price_started→price_verified, pré/pós-leitura, sem repetir POST iniciado. |
| Estoque inicial | magazordStock; /api/magazord/price?stock=1 | Cadastro e preço verified; depósito configurado, quantidade inteira positiva ≤100000; CAS stock_started antes do POST /v1/estoque, sucesso com movimentacao_id e persistência stock_verified. Não é atualização de produto existente. |
| Imagens ordenadas | captureMediaSelection, createMediaQueue, magazordMedia; /api/magazord/price?media=1 | Cadastro verified; prepare/upload/link/status por posição; anterior linked antes da próxima. Upload único ou reaproveitamento elegível 409; GET de vínculos antes de linked. getProgress/onProgress fornece contagem real. Não depende tecnicamente de preço/estoque. |
| Características bibliográficas | captureBibliographicDraft, requestMagazordAuthor(capture/prepare/send/status); /api/magazord/price?characteristic=1 | Cadastro verified, snapshot/fingerprint, identidade/condição e categoria; catálogo IDs 5–13 com nome/tipo Texto/ativo e vínculos, destinos sem valores anteriores. Reserva permanente de tentativa; PUT no Pai, GET Pai/Filho e classificação por evidência. |
| Meta Description | requestMagazordSeo(lookup/prepare/send/status/reconcile); /api/magazord/price?seo=1 | Cadastro verified; página única no canal, snapshot preservando demais campos, política operacional e CAS; PATCH limitado à Meta Description, GET comparativo e confirmed. Não depende de imagens/características. |

As dependências duras são cadastro→demais etapas, preço→estoque e imagem n→imagem n+1. Para o primeiro fluxo único, escolher execução serial e parar na primeira etapa não confirmada: pré-validação → Pai/Filho → características → preço → estoque → imagens → SEO → conclusão. Características logo após cadastro reduz avanço financeiro após incompatibilidade; seu catálogo/categoria já deve ter sido verificado antes do Pai. Nenhuma transação externa única é prometida.

### Validação prévia e autorizações preservadas

Antes da primeira gravação Magazord: sessão/MFA AAL2/perfil/vínculo ativo/loja/origem; ambiente homologado; códigos comerciais, título, categoria/marca/canal/derivação; preço/quantidade/fiscal/medidas/descrições; EAN em duas camadas; bibliografia e condição; catálogo e vínculos de todas as características exigidas pelo contrato; imagens preparadas disponíveis, hashes/fila/capa/ordem; Meta Description revisada quando aplicável; configurações e permissões das etapas posteriores. Congelar uma única revisão (registrationId, identidade, payload, preço, quantidade, bibliografia, SEO e snapshot de imagens) antes de começar. A pré-validação não substitui os guards finais de cada serviço nem elimina mudanças externas posteriores.

Não reproduzir aprovações técnicas por produto na UI. O botão único expressa a confirmação da revisão congelada; os campos confirm/fingerprint exigidos pelos contratos continuam sendo enviados/validados internamente. Preço usa MAGAZORD_HOMOLOGATION_PRICE_OPERATION_ID como semente de habilitação, não UUID fixo por livro, além dos vínculos de canal/tabela. Estoque exige MAGAZORD_HOMOLOGATION_STOCK. Cadastro exige canais/derivações configurados. Reaproveitamento de mídia continua limitado à Preview/branch/base e loja 6058abd1-96e5-465b-a1df-292e5cf76de3. Características exigem Preview/branch, ator/cadastro e mantêm bloqueios históricos; writeEnabled:false é parte de seu protocolo, não autorização genérica a remover. SEO exige política habilitada por homologation/loja/canal, versão/evidência geradas no CAS e identidade da Preview/origem; recibo individual legado não será restaurado. Configurações efetivas remotas não foram consultadas nesta fase.

NOVO mantém códigos/EAN segundo a revisão e os contratos existentes; EAN disponível é condição necessária, não autorização para estoque/vinculação em produto já existente. USADO mantém código individual, conservação e ISBN bibliográfico, sem EAN comercial nem característica EAN13; não impor nova regra de quantidade (o ensaio de LVP046 usou uma unidade). Características opcionais só enviam valores presentes/validados; IDs 5–13 do catálogo não equivalem a nove valores obrigatórios por obra. Definir no contrato do fluxo as etapas obrigatórias e os casos não aplicáveis conforme dados/regras já existentes; ausência de texto SEO não autoriza limpeza nem falsa conclusão de uma etapa exigida.

### Arquitetura mínima, falhas e impedimentos concretos

Coordenador no cliente, usando os serviços existentes e requisições curtas, preserva fotos em memória e o limite atual de 30 s por função. Não criar um POST monolítico, motor paralelo de gravação ou novo diário agregado na primeira versão. Estado visual/sessionStorage guarda intenção e IDs; diários existentes no backend são a autoridade. Uma única trava local, identidade congelada e os CAS individuais impedem disparos repetidos; consultar estado antes de retomar. Nenhum componente filho deve continuar disparando efeitos automáticos de gravação em paralelo ao coordenador.

Etapa confirmada é pulada com prova do backend; etapa sem tentativa pode avançar na mesma revisão após nova validação. Resultado incerto interrompe a sequência: cadastro reutiliza create com mesmo ID em reconciliação; preço reconcile; mídia status/consultStatus e retomada da fila apenas nos estágios seguros; características status, sem novo PUT; SEO status/reconcile, sem novo PATCH. Estoque stock_started **não possui reconciliação automática por movimento independente**: reconcile mantém bloqueio; painel/decisão posterior necessária, sem nova entrada ou promoção artificial a verified. Falha de sessão/loja interrompe; nunca apagar histórico, trocar IDs para contornar bloqueio ou desfazer automaticamente o que já foi gravado. Fotos locais perdidas após reload exigem reseleção compatível com o mesmo hash, conforme fila atual; não fazer upload para recuperar uma etapa incerta. Retomada após perder toda a revisão local exige reconstrução controlada, não inferência do formulário editado.

Impedimentos/ajustes reais: (1) preflight bibliográfico atual só funciona após cadastro verified e consulta catálogo por produtoPaiCodigo; falta uma verificação comprovada de categoria antes de existir Pai. Na 6.2, reutilizar validadores e confirmar pontualmente se o catálogo sem produto novo oferece vínculos suficientes; não inventar filtro nem aceitar ausência de informação como compatibilidade. Sem prova, bloquear início. (2) callbacks atuais não agregam o estado de preço/estoque/características/SEO; Continuar para outro livro depende apenas de mediaComplete. Precisam de conclusão agregada real. (3) estoque incerto impede conclusão/retomada totalmente automática, por desenho atual. (4) habilitações/configurações podem bloquear etapas; antecipar diagnóstico, sem liberar gates. Estes pontos não exigem reabrir a ocorrência de LVP046 nem refazer funcionalidades homologadas.

Progresso comercial: Cadastro confirmado; Características confirmadas; Preço confirmado; Estoque confirmado; Imagens associadas X/N (apenas linked confirmado); SEO confirmado. Pendente/incerto/exige intervenção são estados distintos. Cadastrar na Magazord só informa conclusão quando todas as etapas obrigatórias do plano congelado estiverem confirmadas; etapa não aplicável precisa de razão prevista no contrato. Painel não exibirá endpoints/payloads/IDs técnicos/HTTP; diagnóstico técnico continua interno.

### Plano objetivo da Fase 6.2 (ainda não autorizado a executar)

1. Criar shared/magazordCommercialFlow.ts (snapshot/plano/estados/critério de conclusão), src/services/magazordCommercialFlow.ts (coordenação serial e recuperação) e src/components/magazord/MagazordCommercialFlow.tsx (botão/progresso/consulta de estado). Reutilizar registro de sessão e fila, sem persistir Blob/Base64/segredos.
2. Criar server/magazordCommercialPreflight.ts e integrá-lo ao preview de server/magazordRegistration.ts, reutilizando cadastro/EAN/guards. Extrair somente validação/consulta bibliográfica necessária de server/magazordCharacteristics.ts e shared/magazordBibliographicCharacteristics.ts; confirmar a consulta de categoria antes do Pai. Expor apenas diagnóstico mínimo e autenticado. Reusar o endpoint de cadastro, sem novo slot Vercel ou migração nesta proposta.
3. Modificar ProductRegistrationForm.tsx e MagazordRealRegistration.tsx para entregar a revisão ao fluxo único. Reutilizar os serviços magazordRegistration/Price/Stock/Media/Characteristics/Seo; adaptar somente sinais de estado necessários nos componentes MagazordPrice/Stock/Media/Author/Seo, impedindo montagem com efeitos de escrita concorrentes. Mensagens comerciais e estados agregados substituem os controles técnicos, sem mudar payloads/regras.
4. Testes futuros focados em ordem/dependências, preflight categoria/EAN/configuração, NOVO/USADO, duplo clique/concorrência, sessão/loja, falhas parciais/respostas perdidas, retomada sem reenvio, contagem/capa/ordem e conclusão agregada; arquivos propostos tests/magazordCommercialFlow.test.mjs e tests/magazordCommercialFlowUi.test.mjs, além dos testes diretamente afetados, TypeScript/build. Não repetir homologações isoladas; ensaio manual do fluxo completo somente com autorização própria e novo produto, preservando LVP046 e demais históricos.

Única edição desta fase: acréscimo documental neste relatório. Sem código funcional, banco, consultas remotas, gravações Magazord, reenviar/reconciliar históricos, testes/build, commit/push/deployment ou produção. Nenhuma investigação isolada das características ou auditoria geral. diff --check conferido após o registro.

## Fase 6.2 — Implementação local do fluxo comercial único (2026-12-12)

Referência: Fase 6.1, linha 5044; worktree/branch feature/magazord-homologacao-etapa3 e HEAD ab8fc06362229e4504c9d760c5f780df1e64dde9 preservados. Histórico documental anterior mantido. Implementação exclusivamente local, sem publicação nem ensaio conectado. Aplicadas referências supabase:supabase (diários/Auth sem mudança de permissões) e vercel:react-best-practices (interface/efeitos/contexto).

**Arquivos criados:** shared/magazordCommercialFlow.ts, src/services/magazordCommercialFlow.ts, src/components/magazord/MagazordCommercialFlow.tsx, server/magazordCommercialPreflight.ts, tests/magazordCommercialFlow.test.mjs e tests/magazordCommercialFlowUi.test.mjs. **Modificados:** server/magazordRegistration.ts e magazordRegistrationStore.ts (preflight e consulta de estado sem reserva/POST Magazord), server/magazordPrice.ts e magazordStock.ts (somente exportação dos validadores de configuração existentes), server/magazordSeoStore.ts (tipo de escopo da leitura de política), src/services/magazordRegistration.ts (contrato adicional/diagnósticos), ProductRegistrationForm.tsx (montagem do fluxo único), tests/magazordRegistration.test.mjs, tests/commercialEanEarly.test.mjs e este relatório. Nenhuma alteração no pipeline, servidor ou contratos de mídia, SQL, Auth ou regras comerciais.

### Funcionamento e pré-validação

Novas revisões operacionais exibem **Cadastrar na Magazord**, sem montar componentes independentes que disparem preço/estoque/mídia/características/SEO por efeitos. Removido o atalho do simulador da revisão autenticada, impedindo conclusão por esse caminho. Restauração de uma operação do formato legado mantém seu componente existente; não há conversão/reenvio de históricos.

Um clique congela registrationId, identidade/loja/papéis/ambiente, input, preço/quantidade, bibliografia, SEO e fila/capa/referências. Somente metadados são preservados em sessionStorage, sem Blob/Base64/credenciais. Falha de persistência bloqueia início. Uma revisão concorrente não pode substituir o registro local existente. Trava síncrona no componente, trava por contexto/códigos no coordenador e CAS dos diários existentes protegem disparos repetidos; estado local nunca autoriza pular os guards do backend.

Sequência implementada: **pré-validação → Pai/Filho e descrição → características → preço → estoque → imagens → Meta Description → confirmação agregada**. Chamadas curtas pelos serviços existentes, sem endpoint novo ou POST monolítico. O backend de cadastro recebe revisão comercial opcional, vinculada ao input/ID/ator/loja; a descrição não é duplicada no transporte. preview valida sem reservar; create repete a pré-validação comercial antes de parent_started/POST do Pai. Fingerprint cadastral e CAS anteriores mantidos. action=status apenas consulta diário/identidade/relação, sem reservar, avançar ou criar produto.

Mantidas validações antecipada/final do EAN e os guards cadastrais de códigos, categoria/marca/canal/derivação, fiscal/medidas/descrição. Preflight confere tabela Padrão ativa, habilitação de preço, depósito, escopo Preview/branch/loja, disponibilidade de leitura dos diários e política SEO quando aplicável. Cliente valida fila/escopo/hashes/metadados e disponibilidade das fotos preparadas antes da primeira gravação. Configurações/permissões finais continuam sendo revalidadas por cada operação.

A [documentação oficial de características](https://docs-v2.api.magazord.com.br/api/list-caracteristica/) confirma o filtro **categorias**, utilizável antes de existir Pai. Preflight usa esse filtro com a categoria exata e exige resultado completo, sem paginação pendente, com IDs 5–13/nome/tipo Texto/ativo conforme o validador já existente; listas de categorias fornecidas também devem concordar. Ausência de ID, tipo incorreto, vínculo divergente ou resposta inconclusiva bloqueiam criação com diagnóstico comercial. A consulta foi validada por fixtures; não se afirma confirmação no tenant real nesta etapa. A verificação por produto permanece no serviço bibliográfico após cadastro. Nenhuma investigação/reexecução de LVP046.

NOVO/USADO, ISBN bibliográfico, EAN comercial, códigos, descrição/conservação e limites de preço/quantidade preservados. Bibliografia inteiramente ausente e SEO sem texto são explicitamente Não aplicável, sem PUT vazio ou limpeza SEO. Etapas obrigatórias nunca podem ser dispensadas por um resultado do adaptador. Marca/canal ainda usam os campos de parametrização existentes; não foi inventado vínculo automático por nome.

### Interrupção, consulta e retomada

Progresso distingue Aguardando/Em execução/Confirmado/Não aplicável/Falha/Resultado incerto/Necessita intervenção. Imagens X/N conta somente linked confirmado na fila existente; ordem, capa, reaproveitamento 409 e liberação de bytes após associação mantidos. Conclusão/Cadastrar outro livro dependem de todas as etapas obrigatórias confirmadas e X=N>0.

Retomar e Consultar estado são ações explícitas; nenhuma repetição automática após falha. Cada retomada consulta a autoridade existente: cadastro com mesmo ID; características status e fingerprint; preço prepare/reconcile conforme estágio; estoque prepare; mídia consultStatus/run nos estágios seguros; SEO status/reconcile. Só etapas comprovadamente não iniciadas podem enviar, com os CAS originais. Características/SEO incertos não recebem outro PUT/PATCH. Estoque stock_started retorna Necessita intervenção, sem nova entrada ou reconciliação artificial. Resposta perdida de uma etapa já confirmada é recuperada pelo diário, sem repetir sua gravação.

Mudança de usuário/loja/ambiente/revisão ou invalidação da sessão de fotos interrompe aplicações tardias e novos envios; não desfaz uma chamada já em voo. Após reload, fotos locais faltantes podem ser reselecionadas pelo mecanismo existente, com mesmos hashes; isso não libera operações incertas. Corrigir revisão só descarta intenção local antes de qualquer tentativa cadastral, nunca reseta diários ou substitui outra revisão.

### Verificação local e limitações

- Novos testes de fluxo/UI: **21 aprovados**. Último lote fluxo/UI/EAN: **29/29**, zero falhas/cancelamentos/skips (%TEMP%/isbn-62-flow-final.tap). Cobrem ordem, categoria/configuração, NOVO/USADO, concorrência, perda de resposta, retomada sem reenvio, estoque incerto, sessão/loja, capa/ordem/referências, fotos indisponíveis, contagem, persistência e conclusão agregada.
- Cadastro: **61/61** (%TEMP%/isbn-62-registration.tap). Inclui preview comercial somente leitura, mudança de compatibilidade entre preview/create bloqueando o Pai, habilitação final e status sem reserva/reenvio. Núcleo intermediário completo: **89/89** (%TEMP%/isbn-62-core-final.tap); ligação final do formulário/UI: **13/13** (%TEMP%/isbn-62-ui-binding.tap). Seleções se sobrepõem e não devem ser somadas.
- Seleção ampliada diretamente relacionada (cadastro/EAN, preço, estoque, características, SEO, runtime, Products e cadastro manual): **283 testes, 270 aprovados, 13 falhas preexistentes, zero cancelamentos/skips**, exit 1 (%TEMP%/isbn-62-final.tap). Mesmos 12 casos manuais e comparação histórica draft.ts já documentados; sem correção geral dessas suítes. Os reforços posteriores do núcleo/UI foram conferidos nos lotes acima.
- mediaQueue.test.mjs não foi declarado aprovado: **64 testes, 27 aprovados, 28 falhas e nove cancelamentos por timeout**, exit 1, com prazo de 15 s por teste (%TEMP%/isbn-62-mediaqueue.tap). Reprodução completa na cópia anterior cd85a38, com prazo de 2 s: mesmos totais e mesmos **37 nomes** não aprovados (%TEMP%/isbn-62-mediaqueue-baseline-full.tap). Arquivos de fila/servidor/transporte/teste de mídia iguais entre essa referência e o HEAD inicial; pipeline não alterado. O novo adaptador usa a fila real em testes com serviços simulados e passou; essa cobertura não substitui aprovação da suíte legada nem ensaio conectado.
- TypeScript --noEmit e npm.cmd run build finais: **exit 0** (%TEMP%/isbn-62-tsc-final.txt e isbn-62-build-final.txt). Build local index-CLbB7ReS.js; avisos conhecidos Supabase/chunk. diff --check final aprovado, avisos LF/CRLF somente.

**Limites mantidos:** não há transação única Magazord; estoque incerto exige intervenção; perda da sessão completa exige recuperação controlada; configurações podem mudar entre preflight e envio; disponibilidade da futura página SEO só pode ser confirmada após criação. Confirmação cadastral/descrição segue o contrato existente, sem nova comparação integral de descricao. A consulta de categoria e o fluxo ponta a ponta ainda dependem de homologação manual autorizada em produto novo.

**Fase 6.3:** acabamento de mensagens/layout/seleção de marca e canal sem exigir IDs técnicos, hierarquia de progresso e experiência de intervenção/reseleção; ensaio completo autorizado de NOVO/USADO, inclusive perda de resposta, ordem/capa/reaproveitamento e observação da confirmação bibliográfica. Suítes legadas não aprovadas ficam registradas, sem transformar seu saneamento em implementação já concluída.

Sem chamadas autenticadas à Magazord/Supabase, gravações reais, migrações, alteração de banco/permissões/credenciais, reconciliação histórica, produção, commit/push/deployment. Leituras remotas limitadas à documentação pública oficial. LVP039/LVP044/LVP046 e demais históricos preservados; nenhum código de isbn-layout-claro alterado.

## Fase 6.2.1 — Checkpoint local (2026-12-12)

**APTO para publicação controlada em homologação.** Conferidos worktree C:\Desenvolv\isbn-magazord-investigacao, branch feature/magazord-homologacao-etapa3 e HEAD ab8fc06362229e4504c9d760c5f780df1e64dde9. Os 16 arquivos correspondem exatamente à lista da Fase 6.2 (seis novos e dez modificados, incluindo este relatório); nada staged. Antes deste acréscimo, diff total de 849 adições/13 remoções: 792/13 da Fase 6.2 e 57 linhas documentais anteriores da Fase 6.1. Nenhum arquivo temporário, configuração de credenciais, migração ou artefato gerado no conjunto versionável; conferência dirigida não identificou credenciais ou alterações fora do escopo.

Logs locais conferidos, sem executar testes: 29/29 fluxo/UI/EAN, 61/61 cadastro, 89/89 núcleo e 13/13 ligação UI; seleções sobrepostas. Na seleção ampliada, 270/283: os 13 nomes de falhas coincidem com os baselines anteriores. Mídia: mesmos 37 nomes não aprovados e totais 27 aprovados/28 falhas/nove cancelamentos no baseline e execução registrada. Falhas legadas permanecem explicitamente não aprovadas, sem evidência nova de regressão no fluxo alterado. Datas de modificação dos fontes/testes antecedem as verificações finais correspondentes; não identificadas mudanças posteriores capazes de invalidá-las. TypeScript final sem diagnósticos e build concluído, coerentes com exit 0 registrado; diff --check reconferido com exit 0.

Nenhum impedimento concreto identificado para publicar exclusivamente em Preview/homologação. Permanecem pendentes o ensaio conectado autorizado do fluxo completo e a confirmação da consulta de categoria no tenant, conforme Fase 6.2; este parecer não os declara concluídos. Única alteração neste checkpoint: este registro documental. Sem nova auditoria geral, testes repetidos, consulta remota, alteração de código/banco/produção, commit, push ou deployment.

## Fase 6.2.2 — Publicação Preview do fluxo único (2026-12-14)

Consultadas Fases 6.2/6.2.1, linhas 5099/5141. Autorização expressa para commit/push/publicação exclusivamente na Preview de feature/magazord-homologacao-etapa3. HEAD local/remoto inicial ab8fc06362229e4504c9d760c5f780df1e64dde9; conferidos exatamente os 16 arquivos aprovados, sem alteração da implementação desde o checkpoint. Datas e hashes SHA-256 dos 15 arquivos não documentais registrados localmente para comparação após publicação. Testes locais não repetidos; resultados e falhas legadas preservados conforme Fase 6.2.1. diff --check aprovado.

Aplicada skill vercel:deployments-cicd. Conta Pessoal, projeto isbn/prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e, equipe team_6Mb3ib4RldlG91XsfpCCDvYF, Node 24.x, SSO all_except_custom_domains e domínios conferidos. Alias comercial isbn.silveiralab.com.br antes do push em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, updatedAt 1794914128384. Publicação pela integração Git, sem promoção ou mudança manual de aliases/configurações. Sem gravações Magazord, banco, credenciais, permissões ou operações históricas. Resultado/SHA/READY serão acrescentados localmente após confirmação, sem novo deployment somente para documentar identificadores. Ensaio conectado e confirmação de categoria no tenant permanecem pendentes.

Resultado confirmado: commit **b6c0c1d0fa32b453f026b35768bae56ba5a8e04e**, idêntico no HEAD local, ref remoto feature/magazord-homologacao-etapa3 e meta.githubCommitSha da Vercel. Deployment **dpl_FLt6JrMkiTaP7JpiM9SQsipVYzRJ**, **READY**, Preview https://isbn-rmhn3r7si-silveira8393-svgs-projects.vercel.app ; projeto/branch exatos, source=git, target=null, aliasError=null, build remoto em aproximadamente 23 s. Somente os 16 arquivos aprovados incluídos no commit. Quinze hashes SHA-256 preservados e comparação dos arquivos não documentais com HEAD sem diferenças; nenhum teste local repetido. Node/SSO/domínios/configuração do projeto inalterados. Alias comercial após READY permanece em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, updatedAt 1794914128384; somente alias automático da Preview pela integração Git, sem alteração manual. Nenhum endpoint operacional acionado, gravação real Magazord, mudança de produção/banco/credenciais/permissões ou operação histórica. Resultado pós-READY registrado neste acréscimo local não commitado, evitando publicação adicional apenas documental; diff --check final aprovado. Homologação funcional conectada permanece pendente.

## Fase 6.2.3.1 — Diagnóstico da confirmação bibliográfica (2026-12-14)

Consultadas linhas 5099/5141/5155 e, pontualmente, LVP046 na linha 5054. HEAD b6c0c1d0fa32b453f026b35768bae56ba5a8e04e, correspondente à Preview informada dpl_FLt6JrMkiTaP7JpiM9SQsipVYzRJ; código local sem diferenças. Ensaio fornecido pelo responsável: NOVO O ovo bonzinho, LVP047/9786559800353, R$ 15,99, estoque 1, mídia 114; nove características e Meta Description conferidas visualmente. Demais operações não foram reexecutadas ou auditadas neste diagnóstico.

**Causa comprovada da perda de confirmação na consulta:** server/magazordCharacteristics.ts:297–314 recupera a tentativa e o PUT, mas não recupera o read_result confirmado já persistido; chama reconcile com immediate=false. shared/magazordBibliographicCharacteristics.ts:150–161 classifica qualquer leitura posterior coincidente como value_found_unproven/later_presence_not_attributable antes de considerar o PUT aceito; o handler responde uncertain (:290–293). A proteção contra atribuir alterações manuais posteriores também descarta uma confirmação imediata que já possui evidência durável. Não é falha de gravação das características nem perda do evento no banco: é falha de recuperação/classificação da confirmação no contrato de status.

Aplicada skill supabase:supabase; somente SELECTs no projeto ISBN Livraria Sul/jcxdkrpmrfbrhzwbzhph, escopo loja 6058abd1-96e5-465b-a1df-292e5cf76de3 e LVP046/LVP047. Evidências LVP047 em horário de Brasília: tentativa 2541455f-259c-45bf-b67a-9ed804e02935, cadastro fb1e4e60-a04f-46fe-a4b5-ca57cb710180; 09:22:44.397 PUT 201 accepted, IDs 5–13, zero erros; 09:22:44.845 read_result accepted_value_confirmed/accepted_and_both_reads_match, GET Pai/Filho HTTP 200, nove campos coincidentes. Às 09:27:24.136, 09:27:32.132 e 09:28:22.301: ambos GETs continuam coincidentes, mas novos eventos recebem value_found_unproven. Hash bibliográfico 30f5c1fc54acab8c3409c49a944c907b69b40973ff91a4207b96e76957acbf84 igual no snapshot/job/eventos; fingerprint cadastral e vínculos de tentativa/cadastro/ator/loja/códigos também concordam. Nenhuma divergência de identidade/fingerprint explica o caso. Job em attempt_started é o desenho atual de reserva permanente, não evidência de falha de persistência; confirmação foi salva nos eventos.

**Interface/orquestração:** src/services/magazordCommercialFlow.ts:40–50 marca running antes de cada port, inclusive consultas de etapas anteriormente confirmadas; characteristics (:107–118) aceita uncertain do serviço e o coordenador interrompe, impedindo confirmação agregada. O componente apenas apresenta esses estados. A revisão e fila são preservadas em sessionStorage, mas os estados das etapas não constituem autoridade persistida; nova montagem começa com commercialProgress. Não há loop automático que revisite bibliografia enquanto preço/estoque/imagens/SEO avançam na mesma execute. Assim, running durante nova consulta é explicado pelo código; o instante/motivo exato da regressão alegada antes do clique não fica comprovado sem trace do navegador. Os eventos comprovam consultas posteriores, não seu disparador. Não atribuir o problema às demais operações sem evidência.

**Comparação LVP046:** mesma assinatura comprovada no diário: 11/12, 10:29:16.276 PUT 201 aceito para oito IDs 5–12; 10:29:16.619 confirmação imediata persistida; 10:29:19.554 leituras ainda coincidentes reclassificadas como value_found_unproven. Hash/escopo concordantes, job attempt_started. A incompatibilidade de categoria previamente corrigida pelo operador é antecedente distinto; não explica a perda posterior de confirmação. Nenhuma operação histórica retomada.

**Proposta mínima, não implementada:** reutilizar os eventos existentes como prova durável: na consulta, validar confirmação imediata original com mesma tentativa/identidade/hash, PUT aceito e ambas leituras estritas coincidentes, recuperando confirmed sem novo PUT. Não promover pela mera presença posterior, nem por confirmação visual; evidência ausente, divergente ou tentativa rejeitada/indeterminada permanece bloqueada. Distinguir confirmação gravada da operação e verificação atual, preservando a confirmação durante consulta na UI; divergência atual deve ser informada/bloquear avanço sem apagar a evidência original. Não requer inicialmente nova infraestrutura ou migração. Testes futuros mínimos: send→status conserva confirmação com handler real, consulta/retomada do coordenador sem reenvio, nove/oito IDs, provas ausentes/divergentes e alteração manual após rejeição. Testes atuais de características verificam tentativa única após status, mas não preservação de confirmed; mock comercial retorna confirmed persistente e não reproduz a classificação real.

Nenhuma correção ou teste executado. Sem chamar endpoint operacional (status também grava eventos), GET direto Magazord, retomada, gravação/reenvio, UPDATE/INSERT/DDL, alteração de diário/banco, commit/push/deployment ou produção. Única alteração: este acréscimo documental, preservando o resultado pós-READY preexistente. diff --check aprovado.

## Fase 6.2.3.2 — Correção local da confirmação bibliográfica (2026-12-14)

Consultada Fase 6.2.3.1, linha 5157; branch feature/magazord-homologacao-etapa3 e HEAD b6c0c1d0fa32b453f026b35768bae56ba5a8e04e preservados. Correção restrita a server/magazordCharacteristics.ts, src/services/magazordCharacteristics.ts, src/services/magazordCommercialFlow.ts, tests/magazordCharacteristicsFlow.test.mjs, tests/magazordCharacteristicsClient.test.mjs, tests/magazordCommercialFlow.test.mjs e este relatório; acréscimos documentais anteriores preservados.

Backend recupera exclusivamente o read_result original com prior_state=put_result, accepted_value_confirmed e accepted_and_both_reads_match, após validar reserva, snapshot/fingerprint cadastral e bibliográfico, identidade de tentativa/cadastro/loja/ator/códigos/endpoint, unicidade, sequência temporal, PUT aceito e IDs exatos. Exige evidência estrita de todos os valores no Pai e no Filho. Não usa eventos posteriores como prova original. Novos GETs continuam obrigatórios: confirmed somente com prova original válida e valores atuais coincidentes; prova ausente/inválida/divergente ou mera presença posterior não confirmam a operação. Contrato de envio, PUT, reserva permanente, autenticação/permissões e classificador conservador de presença posterior preservados; nenhuma tabela/migração criada.

Consulta distingue confirmationRecorded da currentVerification (matched/divergent/inconclusive). Divergência ou leitura atual inconclusiva preserva a evidência original, retorna uncertain e é apresentada como Necessita intervenção com mensagem específica, bloqueando conclusão/etapas seguintes sem reenvio. Orquestrador preserva visualmente Características bibliográficas: Confirmado enquanto reconsulta uma etapa já confirmada; resultado válido continua obrigatório para conclusão agregada. Outras operações não alteradas. Consulta/retomada de características confirmadas usa status e não outro PUT.

**118/118 testes focados aprovados**, zero falhas/cancelamentos/skips, exit 0: node --import ./tests/helpers/noNetwork.mjs --test --test-reporter=tap tests/magazordCharacteristicsFlow.test.mjs tests/magazordCharacteristicsClient.test.mjs tests/magazordCommercialFlow.test.mjs tests/magazordCommercialFlowUi.test.mjs (%TEMP%/isbn-6232-focused-final.tap). Incluem handler real send→status com oito/nove campos, consultas repetidas/retomada sem novo PUT, prova original ausente/inválida/divergente, fingerprints e escopos divergentes, alteração manual após rejeição, divergência/indisponibilidade posterior, preservação visual e conclusão agregada. Teste integra coordenador com handler real de características; demais operações são simuladas, sem gravação real. Suítes legadas fora do escopo não repetidas nem corrigidas; nenhuma falha na seleção final.

TypeScript --noEmit: exit 0 (%TEMP%/isbn-6232-tsc.txt); npm.cmd run build: exit 0 (%TEMP%/isbn-6232-build.txt), index-Dq3q7IGq.js, avisos conhecidos Supabase/chunk. diff --check aprovado. Sem acesso remoto, gravações Magazord, retomada/reenvio de LVP046/LVP047, alteração manual de diário/banco/permissões/credenciais, produção, commit/push/deployment. Implementação somente local, ainda sem homologação conectada desta correção.

## Fase 6.2.3.3 — Publicação Preview da correção bibliográfica (2026-12-15)

Consultadas linhas 5157/5173. Autorização expressa de commit/push/publicação exclusivamente na Preview de feature/magazord-homologacao-etapa3. HEAD local/remoto inicial b6c0c1d0fa32b453f026b35768bae56ba5a8e04e; diff restrito aos sete arquivos da Fase 6.2.3.2, incluindo relatório e acréscimos documentais anteriores. Implementação/testes preservados; datas anteriores às verificações correspondentes e logs de 118/118, TypeScript/build exit 0 conferidos, sem repetir testes. Seis hashes SHA-256 dos arquivos não documentais registrados localmente; diff --check aprovado.

Aplicada skill vercel:deployments-cicd. Conta Pessoal, projeto isbn/prj_pvcmEP52OoMKQhhvb5FJRWrGZv1e, equipe team_6Mb3ib4RldlG91XsfpCCDvYF, Node 24.x, SSO all_except_custom_domains e domínios conferidos. Alias comercial isbn.silveiralab.com.br antes do push em dpl_6q1rXhWEpt1tq1weJitwSbjJ7Szb, updatedAt 1794914128384. Publicação pela integração Git, sem promoção ou alteração manual de aliases/configuração. Nenhum endpoint operacional Magazord/ISBN acionado, consulta/retomada de LVP046/LVP047, gravação real, mudança de diário/banco/credenciais/permissões ou produção. SHA/deployment/READY serão registrados após confirmação em acréscimo documental local, sem novo deployment apenas para registrar os identificadores. Homologação conectada da correção permanece pendente.
