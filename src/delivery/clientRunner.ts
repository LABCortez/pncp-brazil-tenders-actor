import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { extractPncpTenders } from '../extractor.js';
import { escapeHtml } from '../prospecting/dossierGenerator.js';
import { normalizeBrazilianPhoneToWhatsapp } from '../prospecting/leadMiner.js';
import type { ExtractionMode, TenderRecord } from '../types.js';
import { formatBrlCurrency, formatShortDate } from '../utils.js';

export interface ClientProfile {
    id: string;
    name: string;
    plan: 'trial' | 'weekly' | 'monthly' | 'pro' | 'whitelabel';
    status: 'trial' | 'active' | 'paused';
    mode?: ExtractionMode;
    keywords: string[];
    uf: string[];
    modalidades?: string[];
    minEstimatedValue?: number | null;
    maxEstimatedValue?: number | null;
    maxItemsPerRun?: number;
    whatsapp?: string | null;
    telegramChatId?: string | null;
    email?: string | null;
}

export interface SentStateStore {
    updatedAt: string;
    byClient: Record<string, string[]>;
}

export interface ClientRunSummary {
    clientId: string;
    clientName: string;
    plan: ClientProfile['plan'];
    matchedCount: number;
    newTendersCount: number;
    totalEstimatedValueBRL: number;
    telegramSent: boolean;
    emailSent: boolean;
    whatsappUrl: string | null;
    messageText: string;
    newTenders: TenderRecord[];
}

export interface RunClientsOptions {
    clients: ClientProfile[];
    statePath?: string;
    queueHtmlPath?: string;
    dryRun?: boolean;
    persistState?: boolean;
    extractorFn?: typeof extractPncpTenders;
}

const MAX_SEEN_IDS_PER_CLIENT = 5000;

export async function loadSentState(statePath: string): Promise<SentStateStore> {
    try {
        const raw = await readFile(statePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<SentStateStore>;
        return {
            updatedAt: parsed.updatedAt ?? new Date().toISOString(),
            byClient: parsed.byClient && typeof parsed.byClient === 'object' ? parsed.byClient : {},
        };
    } catch {
        return { updatedAt: new Date().toISOString(), byClient: {} };
    }
}

export async function saveSentState(statePath: string, state: SentStateStore): Promise<void> {
    await mkdir(path.dirname(statePath), { recursive: true });
    state.updatedAt = new Date().toISOString();
    await writeFile(statePath, JSON.stringify(state, null, 2), 'utf-8');
}

export function filterNewTendersForClient(
    tenders: TenderRecord[],
    seenIds: Set<string>,
): TenderRecord[] {
    return tenders.filter((t) => !seenIds.has(t.numeroControlePNCP));
}

export function buildDailyClientMessage(client: ClientProfile, tenders: TenderRecord[]): string {
    const totalBRL = tenders.reduce((sum, t) => sum + (t.valorTotalEstimadoBRL ?? 0), 0);
    const header = [
        `🏛️ *Radar PNCP Direto — Alerta Diário (${client.name})*`,
        `Encontramos *${tenders.length} nova(s) licitação(ões)* aderente(s) ao seu perfil${totalBRL > 0 ? ` somando *${formatBrlCurrency(totalBRL)}*` : ''}:`,
    ].join('\n');

    const items = tenders.slice(0, 8).map((t, idx) => `${idx + 1}. ${t.summaryText}`);
    const extraNote =
        tenders.length > 8
            ? `\n_+ ${tenders.length - 8} oportunidade(s) adicional(is) disponível(is) no CSV/relatório completo._`
            : '';

    return `${header}\n\n${items.join('\n\n')}${extraNote}\n\n_Quer ajustar palavras-chave ou estados? Responda aqui a qualquer momento._`;
}

async function sendTelegramMessage(chatId: string, text: string): Promise<boolean> {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) return false;

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'Markdown',
            disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
}

async function sendResendEmail(toEmail: string, client: ClientProfile, tenders: TenderRecord[]): Promise<boolean> {
    const apiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL ?? 'Radar PNCP Direto <onboarding@resend.dev>';
    if (!apiKey) return false;

    const rows = tenders
        .map(
            (t) =>
                `<li style="margin-bottom:12px;"><strong>${escapeHtml(t.orgaoNome)}</strong> (${escapeHtml([t.municipio, t.uf].filter(Boolean).join('/'))}) — ${escapeHtml(formatBrlCurrency(t.valorTotalEstimadoBRL))}<br/>${escapeHtml(t.objeto)}<br/><small>Encerramento: ${escapeHtml(formatShortDate(t.dataEncerramentoProposta))}</small>${t.linkPortalPNCP ? ` · <a href="${escapeHtml(t.linkPortalPNCP)}">Ver no PNCP</a>` : ''}</li>`,
        )
        .join('');

    const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            from: fromEmail,
            to: [toEmail],
            subject: `[Radar PNCP] ${tenders.length} nova(s) licitação(ões) para ${client.name}`,
            html: `<h2>Radar PNCP Direto — ${escapeHtml(client.name)}</h2><p>Novos editais identificados hoje na API oficial do PNCP:</p><ol>${rows}</ol>`,
        }),
        signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
}

export function renderWhatsappQueueHtml(summaries: ClientRunSummary[], generatedAtIso: string): string {
    const cards = summaries
        .map((s) => {
            const btn = s.whatsappUrl
                ? `<a class="btn" href="${escapeHtml(s.whatsappUrl)}" target="_blank" rel="noopener noreferrer">Enviar no WhatsApp (1 clique) ↗</a>`
                : '<span class="muted">Sem WhatsApp cadastrado</span>';
            const statusTag = s.newTendersCount > 0
                ? `<span class="tag ok">${s.newTendersCount} nova(s) · ${escapeHtml(formatBrlCurrency(s.totalEstimatedValueBRL))}</span>`
                : '<span class="tag empty">0 novas hoje</span>';

            return `
            <article class="card">
              <div class="head">
                <div>
                  <h2>${escapeHtml(s.clientName)} <small>(${escapeHtml(s.plan)})</small></h2>
                  ${statusTag}
                </div>
                <div class="actions">
                  ${btn}
                  <button class="copy" onclick="copyMsg(this)">Copiar Texto</button>
                </div>
              </div>
              <pre class="msg">${escapeHtml(s.messageText)}</pre>
            </article>`;
        })
        .join('\n');

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Fila Diária WhatsApp — Radar PNCP Direto</title>
  <style>
    body { margin:0; font-family:Inter,system-ui,sans-serif; background:#0b1220; color:#f1f5f9; padding:24px; }
    .wrap { max-width:980px; margin:0 auto; }
    h1 { margin:0 0 6px; font-size:24px; }
    .sub { color:#94a3b8; margin:0 0 20px; font-size:14px; }
    .card { background:#111a2e; border:1px solid #1f2e4d; border-radius:14px; padding:18px; margin-bottom:16px; }
    .head { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:12px; }
    h2 { margin:0 0 6px; font-size:18px; }
    h2 small { color:#94a3b8; font-weight:500; }
    .tag { display:inline-block; padding:3px 10px; border-radius:999px; font-size:12px; font-weight:700; }
    .tag.ok { background:rgba(34,197,94,.16); color:#4ade80; border:1px solid rgba(34,197,94,.4); }
    .tag.empty { background:rgba(148,163,184,.16); color:#cbd5e1; }
    .actions { display:flex; gap:8px; flex-wrap:wrap; }
    .btn { background:#22c55e; color:#052e16; font-weight:800; padding:10px 14px; border-radius:8px; text-decoration:none; font-size:13px; }
    .copy { background:#1e293b; color:#e2e8f0; border:1px solid #334155; padding:10px 14px; border-radius:8px; cursor:pointer; font-size:13px; font-weight:600; }
    .msg { white-space:pre-wrap; background:#0f172a; border:1px solid #1e293b; padding:14px; border-radius:10px; font-family:ui-monospace,monospace; font-size:12.5px; color:#e2e8f0; margin:0; }
    .muted { color:#94a3b8; font-size:13px; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Fila Diária de Entrega (WhatsApp 1-Clique)</h1>
    <p class="sub">Gerado em ${escapeHtml(formatShortDate(generatedAtIso))} · Custo operacional: R$ 0,00 · Apenas editais novos (deduplicados por cliente).</p>
    ${cards || '<p class="muted">Nenhum cliente ativo encontrado.</p>'}
  </div>
  <script>
    function copyMsg(btn) {
      const text = btn.closest('.card').querySelector('.msg').innerText;
      navigator.clipboard.writeText(text).then(() => {
        const old = btn.innerText;
        btn.innerText = 'Copiado ✓';
        setTimeout(() => btn.innerText = old, 1500);
      });
    }
  </script>
</body>
</html>`;
}

export async function runMultiClientDelivery(options: RunClientsOptions): Promise<ClientRunSummary[]> {
    const statePath = options.statePath ?? path.resolve(process.cwd(), 'state/sent-tenders.json');
    const queueHtmlPath = options.queueHtmlPath ?? path.resolve(process.cwd(), 'out/daily-whatsapp-queue.html');
    const dryRun = options.dryRun ?? false;
    const persistState = options.persistState ?? true;
    const extractor = options.extractorFn ?? extractPncpTenders;

    const state = await loadSentState(statePath);
    const activeClients = options.clients.filter((c) => c.status === 'active' || c.status === 'trial');
    const summaries: ClientRunSummary[] = [];

    for (const client of activeClients) {
        const seenList = state.byClient[client.id] ?? [];
        const seenSet = new Set<string>(seenList);

        const { records } = await extractor({
            input: {
                mode: client.mode ?? 'propostas_abertas',
                keywords: client.keywords,
                uf: client.uf,
                modalidades: client.modalidades ?? ['6', '8', '4'],
                daysBack: 5,
                minEstimatedValue: client.minEstimatedValue ?? null,
                maxEstimatedValue: client.maxEstimatedValue ?? null,
                maxItems: Math.min(100, Math.max(5, client.maxItemsPerRun ?? 15)),
            },
            maxPagesPerSlice: 6,
        });

        const newTenders = filterNewTendersForClient(records, seenSet);
        const totalEstimatedValueBRL = Number(
            newTenders.reduce((sum, t) => sum + (t.valorTotalEstimadoBRL ?? 0), 0).toFixed(2),
        );

        const messageText =
            newTenders.length > 0
                ? buildDailyClientMessage(client, newTenders)
                : `Radar PNCP Direto (${client.name}): nenhum edital novo inédito encontrado nesta rodada. Seguimos monitorando diariamente às 07h30.`;

        let telegramSent = false;
        let emailSent = false;

        if (!dryRun && newTenders.length > 0) {
            if (client.telegramChatId) {
                telegramSent = await sendTelegramMessage(client.telegramChatId, messageText).catch(() => false);
            }
            if (client.email) {
                emailSent = await sendResendEmail(client.email, client, newTenders).catch(() => false);
            }
        }

        const waDigits = normalizeBrazilianPhoneToWhatsapp(client.whatsapp);
        const whatsappUrl =
            waDigits && newTenders.length > 0
                ? `https://wa.me/${waDigits}?text=${encodeURIComponent(messageText)}`
                : null;

        if (persistState && newTenders.length > 0) {
            const updatedSeen = [...seenList, ...newTenders.map((t) => t.numeroControlePNCP)];
            state.byClient[client.id] = updatedSeen.slice(-MAX_SEEN_IDS_PER_CLIENT);
        }

        summaries.push({
            clientId: client.id,
            clientName: client.name,
            plan: client.plan,
            matchedCount: records.length,
            newTendersCount: newTenders.length,
            totalEstimatedValueBRL,
            telegramSent,
            emailSent,
            whatsappUrl,
            messageText,
            newTenders,
        });
    }

    if (persistState) {
        await saveSentState(statePath, state);
    }

    await mkdir(path.dirname(queueHtmlPath), { recursive: true });
    await writeFile(queueHtmlPath, renderWhatsappQueueHtml(summaries, new Date().toISOString()), 'utf-8');

    return summaries;
}
