[English](README.md) | Português

# br-geojson-bairros

Limites geográficos de bairros de municípios brasileiros em GeoJSON, organizados pelo código IBGE de 7 dígitos do município, a partir da malha de bairros do Censo 2022 do IBGE.

O pacote não tem dependências e contém:

- `data/index.json`: índice dos municípios incluídos, indexado pelo código IBGE de 7 dígitos (`cd_geocmu`).
- `data/bairros/{codigo}.geojson`: uma `FeatureCollection` GeoJSON por município.

## Uso via CDN

Os arquivos são servidos pelo jsDelivr a partir da tag `v0.1.0`. Para carregar outro município, troque o código IBGE de 7 dígitos no endereço:

```js
const url = "https://cdn.jsdelivr.net/gh/henriquemalvar/br-geojson-bairros@0.1.0/data/bairros/3106200.geojson";
const response = await fetch(url);
if (!response.ok) {
  throw new Error(`HTTP ${response.status}`);
}
const geojson = await response.json();
console.log(geojson.features.length);
```

A CDN hoje falha em alguns municípios com `403 Package size exceeded the configured limit of 50 MB`, porque este repositório passa do limite que ela aplica a fontes do GitHub. Em produção, instale o pacote ou baixe os arquivos necessários e sirva-os no seu próprio site.

## Uso em Node.js

```sh
npm install github:henriquemalvar/br-geojson-bairros#v0.1.0
```

Os exemplos em Node.js exigem **Node.js 20.10 ou mais novo**, executados como **módulo ES** (arquivo `.mjs` ou `"type": "module"` no `package.json`).

No Node.js, `data/index.json` pode ser importado diretamente com atributo de importação JSON. Como o Node.js lança `ERR_UNKNOWN_FILE_EXTENSION` ao importar arquivos `.geojson` diretamente como JSON, resolva o caminho com `import.meta.resolve` e leia o arquivo com `node:fs/promises`:

```js
import { readFile } from "node:fs/promises";
import index from "br-geojson-bairros/data/index.json" with { type: "json" };

const codigo = "3106200";
if (Object.hasOwn(index, codigo)) {
  const fileUrl = import.meta.resolve(`br-geojson-bairros/data/bairros/${codigo}.geojson`);
  const geojson = JSON.parse(await readFile(new URL(fileUrl), "utf8"));
  console.log(index[codigo].nome, geojson.features.length);
}
```

Como esse padrão resolve e lê os arquivos `.geojson` em disco em tempo de execução, o pacote precisa permanecer instalado ao empacotar uma aplicação para Node.js. Para navegador, use `fetch` (via CDN ou copiando os arquivos `.geojson` desejados para os arquivos públicos da aplicação).

## Campos das features

Cada arquivo em `data/bairros/` é uma `FeatureCollection` GeoJSON com geometrias `Polygon` ou `MultiPolygon` em coordenadas `[longitude, latitude]` da malha do IBGE em SIRGAS 2000 (EPSG:4674), sem reprojeção, com 6 casas decimais. Para mapas na web, a diferença para WGS84 costuma ser desprezível. Cada feature também possui `id` igual a `cd_bairro`.

| Campo | Tipo | Descrição | Exemplo |
| --- | --- | --- | --- |
| `cd_bairro` | string | Código IBGE do bairro (10 dígitos), começando por `cd_geocmu` | `3106200001` |
| `nome` | string | Nome do bairro | `Santa Inês` |
| `cd_geocmu` | string | Código IBGE do município (7 dígitos) | `3106200` |
| `municipio` | string | Nome do município | `Belo Horizonte` |
| `uf` | string | Sigla da UF em maiúsculas | `MG` |
| `hc-key` | string | Chave no formato `br-{uf}-{cd_bairro}` (`uf` em minúsculas) | `br-mg-3106200001` |

Cada entrada de `data/index.json` usa `cd_geocmu` como chave e contém `nome` (string), `uf` (string), `total` (número de bairros) e `fonte` (`"IBGE - Censo 2022"`).

## Cobertura

O pacote cobre **895** dos **5.570** municípios do Censo 2022, totalizando **17.575** bairros.

A ausência de um município significa que a malha de bairros do Censo 2022 do IBGE não traz bairros para essa cidade. Seis capitais estão ausentes: **Rio Branco** (`1200401`), **Brasília** (`5300108`), **Goiânia** (`5208707`), **São Luís** (`2111300`), **São Paulo** (`3550308`) e **Palmas** (`1721000`). As UFs DF e TO não têm municípios cobertos.

Para testar no `data/index.json` se uma cidade existe (também exige Node.js 20.10+ em módulo ES):

```js
import index from "br-geojson-bairros/data/index.json" with { type: "json" };

const codigos = ["3106200", "3550308", "5300108"];
for (const codigo of codigos) {
  console.log(codigo, Object.hasOwn(index, codigo));
}
```

### Cobertura por UF

| UF | Municípios | Bairros |
| --- | ---: | ---: |
| AC | 8 | 83 |
| AL | 6 | 125 |
| AM | 44 | 469 |
| AP | 4 | 93 |
| BA | 11 | 455 |
| CE | 105 | 1.311 |
| DF | 0 | 0 |
| ES | 17 | 754 |
| GO | 2 | 32 |
| MA | 6 | 173 |
| MG | 55 | 1.994 |
| MS | 18 | 296 |
| MT | 44 | 635 |
| PA | 25 | 362 |
| PB | 12 | 257 |
| PE | 41 | 660 |
| PI | 25 | 479 |
| PR | 42 | 966 |
| RJ | 31 | 1.509 |
| RN | 19 | 185 |
| RO | 23 | 355 |
| RR | 1 | 55 |
| RS | 162 | 2.240 |
| SC | 125 | 1.732 |
| SE | 11 | 185 |
| SP | 58 | 2.170 |
| TO | 0 | 0 |
| **Total** | **895** | **17.575** |

## Fonte e data

Os dados vêm da [malha de bairros do Censo 2022 do IBGE](https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/bairros/gpkg/BR/), ano de referência 2022. O IBGE publicou a pasta dos bairros em novembro de 2024.

Modificações em relação aos arquivos originais do IBGE:

- conversão para GeoJSON
- arredondamento das coordenadas para 6 casas decimais
- separação em um arquivo por município
- partes do mesmo bairro, que vinham em várias linhas, unidas em `MultiPolygon` (391 bairros)
- remoção de colunas como distrito, subdistrito e regiões
- inclusão de `hc-key` e da sigla da UF (`uf`)

Os arquivos de `data/` são gerados a partir do arquivo original do IBGE com `python3 build_bairros.py`, no código-fonte, que baixa cerca de 55 MB e exige Shapely 2.1.

A validação completa da geometria roda com `python3 validar_geometria.py`, no código-fonte, e exige Shapely 2; ela não vem no pacote instalado.

## Aviso

Este é um projeto independente, sem vínculo com o IBGE. Os limites seguem a malha do Censo e podem diferir dos limites oficiais usados pela prefeitura de cada município.

## Licença

Licenciado sob [Creative Commons Atribuição 4.0 Internacional (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/legalcode). Consulte [LICENSE](LICENSE) para o texto legal completo e [NOTICE](NOTICE) para o crédito obrigatório, a ressalva sobre o licenciamento do IBGE e a lista de modificações.

A [nota técnica do IBGE](https://biblioteca.ibge.gov.br/visualizacao/livros/liv102268.pdf) cobre a Malha Municipal Digital e seus derivados. A [documentação da malha de setores censitários de 2022](https://biblioteca.ibge.gov.br/visualizacao/livros/liv102138.pdf), de onde saem os bairros, informa na página 57 do PDF que as áreas foram calculadas a partir da Malha Municipal Digital 2022, mas não traz licença própria. Aplicar a CC BY 4.0 aos bairros é a leitura deste projeto, não uma declaração do IBGE.

O crédito é obrigatório ao compartilhar este pacote ou derivados. Linha pronta para copiar:

```text
Fonte: IBGE, Malha de Bairros do Censo Demográfico 2022, adaptada para GeoJSON por Henrique Malvar (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/legalcode).
```

Modificações em relação aos arquivos originais do IBGE: conversão para GeoJSON, arredondamento das coordenadas para 6 casas decimais, separação em um arquivo por município, união em `MultiPolygon` de partes do mesmo bairro que vinham em várias linhas (391 bairros), remoção de colunas como distrito, subdistrito e regiões, e inclusão de `hc-key` e da sigla da UF (`uf`).
