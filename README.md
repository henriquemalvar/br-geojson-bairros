English | [Português](README.pt-BR.md)

# br-geojson-bairros

GeoJSON neighborhood boundaries for Brazilian municipalities, organized by 7-digit IBGE municipality code, derived from the IBGE 2022 Census neighborhood mesh.

The package has no dependencies and contains:

- `data/index.json`: index of all covered municipalities, keyed by 7-digit IBGE code (`cd_geocmu`).
- `data/bairros/{code}.geojson`: one GeoJSON `FeatureCollection` per municipality.

## Usage via CDN

Files are served by jsDelivr from the `v0.1.0` tag. To load another municipality, change the 7-digit IBGE code in the URL:

```js
const url = "https://cdn.jsdelivr.net/gh/henriquemalvar/br-geojson-bairros@0.1.0/data/bairros/3106200.geojson";
const response = await fetch(url);
if (!response.ok) {
  throw new Error(`HTTP ${response.status}`);
}
const geojson = await response.json();
console.log(geojson.features.length);
```

The CDN currently fails for some municipalities with `403 Package size exceeded the configured limit of 50 MB`, because this repository is larger than the limit it applies to GitHub sources. For production, install the package or download the files you need and serve them from your own site.

## Usage in Node.js

```sh
npm install github:henriquemalvar/br-geojson-bairros#v0.1.0
```

The Node.js examples require **Node.js 20.10 or newer** running as an **ES module** (a `.mjs` file or `"type": "module"` in `package.json`).

In Node.js, `data/index.json` can be imported directly with JSON import attributes. Because Node.js throws `ERR_UNKNOWN_FILE_EXTENSION` when directly importing `.geojson` files as JSON, resolve the file path with `import.meta.resolve` and read it with `node:fs/promises`:

```js
import { readFile } from "node:fs/promises";
import index from "br-geojson-bairros/data/index.json" with { type: "json" };

const code = "3106200";
if (Object.hasOwn(index, code)) {
  const fileUrl = import.meta.resolve(`br-geojson-bairros/data/bairros/${code}.geojson`);
  const geojson = JSON.parse(await readFile(new URL(fileUrl), "utf8"));
  console.log(index[code].nome, geojson.features.length);
}
```

Because this pattern resolves and reads `.geojson` files from disk at runtime, the package must remain installed at runtime when bundling a Node.js application. For browsers, use `fetch` (via CDN or by copying the needed `.geojson` files to your application's public static files).

## Feature fields

Each file in `data/bairros/` is a GeoJSON `FeatureCollection` containing features with `Polygon` or `MultiPolygon` geometries with `[longitude, latitude]` coordinates from the IBGE mesh in SIRGAS 2000 (EPSG:4674), without reprojection and with 6 decimal places. For web maps, the difference from WGS84 is generally negligible. Every feature also has `id` equal to `cd_bairro`.

| Field | Type | Description | Example |
| --- | --- | --- | --- |
| `cd_bairro` | string | 10-digit IBGE neighborhood code, starting with `cd_geocmu` | `3106200001` |
| `nome` | string | Neighborhood name | `Santa Inês` |
| `cd_geocmu` | string | 7-digit IBGE municipality code | `3106200` |
| `municipio` | string | Municipality name | `Belo Horizonte` |
| `uf` | string | Two-letter state abbreviation (uppercase) | `MG` |
| `hc-key` | string | Hierarchical key in the format `br-{uf}-{cd_bairro}` (lowercase `uf`) | `br-mg-3106200001` |

Each entry in `data/index.json` is keyed by `cd_geocmu` and contains `nome` (string), `uf` (string), `total` (number of neighborhoods), and `fonte` (`"IBGE - Censo 2022"`).

## Coverage

This package covers **895** of the **5,570** municipalities from the 2022 Census, totaling **17,575** neighborhoods.

Absence from this package means the IBGE 2022 Census neighborhood mesh does not include neighborhood boundaries for that municipality. Six capitals are absent: **Rio Branco** (`1200401`), **Brasília** (`5300108`), **Goiânia** (`5208707`), **São Luís** (`2111300`), **São Paulo** (`3550308`), and **Palmas** (`1721000`). The federative units of DF and TO have 0 covered municipalities.

To check whether a municipality is available in `data/index.json` (also requires Node.js 20.10+ in ES module mode):

```js
import index from "br-geojson-bairros/data/index.json" with { type: "json" };

const codes = ["3106200", "3550308", "5300108"];
for (const code of codes) {
  console.log(code, Object.hasOwn(index, code));
}
```

### Coverage by state (UF)

| UF | Municipalities | Neighborhoods |
| --- | ---: | ---: |
| AC | 8 | 83 |
| AL | 6 | 125 |
| AM | 44 | 469 |
| AP | 4 | 93 |
| BA | 11 | 455 |
| CE | 105 | 1,311 |
| DF | 0 | 0 |
| ES | 17 | 754 |
| GO | 2 | 32 |
| MA | 6 | 173 |
| MG | 55 | 1,994 |
| MS | 18 | 296 |
| MT | 44 | 635 |
| PA | 25 | 362 |
| PB | 12 | 257 |
| PE | 41 | 660 |
| PI | 25 | 479 |
| PR | 42 | 966 |
| RJ | 31 | 1,509 |
| RN | 19 | 185 |
| RO | 23 | 355 |
| RR | 1 | 55 |
| RS | 162 | 2,240 |
| SC | 125 | 1,732 |
| SE | 11 | 185 |
| SP | 58 | 2,170 |
| TO | 0 | 0 |
| **Total** | **895** | **17,575** |

## Source and date

Data comes from the [IBGE 2022 Census neighborhood mesh](https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/bairros/gpkg/BR/) (*Malha de Bairros do Censo Demográfico 2022 do IBGE*), reference year 2022. IBGE published the neighborhoods folder in November 2024.

Modifications made from the original IBGE files:

- conversion to GeoJSON
- coordinates rounded to 6 decimal places
- split into one file per municipality
- multiple rows for parts of the same neighborhood merged into `MultiPolygon` (391 neighborhoods)
- columns such as district, subdistrict, and regions removed
- `hc-key` and the state abbreviation (`uf`) added

The files in `data/` are generated from the original IBGE file with `python3 build_bairros.py`, in the source code, which downloads about 55 MB and requires Shapely 2.1.

Full geometry validation runs with `python3 validar_geometria.py` in the source code and requires Shapely 2; it is not included in the installed package.

## Disclaimer

This is an independent project with no affiliation with IBGE. Boundaries come from the Census mesh and may differ from official neighborhood boundaries maintained by municipal governments.

## License

Licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/legalcode). See [LICENSE](LICENSE) for the full legal text and [NOTICE](NOTICE) for the required attribution, the caveat about IBGE licensing, and the list of modifications.

The [IBGE technical note](https://biblioteca.ibge.gov.br/visualizacao/livros/liv102268.pdf) covers the Digital Municipal Mesh (*Malha Municipal Digital*) and its derived products. The [2022 census tract mesh documentation](https://biblioteca.ibge.gov.br/visualizacao/livros/liv102138.pdf), from which the neighborhoods are derived, states on page 57 of the PDF that the areas were calculated from the 2022 Digital Municipal Mesh, but does not include its own license statement. Applying CC BY 4.0 to the neighborhoods is this project's reading, not a statement by IBGE.

Attribution is mandatory when sharing this package or derivatives. Ready-to-copy line:

```text
Source: IBGE, Malha de Bairros do Censo Demográfico 2022, adapted to GeoJSON by Henrique Malvar (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/legalcode).
```

Modifications from the original IBGE files: conversion to GeoJSON, coordinates rounded to 6 decimal places, split into one file per municipality, multiple rows for parts of the same neighborhood merged into `MultiPolygon` (391 neighborhoods), removal of columns such as district, subdistrict, and regions, and addition of `hc-key` and the state abbreviation (`uf`).
