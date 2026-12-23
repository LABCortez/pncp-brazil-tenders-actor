import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { extractPncpTenders } from '../extractor.js';
import type { TenderRecord } from '../types.js';
import { formatBrlCurrency, formatShortDate, truncate } from '../utils.js';

export interface SiteBrandConfig {
    brandName: string;
    whatsappNumber: string;
    contactEmail: string;
    landingPageUrl: string;
    weeklyPriceBRL: number;
    monthlyPriceBRL: number;
    proMonthlyPriceBRL: number;
    whitelabelMonthlyPriceBRL: number;
}

export const DEFAULT_BRAND_CONFIG: SiteBrandConfig = {
    brandName: 'Radar PNCP Direto',
    whatsappNumber: '5511999999999',
    contactEmail: 'contato@radarpncpdireto.com.br',
    landingPageUrl: 'https://labcortez.github.io/pncp-brazil-tenders-actor/',
    weeklyPriceBRL: 79,
    monthlyPriceBRL: 247,
    proMonthlyPriceBRL: 497,
    whitelabelMonthlyPriceBRL: 997,
};

export interface DossierMetrics {
    totalTenders: number;
    totalEstimatedValueBRL: number;
    highestTenderBRL: number;
    statesRepresented: string[];
    earliestDeadline: string | null;
}

export interface DossierOptions {
    companyName: string;
    partnerName?: string;
    nicheLabel?: string;
    keywords: string[];
    uf?: string[];
    modalidades?: string[];
    minEstimatedValue?: number;
    maxItems?: number;
    brandConfig?: Partial<SiteBrandConfig>;
}

export interface GeneratedDossier {
    metrics: DossierMetrics;
    tenders: TenderRecord[];
    html: string;
    whatsappCopy: string;
    emailSubject: string;
    emailBody: string;
    linkedinCopy: string;
}

export function escapeHtml(text: string | null | undefined): string {
    return (text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function computeDossierMetrics(tenders: TenderRecord[]): DossierMetrics {
    let totalEstimatedValueBRL = 0;
    let highestTenderBRL = 0;
    const states = new Set<string>();
    let earliestDeadline: string | null = null;

    for (const t of tenders) {
        if (typeof t.valorTotalEstimadoBRL === 'number' && Number.isFinite(t.valorTotalEstimadoBRL)) {
            totalEstimatedValueBRL += t.valorTotalEstimadoBRL;
            if (t.valorTotalEstimadoBRL > highestTenderBRL) {
                highestTenderBRL = t.valorTotalEstimadoBRL;
            }
        }
        if (t.uf) states.add(t.uf);
        if (t.dataEncerramentoProposta) {
            if (!earliestDeadline || t.dataEncerramentoProposta < earliestDeadline) {
                earliestDeadline = t.dataEncerramentoProposta;
            }
        }
    }

    return {
        totalTenders: tenders.length,
        totalEstimatedValueBRL: Number(totalEstimatedValueBRL.toFixed(2)),
        highestTenderBRL: Number(highestTenderBRL.toFixed(2)),
        statesRepresented: Array.from(states).sort(),
        earliestDeadline,
    };
}

export function buildDossierCopies(params: {
    companyName: string;
    partnerName?: string;
    nicheLabel: string;
    metrics: DossierMetrics;
    tenders: TenderRecord[];
    brand: SiteBrandConfig;
}): { whatsappCopy: string; emailSubject: string; emailBody: string; linkedinCopy: string } {
    const greeting = params.partnerName ? `Olá ${params.partnerName}, tudo bem?` : 'Olá, tudo bem?';
    const totalStr =
        params.metrics.totalEstimatedValueBRL > 0
            ? formatBrlCurrency(params.metrics.totalEstimatedValueBRL)
            : 'alto potencial comercial';

    const topLines = params.tenders.slice(0, 3).map((t, idx) => {
        const loc = [t.municipio, t.uf].filter(Boolean).join('/') || 'BR';
        const val = t.valorTotalEstimadoBRL && t.valorTotalEstimadoBRL > 0
            ? ` | ${formatBrlCurrency(t.valorTotalEstimadoBRL)}`
            : '';
        return `${idx + 1}. [${loc}] ${truncate(t.objeto, 95)}${val} — Prazo: ${formatShortDate(t.dataEncerramentoProposta)}\n   ${t.linkPortalPNCP ?? ''}`;
    });

    const whatsappCopy = [
        `${greeting} Separei o dossiê gratuito do *${params.brand.brandName}* para a *${params.companyName}* (${params.nicheLabel}).`,
        `Encontramos *${params.metrics.totalTenders} licitações abertas agora* no PNCP somando *${totalStr}*. Destaques:`,
        topLines.join('\n\n'),
        `Se quiser receber esses editais novos todo dia útil às 07h30 (já filtrados para o seu nicho/UF), posso ativar *7 dias grátis sem cartão* agora mesmo. Depois, só R$ ${params.brand.weeklyPriceBRL}/semana (ou R$ ${params.brand.monthlyPriceBRL}/mês) com garantia: se não vierem pelo menos 3 editais somando R$ 100 mil+ na semana, a semana sai de graça.`,
        'Quer que eu ative seus 7 dias gratuitos hoje?',
    ].join('\n\n');

    const emailSubject = `${params.companyName}: ${params.metrics.totalTenders} licitações abertas no PNCP (${totalStr})`;

    const emailBody = [
        greeting,
        '',
        `Rodei o ${params.brand.brandName} na API oficial do PNCP hoje e identifiquei ${params.metrics.totalTenders} editais abertos na área de ${params.nicheLabel} somando ${totalStr}.`,
        '',
        'Principais oportunidades com recebimento de propostas aberto:',
        ...topLines,
        '',
        `Para não perder nenhum pregão novo, podemos ativar 7 dias grátis (sem cartão e sem fidelidade) enviando diariamente às 07h30 no seu WhatsApp ou e-mail.`,
        `Saiba mais: ${params.brand.landingPageUrl}`,
        '',
        'Se preferir não receber oportunidades abertas da sua área, basta responder PARAR.',
    ].join('\n');

    const linkedinCopy = `${greeting} Vi a atuação da ${params.companyName} em ${params.nicheLabel}. Hoje há ${params.metrics.totalTenders} licitações abertas no PNCP (${totalStr}) no segmento de vocês. Montei um dossiê gratuito com os links diretos e prazos — posso mandar aqui para o seu comercial dar uma olhada?`;

    return { whatsappCopy, emailSubject, emailBody, linkedinCopy };
}

export function renderDossierHtml(params: {
    companyName: string;
    nicheLabel: string;
    metrics: DossierMetrics;
    tenders: TenderRecord[];
    brand: SiteBrandConfig;
    generatedAtIso: string;
}): string {
    const trialMsg = encodeURIComponent(
        `Olá! Recebi o dossiê da ${params.companyName} (${params.nicheLabel}) e quero ativar os 7 dias grátis do ${params.brand.brandName}.`,
    );
    const ctaHref = `https://wa.me/${params.brand.whatsappNumber.replace(/\D/g, '')}?text=${trialMsg}`;

    const rowsHtml = params.tenders
        .map((t) => {
            const loc = [t.municipio, t.uf].filter(Boolean).join('/') || 'Brasil';
            const valueText =
                t.valorTotalEstimadoBRL && t.valorTotalEstimadoBRL > 0
                    ? formatBrlCurrency(t.valorTotalEstimadoBRL)
                    : 'Sigiloso / Não informado';
            const linkBtn = t.linkPortalPNCP
                ? `<a class="btn-link" href="${escapeHtml(t.linkPortalPNCP)}" target="_blank" rel="noopener noreferrer">Abrir Edital PNCP ↗</a>`
                : '<span class="muted">Sem link</span>';

            return `
            <tr>
              <td>
                <div class="org">${escapeHtml(t.orgaoNome)}</div>
                <div class="meta">${escapeHtml(loc)} · ${escapeHtml(t.modalidade || 'Licitação')}</div>
                <div class="code">${escapeHtml(t.numeroControlePNCP)}</div>
              </td>
              <td class="obj">${escapeHtml(truncate(t.objeto, 200))}</td>
              <td class="val">${escapeHtml(valueText)}</td>
              <td class="date">${escapeHtml(formatShortDate(t.dataEncerramentoProposta))}</td>
              <td>${linkBtn}</td>
            </tr>`;
        })
        .join('\n');

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Dossiê PNCP — ${escapeHtml(params.companyName)} | ${escapeHtml(params.brand.brandName)}</title>
  <style>
    :root { --bg:#0b1220; --card:#111a2e; --border:#1f2e4d; --text:#f1f5f9; --muted:#94a3b8; --accent:#22c55e; --blue:#38bdf8; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: Inter, system-ui, -apple-system, sans-serif; background:var(--bg); color:var(--text); line-height:1.5; padding:24px; }
    .wrap { max-width:1080px; margin:0 auto; }
    .hero { background:linear-gradient(135deg,#0f172a,#172554); border:1px solid var(--border); border-radius:16px; padding:28px; margin-bottom:20px; }
    .badge { display:inline-block; background:rgba(34,197,94,.16); color:#4ade80; border:1px solid rgba(34,197,94,.35); padding:4px 12px; border-radius:999px; font-size:12px; font-weight:700; letter-spacing:.04em; text-transform:uppercase; }
    h1 { margin:12px 0 8px; font-size:28px; line-height:1.2; }
    .sub { color:var(--muted); margin:0; font-size:15px; }
    .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:14px; margin:20px 0; }
    .kpi { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; }
    .kpi-label { color:var(--muted); font-size:12px; text-transform:uppercase; letter-spacing:.04em; }
    .kpi-val { font-size:24px; font-weight:800; margin-top:4px; color:#fff; }
    .kpi-val.green { color:#4ade80; }
    .table-box { background:var(--card); border:1px solid var(--border); border-radius:14px; overflow-x:auto; }
    table { width:100%; border-collapse:collapse; min-width:740px; }
    th, td { text-align:left; padding:14px 16px; border-bottom:1px solid var(--border); vertical-align:top; font-size:14px; }
    th { font-size:12px; text-transform:uppercase; letter-spacing:.04em; color:var(--muted); background:rgba(15,23,42,.6); }
    .org { font-weight:700; color:#fff; }
    .meta { color:var(--blue); font-size:12px; margin-top:2px; }
    .code { color:var(--muted); font-size:11px; font-family:monospace; margin-top:4px; }
    .val { font-weight:700; color:#4ade80; white-space:nowrap; }
    .date { white-space:nowrap; color:#fde68a; font-weight:600; }
    .btn-link { display:inline-block; padding:6px 10px; border-radius:8px; background:rgba(56,189,248,.14); color:#7dd3fc; border:1px solid rgba(56,189,248,.35); text-decoration:none; font-size:12px; font-weight:600; white-space:nowrap; }
    .cta { margin-top:22px; background:linear-gradient(135deg,#052e16,#14532d); border:1px solid rgba(34,197,94,.45); border-radius:16px; padding:24px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:16px; }
    .cta h2 { margin:0 0 6px; font-size:20px; }
    .cta p { margin:0; color:#dcfce7; font-size:14px; max-width:650px; }
    .cta-btn { background:#22c55e; color:#052e16; font-weight:800; text-decoration:none; padding:14px 22px; border-radius:10px; font-size:15px; white-space:nowrap; }
    .footer { margin-top:18px; color:var(--muted); font-size:12px; text-align:center; }
    @media print { body { background:#fff; color:#000; } .hero,.kpi,.table-box,.cta { background:#fff; color:#000; border-color:#cbd5e1; } .org,.kpi-val,.val,.date,.meta,.cta p { color:#000; } }
  </style>
</head>
<body>
  <div class="wrap">
    <section class="hero">
      <span class="badge">Dossiê Gratuito · API Oficial PNCP (Gov.br)</span>
      <h1>Oportunidades Abertas para ${escapeHtml(params.companyName)}</h1>
      <p class="sub">Segmento monitorado: <strong>${escapeHtml(params.nicheLabel)}</strong> · Atualizado em ${escapeHtml(formatShortDate(params.generatedAtIso))} (dados públicos oficiais do Portal Nacional de Contratações Públicas).</p>
    </section>

    <section class="kpis">
      <div class="kpi"><div class="kpi-label">Editais Abertos Encontrados</div><div class="kpi-val">${params.metrics.totalTenders}</div></div>
      <div class="kpi"><div class="kpi-label">Volume Estimado Somado</div><div class="kpi-val green">${escapeHtml(formatBrlCurrency(params.metrics.totalEstimatedValueBRL))}</div></div>
      <div class="kpi"><div class="kpi-label">Maior Oportunidade</div><div class="kpi-val">${escapeHtml(formatBrlCurrency(params.metrics.highestTenderBRL))}</div></div>
      <div class="kpi"><div class="kpi-label">Estados Cobertos</div><div class="kpi-val">${escapeHtml(params.metrics.statesRepresented.join(', ') || 'Nacional')}</div></div>
    </section>

    <section class="table-box">
      <table>
        <thead>
          <tr>
            <th>Órgão / Modalidade</th>
            <th>Objeto da Licitação</th>
            <th>Valor Estimado</th>
            <th>Encerramento</th>
            <th>Acesso Oficial</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="5">Nenhum edital aberto encontrado com os filtros informados hoje.</td></tr>'}
        </tbody>
      </table>
    </section>

    <section class="cta">
      <div>
        <h2>Receba esses editais novos todo dia às 07h30 — 7 Dias Grátis</h2>
        <p>Sem cartão de crédito e sem fidelidade. Após o teste, apenas <strong>R$ ${params.brand.weeklyPriceBRL}/semana</strong> (ou R$ ${params.brand.monthlyPriceBRL}/mês) com <strong>Garantia 3×100k</strong>: se não chegarem pelo menos 3 editais aderentes somando R$ 100 mil+ na semana, a semana sai de graça.</p>
      </div>
      <a class="cta-btn" href="${ctaHref}" target="_blank" rel="noopener noreferrer">Ativar 7 Dias Grátis no WhatsApp</a>
    </section>

    <p class="footer">${escapeHtml(params.brand.brandName)} · Fonte oficial: pncp.gov.br (Lei 14.133/2021) · <a style="color:#7dd3fc" href="${escapeHtml(params.brand.landingPageUrl)}">Ver página oficial</a></p>
  </div>
</body>
</html>`;
}

export async function loadBrandConfig(
    configPath = path.resolve(process.cwd(), 'docs-site/site-config.json'),
): Promise<SiteBrandConfig> {
    try {
        const raw = await readFile(configPath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<SiteBrandConfig>;
        return { ...DEFAULT_BRAND_CONFIG, ...parsed };
    } catch {
        return { ...DEFAULT_BRAND_CONFIG };
    }
}

export async function generatePersonalizedDossier(options: DossierOptions): Promise<GeneratedDossier> {
    const brand: SiteBrandConfig = {
        ...(await loadBrandConfig()),
        ...(options.brandConfig ?? {}),
    };
    const nicheLabel = options.nicheLabel || options.keywords.slice(0, 3).join(', ') || 'Licitações Abertas';

    const { records } = await extractPncpTenders({
        input: {
            mode: 'propostas_abertas',
            keywords: options.keywords,
            uf: options.uf ?? [],
            modalidades: options.modalidades ?? ['6', '8', '4'],
            daysBack: 5,
            minEstimatedValue: options.minEstimatedValue ?? null,
            maxItems: options.maxItems ?? 10,
        },
        maxPagesPerSlice: 8,
    });

    const sorted = [...records].sort(
        (a, b) => (b.valorTotalEstimadoBRL ?? 0) - (a.valorTotalEstimadoBRL ?? 0),
    );
    const metrics = computeDossierMetrics(sorted);
    const generatedAtIso = new Date().toISOString();

    const html = renderDossierHtml({
        companyName: options.companyName,
        nicheLabel,
        metrics,
        tenders: sorted,
        brand,
        generatedAtIso,
    });

    const copies = buildDossierCopies({
        companyName: options.companyName,
        partnerName: options.partnerName,
        nicheLabel,
        metrics,
        tenders: sorted,
        brand,
    });

    return {
        metrics,
        tenders: sorted,
        html,
        ...copies,
    };
}

export async function saveDossierArtifacts(
    dossier: GeneratedDossier,
    slug: string,
    outDir = path.resolve(process.cwd(), 'out/dossiers'),
): Promise<{ htmlPath: string; copiesPath: string }> {
    await mkdir(outDir, { recursive: true });
    const safeSlug = slug.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() || 'dossie';
    const htmlPath = path.join(outDir, `${safeSlug}.html`);
    const copiesPath = path.join(outDir, `${safeSlug}-copy.txt`);

    const copyBundle = [
        '================ WHATSAPP (1º CONTATO / ENTREGA) ================',
        dossier.whatsappCopy,
        '',
        '================ E-MAIL FRIO (ASSUNTO + CORPO) ==================',
        `Assunto: ${dossier.emailSubject}`,
        '',
        dossier.emailBody,
        '',
        '================ LINKEDIN DM ====================================',
        dossier.linkedinCopy,
        '',
    ].join('\n');

    await writeFile(htmlPath, dossier.html, 'utf-8');
    await writeFile(copiesPath, copyBundle, 'utf-8');
    return { htmlPath, copiesPath };
}
