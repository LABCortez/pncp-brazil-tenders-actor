# Growth Playbook Operacional — Radar PNCP Direto (Custo Zero → Recorrência Semanal)

Este manual transforma o código do repositório em uma **máquina diária de aquisição e recorrência B2G** sem gastar 1 centavo fixo até validar caixa semanal recorrente.

---

## 1. Setup Inicial de 5 Minutos (Custo R$ 0)

1. **Personalize seu WhatsApp na Landing Page:**  
   Edite `docs-site/site-config.json` e substitua `"whatsappNumber": "5511999999999"` pelo seu número real (com `55` + DDD + número) e `"contactEmail"`. Faça commit e push na `main` — o GitHub Pages atualiza o site automaticamente em ~40 segundos.
2. **Crie seu Link de Cobrança Recorrente sem mensalidade (Pix Automático / Cartão):**
   - **Opção A — Asaas** (`asaas.com`, grátis sem mensalidade): menu **Links de Pagamento → Novo Link → Assinatura** (crie 2 links: **Semanal R$ 79** e **Mensal R$ 247**, habilitando **Pix Automático** + cartão).
   - **Opção B — Mercado Pago** (`mercadopago.com.br/ferramentas-para-vender/assinaturas`): crie plano mensal de **R$ 247** ou semanal de **R$ 79** sem taxa de adesão.
   - Cole os links em `docs-site/site-config.json` (`paymentLinks`). Nos primeiros 3–5 clientes, você também pode fechar no Pix direto e migrar para o link recorrente na renovação.
3. **Crie sua lista privada de clientes:**  
   Copie `clients.example.json` para `clients.local.json` (já protegido no `.gitignore`).

---

## 2. Rotina Diária de 90 Minutos (Meta: 20 Abordagens Cirúrgicas/Dia = 100/Semana)

### Bloco 1 (07h15 – 07h35) — Entrega aos Clientes Ativos & Testes (20 min)
```bash
npm run run-clients -- --config clients.local.json
```
- O script consulta o PNCP, remove editais já enviados (`state/sent-tenders.json`), dispara automaticamente para clientes no Telegram/E-mail (se configurado) e gera `out/daily-whatsapp-queue.html`.
- Abra `out/daily-whatsapp-queue.html` no navegador e clique nos botões **"Enviar no WhatsApp (1 clique)"** para entregar o alerta matinal em 2 minutos, sem risco de banimento.

### Bloco 2 (09h00 – 09h20) — Mineração de Leads Reais B2G (20 min)
Alterne entre os 3 nichos de maior giro na semana:
```bash
# Segunda/Quinta — TI & Informática
npm run mine-leads -- --niche "informatica,software,computador,notebook,servidor" --uf SP,MG,RJ,PR,RS,DF --days 7 --minValue 25000 --limit 25 --slug leads-ti

# Terça/Sexta — Saúde & Hospitalar
npm run mine-leads -- --niche "hospitalar,medicamento,saude,laboratorio,odontologico" --uf SP,MG,RJ,PR,RS,DF --days 7 --minValue 30000 --limit 25 --slug leads-saude

# Quarta — Engenharia & Manutenção Predial
npm run mine-leads -- --niche "engenharia,manutencao,obra,eletrica,ar condicionado,reforma" --uf SP,MG,RJ,PR,RS,DF --days 7 --minValue 40000 --limit 25 --slug leads-engenharia
```
- Importe `out/leads/*.csv` no Google Sheets (já vem com nome do sócio, telefone, valor contratado no PNCP e link `wa.me` pronto).

### Bloco 3 (09h20 – 10h10) — Envio de 20 Abordagens + Dossiê Sob Demanda (50 min)
- **Regra de ouro (anti-bloqueio e alta conversão):** nunca faça disparo em massa automatizado. Envie **20 mensagens 1-a-1 espaçadas** para sócios/comercial com o gancho personalizado da planilha.
- Assim que o prospect responder `"Sim"` / `"Pode mandar"`, gere o dossiê exclusivo dele em 5 segundos:
```bash
npm run generate-dossier -- --company "Nome da Empresa" --partner "Nome do Sócio" --niche "palavras,do,ramo" --uf SP,MG --maxItems 10
```
- Abra o HTML gerado em `out/dossiers/*.html` (imprima em PDF pelo navegador ou copie a mensagem pronta em `*-copy.txt`) e envie imediatamente.

---

## 3. Os 6 Scripts de Alta Conversão (Prontos para Usar)

### Script 1 — 1º Contato WhatsApp (PME Ativa no PNCP)
> Olá [Nome do Sócio], tudo bem? Vi nos dados públicos do PNCP que a [Empresa] já fornece para órgãos públicos em [UF] na área de [Nicho].
>
> Rodei nosso radar hoje cedo e separei **8 licitações abertas agora** no segmento de vocês somando **R$ [Valor]**, encerrando nos próximos dias.
>
> Posso te mandar esse dossiê gratuito por aqui para o seu comercial avaliar? *(Sem custo e sem compromisso — se não tiver interesse, basta responder PARAR).*

### Script 2 — 1º Contato Assessoria / Consultor de Licitações (White-Label R$ 997/mês)
> Olá [Nome], tudo bem? Vi que você atua com assessoria em licitações.
>
> Criamos um motor direto na API oficial do PNCP que entrega todo dia útil às 07h30 só os editais novos (sem repetição, filtrados por palavra-chave sem acento, UF e valor) já no formato de alerta de 2 linhas para você repassar aos seus clientes com a sua marca.
>
> Posso liberar um **piloto grátis de 7 dias para até 3 clientes seus** para você economizar 1h+ por dia de garimpo? Se curtir, o plano White-Label sai por R$ 997/mês (até 15 CNPJs).

### Script 3 — Entrega do Dossiê + Oferta 7 Dias Grátis
> Segue o dossiê da [Empresa] com os links diretos no PNCP!
>
> Se fizer sentido para o seu comercial não perder esses editais novos, posso ativar **7 dias grátis sem cartão** enviando todo dia útil às 07h30 aqui no WhatsApp (ou e-mail/Telegram).
>
> Depois do teste, se aprovar, fica só **R$ 79/semana** (ou **R$ 247/mês**) com **Garantia 3×100k**: se em alguma semana não chegarem pelo menos 3 editais aderentes somando R$ 100 mil+, a semana sai de graça. Ativo seus 7 dias hoje?

### Script 4 — Follow-Up D+2 (Sem resposta após 1º contato)
> Oi [Nome], passando rapidinho só porque um dos pregões que separei para a [Empresa] ([Cidade/UF] — [Valor]) encerra em poucos dias. Ainda quer que eu envie o PDF/links gratuitos?

### Script 5 — Fechamento no Dia 6 do Teste Grátis
> Oi [Nome]! Fechamos quase 1 semana do seu teste gratuito do Radar PNCP Direto — ao todo chegaram **[X] editais aderentes somando R$ [Y]** no seu perfil.
>
> Para manter o radar rodando amanhã às 07h30 sem interrupção, você prefere o **Semanal (R$ 79/semana)** ou o **Mensal (R$ 247/mês — 22% off)**? Posso mandar o link do Pix Automático agora (sem fidelidade e com a Garantia 3×100k).

### Script 6 — Quebra das 5 Objeções Mais Comuns
| Objeção | Resposta Curta e Eficaz |
| --- | --- |
| *"Já uso Effecti / ConLicitação / Licitei"* | "Ótimo! Quanto paga hoje? Nosso Radar não substitui robô de lance, ele resolve a captação diária limpa por R$ 247/mês direto no WhatsApp do comercial — e no Pro ainda avisa contratos de concorrentes vencendo em 60 dias. Testa 7 dias em paralelo grátis e compara." |
| *"O PNCP é de graça, eu mesmo olho"* | "Com certeza! A diferença é que ninguém tem 1h todo dia às 07h para cruzar 3 modalidades, limpar duplicados e checar prazo. Por R$ 79/semana você compra de volta 20 horas/mês do seu comercial — 1 único pregão que você não perder já paga 10 anos de assinatura." |
| *"Não quero fidelidade / tenho medo de pagar à toa"* | "Zero fidelidade e zero cartão no teste. E depois de assinar ainda tem a Garantia 3×100k: semana sem pelo menos 3 editais somando R$ 100 mil+ sai de graça." |
| *"Nunca participei de licitação"* | "Começamos pelos editais de Dispensa Eletrônica (modalidade 8) e Pregões menores no seu estado, onde a concorrência é muito menor. Posso te mandar o dossiê gratuito hoje só para você ver o volume de compras na sua área." |
| *"Vou ver com meu sócio"* | "Perfeito! Vou mandar o link do dossiê aberto em HTML/PDF que você encaminha pra ele em 1 clique — amanhã às 10h te pergunto se ativamos os 7 dias gratuitos." |

---

## 4. Trava Financeira (Regra de Reinvestimento por Recorrência Semanal)

| Recorrência Semanal Confirmada | Teto de Gasto Mensal | O Que Liberar |
| --- | --- | --- |
| **< R$ 500/semana** | **R$ 0,00 fixo** | Apenas stack grátis (PNCP + BrasilAPI + GitHub Pages + Asaas/MP + fila `wa.me`). |
| **R$ 500 – R$ 1.499/semana** | Até **R$ 150/mês** | Domínio `.com.br` (R$ 40/ano) + VPS leve para n8n/WhatsApp + testes Google Ads fundo de funil. |
| **R$ 1.500 – R$ 4.999/semana** | Até **15% do lucro** | Google/Meta Ads escalados (CAC < 30 dias) + API oficial WhatsApp Cloud + SDR comissionado. |
| **R$ 5.000+/semana** | Reinvestimento estruturado | Parcerias de **Success Fee (1%–3%)** em contratos de R$ 1M–10M + painel web multi-portal. |

---

## 5. Compliance LGPD & Boas Práticas
- Utilize apenas dados públicos de **Pessoas Jurídicas** oriundos do PNCP e Receita Federal (BrasilAPI).
- Sempre inclua opção de descadastramento imediato (*"responda PARAR"*); ao receber recusa, marque o CNPJ como opt-out e nunca reaborde.
- Respeite limites saudáveis de envio manual 1-a-1 no WhatsApp (máximo 20–30 novos contatos/dia em horário comercial) para preservar a saúde do número.
