# Fase 5.4 — processamento adaptativo de fotografias no navegador

## 1. Ambiente, escopo e estado inicial

Worktree `C:\Desenvolv\isbn-magazord-investigacao`; branch `feature/magazord-homologacao-etapa3`; HEAD `b6fa2e9426fefdb1d62931d3beb888dd0be7a97d`; índice vazio. Foram preservados o relatório já modificado, `server/magazordMedia.ts`, os quatro arquivos novos da Fase 5.3 e os cinco documentos anteriores não rastreados. Não houve commit ou operação externa.

O módulo é isolado e não é importado pelo formulário. Nenhuma fila de envio, recuperação de operações, persistência de binários ou chamada HTTP foi implementada. O fluxo operacional continua usando os mecanismos anteriores, inclusive Storage legado.

## 2. Arquitetura e arquivos

| Arquivo / função | Linhas desta entrega | Responsabilidade |
| --- | --- | --- |
| `shared/mediaImageLimits.ts` | 1–2 | Teto de pixels compartilhado, 16.000.000 |
| `server/magazordMediaImage.ts` | 1 e 6 | Importação do mesmo teto; nenhuma regra de validação alterada |
| `src/utils/localPhotoStructure.ts`, `orientation`, `inspectLocalPhoto`, `validatePhotoPng` | 1–141 | Contêiner, dimensões, transparência potencial, orientação e metadados; raster PNG |
| `src/utils/localPhotoBrowser.ts`, `photoBrowser` | 1–37 | Web Crypto, decodificação nativa, Canvas e liberação de recursos |
| `src/utils/prepareLocalPhoto.ts`, `createLocalPhotoPreparer`, `prepareLocalPhoto` | 1–88 | Contrato, preservação, estratégia adaptativa, hashes e cancelamento |
| `tests/prepareLocalPhoto.test.mjs` | 1–169 | 43 testes novos, codecs/DOM simulados |
| Este documento | completo | Contrato, evidências e roteiro visual |
| `RELATORIO_CODEX.md` | seção Fase 5.4 ao final | Registro da entrega |

A inspeção do navegador não importa o validador Node nem Buffer/zlib. O validador servidor continua independente e autoritativo: o parser cliente não o substitui. Constantes compatíveis foram reaproveitadas: 4.000.000 bytes e parser da referência vêm de `shared/localPhotoTransport.ts`; o teto de pixels foi extraído do literal existente para uma constante comum, sem mudar seu valor. O tipo de formato é importado somente como tipo.

## 3. Contrato de entrada e saída

Entrada: `prepareLocalPhoto(original: Blob, { signal?: AbortSignal })`; `File` é aceito por estender Blob. O MIME precisa ser `image/jpeg`, `image/png` ou `image/webp` e corresponder ao conteúdo. Não se usa extensão ou nome do arquivo como prova.

Saída `PreparedLocalPhoto`, congelada superficialmente e com objetos de resolução/lista de motivos também congelados:

| Campo | Significado |
| --- | --- |
| `blob` | Original preservado ou novo Blob preparado; pronto para futura transmissão |
| `format`, `mime` | Formato efetivo jpg/png/webp e MIME correspondente aos bytes |
| `originalSize`, `preparedSize` | Bytes originais e preparados |
| `originalResolution` | Largura/altura codificadas no arquivo original, antes de orientação EXIF |
| `preparedResolution` | Largura/altura da imagem pronta, com orientação aplicada quando necessário |
| `originalHash`, `transmittedHash` | SHA-256 do original antes de qualquer transformação e do Blob retornado |
| `reference` | Referência local canônica da Fase 5.3 |
| `preserved`, `processed` | Flags complementares de preservação ou processamento |
| `reasons` | Necessidades detectadas: size, resolution, orientation, metadata |

`createLocalPhotoPreparer(browser)` permite injetar recursos para testes. Cada instância impede preparações simultâneas; o export operacional isolado usa uma única instância. Uma chamada concorrente recebe erro para aguardar a anterior, sem criar fila de envio. O futuro consumidor deverá reutilizar o resultado preparado durante a operação, sem chamar o processamento novamente a cada tentativa.

## 4. Preservação integral

O hash original é calculado primeiro. O contêiner é inspecionado, o raster PNG é validado quando aplicável e a decodificação nativa confirma abertura/dimensões/orientação. Se tamanho, pixels, privacidade e orientação não exigirem transformação, o retorno contém o próprio Blob original: não há Canvas ou recompressão e os dois hashes são iguais.

Não se impõe maior lado máximo a imagens que já atendem aos limites. Não se amplia imagem pequena. Não há recorte, distorção intencional, filtro, nitidez artificial ou edição do arquivo do computador. Nome, seleção original e bytes desse arquivo não são alterados.

## 5. Limites e validação de formato

Limites de saída: **4.000.000 bytes**, inclusive, e **16.000.000 pixels**. JPEG, PNG e WebP apenas. O limite anterior de 5 MiB do caminho externo/Storage não foi modificado.

O scanner valida limites/fechamento de segmentos JPEG, frame e scan compatíveis; chunks, CRC, IHDR/IDAT/IEND e scanlines PNG; RIFF/chunks e dimensões WebP. PNG usa DecompressionStream deflate nativo, leitura incremental, tamanho esperado de raster e filtros de linha 0–4. Não acumula todo o raster descomprimido em um buffer. Formatos animados detectados em APNG/WebP são recusados para evitar conversão silenciosa de um frame. Isso não amplia os formatos do backend.

A abertura nativa continua necessária para confirmar decodificação de pixels. O tamanho e as dimensões produzidos são inspecionados novamente antes de aceitar qualquer saída. MIME declarado, assinatura, formato e dimensões devem concordar. Um encoder que retorna PNG ao pedir WebP não é tratado como suporte WebP; a estratégia tenta alternativas admissíveis.

## 6. Estratégia adaptativa e qualidade

Transformação só começa se existe motivo. Há uma única imagem original decodificada e já orientada. Todas as tentativas desenham essa mesma fonte; não se decodifica nem recomprime a tentativa anterior.

1. Se os pixels excedem o teto, calcular a redução proporcional mínima por `sqrt(16.000.000 / pixels)`, com arredondamento para baixo por eixo. Caso contrário, começar nas dimensões originais orientadas.
2. Testar os formatos adequados, nas dimensões atuais. PNG é lossless e não recebe parâmetro de qualidade; JPEG/WebP usam 0,95, 0,92 e 0,88, nessa ordem. Encerrar no primeiro resultado válido dentro dos limites.
3. Sem saída adequada, reduzir o maior lado em 15%, mantendo a proporção da fonte orientada e gerando novamente do original. Não ampliar nem cortar.
4. A tentativa final não desce abaixo do menor entre 1.600 pixels no maior lado e o maior lado inicial. Uma imagem originalmente menor não é ampliada. Há até 12 escalas, para limitar trabalho; não se usa compressão abaixo de 0,88.
5. Se nenhuma saída atende, devolver erro claro solicitando outra fotografia, sem devolver um arquivo fora dos limites ou forçar redução indefinida.

A ordem prioriza o formato original quando adequado: JPEG→WebP; WebP→JPEG; PNG opaco→PNG/WebP/JPEG. Uma fonte com possibilidade de transparência usa apenas PNG/WebP. O piso de 1.600 e a qualidade mínima são proteções conservadoras para evitar reduzir indefinidamente textos de capas; não são garantia comprovada de legibilidade. Os números de qualidade não têm equivalência visual garantida entre codecs/navegadores. Não foram escolhidas resoluções fixas para arquivos já conformes.

## 7. Transparência e cores

PNG com canal alpha/tRNS e WebP com alpha são tratados conservadoramente como potencialmente transparentes. O Canvas é limpo e desenha a fonte com alpha; nesses casos nunca é solicitado JPEG, evitando fundo preto ou achatamento silencioso. PNG lossless é a primeira opção; WebP é alternativa se efetivamente suportado. Se não houver saída aceitável, o módulo falha.

Para imagens opacas, conversão JPEG é possível. A cor é tratada pelo decoder/Canvas nativos, sem filtros ou gerenciamento avançado de perfis. Transformação de arquivos com perfil ICC pode passar por conversão de cores do navegador; equivalência visual depende da futura homologação.

## 8. Orientação EXIF

Leitura mínima do tag TIFF 0x0112 em EXIF JPEG, PNG e WebP, com bounds, endianess e faixa 1–8. Não existe editor EXIF, biblioteca nova ou manipulação avançada de GPS. EXIF malformado é recusado, sem inventar orientação.

A decodificação principal usa `createImageBitmap(blob, { imageOrientation: 'from-image' })`. O fallback usa Image.decode, que depende da orientação nativa do navegador. O Canvas não aplica uma segunda rotação/espelhamento. Dimensões decodificadas devem coincidir com as orientadas esperadas, incluindo troca dos eixos para 5–8; discrepância é recusada.

Os testes de 2–8 comprovam encaminhamento e contrato com decoder simulado, não orientação visual real. Dimensões iguais não provam que o decoder aplicou corretamente um espelhamento; suporte efetivo dos navegadores alvo, sobretudo fallback, precisa da homologação visual abaixo. Não se afirma que ela já ocorreu.

## 9. Metadados e privacidade

EXIF/XMP/IPTC/COM e segmentos APP não essenciais/APP0 desconhecido em JPEG, chunks de metadados PNG e EXIF/XMP/ICCP WebP exigem processamento, mesmo se bytes/pixels já estiverem dentro do teto. Essa decisão evita preservar automaticamente dados GPS e comentários nesses contêineres. O decoder desenha pixels; não se copia o bloco de metadados ao encoder.

A saída é inspecionada de novo e somente aceita quando não contém os segmentos/chunks identificados como metadados nem orientação diferente de 1. Assim, a decisão não depende apenas de supor que Canvas remove EXIF. Os testes com mocks verificam que uma saída ainda contendo EXIF é recusada, mas não demonstram comportamento real do encoder do navegador.

Não se certifica ausência de toda informação pessoal: pixels podem mostrar pessoas/endereços, e a inspeção não é detector universal de dados ocultos ou esteganografia. Metadados técnicos permitidos, como JFIF padrão/densidade ou chunks de cor/densidade PNG, podem continuar. O nome original não entra na referência nem é enviado por este módulo. Não se registram bytes, Base64 ou metadados em logs.

## 10. Identidade e hashes

Web Crypto SHA-256 do arquivo original é calculado antes de transformar. Preservação reutiliza esse hash pois os bytes são os mesmos. Processamento calcula novo SHA-256 dos bytes efetivos do Blob preparado.

Referência: `local-photo:v1:<original-sha256>:<jpg|png|webp>:<transmitted-sha256>`, conferida pelo parser da Fase 5.3. O original identifica a seleção; o servidor só poderá comprovar o hash dos bytes que receber. Não se confunde esse papel com a validação declarativa do original no backend.

O objeto retornado conserva Blob/referência para a futura operação. Este módulo não envia, não mantém estado de journal e não resolve a perda de um Blob após reload. Recompressão posterior pode gerar outra identidade e não deve substituir uma reserva existente.

## 11. Memória e cancelamento

File/Blob, Web Crypto, createImageBitmap ou Image, OffscreenCanvas ou Canvas e DecompressionStream são os únicos mecanismos utilizados. Não há dependências adicionadas, fetch, Storage, localStorage, sessionStorage, IndexedDB, arquivo físico ou aplicativo auxiliar.

O ArrayBuffer do original e as referências aos chunks PNG são desligados após inspeção/hash/raster, antes de codificar. Há uma única fonte decodificada por preparer. Tentativas antigas saem de escopo, sem Object URLs para os Blobs codificados. Canvas é reduzido a 1×1 em finally; ImageBitmap é fechado; fallback Image limpa src e revoga Object URL em sucesso/falha. O Blob final permanece deliberadamente com o chamador.

AbortSignal é conferido antes/depois das etapas assíncronas e entre tentativas. Inflate PNG cancela o reader. Digest/decoder/encoder nativos não oferecem cancelamento uniforme: espera-se sua resolução para descartar o resultado e liberar recursos. O bloqueio permanece até isso acontecer, impedindo decodificação concorrente pela mesma instância. Portanto o cancelamento não promete interromper imediatamente trabalho interno do codec. Uma saída tardia não é aplicada nem retornada como sucesso.

Não foi medido pico de memória. Arquivo original, decodificação de fonte acima de 16 milhões de pixels, Canvas e saída podem coexistir; o teto de saída não limita a alocação interna de entrada do navegador. Fotos extremas podem exceder recursos do dispositivo. Não se inventou outro limite geral de resolução para fotos conformes; falhas dos recursos nativos geram erro, sem garantia contra encerramento do processo pelo navegador.

## 12. Testes novos e seus limites

`tests/prepareLocalPhoto.test.mjs`: **43 aprovados**, com preload sem rede. Bundle `platform: browser`, sem Buffer/zlib no módulo. Web Crypto, parser, CRC, inflate de PNG em Web Streams e validador Node do backend foram executados de verdade no Node 24.23.0. Codecs, Canvas, DOM e createImageBitmap foram simulados. Algumas fixtures JPEG de dimensões modificadas exercitam somente contratos estruturais com decoder mockado; não representam JPEGs fotográficos grandes decodificados de verdade. PNGs de alta resolução contêm raster sintético real e comprimido.

Cobertura: JPEG/PNG/WebP preservados byte a byte; exatamente 4.000.000 e acima; arquivo pequeno com 16.004.000 pixels; vazio/corrupção/formato/MIME; proporção/sem ampliação; orientações 2–8; transparência; tamanho/pixels de saída; hashes corretos e iguais quando preservados; parser da referência; cancelamento antes/durante decode/encode; erro nativo; recursos liberados; impossibilidade e tentativas finitas; exclusão de metadados conhecidos; fallback MIME e origem única das tentativas. O caso exatamente no teto contém metadados sintéticos e é processado por privacidade, sem motivo size; não foi apresentado como foto real desse tamanho preservada.

**Nenhum teste foi executado em navegador real. Mocks não comprovam qualidade, legibilidade, fidelidade de cores, remoção efetiva pelo encoder real nem orientação visual.** O módulo inspeciona a saída real quando futuramente executado no navegador, mas essa execução não aconteceu nesta atividade.

## 13. Regressões e validação final

Seleção principal: prepareLocalPhoto, localPhotoTransport, magazordMediaImage, magazordMediaFlow, magazordMedia, curitibaGallery, amazonGallery e googleBooksCovers: **256 aprovados, zero falhas/cancelados/ignorados**, incluindo 43 novos e 51 de transporte da Fase 5.3. Validação de saída nos testes novos inclui o validador servidor existente. Nenhuma regra de transporte/journal foi modificada.

Seleção adicional por `--test-name-pattern` em postHomologation: referências, principal/adicionais, remoção, escolha manual, validação de File, upload/Storage privado, deduplicação, falha parcial e snapshots: **16 executados, 15 aprovados e uma falha preexistente**. A falha em `tests/postHomologation.test.mjs:298–301` espera `{}` para validação de cadastro sem categoria, mas a validação existente devolve erro obrigatório de categoria. Teste e fontes envolvidas (draft/imageUrls/formulário) estão inalterados perante HEAD; nenhum importa o novo módulo. Não foi corrigida. Não se investigou novamente a classificação dos onze casos históricos; este diagnóstico é o da asserção efetivamente executada.

Total das seleções finais distintas: **272 executados, 271 aprovados e uma falha preexistente**, sem somar reexecuções intermediárias. O teste estático MFA/Storage com CRLF/LF da Fase 5.3 não foi reexecutado e permanece documentado; a suíte geral e demais casos legados não foram executados.

TypeScript: `node node_modules/typescript/bin/tsc --noEmit`, exit 0. Build: `node node_modules/vite/bin/vite.js build --outDir dist/qa-stage54`, exit 0; 2.077 módulos, 10,52 s. Saída ignorada. Avisos anteriores de chunk grande e importação estática/dinâmica permanecem. O build não ativa o módulo não importado pela UI; os testes o compilaram separadamente para navegador. `git diff --check` aprovado, incluindo conferência sem staging dos novos arquivos.

## 14. Roteiro curto de homologação visual futura

Somente após autorização e com fotos próprias de livros. Não criar sistema permanente de comparação. Abrir original e Blob preparado lado a lado e a 100% de zoom, registrando bytes, dimensões, formato e motivos:

| Fotografia | Conferência |
| --- | --- |
| Capa abaixo dos limites, sem metadados | Blob/bytes e hashes iguais; cor, proporção e nitidez inalteradas |
| Contracapa com texto pequeno | Legibilidade de letras/ISBN/código de barras, halos e blocos de compressão após processamento |
| Lombada | Proporção, texto vertical e ausência de rotação/espelhamento incorretos |
| Detalhes de conservação | Manchas, riscos, dobras e textura permanecem visíveis sem filtros |
| Alta resolução/acima de 4 MB | Resultado nos dois tetos, dimensões proporcionais, qualidade adequada; repetir com EXIF 2–8 e GPS de teste |

Incluir PNG/WebP transparente, fallback suportado, cancelamento e falha de codec nos navegadores alvo. Confirmar ausência dos segmentos EXIF/GPS conhecidos por inspeção local do resultado, sem enviar fotografias a serviços externos. Aprovação de tamanho não substitui aprovação visual. Este roteiro não foi executado.

## 15. Preservações e limitações

Não se alteraram formulário, pesquisa/concatenação, imagens externas, Storage legado, adaptador Vite, timeouts, journal, SQL/RLS, configurações, credenciais ou dependências. Nenhum arquivo legado foi excluído. Nenhuma consulta real, upload, commit, push, deployment, mudança de produção ou Preview.

É necessário navegador com Web Crypto e decoder/Canvas apropriados; PNG requer DecompressionStream. Um navegador sem esses recursos pode falhar de modo explícito. A estratégia não promete suporte a todos codecs/limites de Canvas nem qualidade universal. Não há garantia de recuperação após recarregar/fechar a aba. A limitação do adaptador Vite da Fase 5.3 continua.

## 16. Prontidão para a Fase 5.5

Módulo local pronto para revisão técnica e planejamento da integração futura. A qualidade visual e compatibilidade dos navegadores permanecem pendentes do roteiro. Uma próxima autorização deverá conectar seleção/estado transitório, reutilizar Blob e referência congelados, preservar contexto/cancelamento e implementar envio sequencial com o contrato existente. Nada disso foi iniciado automaticamente.

Aguardar avaliação e autorização do responsável antes da integração operacional ou publicação.
