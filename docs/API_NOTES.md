# PNCP Official Consultation API — Verified Live Notes

> **Verified against live PNCP production API & OpenAPI 3.1.0 specification**  
> Base URL: `https://pncp.gov.br/api/consulta`  
> OpenAPI JSON: `https://pncp.gov.br/api/consulta/v3/api-docs`  
> Swagger UI: `https://pncp.gov.br/api/consulta/swagger-ui/index.html`  
> Maintainer: Serpro / Ministério da Gestão e da Inovação em Serviços Públicos (Gov.br)  
> Authentication: **None** (100% public, zero-cost government REST API)

---

## 1. Verified Endpoints

### A. Open Proposals (`GET /api/consulta/v1/contratacoes/proposta`)
Returns public tenders currently open to receive proposals (`Consultar Contratações com Recebimento de Propostas Aberto`).

| Parameter | In | Required | Format / Constraints | Notes |
| --- | --- | --- | --- | --- |
| `dataFinal` | query | **Yes** | `YYYYMMDD` | Upper bound for `dataEncerramentoProposta`. Passing today only returns tenders closing today; passing `today + 30..60 days` returns active open tenders. |
| `pagina` | query | **Yes** | integer (`>= 1`) | 1-indexed page number. |
| `tamanhoPagina` | query | No | integer (`10` to `50`) | **Strict API limit**: values `< 10` or `> 50` return HTTP 400. Use `50` for efficient pagination. |
| `codigoModalidadeContratacao` | query | No | integer (int64) | Optional on `/proposta`, but iterating selected modalities gives balanced coverage. |
| `uf` | query | No | 2-letter uppercase string (`SP`, `RJ`, etc.) | Single UF per request. When user supplies multiple UFs, query each UF (or filter locally if broad). |
| `codigoMunicipioIbge` | query | No | string | Optional 7-digit IBGE municipality code. |
| `cnpj` | query | No | string (14 digits) | Optional agency CNPJ without punctuation. |
| `codigoUnidadeAdministrativa` | query | No | string (1–30 chars) | Optional UASG / administrative unit code. |

### B. Recent Publications (`GET /api/consulta/v1/contratacoes/publicacao`)
Returns tenders published on PNCP within a date window (`Consultar Contratações por Data de Publicação`).

| Parameter | In | Required | Format / Constraints | Notes |
| --- | --- | --- | --- | --- |
| `dataInicial` | query | **Yes** | `YYYYMMDD` | Start date (inclusive) in Brasília time (`America/Sao_Paulo`). |
| `dataFinal` | query | **Yes** | `YYYYMMDD` | End date (inclusive) in Brasília time (`America/Sao_Paulo`). |
| `codigoModalidadeContratacao` | query | **Yes** | integer (int64) | **Mandatory** on `/publicacao`. Omitting returns HTTP 400. |
| `pagina` | query | **Yes** | integer (`>= 1`) | 1-indexed page number. |
| `tamanhoPagina` | query | No | integer (`10` to `50`) | **Strict API limit**: `10 <= tamanhoPagina <= 50`. |
| `uf` | query | No | 2-letter uppercase string | Optional state filter. |
| `codigoModoDisputa` | query | No | integer | Optional dispute mode ID. |

---

## 2. Official PNCP Modality Codes (`codigoModalidadeContratacao`)

| Code | Name |
| --- | --- |
| `1` | Leilão - Eletrônico |
| `2` | Diálogo Competitivo |
| `3` | Concurso |
| `4` | Concorrência - Eletrônica |
| `5` | Concorrência - Presencial |
| `6` | Pregão - Eletrônico *(default)* |
| `7` | Pregão - Presencial |
| `8` | Dispensa de Licitação *(default)* |
| `9` | Inexigibilidade |
| `10` | Manifestação de Interesse |
| `11` | Pré-qualificação |
| `12` | Credenciamento |
| `13` | Leilão - Presencial |

---

## 3. HTTP Status & Operational Quirks (Observed Live)

- **HTTP `200 OK`**: Standard paginated JSON (`PaginaRetornoRecuperarCompraPublicacaoDTO`).
- **HTTP `204 No Content`**: Returned with an **empty response body** when a valid query matches zero tenders. Clients must check `res.status === 204` before parsing JSON and treat it as an empty page (`data: []`, `paginasRestantes: 0`).
- **HTTP `403 Forbidden`**: Returned on `HEAD` requests; always use `GET`.
- **Occasional Latency / Timeouts**: Some filtered queries can take 5–15 seconds under load; a `20s` timeout with exponential backoff retry on `429`, `5xx`, and `AbortError`/`TimeoutError` ensures high reliability.
- **Public Portal URL Pattern**:  
  `https://pncp.gov.br/app/editais/{cnpj}/{anoCompra}/{sequencialCompra}`  
  (constructed from `orgaoEntidade.cnpj`, `anoCompra`, and `sequencialCompra`).

---

## 4. Real Paginated Response Structure (`PaginaRetornoRecuperarCompraPublicacaoDTO`)

```json
{
  "data": [
    {
      "numeroControlePNCP": "08358723000179-1-000065/2026",
      "sequencialCompra": 65,
      "numeroCompra": "16",
      "anoCompra": 2026,
      "processo": "74",
      "situacaoCompraId": 1,
      "situacaoCompraNome": "Divulgada no PNCP",
      "orgaoEntidade": {
        "cnpj": "08358723000179",
        "esferaId": "M",
        "poderId": "N",
        "razaoSocial": "MUNICIPIO DE CAMPO REDONDO"
      },
      "unidadeOrgao": {
        "codigoIbge": "2402105",
        "codigoUnidade": "08358723000179",
        "municipioNome": "Campo Redondo",
        "nomeUnidade": "Prefeitura",
        "ufNome": "Rio Grande do Norte",
        "ufSigla": "RN"
      },
      "modalidadeId": 6,
      "modalidadeNome": "Pregão - Eletrônico",
      "objetoCompra": "Locação de Veículo tipo trator para corte de terra.",
      "informacaoComplementar": "",
      "srp": true,
      "dataAberturaProposta": "2026-12-22T08:00:00",
      "dataEncerramentoProposta": "2027-01-07T08:00:00",
      "dataPublicacaoPncp": "2026-12-20T13:40:11",
      "linkSistemaOrigem": "",
      "linkProcessoEletronico": null,
      "valorTotalEstimado": 621205.2,
      "valorTotalHomologado": null
    }
  ],
  "totalRegistros": 1969,
  "totalPaginas": 197,
  "numeroPagina": 1,
  "paginasRestantes": 196,
  "empty": false
}
```
