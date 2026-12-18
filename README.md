# 🏆 Ranking Modern Inside — Bar Race Histórico (2023–2026)

Visualização interativa (Bar Race), estatísticas históricas e comparação 1v1 do ranking de **Magic: The Gathering — Modern** da **Inside Games**.

👉 **Acesse ao vivo:** https://mtrulin.github.io/Modern_bar_race/

## Recursos

- **3 métricas na corrida:** **Pontos acumulados**, **Winrate** (corte fixo de 25% do total final de torneios do período) e **Presenças**.
- **Seletor de períodos dinâmico:** Acumulado geral, por ano ou por semestre.
- **Sincronização ao vivo do `2S2026`:** lê direto do Google Sheets ao abrir a página (com fallback automático e snapshot offline).
- **Fichas completas e Comparação 1v1:** histórico semestre a semestre, curva de pontos e tendência de winrate (últimos 5 torneios).
- **Links compartilháveis:** suporte a `?periodo=...`, `?metrica=...`, `?jogador=...` e `?comparar=A,B`.
- **Notificações automáticas:** `.github/workflows/notificar.yml` roda `notificar_torneio.py` a cada 5 minutos usando o GitHub Secret `NTFY_TOPICO`.

## Estrutura do repositório

- `index.html` — Estrutura da página, metadados Open Graph e favicon.
- `styles.css` — Estilos responsivos (desktop e celular).
- `app.js` — Motor da corrida, 3 métricas, comparador 1v1, links compartilháveis e sincronização ao vivo.
- `data/closed_base.js` — Histórico fechado (`1S2023`–`1S2026`), mapeamento de aliases e snapshot offline do `2S2026`.
- `notificar_torneio.py` / `ultima_data.txt` / `.github/workflows/notificar.yml` — Alerta automático de novas etapas via `ntfy`.