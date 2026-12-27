import argparse
import itertools
import json
import shutil
import sqlite3
import tempfile
import urllib.request
from contextlib import closing
from operator import itemgetter
from pathlib import Path

import shapely

DATA = Path(__file__).resolve().parent / "data"
SOURCE = (
    "https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/"
    "malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/"
    "bairros/gpkg/BR/BR_bairros_CD2022.gpkg"
)
GPKG_HEADER_SIZE = 8
XY_ENVELOPE_SIZE = 32
SIRGAS_2000 = 4674
UFS = {
    "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO",
    "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL",
    "28": "SE", "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR",
    "42": "SC", "43": "RS", "50": "MS", "51": "MT", "52": "GO", "53": "DF",
}


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def read_polygon(blob):
    if blob[:4] != b"GP\x00\x03" or int.from_bytes(blob[4:8], "little") != SIRGAS_2000:
        raise ValueError("Cabeçalho GeoPackage inesperado para a malha do Censo 2022")
    return shapely.from_wkb(blob[GPKG_HEADER_SIZE + XY_ENVELOPE_SIZE:])


def build_feature(parts, uf):
    first = parts[0]
    code = first["CD_BAIRRO"]
    name = first["NM_BAIRRO"]
    city = first["CD_MUN"]
    if not name or len(code) != 10 or not code.isdigit() or not code.startswith(city):
        raise ValueError(f"Bairro inválido em {city}: {code} {name}")
    if any(row["NM_BAIRRO"] != name for row in parts):
        raise ValueError(f"Nomes conflitantes para o bairro {code}")

    polygons = [read_polygon(row["geom"]) for row in parts]
    geometry = polygons[0] if len(polygons) == 1 else shapely.MultiPolygon(polygons)
    geometry = shapely.transform(geometry, lambda coords: coords.round(6))
    if geometry.is_empty or not geometry.is_valid:
        raise ValueError(f"Geometria inválida em {code}: {shapely.is_valid_reason(geometry)}")

    return {
        "type": "Feature",
        "id": code,
        "properties": {
            "cd_bairro": code,
            "nome": name,
            "cd_geocmu": city,
            "municipio": first["NM_MUN"],
            "uf": uf,
            "hc-key": f"br-{uf.lower()}-{code}",
        },
        "geometry": shapely.orient_polygons(geometry).__geo_interface__,
    }


def build_bairros(source, output):
    index = {}
    with closing(sqlite3.connect(f"{source.resolve().as_uri()}?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute(
            "SELECT CD_MUN, NM_MUN, CD_BAIRRO, NM_BAIRRO, geom "
            "FROM BR_bairros_CD2022 ORDER BY CD_MUN, CD_BAIRRO, id"
        )
        for city, rows_by_city in itertools.groupby(rows, itemgetter("CD_MUN")):
            if len(city) != 7 or not city.isdigit():
                raise ValueError(f"Código de município inválido: {city}")
            uf = UFS[city[:2]]
            features = [
                build_feature(list(parts), uf)
                for _, parts in itertools.groupby(rows_by_city, itemgetter("CD_BAIRRO"))
            ]
            index[city] = {
                "nome": features[0]["properties"]["municipio"],
                "uf": uf,
                "total": len(features),
                "fonte": "IBGE - Censo 2022",
            }
            collection = {"type": "FeatureCollection", "features": features}
            save(output / "bairros" / f"{city}.geojson", collection)

    if not index:
        raise ValueError("Malha de bairros vazia")
    save(output / "index.json", index)
    print(f"{sum(m['total'] for m in index.values())} bairros em {len(index)} municípios")


def main():
    parser = argparse.ArgumentParser(description="Gera os bairros do Censo 2022 por município")
    parser.add_argument("--gpkg", type=Path, help="GeoPackage do IBGE já baixado")
    parser.add_argument("--saida", type=Path, default=DATA, help="Pasta de saída")
    args = parser.parse_args()
    if args.gpkg:
        build_bairros(args.gpkg, args.saida)
        return

    with tempfile.TemporaryDirectory() as directory:
        source = Path(directory) / "BR_bairros_CD2022.gpkg"
        with urllib.request.urlopen(SOURCE, timeout=120) as response, source.open("wb") as target:
            shutil.copyfileobj(response, target)
        build_bairros(source, args.saida)


if __name__ == "__main__":
    main()
