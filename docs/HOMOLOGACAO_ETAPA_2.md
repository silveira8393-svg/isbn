# Homologação da Etapa 2

## Identificação e natureza das evidências

Aprovação funcional informada pelo responsável em 04/12/2026. Commit homologado: `b6fa2e9426fefdb1d62931d3beb888dd0be7a97d`, branch `feature/magazord-homologacao-etapa3`.

Preview: `dpl_JBkBGXWsRMAufrfDAKpqURoekrae`, [URL homologada](https://isbn-3uxikpv8w-silveira8393-svgs-projects.vercel.app). Leitura administrativa da Vercel nesta etapa confirmou READY, SHA/branch correspondentes e target não produção. Nenhum novo deployment ou teste funcional remoto foi realizado.

Os casos reais abaixo são evidências fornecidas pelo operador no pedido de encerramento. Não são resultados de nova execução pelo Codex. Não foram reconstruídos payloads, certificadas fisicamente medidas ou verificados externamente todos os metadados. [Arquitetura](ARQUITETURA_BIBLIOGRAFICA.md) e [pendências futuras](BACKLOG_ETAPA_3.md) são documentos separados.

## As Duas Torres — 9788595084766

Pesquisa por título com seleção Amazon. Resultado homologado pelo operador:

| Campo | Resultado observado |
| --- | --- |
| Título | As duas torres |
| Autor | J R R TOLKIEN |
| Editora | HarperCollins Brasil |
| Ano / edição | 2019 / 1 |
| Formato / páginas | Capa dura / 464 |
| Peso | 760 g |
| Dimensões | 13,5 × 20,8 × 2,01 cm |
| Sinopse | 1.408 caracteres |
| Imagens | Capa principal e três adicionais |
| Referências | Curitiba, Amazon e Google Books |
| Fontes | Quatro fontes apresentadas como encontradas |
| Idioma | Português sugerido, com aviso de ausência de confirmação explícita |

Equivalência bibliográfica observada em relação ao fluxo direto aprovada. Isso registra aceitação operacional, sem certificar a verdade editorial/física de todos os valores.

## A Sociedade do Anel — 9788595084759

Pesquisa por título com seleção Amazon. Preenchimento bibliográfico, peso, dimensões, imagens e referências recuperados. Teste aprovado pelo operador. Não foram fornecidos valores detalhados de cada campo; não são inferidos de outro ISBN.

## O Retorno do Rei — 9788595086371

Pesquisa por título com seleção Google Books. Cadastro parcialmente preenchido, com referência de capa e ausência de peso/dimensões. A ausência de medidas não foi considerada falha comprovada da integração. Não se atribui à fonte contribuição não informada.

## Perdido em Marte — 9788580414486

Pesquisa por título com seleção Curitiba e pesquisa direta pelo ISBN. Cadastro bibliográfico satisfatoriamente preenchido nos dois caminhos, conforme homologação do operador. Houve diferença na quantidade e no conjunto de imagens; o responsável aceitou a diferença por se tratar de imagens pertinentes à obra. Não exigir quantidade idêntica entre consultas reais, sujeitas à variação de respostas e disponibilidade.

## Dom Casmurro — candidata sem ISBN

Candidata Google Books selecionada e dados disponíveis encaminhados ao cadastro, sem criação artificial de ISBN. Fluxo aprovado. Não se certifica exatidão dos metadados da fonte; nenhuma edição/ISBN foi inventada para completar a evidência.

## O Rei de Amarelo — 9798276439839

BrasilAPI retornou HTTP 400 com mensagem "ISBN inválido"; Curitiba e Google Books não localizaram a obra; Amazon localizou. O sistema preservou contribuições disponíveis. Preenchimento incompleto de alguns atributos não impediu homologação.

O operador observou a mesma rejeição em consultas diretas pelo navegador para 9798276439839, 9798890223036 e 9798890223029. Não está demonstrado que todos os ISBNs 979 sejam rejeitados pela BrasilAPI. Não existe nova regra local de validação do prefixo.

Mensagem homologada visualmente na Preview final:

> A BrasilAPI não aceitou o ISBN pesquisado. Os dados disponíveis nas demais fontes foram preservados.

O código também distingue ausência de dados das demais fontes e corpos não correspondentes, conforme testes sintéticos. Não foi relatada homologação manual de todos os ramos diagnósticos possíveis.

## Evidências automatizadas históricas

| Etapa | Seleção executada | Resultado | Verificações |
| --- | --- | --- | --- |
| 2.5.4 — fluxo unificado | 329 testes na seleção principal, mais oito específicos SP-API; total 337 nessa etapa | Aprovados, zero falhas nas seleções | TypeScript, build e diff check aprovados |
| 2.5.6 — mensagem BrasilAPI | 9 transporte BrasilAPI + 39 núcleo/apresentação + 40 integração título; total 88 nessa etapa | Aprovados, zero falhas nas seleções | TypeScript, build e diff check aprovados |

Não somar 337 e 88 como testes únicos ou execução integral da suíte: há sobreposição e momentos distintos. Os onze casos legados conhecidos ficaram fora dessas seleções; não foram corrigidos nem tiveram expectativas alteradas.

Testes com Node local 24.23.0, preload noNetwork, mocks/fixtures sintéticos e bundles esbuild em memória. A fixture As Duas Torres não é payload real recuperado e seus valores não certificam o catálogo. Testes de paridade 2.5.4 compararam campos, imagens e referências após callbacks controlados; não obrigam consultas reais independentes a retornar quantidade idêntica de imagens.

Evidências no commit homologado: RELATORIO_CODEX.md, seção 2.5.4, linhas 3173–3193; implementação 2.5.6, linhas 3245–3255. tests/titleBibliographicIntegration.test.mjs, tests/bibliographicLookup.test.mjs e tests/brasilApiRejection.test.mjs registram cenários correspondentes. Nenhum teste, TypeScript ou build foi repetido nesta atividade documental.

## Checkpoint proposto e encerramento

Tag anotada proposta: `checkpoint-etapa2-bibliografia-homologada`, destino exato `b6fa2e9426fefdb1d62931d3beb888dd0be7a97d`, não futuro commit documental. A consulta de tags locais e remotas encontrou 11 nomes em cada conjunto, sem tag com esse nome ou identificação explícita de etapa2. Tags históricas de fontes/galerias/pesquisa integrada existem e não foram reinterpretadas como checkpoint desta entrega.

A tag não foi criada/publicada. Não se atribuiu nova versão comercial. Criação da tag, commit documental e publicação no GitHub dependem de autorização posterior. A Etapa 2 fica encerrada documentalmente com a homologação relatada; a Etapa 3 não foi iniciada.
