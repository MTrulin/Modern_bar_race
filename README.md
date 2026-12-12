# 🏆 Ranking Modern Inside — Bar Race Histórico (2023–2026)

Visualização interativa (Bar Race) e fichas históricas de jogadores do ranking de **Magic: The Gathering — Modern** da **Inside Games**.

👉 **Acesse ao vivo:** https://mtrulin.github.io/Modern_bar_race/

## Como funciona

- **Histórico fechado (`1S2023`–`1S2026`):** embutido no `index.html` para abertura instantânea.
- **Semestre em andamento (`2S2026`):** sincronizado **ao vivo** direto do Google Sheets toda vez que a página é aberta (com fallback automático e snapshot offline).
- **Notificações automáticas:** o workflow em `.github/workflows/notificar.yml` executa `notificar_torneio.py` a cada 5 minutos para alertar via `ntfy` assim que uma nova etapa entra na planilha.

## Arquivos do repositório

- `index.html` — Aplicação web do Bar Race, fichas de jogadores, exportação PNG e vídeo.
- `notificar_torneio.py` — Script que monitora novas datas na planilha e envia alerta no `ntfy`.
- `ultima_data.txt` — Última data notificada pelo workflow.
- `.github/workflows/notificar.yml` — Automação do GitHub Actions.