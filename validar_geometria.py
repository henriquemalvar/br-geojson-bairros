import argparse
import json
import math
import pathlib
import sys

import shapely
from shapely import STRtree, is_ccw, is_valid, is_valid_reason
from shapely.geometry import Polygon, shape


MIN_LON = -74.0
MAX_LON = -28.8
MIN_LAT = -34.0
MAX_LAT = 5.5


def verificar_shapely():
    partes = shapely.__version__.split(".")
    try:
        major = int(partes[0])
    except ValueError:
        major = 0
    if major < 2:
        raise RuntimeError(f"Shapely 2+ obrigatório, encontrado {shapely.__version__}")


def validar_anel_coordenadas(anel, contexto, erros):
    if not isinstance(anel, list) or len(anel) < 4:
        erros.append(f"{contexto}: anel com menos de 4 posições")
        return False

    primeiro = anel[0]
    ultimo = anel[-1]
    if not isinstance(primeiro, list) or not isinstance(ultimo, list) or len(primeiro) < 2 or len(ultimo) < 2:
        erros.append(f"{contexto}: posição inválida no anel")
        return False

    if primeiro[0] != ultimo[0] or primeiro[1] != ultimo[1]:
        erros.append(f"{contexto}: anel aberto")
        return False

    valido = True
    for pos in anel:
        if not isinstance(pos, list) or len(pos) < 2:
            erros.append(f"{contexto}: posição inválida no anel")
            valido = False
            continue
        lon, lat = pos[0], pos[1]
        if (
            isinstance(lon, bool)
            or isinstance(lat, bool)
            or not isinstance(lon, (int, float))
            or not isinstance(lat, (int, float))
            or not math.isfinite(lon)
            or not math.isfinite(lat)
        ):
            erros.append(f"{contexto}: coordenada não finita")
            valido = False
            continue
        if lon < MIN_LON or lon > MAX_LON or lat < MIN_LAT or lat > MAX_LAT:
            erros.append(f"{contexto}: coordenada fora do Brasil [{lon}, {lat}]")
            valido = False

    return valido


def validar_estrutura_geometria(geometria, contexto, erros):
    if not isinstance(geometria, dict):
        erros.append(f"{contexto}: geometria ausente ou inválida")
        return False

    tipo = geometria.get("type")
    coords = geometria.get("coordinates")
    if tipo not in ("Polygon", "MultiPolygon"):
        erros.append(f"{contexto}: tipo de geometria inválido: {tipo}")
        return False

    poligonos = [coords] if tipo == "Polygon" else coords
    if not isinstance(poligonos, list) or len(poligonos) == 0:
        erros.append(f"{contexto}: geometria sem polígonos")
        return False

    valido = True
    for pi, poligono in enumerate(poligonos):
        if not isinstance(poligono, list) or len(poligono) == 0:
            erros.append(f"{contexto}: parte {pi} sem anéis")
            valido = False
            continue
        for ai, anel in enumerate(poligono):
            if not validar_anel_coordenadas(anel, f"{contexto} parte {pi} anel {ai}", erros):
                valido = False

    return valido


def validar_colecao(codigo, colecao):
    erros = []
    if not isinstance(colecao, dict) or colecao.get("type") != "FeatureCollection":
        return [f"{codigo}: coleção não é FeatureCollection"]

    features = colecao.get("features")
    if not isinstance(features, list) or len(features) == 0:
        return [f"{codigo}: coleção sem features"]

    geometrias = []
    codigos_bairros = []
    geometrias_vistas = set()

    for fi, feature in enumerate(features):
        props = feature.get("properties") if isinstance(feature, dict) else None
        cd_bairro = props.get("cd_bairro") if isinstance(props, dict) and props.get("cd_bairro") else str(fi)
        contexto = f"{codigo} ({cd_bairro})"

        geometria_raw = feature.get("geometry") if isinstance(feature, dict) else None
        if not validar_estrutura_geometria(geometria_raw, contexto, erros):
            continue

        chave_geom = json.dumps(geometria_raw, separators=(",", ":"))
        if chave_geom in geometrias_vistas:
            erros.append(f"{contexto}: geometria duplicada")
        geometrias_vistas.add(chave_geom)

        geom = shape(geometria_raw)
        if geom.is_empty:
            erros.append(f"{contexto}: geometria vazia")
            continue

        if not is_valid(geom):
            erros.append(f"{contexto}: geometria inválida ({is_valid_reason(geom)})")

        if geom.area <= 0:
            erros.append(f"{contexto}: área não positiva ({geom.area})")

        partes = [geom] if geom.geom_type == "Polygon" else list(geom.geoms)
        for pi, parte in enumerate(partes):
            if not is_valid(parte):
                erros.append(f"{contexto}: parte {pi} inválida ({is_valid_reason(parte)})")
            if parte.area <= 0:
                erros.append(f"{contexto}: parte {pi} com área não positiva ({parte.area})")

            if not is_ccw(parte.exterior):
                erros.append(f"{contexto}: parte {pi} com anel externo em orientação inválida")

            externo = Polygon(parte.exterior)
            furos = []
            for hi, interior in enumerate(parte.interiors):
                if is_ccw(interior):
                    erros.append(f"{contexto}: parte {pi} furo {hi} em orientação inválida")
                furo_poly = Polygon(interior)
                if not is_valid(furo_poly):
                    erros.append(f"{contexto}: parte {pi} furo {hi} inválido ({is_valid_reason(furo_poly)})")
                if furo_poly.area <= 0:
                    erros.append(f"{contexto}: parte {pi} furo {hi} com área não positiva")
                if not externo.covers(furo_poly):
                    erros.append(f"{contexto}: parte {pi} furo {hi} fora do anel externo")
                furos.append(furo_poly)

            for i in range(len(furos)):
                for j in range(i + 1, len(furos)):
                    inter_furos = furos[i].intersection(furos[j])
                    if inter_furos.area > 0 or furos[i].crosses(furos[j]):
                        erros.append(f"{contexto}: parte {pi} furos {i} e {j} se cruzam ou sobrepõem")

        if len(partes) > 1:
            for i in range(len(partes)):
                for j in range(i + 1, len(partes)):
                    inter_partes = partes[i].intersection(partes[j])
                    if inter_partes.area > 0:
                        erros.append(
                            f"{contexto}: partes {i} e {j} com sobreposição de área {inter_partes.area}"
                        )

        geometrias.append(geom)
        codigos_bairros.append(cd_bairro)

    if len(geometrias) > 1:
        arvore = STRtree(geometrias)
        indices_a, indices_b = arvore.query(geometrias, predicate="intersects")
        for idx_a, idx_b in zip(indices_a, indices_b):
            if idx_a >= idx_b:
                continue
            inter = geometrias[idx_a].intersection(geometrias[idx_b])
            if inter.area > 0:
                erros.append(
                    f"{codigo}: sobreposição entre {codigos_bairros[idx_a]} e {codigos_bairros[idx_b]} (área {inter.area})"
                )

    return erros


def retangulo_ccw(min_x, min_y, max_x, max_y):
    return [
        [min_x, min_y],
        [max_x, min_y],
        [max_x, max_y],
        [min_x, max_y],
        [min_x, min_y],
    ]


def retangulo_cw(min_x, min_y, max_x, max_y):
    return list(reversed(retangulo_ccw(min_x, min_y, max_x, max_y)))


def criar_feature(cd_bairro, geometria):
    return {
        "type": "Feature",
        "id": cd_bairro,
        "properties": {"cd_bairro": cd_bairro},
        "geometry": geometria,
    }


def executar_autoteste():
    casos = [
        (
            "dois bairros com sobreposição de 1x4 graus",
            {
                "type": "FeatureCollection",
                "features": [
                    criar_feature("3106200001", {"type": "Polygon", "coordinates": [retangulo_ccw(-45.0, -20.0, -43.0, -16.0)]}),
                    criar_feature("3106200002", {"type": "Polygon", "coordinates": [retangulo_ccw(-44.0, -20.0, -42.0, -16.0)]}),
                ],
            },
            "sobreposição entre 3106200001 e 3106200002",
        ),
        (
            "MultiPolygon com duas partes que se cruzam",
            {
                "type": "FeatureCollection",
                "features": [
                    criar_feature(
                        "3106200001",
                        {
                            "type": "MultiPolygon",
                            "coordinates": [
                                [retangulo_ccw(-45.0, -20.0, -43.0, -18.0)],
                                [retangulo_ccw(-44.0, -19.5, -42.0, -17.5)],
                            ],
                        },
                    ),
                ],
            },
            "partes 0 e 1 com sobreposição",
        ),
        (
            "Polygon com dois furos que se cruzam",
            {
                "type": "FeatureCollection",
                "features": [
                    criar_feature(
                        "3106200001",
                        {
                            "type": "Polygon",
                            "coordinates": [
                                retangulo_ccw(-45.0, -20.0, -41.0, -16.0),
                                retangulo_cw(-44.0, -19.0, -42.5, -17.5),
                                retangulo_cw(-43.0, -18.5, -41.5, -17.0),
                            ],
                        },
                    ),
                ],
            },
            "furos 0 e 1 se cruzam ou sobrepõem",
        ),
        (
            "anel externo em orientação CW",
            {
                "type": "FeatureCollection",
                "features": [
                    criar_feature("3106200001", {"type": "Polygon", "coordinates": [retangulo_cw(-44.0, -20.0, -43.0, -19.0)]}),
                ],
            },
            "anel externo em orientação inválida",
        ),
        (
            "furo em orientação CCW",
            {
                "type": "FeatureCollection",
                "features": [
                    criar_feature(
                        "3106200001",
                        {
                            "type": "Polygon",
                            "coordinates": [
                                retangulo_ccw(-44.0, -20.0, -43.0, -19.0),
                                retangulo_ccw(-43.8, -19.8, -43.2, -19.2),
                            ],
                        },
                    ),
                ],
            },
            "furo 0 em orientação inválida",
        ),
        (
            "anel com autointerseção e área assinada positiva",
            {
                "type": "FeatureCollection",
                "features": [
                    criar_feature(
                        "3106200001",
                        {
                            "type": "Polygon",
                            "coordinates": [[
                                [-44.0, -20.0],
                                [-43.8, -20.0],
                                [-43.9, -19.8],
                                [-43.85, -19.8],
                                [-44.0, -20.0],
                            ]],
                        },
                    ),
                ],
            },
            "geometria inválida",
        ),
        (
            "furo fora do anel externo",
            {
                "type": "FeatureCollection",
                "features": [
                    criar_feature(
                        "3106200001",
                        {
                            "type": "Polygon",
                            "coordinates": [
                                retangulo_ccw(-44.0, -20.0, -43.0, -19.0),
                                retangulo_cw(-42.5, -20.0, -42.0, -19.5),
                            ],
                        },
                    ),
                ],
            },
            "furo 0 fora do anel externo",
        ),
    ]

    falhas = 0
    for nome, colecao, trecho_esperado in casos:
        erros = validar_colecao("3106200", colecao)
        if not any(trecho_esperado in erro for erro in erros):
            print(f"FALHA autoteste ({nome}): esperado '{trecho_esperado}', obtido {erros}", file=sys.stderr)
            falhas += 1
        else:
            print(f"OK autoteste rejeitou: {nome}")

    colecao_valida = {
        "type": "FeatureCollection",
        "features": [
            criar_feature(
                "3106200001",
                {
                    "type": "Polygon",
                    "coordinates": [
                        retangulo_ccw(-45.0, -20.0, -43.0, -16.0),
                        retangulo_cw(-44.8, -19.5, -44.2, -18.5),
                        retangulo_cw(-43.8, -19.5, -43.2, -18.5),
                    ],
                },
            ),
            criar_feature(
                "3106200002",
                {
                    "type": "MultiPolygon",
                    "coordinates": [
                        [retangulo_ccw(-43.0, -20.0, -42.0, -18.0)],
                        [retangulo_ccw(-43.0, -17.5, -42.0, -16.0)],
                    ],
                },
            ),
        ],
    }
    erros_valida = validar_colecao("3106200", colecao_valida)
    if erros_valida:
        print(f"FALHA autoteste (controle válido): {erros_valida}", file=sys.stderr)
        falhas += 1
    else:
        print("OK autoteste aceitou: bairros adjacentes, MultiPolygon disjunto e furos disjuntos")

    return 1 if falhas else 0


def validar_diretorio(diretorio):
    arquivos = sorted(pathlib.Path(diretorio).glob("*.geojson"))
    if not arquivos:
        print(f"Nenhum arquivo .geojson encontrado em {diretorio}", file=sys.stderr)
        return 1

    total_features = 0
    erros = []
    for arquivo in arquivos:
        colecao = json.loads(arquivo.read_text(encoding="utf-8"))
        features = colecao.get("features", []) if isinstance(colecao, dict) else []
        total_features += len(features) if isinstance(features, list) else 0
        erros.extend(validar_colecao(arquivo.stem, colecao))

    if erros:
        for erro in erros:
            print(erro, file=sys.stderr)
        print(f"Falha: {len(erros)} erro(s) em {len(arquivos)} arquivos ({total_features} features).", file=sys.stderr)
        return 1

    print(f"OK: {len(arquivos)} arquivos, {total_features} features válidos (Shapely {shapely.__version__}).")
    return 0


def main():
    verificar_shapely()
    parser = argparse.ArgumentParser()
    parser.add_argument("--autoteste", action="store_true")
    parser.add_argument("--dir", default=str(pathlib.Path(__file__).resolve().parent / "data" / "bairros"))
    args = parser.parse_args()

    if args.autoteste:
        return executar_autoteste()
    return validar_diretorio(args.dir)


if __name__ == "__main__":
    raise SystemExit(main())
