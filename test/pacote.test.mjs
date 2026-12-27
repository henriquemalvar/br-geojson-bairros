import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(rootDir, "data");
const bairrosDir = path.join(dataDir, "bairros");
const indexPath = path.join(dataDir, "index.json");
const packageJsonPath = path.join(rootDir, "package.json");
const exampleHtmlPath = path.join(rootDir, "exemplo", "index.html");

const licenseUrl = "https://creativecommons.org/licenses/by/4.0/legalcode";
const technicalNoteUrl = "https://biblioteca.ibge.gov.br/visualizacao/livros/liv102268.pdf";
const censusMeshDocUrl = "https://biblioteca.ibge.gov.br/visualizacao/livros/liv102138.pdf";
const attributionEn = `Source: IBGE, Malha de Bairros do Censo Demográfico 2022, adapted to GeoJSON by Henrique Malvar (CC BY 4.0, ${licenseUrl}).`;
const attributionPt = `Fonte: IBGE, Malha de Bairros do Censo Demográfico 2022, adaptada para GeoJSON por Henrique Malvar (CC BY 4.0, ${licenseUrl}).`;
const noOwnLicenseEn = "does not include its own license statement";
const noOwnLicensePt = "não traz licença própria";
const readingPhraseEn = "this project's reading, not a statement by IBGE";
const readingPhrasePt = "leitura deste projeto, não uma declaração do IBGE";

const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
const files = fs.readdirSync(bairrosDir).sort();
const collections = new Map(
  files.map((file) => {
    const code = file.slice(0, -".geojson".length);
    const content = JSON.parse(fs.readFileSync(path.join(bairrosDir, file), "utf8"));
    return [code, content];
  })
);

const allUfs = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO",
  "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR",
  "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"
];

const expectedProperties = [
  "cd_bairro",
  "nome",
  "cd_geocmu",
  "municipio",
  "uf",
  "hc-key"
];

const absentCapitals = [
  ["1200401", "Rio Branco"],
  ["5300108", "Brasília"],
  ["5208707", "Goiânia"],
  ["2111300", "São Luís"],
  ["3550308", "São Paulo"],
  ["1721000", "Palmas"]
];

const readmeSpecs = [
  {
    file: "README.md",
    separator: ",",
    coveragePattern: /This package covers \*\*([\d,]+)\*\* of the \*\*([\d,]+)\*\* municipalities from the 2022 Census, totaling \*\*([\d,]+)\*\* neighborhoods\./,
    pageRef: "page 57",
    noOwnLicensePhrase: noOwnLicenseEn,
    readingPhrase: readingPhraseEn,
    sharingPhrase: "when sharing",
    forbiddenPhrase: "reusing",
    attribution: attributionEn,
    validationCmd: "python3 validar_geometria.py",
    shapelyRef: "Shapely 2",
    notInstalledPhrase: "not included in the installed package",
    modificationTerms: [
      "MultiPolygon",
      "391",
      "district",
      "subdistrict",
      "regions",
      "hc-key",
      "state abbreviation"
    ]
  },
  {
    file: "README.pt-BR.md",
    separator: ".",
    coveragePattern: /O pacote cobre \*\*([\d.]+)\*\* dos \*\*([\d.]+)\*\* municípios do Censo 2022, totalizando \*\*([\d.]+)\*\* bairros\./,
    pageRef: "página 57",
    noOwnLicensePhrase: noOwnLicensePt,
    readingPhrase: readingPhrasePt,
    sharingPhrase: "ao compartilhar",
    forbiddenPhrase: "reutilizar",
    forbiddenAttribution: "adaptados para GeoJSON",
    attribution: attributionPt,
    validationCmd: "python3 validar_geometria.py",
    shapelyRef: "Shapely 2",
    notInstalledPhrase: "não vem no pacote instalado",
    modificationTerms: [
      "MultiPolygon",
      "391",
      "distrito",
      "subdistrito",
      "regiões",
      "hc-key",
      "sigla da UF"
    ]
  }
];

function computeCoverageByUf(dataIndex) {
  const coverage = new Map(allUfs.map((uf) => [uf, { municipios: 0, bairros: 0 }]));
  for (const entry of Object.values(dataIndex)) {
    assert.ok(coverage.has(entry.uf), `UF inesperada: ${entry.uf}`);
    const row = coverage.get(entry.uf);
    row.municipios += 1;
    row.bairros += entry.total;
  }
  return coverage;
}

function parseIntLocalized(raw, separator) {
  const escaped = separator === "." ? "\\." : ",";
  const pattern = new RegExp(`^\\d{1,3}(?:${escaped}\\d{3})*$|^\\d+$`);
  assert.match(raw, pattern, `Número inválido: ${raw}`);
  return Number(raw.replaceAll(separator, ""));
}

function parseReadmeCoverage(markdown, separator) {
  const rows = new Map();
  let total = null;
  for (const line of markdown.split(/\r?\n/)) {
    const ufMatch = line.match(/^\|\s*([A-Z]{2})\s*\|\s*([\d.,]+)\s*\|\s*([\d.,]+)\s*\|$/);
    if (ufMatch) {
      const uf = ufMatch[1];
      assert.equal(rows.has(uf), false, `UF duplicada no README: ${uf}`);
      rows.set(uf, {
        municipios: parseIntLocalized(ufMatch[2], separator),
        bairros: parseIntLocalized(ufMatch[3], separator)
      });
      continue;
    }
    const totalMatch = line.match(/^\|\s*\*\*Total\*\*\s*\|\s*\*\*([\d.,]+)\*\*\s*\|\s*\*\*([\d.,]+)\*\*\s*\|$/);
    if (totalMatch) {
      assert.equal(total, null, "Linha Total duplicada no README");
      total = {
        municipios: parseIntLocalized(totalMatch[1], separator),
        bairros: parseIntLocalized(totalMatch[2], separator)
      };
    }
  }
  return { rows, total };
}

function validateMetadata(dataIndex, dataCollections) {
  const seen = new Set();
  let totalFeatures = 0;

  for (const [code, collection] of dataCollections) {
    assert.equal(collection.type, "FeatureCollection", `${code} não é FeatureCollection`);
    assert.ok(Array.isArray(collection.features), `${code} sem array features`);

    const meta = dataIndex[code];
    assert.ok(meta && typeof meta === "object", `${code} ausente no index`);
    assert.ok(meta.total > 0, `${code} com total não positivo`);
    assert.equal(meta.fonte, "IBGE - Censo 2022", `${code} com fonte inválida: ${meta.fonte}`);
    assert.equal(collection.features.length, meta.total, `${code} com total divergente`);

    for (const feature of collection.features) {
      assert.equal(feature.type, "Feature", `${code} com feature.type inválido: ${feature.type}`);
      const props = feature.properties;
      assert.ok(props && typeof props === "object", `${code} sem properties`);

      for (const key of expectedProperties) {
        assert.equal(typeof props[key], "string", `${code} com ${key} não string`);
        assert.ok(props[key].trim().length > 0, `${code} com ${key} vazio`);
      }

      assert.equal(props.cd_geocmu, code, `${code} com cd_geocmu ${props.cd_geocmu}`);
      assert.equal(props.municipio, meta.nome, `${code} com municipio divergente`);
      assert.equal(props.uf, meta.uf, `${code} com uf divergente`);
      assert.match(props.cd_bairro, /^\d{10}$/, `${code} com cd_bairro inválido: ${props.cd_bairro}`);
      assert.ok(
        props.cd_bairro.startsWith(props.cd_geocmu),
        `${code}: cd_bairro ${props.cd_bairro} não começa com ${props.cd_geocmu}`
      );
      assert.equal(
        feature.id,
        props.cd_bairro,
        `${code} com feature.id ${feature.id} diferente de cd_bairro ${props.cd_bairro}`
      );

      const expectedHcKey = `br-${props.uf.toLowerCase()}-${props.cd_bairro}`;
      assert.equal(
        props["hc-key"],
        expectedHcKey,
        `${code} com hc-key ${props["hc-key"]}, esperado ${expectedHcKey}`
      );

      assert.equal(seen.has(props.cd_bairro), false, `cd_bairro duplicado: ${props.cd_bairro}`);
      seen.add(props.cd_bairro);
      totalFeatures += 1;
    }
  }

  assert.equal(seen.size, totalFeatures);
}

function normalizeRing(ring) {
  const out = [ring[0]];
  for (let i = 1; i < ring.length; i++) {
    const prev = out[out.length - 1];
    const curr = ring[i];
    if (curr[0] !== prev[0] || curr[1] !== prev[1]) {
      out.push(curr);
    }
  }
  return out;
}

function signedArea2(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += (x2 - x1) * (y2 + y1);
  }
  return -sum;
}

function orient(ax, ay, bx, by, cx, cy) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function onSegment(ax, ay, bx, by, px, py) {
  return (
    px >= Math.min(ax, bx) &&
    px <= Math.max(ax, bx) &&
    py >= Math.min(ay, by) &&
    py <= Math.max(ay, by)
  );
}

function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const o1 = orient(ax, ay, bx, by, cx, cy);
  const o2 = orient(ax, ay, bx, by, dx, dy);
  const o3 = orient(cx, cy, dx, dy, ax, ay);
  const o4 = orient(cx, cy, dx, dy, bx, by);

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }
  if (o1 === 0 && onSegment(ax, ay, bx, by, cx, cy)) return true;
  if (o2 === 0 && onSegment(ax, ay, bx, by, dx, dy)) return true;
  if (o3 === 0 && onSegment(cx, cy, dx, dy, ax, ay)) return true;
  if (o4 === 0 && onSegment(cx, cy, dx, dy, bx, by)) return true;
  return false;
}

function buildSortedSegments(ring) {
  const n = ring.length - 1;
  const segs = new Array(n);
  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[i + 1];
    segs[i] = {
      i,
      ax,
      ay,
      bx,
      by,
      minX: ax < bx ? ax : bx,
      maxX: ax > bx ? ax : bx,
      minY: ay < by ? ay : by,
      maxY: ay > by ? ay : by
    };
  }
  segs.sort((u, v) => u.minX - v.minX);
  return segs;
}

function ringSelfIntersects(rawRing) {
  const ring = normalizeRing(rawRing);
  if (ring.length < 4) return true;
  const n = ring.length - 1;

  for (let i = 0; i < n; i++) {
    const prev = ring[(i - 1 + n) % n];
    const curr = ring[i];
    const next = ring[(i + 1) % n];
    const ux = prev[0] - curr[0];
    const uy = prev[1] - curr[1];
    const vx = next[0] - curr[0];
    const vy = next[1] - curr[1];
    if (ux * vy - uy * vx === 0 && ux * vx + uy * vy > 0) {
      return true;
    }
  }

  const segs = buildSortedSegments(ring);
  for (let p = 0; p < n; p++) {
    const s1 = segs[p];
    for (let q = p + 1; q < n; q++) {
      const s2 = segs[q];
      if (s2.minX > s1.maxX) break;
      if (s1.maxY < s2.minY || s2.maxY < s1.minY) continue;
      const diff = Math.abs(s1.i - s2.i);
      if (diff <= 1 || diff === n - 1) continue;
      if (segmentsIntersect(s1.ax, s1.ay, s1.bx, s1.by, s2.ax, s2.ay, s2.bx, s2.by)) {
        return true;
      }
    }
  }
  return false;
}

function validateCollectionGeometry(code, collection) {
  const seenGeometries = new Set();

  for (let fi = 0; fi < collection.features.length; fi++) {
    const feature = collection.features[fi];
    const cdBairro = feature.properties?.cd_bairro ?? String(fi);
    const { geometry } = feature;
    assert.ok(geometry, `${code} (${cdBairro}) com geometria ausente`);
    assert.ok(
      geometry.type === "Polygon" || geometry.type === "MultiPolygon",
      `${code} (${cdBairro}) com tipo inválido: ${geometry.type}`
    );

    const geomKey = JSON.stringify(geometry);
    assert.equal(
      seenGeometries.has(geomKey),
      false,
      `${code} (${cdBairro}) com geometria duplicada`
    );
    seenGeometries.add(geomKey);

    const polygons =
      geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    assert.ok(polygons.length > 0, `${code} (${cdBairro}) sem polígonos`);

    for (const polygon of polygons) {
      assert.ok(Array.isArray(polygon) && polygon.length > 0, `${code} (${cdBairro}) sem anéis`);
      for (let ri = 0; ri < polygon.length; ri++) {
        const ring = polygon[ri];
        assert.ok(Array.isArray(ring) && ring.length >= 4, `${code} (${cdBairro}) com anel curto`);
        const first = ring[0];
        const last = ring[ring.length - 1];
        assert.equal(first[0], last[0], `${code} (${cdBairro}) com anel aberto na longitude`);
        assert.equal(first[1], last[1], `${code} (${cdBairro}) com anel aberto na latitude`);

        for (const position of ring) {
          const [lon, lat] = position;
          assert.ok(
            Number.isFinite(lon) && Number.isFinite(lat),
            `${code} (${cdBairro}) com coordenada inválida`
          );
          assert.ok(
            lon >= -74 && lon <= -28.8 && lat >= -34 && lat <= 5.5,
            `${code} (${cdBairro}) com coordenada fora do Brasil: [${lon}, ${lat}]`
          );
        }

        const area = signedArea2(ring);
        if (ri === 0) {
          assert.ok(area > 0, `${code} (${cdBairro}) com anel externo em orientação inválida`);
        } else {
          assert.ok(area < 0, `${code} (${cdBairro}) com anel interno em orientação inválida`);
        }

        assert.equal(
          ringSelfIntersects(ring),
          false,
          `${code} (${cdBairro}) com autointerseção no anel ${ri}`
        );
      }
    }
  }
}

function validateReadmeCoverage(content, spec, dataIndex, expectedByUf, expectedMunicipios, expectedBairros) {
  const match = content.match(spec.coveragePattern);
  assert.ok(match, `${spec.file} sem frase de cobertura esperada`);
  const coveredFromText = parseIntLocalized(match[1], spec.separator);
  const totalCitiesFromText = parseIntLocalized(match[2], spec.separator);
  const neighborhoodsFromText = parseIntLocalized(match[3], spec.separator);

  assert.equal(coveredFromText, expectedMunicipios, `${spec.file}: total de municípios cobertos divergente na frase`);
  assert.equal(totalCitiesFromText, 5570, `${spec.file}: universo do Censo 2022 deve ser 5570`);
  assert.equal(neighborhoodsFromText, expectedBairros, `${spec.file}: total de bairros divergente na frase`);

  for (const [code, name] of absentCapitals) {
    assert.equal(Object.hasOwn(dataIndex, code), false, `${name} (${code}) não deveria estar no index.json`);
    assert.ok(content.includes(name), `${spec.file} não cita ${name}`);
    assert.ok(content.includes(code), `${spec.file} não cita ${name} (${code})`);
  }

  const parsed = parseReadmeCoverage(content, spec.separator);
  assert.equal(parsed.rows.size, allUfs.length, `${spec.file} sem todas as 27 UFs`);
  for (const uf of allUfs) {
    assert.deepEqual(
      parsed.rows.get(uf),
      expectedByUf.get(uf),
      `${spec.file} com cobertura divergente para ${uf}`
    );
  }
  assert.deepEqual(parsed.total, {
    municipios: expectedMunicipios,
    bairros: expectedBairros
  });
}

function readExportedJson(specifier) {
  const resolved = import.meta.resolve(specifier);
  const filePath = fileURLToPath(resolved);
  return {
    filePath,
    data: JSON.parse(fs.readFileSync(filePath, "utf8"))
  };
}

function getNpmPackFiles(cwd) {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "br-geojson-npm-cache-"));
  try {
    const output = execFileSync(
      "npm",
      ["pack", "--dry-run", "--json", "--cache", cacheDir],
      {
        cwd,
        encoding: "utf8",
        env: { ...process.env, NPM_CONFIG_UPDATE_NOTIFIER: "false" },
        maxBuffer: 16 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"]
      }
    );
    const parsed = JSON.parse(output);
    assert.ok(Array.isArray(parsed) && parsed.length === 1, "saída inesperada de npm pack --dry-run --json");
    assert.ok(Array.isArray(parsed[0].files), "lista de arquivos ausente em npm pack --dry-run --json");
    return parsed[0].files.map((item) => item.path).sort();
  } finally {
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
}

function validateNotice(noticeContent) {
  assert.ok(noticeContent.includes(licenseUrl), "NOTICE sem link legal da CC BY 4.0");
  assert.ok(noticeContent.includes(technicalNoteUrl), "NOTICE sem link da nota técnica do IBGE");
  assert.ok(noticeContent.includes(censusMeshDocUrl), "NOTICE sem link da documentação da malha de setores");
  assert.ok(noticeContent.includes("page 57"), "NOTICE sem menção em inglês à page 57");
  assert.ok(noticeContent.includes("página 57"), "NOTICE sem menção em português à página 57");
  assert.ok(noticeContent.includes(noOwnLicenseEn), "NOTICE sem ressalva em inglês de ausência de licença própria");
  assert.ok(noticeContent.includes(readingPhraseEn), "NOTICE sem aviso em inglês de leitura deste projeto");
  assert.ok(noticeContent.includes(noOwnLicensePt), "NOTICE sem ressalva em português de ausência de licença própria");
  assert.ok(noticeContent.includes(readingPhrasePt), "NOTICE sem aviso em português de leitura deste projeto");
  assert.ok(noticeContent.includes("when sharing"), "NOTICE sem regra em inglês para compartilhar");
  assert.ok(noticeContent.includes("ao compartilhar"), "NOTICE sem regra em português para compartilhar");
  assert.equal(noticeContent.includes("reusing"), false, "NOTICE ainda exige crédito ao reutilizar (inglês)");
  assert.equal(noticeContent.includes("reutilizar"), false, "NOTICE ainda exige crédito ao reutilizar");
  assert.equal(noticeContent.includes("adaptados para GeoJSON"), false, "NOTICE ainda usa adaptados para GeoJSON");
  assert.ok(noticeContent.includes(attributionEn), "NOTICE sem linha de crédito em inglês");
  assert.ok(noticeContent.includes(attributionPt), "NOTICE sem linha de crédito em português");

  const requiredTerms = [
    "MultiPolygon",
    "391",
    "district",
    "subdistrict",
    "regions",
    "distrito",
    "subdistrito",
    "regiões",
    "hc-key",
    "state abbreviation",
    "sigla da UF"
  ];
  for (const term of requiredTerms) {
    assert.ok(noticeContent.includes(term), `NOTICE sem termo de modificação: ${term}`);
  }
}

function validatePackageDistribution(pkg, packedList) {
  assert.equal(pkg.license, "CC-BY-4.0", `license esperada CC-BY-4.0, obtida ${pkg.license}`);
  assert.equal(pkg.engines?.node, ">=20.10", `engines.node esperado >=20.10, obtido ${pkg.engines?.node}`);
  assert.equal(pkg.repository?.url, "git+https://github.com/henriquemalvar/br-geojson-bairros.git", "repository incorreto no package.json");
  assert.equal(pkg.dependencies, undefined, "pacote não deve ter dependencies");
  assert.equal(pkg.devDependencies, undefined, "pacote não deve ter devDependencies");
  assert.ok(Array.isArray(pkg.files), "package.json sem array files");

  const packed = new Set(packedList);
  for (const required of ["package.json", "data/index.json", "LICENSE", "NOTICE", "README.md", "README.pt-BR.md"]) {
    assert.ok(packed.has(required), `${required} ausente do pacote`);
  }

  for (const item of packedList) {
    assert.equal(item.startsWith("exemplo/"), false, `exemplo/ não deve ir no pacote: ${item}`);
    assert.equal(item.startsWith("test/"), false, `test/ não deve ir no pacote: ${item}`);
    assert.notEqual(item, "validar_geometria.py", "validar_geometria.py não deve ir no pacote");
    assert.notEqual(item, ".revisao.md", ".revisao.md não deve ir no pacote");
  }

  const geojsonFiles = packedList.filter((item) => item.startsWith("data/bairros/") && item.endsWith(".geojson"));
  assert.equal(geojsonFiles.length, 895, `esperado 895 GeoJSONs no pacote, obtido ${geojsonFiles.length}`);
  assert.equal(packedList.length, 901, `esperado 901 arquivos no pacote, obtido ${packedList.length}`);
}

function makeSquareFeature(cdBairro, minX, minY, maxX, maxY, uf = "MG", codigo = "3106200", municipio = "Teste") {
  return {
    type: "Feature",
    id: cdBairro,
    properties: {
      cd_bairro: cdBairro,
      nome: `Bairro ${cdBairro}`,
      cd_geocmu: codigo,
      municipio,
      uf,
      "hc-key": `br-${uf.toLowerCase()}-${cdBairro}`
    },
    geometry: {
      type: "Polygon",
      coordinates: [[
        [minX, minY],
        [maxX, minY],
        [maxX, maxY],
        [minX, maxY],
        [minX, minY]
      ]]
    }
  };
}

function createMockElement(tagName) {
  const listeners = new Map();
  const attributes = new Map();
  const classSet = new Set();
  const children = [];
  let text = "";

  return {
    tagName,
    value: "",
    disabled: false,
    dataset: {},
    children,
    classList: {
      add(name) {
        classSet.add(name);
      },
      remove(name) {
        classSet.delete(name);
      },
      contains(name) {
        return classSet.has(name);
      }
    },
    get textContent() {
      return text;
    },
    set textContent(next) {
      text = String(next);
      if (text === "") {
        children.length = 0;
      }
    },
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    getAttribute(name) {
      return attributes.get(name);
    },
    appendChild(child) {
      if (child && child.isFragment) {
        children.push(...child.children);
        child.children.length = 0;
      } else {
        children.push(child);
      }
      return child;
    },
    addEventListener(type, handler) {
      if (!listeners.has(type)) {
        listeners.set(type, []);
      }
      listeners.get(type).push(handler);
    },
    dispatchEvent(event) {
      const handlers = listeners.get(event.type) || [];
      for (const handler of handlers) {
        handler(event);
      }
    }
  };
}

function applyTagAttributes(element, html, tagName, id) {
  const pattern = new RegExp(`<${tagName}\\b([^>]*\\bid="${id}"[^>]*)>`);
  const match = html.match(pattern);
  assert.ok(match, `tag <${tagName} id="${id}"> ausente em exemplo/index.html`);
  const attrs = match[1];
  const attrPattern = /([a-zA-Z0-9:-]+)(?:="([^"]*)")?/g;
  for (const attrMatch of attrs.matchAll(attrPattern)) {
    const name = attrMatch[1];
    const value = attrMatch[2] ?? "";
    if (name === "disabled") {
      element.disabled = true;
    } else {
      element.setAttribute(name, value);
    }
  }
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mountExampleApp(fetchImpl) {
  const html = fs.readFileSync(exampleHtmlPath, "utf8");
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "exemplo/index.html sem bloco <script>");

  const selectEl = createMockElement("select");
  applyTagAttributes(selectEl, html, "select", "cidade");
  const loadingOption = createMockElement("option");
  loadingOption.textContent = "Carregando lista...";
  selectEl.appendChild(loadingOption);

  const infoEl = createMockElement("output");
  applyTagAttributes(infoEl, html, "output", "info");

  const svgEl = createMockElement("svg");
  applyTagAttributes(svgEl, html, "svg", "mapa");

  const elements = new Map([
    ["cidade", selectEl],
    ["info", infoEl],
    ["mapa", svgEl]
  ]);

  const sandbox = {
    document: {
      getElementById(id) {
        return elements.get(id) ?? null;
      },
      createElement(tag) {
        return createMockElement(tag);
      },
      createElementNS(_ns, tag) {
        return createMockElement(tag);
      },
      createDocumentFragment() {
        return {
          isFragment: true,
          children: [],
          appendChild(child) {
            this.children.push(child);
          }
        };
      }
    },
    fetch: fetchImpl,
    AbortController
  };

  vm.runInNewContext(scriptMatch[1], sandbox);
  return { selectEl, infoEl, svgEl };
}

async function flushMicrotasks() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
}

function relativeLuminance(hex) {
  const channels = [1, 3, 5].map((idx) => {
    const c = parseInt(hex.slice(idx, idx + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test("índice e arquivos batem", () => {
  for (const file of files) {
    assert.match(file, /^\d{7}\.geojson$/, `Nome de arquivo inválido: ${file}`);
  }
  const indexKeys = Object.keys(index).sort();
  const fileKeys = files.map((file) => file.replace(/\.geojson$/, "")).sort();
  assert.deepEqual(indexKeys, fileKeys);
});

test("metadados completos e consistentes em todo o pacote", () => {
  validateMetadata(index, collections);
});

test("validação de metadados rejeita defeitos simulados em memória", () => {
  const sampleCode = "1100114";
  const makeCase = () => ({
    idx: { [sampleCode]: structuredClone(index[sampleCode]) },
    cols: new Map([[sampleCode, structuredClone(collections.get(sampleCode))]])
  });

  const badType = makeCase();
  badType.cols.get(sampleCode).features[0].type = "Outra";
  assert.throws(() => validateMetadata(badType.idx, badType.cols), /feature\.type inválido/);

  const badId = makeCase();
  badId.cols.get(sampleCode).features[0].id = "0";
  assert.throws(() => validateMetadata(badId.idx, badId.cols), /feature\.id 0 diferente/);

  const badCdBairroFormat = makeCase();
  const nonNumericCode = `${sampleCode}00X`;
  const badFormatFeature = badCdBairroFormat.cols.get(sampleCode).features[0];
  badFormatFeature.properties.cd_bairro = nonNumericCode;
  badFormatFeature.id = nonNumericCode;
  badFormatFeature.properties["hc-key"] = `br-${badFormatFeature.properties.uf.toLowerCase()}-${nonNumericCode}`;
  assert.throws(() => validateMetadata(badCdBairroFormat.idx, badCdBairroFormat.cols), /cd_bairro inválido/);

  const badCdBairroPrefix = makeCase();
  const wrongPrefixCode = "9999999001";
  const badPrefixFeature = badCdBairroPrefix.cols.get(sampleCode).features[0];
  badPrefixFeature.properties.cd_bairro = wrongPrefixCode;
  badPrefixFeature.id = wrongPrefixCode;
  badPrefixFeature.properties["hc-key"] = `br-${badPrefixFeature.properties.uf.toLowerCase()}-${wrongPrefixCode}`;
  assert.throws(() => validateMetadata(badCdBairroPrefix.idx, badCdBairroPrefix.cols), /não começa com/);

  const badHcKey = makeCase();
  badHcKey.cols.get(sampleCode).features[0].properties["hc-key"] = "errada";
  assert.throws(() => validateMetadata(badHcKey.idx, badHcKey.cols), /hc-key errada/);

  const missingFonte = makeCase();
  delete missingFonte.idx[sampleCode].fonte;
  assert.throws(() => validateMetadata(missingFonte.idx, missingFonte.cols), /fonte inválida/);

  const duplicateCdBairro = makeCase();
  const originalFeature = duplicateCdBairro.cols.get(sampleCode).features[0];
  duplicateCdBairro.cols.get(sampleCode).features.push(structuredClone(originalFeature));
  duplicateCdBairro.idx[sampleCode].total += 1;
  assert.throws(() => validateMetadata(duplicateCdBairro.idx, duplicateCdBairro.cols), /cd_bairro duplicado/);
});

test("estrutura geométrica, limites, orientação RFC 7946 e anéis sem autointerseção", () => {
  for (const [code, collection] of collections) {
    validateCollectionGeometry(code, collection);
  }
});

test("validação geométrica em JS rejeita defeitos simulados em memória", () => {
  const selfIntersecting = {
    type: "FeatureCollection",
    features: [{
      ...makeSquareFeature("3106200001", -44, -20, -43.8, -19.8),
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-44, -20],
          [-43.8, -20],
          [-43.9, -19.8],
          [-43.85, -19.8],
          [-44, -20]
        ]]
      }
    }]
  };
  assert.ok(signedArea2(selfIntersecting.features[0].geometry.coordinates[0]) > 0);
  assert.throws(() => validateCollectionGeometry("3106200", selfIntersecting), /autointerseção/);

  const invertedOuter = {
    type: "FeatureCollection",
    features: [{
      ...makeSquareFeature("3106200001", -44, -20, -43.9, -19.9),
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-44, -20],
          [-44, -19.9],
          [-43.9, -19.9],
          [-43.9, -20],
          [-44, -20]
        ]]
      }
    }]
  };
  assert.throws(() => validateCollectionGeometry("3106200", invertedOuter), /anel externo em orientação inválida/);

  const invertedHole = {
    type: "FeatureCollection",
    features: [{
      ...makeSquareFeature("3106200001", -44, -20, -43.9, -19.9),
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-44, -20],
            [-43.9, -20],
            [-43.9, -19.9],
            [-44, -19.9],
            [-44, -20]
          ],
          [
            [-43.98, -19.98],
            [-43.92, -19.98],
            [-43.92, -19.92],
            [-43.98, -19.92],
            [-43.98, -19.98]
          ]
        ]
      }
    }]
  };
  assert.throws(() => validateCollectionGeometry("3106200", invertedHole), /anel interno em orientação inválida/);

  const duplicated = {
    type: "FeatureCollection",
    features: [
      makeSquareFeature("3106200001", -44, -20, -43.9, -19.9),
      makeSquareFeature("3106200002", -44, -20, -43.9, -19.9)
    ]
  };
  assert.throws(() => validateCollectionGeometry("3106200", duplicated), /geometria duplicada/);

  const openRing = {
    type: "FeatureCollection",
    features: [{
      ...makeSquareFeature("3106200001", -44, -20, -43.9, -19.9),
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-44, -20],
          [-43.9, -20],
          [-43.9, -19.9],
          [-44, -19.9],
          [-44, -19.999]
        ]]
      }
    }]
  };
  assert.throws(() => validateCollectionGeometry("3106200", openRing), /anel aberto/);

  const outOfBounds = {
    type: "FeatureCollection",
    features: [makeSquareFeature("3106200001", -20, -20, -19.9, -19.9)]
  };
  assert.throws(() => validateCollectionGeometry("3106200", outOfBounds), /fora do Brasil/);
});

test("cobertura, licença e requisitos dos READMEs batem com os dados", () => {
  const expectedByUf = computeCoverageByUf(index);
  const expectedMunicipios = Object.keys(index).length;
  const expectedBairros = Object.values(index).reduce((sum, item) => sum + item.total, 0);

  for (const spec of readmeSpecs) {
    const content = fs.readFileSync(path.join(rootDir, spec.file), "utf8");
    validateReadmeCoverage(content, spec, index, expectedByUf, expectedMunicipios, expectedBairros);
    assert.ok(content.includes("CC BY 4.0"), `${spec.file} não cita CC BY 4.0`);
    assert.ok(content.includes(licenseUrl), `${spec.file} sem link legal da CC BY 4.0`);
    assert.ok(content.includes("[LICENSE](LICENSE)"), `${spec.file} sem link para LICENSE`);
    assert.ok(content.includes("[NOTICE](NOTICE)"), `${spec.file} sem link para NOTICE`);
    assert.ok(content.includes(technicalNoteUrl), `${spec.file} sem link da nota técnica do IBGE`);
    assert.ok(content.includes(censusMeshDocUrl), `${spec.file} sem link da documentação da malha de setores`);
    assert.ok(content.includes(spec.pageRef), `${spec.file} sem menção à página 57`);
    assert.ok(content.includes(spec.noOwnLicensePhrase), `${spec.file} sem ressalva de ausência de licença própria`);
    assert.ok(content.includes(spec.readingPhrase), `${spec.file} sem aviso de leitura do projeto`);
    assert.ok(content.includes(spec.sharingPhrase), `${spec.file} sem restrição ao compartilhar`);
    assert.equal(content.includes(spec.forbiddenPhrase), false, `${spec.file} ainda exige crédito ao reutilizar`);
    if (spec.forbiddenAttribution) {
      assert.equal(content.includes(spec.forbiddenAttribution), false, `${spec.file} ainda usa ${spec.forbiddenAttribution}`);
    }
    assert.ok(content.includes(spec.attribution), `${spec.file} sem linha de crédito completa`);
    assert.ok(content.includes("20.10"), `${spec.file} sem versão mínima Node 20.10`);
    assert.ok(content.includes(spec.validationCmd), `${spec.file} sem comando ${spec.validationCmd}`);
    assert.ok(content.includes(spec.shapelyRef), `${spec.file} sem menção a ${spec.shapelyRef}`);
    assert.ok(content.includes(spec.notInstalledPhrase), `${spec.file} sem aviso de que validação não vem no pacote`);
    for (const term of spec.modificationTerms) {
      assert.ok(content.includes(term), `${spec.file} sem termo de modificação: ${term}`);
    }
  }

  const noticeContent = fs.readFileSync(path.join(rootDir, "NOTICE"), "utf8");
  validateNotice(noticeContent);
});

test("validação do NOTICE falha em cópia temporária se a ressalva sair em inglês ou português", () => {
  const original = fs.readFileSync(path.join(rootDir, "NOTICE"), "utf8");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "br-geojson-notice-"));
  try {
    const cases = [
      {
        name: "sem-frase-licenca-propria-en",
        content: original.replace(noOwnLicenseEn, ""),
        error: /ressalva em inglês de ausência de licença própria/
      },
      {
        name: "sem-frase-leitura-en",
        content: original.replace(readingPhraseEn, ""),
        error: /aviso em inglês de leitura deste projeto/
      },
      {
        name: "sem-frase-licenca-propria-pt",
        content: original.replace(noOwnLicensePt, ""),
        error: /ressalva em português de ausência de licença própria/
      },
      {
        name: "sem-frase-leitura-pt",
        content: original.replace(readingPhrasePt, ""),
        error: /aviso em português de leitura deste projeto/
      },
      {
        name: "sem-paragrafo-en",
        content: original.replace(/Note on IBGE licensing \(English\):[\s\S]*?\n\n/, ""),
        error: /page 57|ressalva em inglês/
      },
      {
        name: "sem-paragrafo-pt",
        content: original.replace(/Nota sobre o licenciamento do IBGE \(Português\):[\s\S]*?\n\n/, ""),
        error: /página 57|ressalva em português/
      }
    ];

    for (const item of cases) {
      const tempNoticePath = path.join(tmpDir, `${item.name}.NOTICE`);
      fs.writeFileSync(tempNoticePath, item.content, "utf8");
      const loaded = fs.readFileSync(tempNoticePath, "utf8");
      assert.throws(() => validateNotice(loaded), item.error, item.name);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("validação dos READMEs rejeita números errados e separador incompatível", () => {
  const expectedByUf = computeCoverageByUf(index);
  const expectedMunicipios = Object.keys(index).length;
  const expectedBairros = Object.values(index).reduce((sum, item) => sum + item.total, 0);

  const enSpec = readmeSpecs[0];
  const enContent = fs.readFileSync(path.join(rootDir, enSpec.file), "utf8");
  const badEnMunicipios = enContent.replace("**895**", "**894**");
  assert.throws(
    () => validateReadmeCoverage(badEnMunicipios, enSpec, index, expectedByUf, expectedMunicipios, expectedBairros),
    /total de municípios cobertos divergente/
  );

  const badEnBairros = enContent.replace("**17,575**", "**17,500**");
  assert.throws(
    () => validateReadmeCoverage(badEnBairros, enSpec, index, expectedByUf, expectedMunicipios, expectedBairros),
    /total de bairros divergente/
  );

  const badEnUniverse = enContent.replace("**5,570**", "**5,571**");
  assert.throws(
    () => validateReadmeCoverage(badEnUniverse, enSpec, index, expectedByUf, expectedMunicipios, expectedBairros),
    /universo do Censo 2022/
  );

  const ptSpec = readmeSpecs[1];
  const ptContent = fs.readFileSync(path.join(rootDir, ptSpec.file), "utf8");
  const badPtUniverse = ptContent.replace("**5.570**", "**5.571**");
  assert.throws(
    () => validateReadmeCoverage(badPtUniverse, ptSpec, index, expectedByUf, expectedMunicipios, expectedBairros),
    /universo do Censo 2022/
  );

  assert.throws(() => parseIntLocalized("17,575", "."), /Número inválido/);
});

test("LICENSE contém o texto oficial da CC BY 4.0 e npm pack inclui LICENSE e NOTICE", () => {
  const license = fs.readFileSync(path.join(rootDir, "LICENSE"));
  assert.ok(license.toString("utf8").startsWith("Attribution 4.0 International\n\n"), "Início do LICENSE incorreto");
  assert.equal(
    createHash("sha256").update(license).digest("hex"),
    "9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411",
    "SHA-256 do LICENSE difere do texto oficial da CC BY 4.0"
  );
  for (const file of ["LICENSE", "NOTICE"]) {
    assert.ok(packageJson.files.includes(file), `${file} ausente de files no package.json`);
  }
  validatePackageDistribution(packageJson, getNpmPackFiles(rootDir));
});

test("exports abrem arquivos válidos e a validação rejeita main fora de files", () => {
  const resolvedIndex = readExportedJson("br-geojson-bairros/data/index.json");
  assert.equal(resolvedIndex.filePath, indexPath);
  assert.equal(resolvedIndex.data["3106200"].nome, "Belo Horizonte");
  assert.equal(resolvedIndex.data["3106200"].total, 476);
  assert.equal(resolvedIndex.data["3106200"].fonte, "IBGE - Censo 2022");

  const resolvedBh = readExportedJson("br-geojson-bairros/data/bairros/3106200.geojson");
  assert.equal(resolvedBh.filePath, path.join(bairrosDir, "3106200.geojson"));
  assert.equal(resolvedBh.data.type, "FeatureCollection");
  assert.equal(resolvedBh.data.features.length, 476);
  const santaInes = resolvedBh.data.features.find((f) => f.id === "3106200001");
  assert.ok(santaInes, "Santa Inês (3106200001) ausente");
  assert.equal(santaInes.properties.nome, "Santa Inês");
  assert.equal(santaInes.properties["hc-key"], "br-mg-3106200001");

  assert.throws(
    () => readExportedJson("br-geojson-bairros/data/bairros/3550308.geojson"),
    { code: "ENOENT" }
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "br-geojson-pack-main-"));
  try {
    const tmpPkg = { ...packageJson, main: "exemplo/index.html" };
    fs.writeFileSync(path.join(tmpDir, "package.json"), JSON.stringify(tmpPkg, null, 2));
    fs.mkdirSync(path.join(tmpDir, "exemplo"));
    fs.writeFileSync(path.join(tmpDir, "exemplo", "index.html"), "<!DOCTYPE html>");
    fs.writeFileSync(path.join(tmpDir, "LICENSE"), "");
    fs.writeFileSync(path.join(tmpDir, "NOTICE"), "");
    fs.writeFileSync(path.join(tmpDir, "README.md"), "");
    fs.writeFileSync(path.join(tmpDir, "README.pt-BR.md"), "");
    fs.mkdirSync(path.join(tmpDir, "data"));
    fs.writeFileSync(path.join(tmpDir, "data", "index.json"), "{}");

    const leakedPack = getNpmPackFiles(tmpDir);
    assert.ok(leakedPack.includes("exemplo/index.html"), "npm pack não incluiu main fora de files");
    assert.throws(
      () => validatePackageDistribution(tmpPkg, leakedPack),
      /exemplo\/ não deve ir no pacote/
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("página de exemplo limpa o mapa ao trocar e ignora respostas e erros fora de ordem", async () => {
  const miniIndex = {
    "1100015": index["1100015"],
    "1100114": index["1100114"],
    "2607208": index["2607208"]
  };
  const altaData = collections.get("1100015");
  const jaruData = collections.get("1100114");
  const ipojucaData = collections.get("2607208");

  const pending = [];
  const fetchMock = (url, options = {}) => {
    if (url === "../data/index.json") {
      return Promise.resolve({ ok: true, json: async () => miniIndex });
    }
    const deferred = createDeferred();
    pending.push({ url, signal: options.signal, deferred });
    return deferred.promise;
  };

  const { selectEl, infoEl, svgEl } = mountExampleApp(fetchMock);
  await flushMicrotasks();

  assert.equal(selectEl.value, "1100015");
  assert.equal(pending.length, 1);

  selectEl.value = "2607208";
  selectEl.dispatchEvent({ type: "change" });
  await flushMicrotasks();
  assert.equal(pending[0].signal.aborted, true);

  pending[1].deferred.resolve({ ok: true, json: async () => ipojucaData });
  await flushMicrotasks();
  assert.equal(svgEl.children.length, ipojucaData.features.length);
  svgEl.children[0].dispatchEvent({ type: "click" });
  assert.equal(svgEl.children[0].getAttribute("aria-pressed"), "true");

  selectEl.value = "1100114";
  selectEl.dispatchEvent({ type: "change" });
  assert.equal(svgEl.children.length, 0);
  await flushMicrotasks();
  assert.equal(svgEl.children.length, 0);

  pending[2].deferred.resolve({ ok: true, json: async () => jaruData });
  await flushMicrotasks();
  assert.equal(svgEl.children.length, 1);
  assert.equal(svgEl.children[0].dataset.cdBairro, "1100114001");

  pending[0].deferred.resolve({ ok: true, json: async () => altaData });
  await flushMicrotasks();
  assert.equal(svgEl.children.length, 1);
  assert.equal(svgEl.children[0].dataset.cdBairro, "1100114001");
  assert.equal(infoEl.classList.contains("erro"), false);

  selectEl.value = "1100015";
  selectEl.dispatchEvent({ type: "change" });
  selectEl.value = "1100114";
  selectEl.dispatchEvent({ type: "change" });
  await flushMicrotasks();

  const staleAlta = pending[3];
  const freshJaru = pending[4];
  assert.equal(staleAlta.signal.aborted, true);

  freshJaru.deferred.resolve({ ok: true, json: async () => jaruData });
  await flushMicrotasks();
  staleAlta.deferred.resolve({ ok: false, status: 500, json: async () => ({}) });
  await flushMicrotasks();

  assert.equal(svgEl.children.length, 1);
  assert.equal(svgEl.children[0].dataset.cdBairro, "1100114001");
  assert.equal(infoEl.classList.contains("erro"), false);
});

test("página de exemplo tem semântica acessível, contraste, erro, tecla repetida e singular corretos", async () => {
  const html = fs.readFileSync(exampleHtmlPath, "utf8");
  const darkBlock = html.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?:root\s*\{([\s\S]*?)\}/);
  assert.ok(darkBlock, "bloco de tema escuro ausente");
  const darkSurface = darkBlock[1].match(/--surface:\s*(#[0-9a-fA-F]{6})/);
  const darkError = darkBlock[1].match(/--error:\s*(#[0-9a-fA-F]{6})/);
  assert.ok(darkSurface && darkError, "variáveis de cor do tema escuro ausentes");
  assert.ok(
    contrastRatio(darkError[1], darkSurface[1]) >= 4.5,
    `contraste insuficiente no tema escuro: ${contrastRatio(darkError[1], darkSurface[1]).toFixed(2)}`
  );

  const miniIndex = {
    "1100114": index["1100114"],
    "2607208": index["2607208"],
    "1100015": index["1100015"]
  };
  const fetchMock = async (url) => {
    if (url === "../data/index.json") {
      return { ok: true, json: async () => miniIndex };
    }
    if (url === "../data/bairros/1100114.geojson") {
      return { ok: true, json: async () => collections.get("1100114") };
    }
    if (url === "../data/bairros/2607208.geojson") {
      return { ok: true, json: async () => collections.get("2607208") };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const { selectEl, infoEl, svgEl } = mountExampleApp(fetchMock);
  await flushMicrotasks();

  assert.equal(svgEl.getAttribute("role"), "group");
  const jaruOption = selectEl.children.find((option) => option.value === "1100114");
  assert.ok(jaruOption.textContent.includes("1 bairro"));
  assert.equal(jaruOption.textContent.includes("1 bairros"), false);

  selectEl.value = "1100114";
  selectEl.dispatchEvent({ type: "change" });
  await flushMicrotasks();
  assert.ok(infoEl.textContent.includes("1 bairro"));
  assert.equal(infoEl.textContent.includes("1 bairros"), false);
  assert.ok(svgEl.getAttribute("aria-label").includes("1 bairro"));

  selectEl.value = "2607208";
  selectEl.dispatchEvent({ type: "change" });
  await flushMicrotasks();

  const centros = svgEl.children.filter((el) => el.dataset.nome === "Centro");
  assert.equal(centros.length, 2);
  assert.notEqual(centros[0].getAttribute("aria-label"), centros[1].getAttribute("aria-label"));
  assert.ok(centros[0].getAttribute("aria-label").includes(centros[0].dataset.cdBairro));
  assert.ok(centros[1].getAttribute("aria-label").includes(centros[1].dataset.cdBairro));

  centros[0].dispatchEvent({ type: "click" });
  assert.equal(centros[0].getAttribute("aria-pressed"), "true");
  assert.equal(centros[0].classList.contains("selecionado"), true);
  assert.ok(infoEl.textContent.includes(centros[0].dataset.cdBairro));

  let prevented = false;
  centros[1].dispatchEvent({
    type: "keydown",
    key: " ",
    repeat: false,
    preventDefault() {
      prevented = true;
    }
  });
  assert.equal(prevented, true);
  assert.equal(centros[0].getAttribute("aria-pressed"), "false");
  assert.equal(centros[1].getAttribute("aria-pressed"), "true");

  let repeatSpacePrevented = false;
  centros[1].dispatchEvent({
    type: "keydown",
    key: " ",
    repeat: true,
    preventDefault() {
      repeatSpacePrevented = true;
    }
  });
  assert.equal(repeatSpacePrevented, true);
  assert.equal(centros[1].getAttribute("aria-pressed"), "true");
  assert.equal(centros[1].classList.contains("selecionado"), true);

  let repeatEnterPrevented = false;
  centros[1].dispatchEvent({
    type: "keydown",
    key: "Enter",
    repeat: true,
    preventDefault() {
      repeatEnterPrevented = true;
    }
  });
  assert.equal(repeatEnterPrevented, true);
  assert.equal(centros[1].getAttribute("aria-pressed"), "true");
  assert.equal(centros[1].classList.contains("selecionado"), true);

  centros[1].dispatchEvent({
    type: "keydown",
    key: "Enter",
    repeat: false,
    preventDefault() {}
  });
  assert.equal(centros[1].getAttribute("aria-pressed"), "false");
  assert.equal(centros[1].classList.contains("selecionado"), false);

  selectEl.value = "1100015";
  selectEl.dispatchEvent({ type: "change" });
  await flushMicrotasks();
  assert.equal(svgEl.children.length, 0);
  assert.equal(infoEl.classList.contains("erro"), true);
  assert.ok(svgEl.getAttribute("aria-label").startsWith("Erro ao carregar mapa"));

  const failingApp = mountExampleApp(async () => ({ ok: false, status: 500, json: async () => ({}) }));
  await flushMicrotasks();
  assert.equal(failingApp.selectEl.disabled, true);
  assert.equal(failingApp.selectEl.children[0].textContent, "Lista indisponível");
  assert.equal(failingApp.svgEl.getAttribute("aria-label"), "Mapa indisponível");
  assert.equal(failingApp.infoEl.classList.contains("erro"), true);
});
