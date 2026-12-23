# Brazil Public Tenders (PNCP) — Official API Extractor

Extract live Brazilian government public tenders (*licitações e contratações públicas*) directly from the official **PNCP (Portal Nacional de Contratações Públicas)** REST API (`pncp.gov.br`).

Built for speed, reliability, and automation: **100% pure HTTP** (Node.js 20 native `fetch`, zero headless browsers, zero paid proxies), strict deduplication by `numeroControlePNCP`, accent-insensitive keyword matching, and ready-to-send 2-line alert summaries for **WhatsApp, Telegram, Slack, n8n, and Make**.

---

## Key Features

- **Official Government Data Source**: Connects directly to the official PNCP v1 Consultation API (`/contratacoes/proposta` & `/contratacoes/publicacao`).
- **Two Extraction Modes**:
  - `propostas_abertas` *(default)*: Active tenders currently open for vendor proposals.
  - `publicacoes_recentes`: Tenders published on PNCP within the last `1–30` days.
- **Smart Brazilian Portuguese Filtering**: Case-insensitive and accent-insensitive keyword search (`"informatica"` matches `"Informática"`), multi-state `uf` filtering, PNCP modality codes (`6` Pregão Eletrônico, `8` Dispensa, `4` Concorrência, etc.), and BRL value bounds (`minEstimatedValue` / `maxEstimatedValue`).
- **Automation-Ready Output**: Every record includes `linkPortalPNCP` and a crisp 2-line `summaryText` formatted for instant delivery to Telegram, WhatsApp, or Slack.
- **Ultra-Low Footprint**: Runs comfortably in `256 MB` RAM with polite rate-limiting, 20s timeouts, and exponential backoff on `429`/`5xx`.

---

## Input Configuration

Works in **1 click** with default settings (`mode: "propostas_abertas"`, `modalidades: ["6", "8", "4"]`, `maxItems: 50`):

```json
{
  "mode": "propostas_abertas",
  "keywords": ["software", "nuvem", "informatica"],
  "uf": ["SP", "RJ", "MG", "DF"],
  "modalidades": ["6", "8", "4"],
  "daysBack": 3,
  "minEstimatedValue": 50000,
  "maxEstimatedValue": 5000000,
  "maxItems": 50
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `mode` | string | `"propostas_abertas"` | `"propostas_abertas"` (open proposals) or `"publicacoes_recentes"` (recent publications). |
| `keywords` | string[] | `[]` | Accent- & case-insensitive OR keywords matched against object, notes, and agency name. |
| `uf` | string[] | `[]` | 2-letter Brazilian state codes (e.g. `["SP", "MG"]`). Empty `[]` = nationwide. |
| `modalidades` | string[] | `["6", "8", "4"]` | Official PNCP modality codes (`6` Pregão Eletrônico, `8` Dispensa, `4` Concorrência Eletrônica). |
| `daysBack` | integer | `3` | Days window (`1–30`). |
| `minEstimatedValue` | number | *optional* | Minimum estimated contract value in BRL. |
| `maxEstimatedValue` | number | *optional* | Maximum estimated contract value in BRL. |
| `maxItems` | integer | `50` | Maximum unique tenders to return (`1–2000`). |

---

## Real Output Example

```json
{
  "numeroControlePNCP": "08358723000179-1-000065/2026",
  "objeto": "Locação de Veículo tipo trator para corte de terra.",
  "orgaoNome": "MUNICIPIO DE CAMPO REDONDO",
  "cnpjOrgao": "08358723000179",
  "uf": "RN",
  "municipio": "Campo Redondo",
  "modalidade": "Pregão - Eletrônico",
  "situacao": "Divulgada no PNCP",
  "valorTotalEstimadoBRL": 621205.2,
  "dataPublicacao": "2026-12-20T13:40:11",
  "dataEncerramentoProposta": "2027-01-07T08:00:00",
  "linkSistemaOrigem": null,
  "linkPortalPNCP": "https://pncp.gov.br/app/editais/08358723000179/2026/65",
  "extractedAt": "2026-12-23T19:55:00.000Z",
  "summaryText": "[Campo Redondo/RN] Pregão - Eletrônico | MUNICIPIO DE CAMPO REDONDO | R$ 621.205,20\nLocação de Veículo tipo trator para corte de terra. (Encerramento: 07/01/2027 08:00) — https://pncp.gov.br/app/editais/08358723000179/2026/65"
}
```

---

## 3-Step Integration Quickstart (REST API, Webhook, n8n & Make)

### Step 1 — Run via Apify REST API (Sync JSON Response)
```bash
curl -X POST \
  "https://api.apify.com/v2/acts/<USERNAME>~brazil-pncp-tenders-extractor/run-sync-get-dataset-items" \
  -H "Authorization: Bearer $APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "mode": "propostas_abertas",
    "uf": ["SP"],
    "modalidades": ["6", "8"],
    "maxItems": 20
  }'
```

### Step 2 — Connect Webhooks / Make.com
1. In Apify Console, open **Integrations → Webhooks** on this Actor (or add the official **Apify** module in **Make.com**).
2. Trigger on `ACTOR.RUN.SUCCEEDED` and pass `{{resource.defaultDatasetId}}` to fetch dataset items from `https://api.apify.com/v2/datasets/{datasetId}/items`.
3. Map `summaryText`, `valorTotalEstimadoBRL`, and `linkPortalPNCP` directly to your CRM, Google Sheets, Slack, or email alert.

### Step 3 — Import the Ready-Made n8n Workflow
Import [`templates/n8n-pncp-alert-workflow.json`](./templates/n8n-pncp-alert-workflow.json) into n8n to automate weekday **08:00 BRT** alerts to **Telegram** and **WhatsApp** in under 2 minutes.

---

## Transparent Pay-Per-Event Pricing

Simple, predictable **Pay-Per-Event (PPE)** billing — you only pay for clean, deduplicated tenders delivered to your dataset:

| Volume | Event (`tender-extracted`) | Total Cost (USD) |
| --- | --- | --- |
| 10 tenders (quick test) | `$0.004 / tender` | **$0.04** |
| 100 tenders (daily niche alert) | `$0.004 / tender` | **$0.40** |
| 1,000 tenders (national monitoring) | `$0.004 / tender` | **$4.00** |
| 10,000 tenders (enterprise pipeline) | `$0.004 / tender` | **$40.00** |

> On the **Apify Free plan** (`$5.00/month` free credit, no credit card required), you can extract over **1,200 public tenders per month** at zero out-of-pocket cost.

---

## Resumo Prático em Português (Licitações PNCP)

Este Actor consulta diretamente a **API oficial do Portal Nacional de Contratações Públicas (PNCP)** — sem scraping frágil e sem navegador headless — entregando licitações limpas, deduplicadas por `numeroControlePNCP` e prontas para automações de inteligência comercial.

### Como usar em 3 passos:
1. **Escolha o modo**: `propostas_abertas` (editais ainda recebendo propostas) ou `publicacoes_recentes` (publicados nos últimos `daysBack` dias).
2. **Aplique seus filtros**: informe palavras-chave em `keywords` (sem precisar se preocupar com acentos ou maiúsculas), estados em `uf` (ex: `["SP", "MG"]`), modalidades (`6` = Pregão Eletrônico, `8` = Dispensa, `4` = Concorrência) e faixa de valor em reais (`minEstimatedValue` / `maxEstimatedValue`).
3. **Automatize seus alertas**: cada item já traz o campo `summaryText` (resumo pronto em 2 linhas com valor, prazo e link oficial do PNCP) e o repositório inclui um template pronto do **n8n** em `templates/n8n-pncp-alert-workflow.json` para enviar alertas diários no Telegram ou WhatsApp.

### Monitoramento Contínuo
Um workflow diário no GitHub Actions (`.github/workflows/healthcheck.yml`) executa testes reais contra a API oficial do PNCP todos os dias às **07:00 BRT** para detectar rapidamente qualquer alteração governamental.
