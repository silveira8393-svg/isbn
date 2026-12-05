# Fase 5.4 — processamento adaptativo de fotografias no navegador

Política atualizada pela Fase 5.7.1 em 05/12/2026. As seções de ambiente, entregas e testes históricos registram a Fase 5.4; o estado atual e a verificação nativa estão na seção 17.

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

Entrada: `prepareLocalPhoto(original: Blob, { signal?: AbortSignal, removePersonalMetadata?: boolean })`; `File` é aceito por estender Blob. O MIME precisa ser `image/jpeg`, `image/png` ou `image/webp` e corresponder ao conteúdo. Não se usa extensão ou nome do arquivo como prova.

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
| `removePersonalMetadata` | Escolha explícita de privacidade, false por padrão; opcional somente para compatibilidade com snapshots anteriores |
| `reasons` | Necessidades detectadas: size, resolution, orientation, metadata |

`createLocalPhotoPreparer(browser)` permite injetar recursos para testes. Cada instância impede preparações simultâneas; o export operacional isolado usa uma única instância. Uma chamada concorrente recebe erro para aguardar a anterior, sem criar fila de envio. O futuro consumidor deverá reutilizar o resultado preparado durante a operação, sem chamar o processamento novamente a cada tentativa.

## 4. Preservação integral

O hash original é calculado primeiro. O contêiner é inspecionado, o raster PNG é validado quando aplicável e a decodificação nativa confirma abertura/dimensões/orientação. Se tamanho, pixels, orientação e uma eventual solicitação explícita de privacidade não exigirem transformação, o retorno contém o próprio Blob original: não há Canvas ou recompressão e os dois hashes são iguais.

Não se impõe maior lado máximo a imagens que já atendem aos limites. Não se amplia imagem pequena. Não há recorte, distorção intencional, filtro, nitidez artificial ou edição do arquivo do computador. Nome, seleção original e bytes desse arquivo não são alterados.

## 5. Limites e validação de formato

Limites de saída: **4.000.000 bytes**, inclusive, e **16.000.000 pixels**. JPEG, PNG e WebP apenas. O limite anterior de 5 MiB do caminho externo/Storage não foi modificado.

O scanner valida limites/fechamento de segmentos JPEG, frame e scan compatíveis; chunks, CRC, IHDR/IDAT/IEND e scanlines PNG; RIFF/chunks e dimensões WebP. PNG usa DecompressionStream deflate nativo, leitura incremental, tamanho esperado de raster e filtros de linha 0–4. Não acumula todo o raster descomprimido em um buffer. Formatos animados detectados em APNG/WebP são recusados para evitar conversão silenciosa de um frame. Isso não amplia os formatos do backend.

A abertura nativa continua necessária para confirmar decodificação de pixels. O tamanho e as dimensões produzidos são inspecionados novamente antes de aceitar qualquer saída. MIME declarado, assinatura, formato e dimensões devem concordar. Um encoder que retorna PNG ao pedir WebP não é tratado como suporte WebP; a estratégia tenta alternativas admissíveis.

## 6. Estratégia adaptativa e qualidade

Transformação só começa por tamanho, pixels, orientação operacional ou remoção de metadados pessoais explicitamente solicitada. EXIF/XMP/ICC isolados não são motivos automáticos. Há uma única imagem original decodificada e já orientada. Todas as tentativas desenham essa mesma fonte; não se decodifica nem recomprime a tentativa anterior.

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

## 9. Metadados e privacidade — política vigente da Fase 5.7.1

Por padrão, preservar o Blob original válido/decodificável, com MIME, estrutura, dimensões e limites conformes, mesmo contendo EXIF, XMP ou ICC. O ISBN não certifica o conteúdo semântico dos metadados nem mantém catálogo de perfis por navegador. Perfis de cor em JPEG APP2/ICC_PROFILE, PNG iCCP e WebP ICCP não são classificados como blocos pessoais apenas por existirem; a validação estrutural do contêiner e a decodificação nativa continuam obrigatórias.

A interface avisa que originais podem conter localização e outros metadados pessoais. Uma opção desmarcada por padrão, “Remover metadados pessoais das próximas fotos”, aplica-se ao próximo lote, antes de preparar/congelar referências e hashes. Alterá-la não modifica fotos já preparadas. Não há confirmação por imagem. A remoção pode recomprimir e alterar cores/qualidade; conferir a prévia.

Com a opção ativa, a existência de blocos pessoais/opacos conhecidos exige recodificação a partir da única fonte original decodificada. O scanner continua identificando EXIF/XMP/IPTC/COM e APP desconhecidos em JPEG (exceto o enquadramento ICC_PROFILE), textos/eXIf e chunks opacos em PNG (exceto iCCP e chunks técnicos já previstos), e EXIF/XMP no WebP. A saída precisa passar novamente pela inspeção e não pode conter esses blocos; ICC técnico não a reprova. Sem blocos a remover, a opção não exige recompressão.

Na preparação por tamanho/pixels/orientação sem a opção, não se exige ausência de metadados na saída; os demais controles são idênticos. Canvas pode remover metadados incidentalmente, sem promessa de preservá-los em uma imagem que precisou ser transformada. O arquivo físico do operador nunca é editado.

O controle de privacidade é proporcional: verifica ausência de blocos conhecidos, sem editor TIFF/XMP, detecção abrangente de GPS, análise interna de ICC ou garantia contra dados ocultos/esteganografia. Pixels também podem conter informação pessoal. O nome original não integra a referência nem o nome transmitido. Bytes/Base64/metadados pessoais não são registrados em logs.

Não há exigência comprovada da Magazord, nas evidências locais disponíveis, de eliminar EXIF/XMP/ICC. A remoção opcional é uma escolha do ISBN; os tetos de 4.000.000 bytes/16.000.000 pixels são limites operacionais mantidos. O contrato Magazord registrado em MAGAZORD_IMAGENS_ETAPA6.md exige o payload de upload/associação documentado; não se deduz dele uma proibição de metadados ou aceitação universal de todo arquivo pelo serviço.

## 10. Identidade e hashes

Web Crypto SHA-256 do arquivo original é calculado antes de transformar. Preservação reutiliza esse hash pois os bytes são os mesmos. Processamento calcula novo SHA-256 dos bytes efetivos do Blob preparado.

Referência: `local-photo:v1:<original-sha256>:<jpg|png|webp>:<transmitted-sha256>`, conferida pelo parser da Fase 5.3. O original identifica a seleção; o servidor só poderá comprovar o hash dos bytes que receber. Não se confunde esse papel com a validação declarativa do original no backend.

O objeto retornado conserva Blob/referência para a futura operação. Este módulo não envia, não mantém estado de journal e não resolve a perda de um Blob após reload. Recompressão posterior pode gerar outra identidade e não deve substituir uma reserva existente.

## 11. Memória e cancelamento

File/Blob, Web Crypto, createImageBitmap ou Image, OffscreenCanvas ou Canvas e DecompressionStream são os únicos mecanismos utilizados. Não há dependências adicionadas, fetch, Storage, localStorage, sessionStorage, IndexedDB, arquivo físico ou aplicativo auxiliar.

O ArrayBuffer do original e as referências aos chunks PNG são desligados após inspeção/hash/raster, antes de codificar. Há uma única fonte decodificada por preparer. Tentativas antigas saem de escopo, sem Object URLs para os Blobs codificados. Canvas é reduzido a 1×1 em finally; ImageBitmap é fechado; fallback Image limpa src e revoga Object URL em sucesso/falha. O Blob final permanece deliberadamente com o chamador.

AbortSignal é conferido antes/depois das etapas assíncronas e entre tentativas. Inflate PNG cancela o reader. Digest/decoder/encoder nativos não oferecem cancelamento uniforme: espera-se sua resolução para descartar o resultado e liberar recursos. O bloqueio permanece até isso acontecer, impedindo decodificação concorrente pela mesma instância. Portanto o cancelamento não promete interromper imediatamente trabalho interno do codec. Uma saída tardia não é aplicada nem retornada como sucesso.

Não foi medido pico de memória. Arquivo original, decodificação de fonte acima de 16 milhões de pixels, Canvas e saída podem coexistir; o teto de saída não limita a alocação interna de entrada do navegador. Fotos extremas podem exceder recursos do dispositivo. Não se inventou outro limite geral de resolução para fotos conformes; falhas dos recursos nativos geram erro, sem garantia contra encerramento do processo pelo navegador.

## 12. Testes originais da Fase 5.4 e seus limites

`tests/prepareLocalPhoto.test.mjs`: **43 aprovados**, com preload sem rede. Bundle `platform: browser`, sem Buffer/zlib no módulo. Web Crypto, parser, CRC, inflate de PNG em Web Streams e validador Node do backend foram executados de verdade no Node 24.23.0. Codecs, Canvas, DOM e createImageBitmap foram simulados. Algumas fixtures JPEG de dimensões modificadas exercitam somente contratos estruturais com decoder mockado; não representam JPEGs fotográficos grandes decodificados de verdade. PNGs de alta resolução contêm raster sintético real e comprimido.

Cobertura: JPEG/PNG/WebP preservados byte a byte; exatamente 4.000.000 e acima; arquivo pequeno com 16.004.000 pixels; vazio/corrupção/formato/MIME; proporção/sem ampliação; orientações 2–8; transparência; tamanho/pixels de saída; hashes corretos e iguais quando preservados; parser da referência; cancelamento antes/durante decode/encode; erro nativo; recursos liberados; impossibilidade e tentativas finitas; exclusão de metadados conhecidos; fallback MIME e origem única das tentativas. O caso exatamente no teto contém metadados sintéticos e é processado por privacidade, sem motivo size; não foi apresentado como foto real desse tamanho preservada.

**Na entrega original da Fase 5.4, nenhum teste foi executado em navegador real. Mocks não comprovam qualidade, legibilidade, fidelidade de cores, remoção efetiva pelo encoder real nem orientação visual.** O módulo inspeciona a saída real quando futuramente executado no navegador, mas essa execução não aconteceu nesta atividade.

## 13. Regressões e validação final originais da Fase 5.4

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

Incluir PNG/WebP transparente, fallback suportado, cancelamento e falha de codec nos navegadores alvo. Quando solicitada a remoção, confirmar ausência dos segmentos EXIF/GPS conhecidos por inspeção local do resultado, sem enviar fotografias a serviços externos. Aprovação de tamanho não substitui aprovação visual. Este roteiro não foi executado.

## 15. Preservações e limitações

Não se alteraram formulário, pesquisa/concatenação, imagens externas, Storage legado, adaptador Vite, timeouts, journal, SQL/RLS, configurações, credenciais ou dependências. Nenhum arquivo legado foi excluído. Nenhuma consulta real, upload, commit, push, deployment, mudança de produção ou Preview.

É necessário navegador com Web Crypto e decoder/Canvas apropriados; PNG requer DecompressionStream. Um navegador sem esses recursos pode falhar de modo explícito. A estratégia não promete suporte a todos codecs/limites de Canvas nem qualidade universal. Não há garantia de recuperação após recarregar/fechar a aba. A limitação do adaptador Vite da Fase 5.3 continua.

## 16. Prontidão para a Fase 5.5

Módulo local pronto para revisão técnica e planejamento da integração futura. A qualidade visual e compatibilidade dos navegadores permanecem pendentes do roteiro. Uma próxima autorização deverá conectar seleção/estado transitório, reutilizar Blob e referência congelados, preservar contexto/cancelamento e implementar envio sequencial com o contrato existente. Nada disso foi iniciado automaticamente.

Aguardar avaliação e autorização do responsável antes da integração operacional ou publicação.

## 17. Correção 5.7.1 — implementação e verificação local

Implementação autorizada em 05/12/2026. A proposta preliminar de lista de hashes sRGB foi substituída pela política da seção 9. photoBrowser/codecs, servidor/validação autoritativa, limites, journal/fingerprints, transporte individual sequencial, SQL/RLS e pesquisa bibliográfica não foram alterados. Novos uploads ao Storage continuam desativados; release após linked permanece coberto por regressões.

A escolha removePersonalMetadata é capturada pela seleção, passada pela sessão e conservada nos metadados locais da fila/snapshot existente para reseleção. Snapshots antigos sem o campo usam remoção na reseleção, correspondente à política anterior; referências/hashes congelados continuam exigindo igualdade exata. Mudança de encoder/versão pode impedir reproduzir um Blob processado; nunca substituir a reserva para contornar a divergência. Nenhuma coluna, estágio ou fingerprint do journal foi alterado.

Regressões pertinentes: 183 aprovadas (prepareLocalPhoto 47, sustainableMediaUi 30, mediaQueue 50, localPhotoTransport 51, magazordMediaImage 5), sem suíte completa. TypeScript sem diagnósticos; build Vite em dist/qa-stage571 aprovado, 2.086 módulos, com avisos preexistentes de chunk grande/importação estática-dinâmica. git diff --check aprovado. Os testes de codecs simulados permanecem identificados como tais.

Comando reproduzível, sem fotografia no repositório: node tests/prepareLocalPhoto.browser.mjs [caminho-opcional-da-foto]. Sem argumento usa somente imagens sintéticas. O harness executa Chrome e Edge instalados localmente, headless, com origem loopback interceptada e outras requisições bloqueadas; mock somente de autenticação/conector, sem codecs simulados. Não inicia Vite, consulta ambiente remoto ou faz upload.

Chrome 158.0.8127.108 e Edge 158.0.4370.61: fotografia real aceita na interface, prévia carregada e confirmação local da seleção; 183.971 bytes preservados, encodeCount=0, preserved=true, processed=false e hashes iguais ao original. Com remoção solicitada: JPEG 179.581 bytes, um encode nativo, sem blocos pessoais detectados, perfil ICC retido e prévia carregada. Hash transmitido: 799609891a027fc85066c23710a17394d51f37d1d228b5e544ac2f4af2c4c087. Original físico preservado byte a byte/data de modificação; SHA-256 13b763fa39ed7099f6b38b9947a3018ca246ff3c8860e1339e50cbef6e8d8fa5.

O teste nativo cobre JPEG/PNG/WebP sintéticos com EXIF/GPS/XMP/texto, perfis ICC nativos JPEG/WebP sem lista de hashes, preservação e remoção optativa; caminhos OffscreenCanvas, Canvas e Image.decode; truncamento, MIME divergente e GIF recusados; 4.000.001 bytes readequados; imagem 4001×4000 abaixo do teto de bytes redimensionada a 4000×3999; orientação EXIF 6 aplicada a 48×64. Saídas inspecionadas, redecodificadas e aceitas pelo validador estrutural Node do backend, invocado localmente, sem endpoint remoto.

Limites da evidência: Chrome/Edge compartilham Chromium; Firefox/WebKit/dispositivos móveis não testados. Prévia carregada/dimensões não substituem avaliação humana de fidelidade visual, legibilidade ou espelhamentos EXIF 2–8. Validação local do backend não comprova aceitação remota/ordem/capa na Magazord. Sem garantia de eliminação universal de dados pessoais. Aguardar autorização para publicar na Preview.
