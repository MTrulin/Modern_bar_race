import csv
import io
import json
import os
import urllib.request

SPREADSHEET_ID = "1BjaihYOGkMi5TJyt8fOigRs7er7e0XbHoNbsaU48yy4"
ABA = "Pontos_ate_semana"
NTFY_TOPICO = os.environ.get("NTFY_TOPICO", "").strip()  # Configurado em GitHub Secrets
SITE_URL = "https://mtrulin.github.io/Modern_bar_race/"  # Link do site no GitHub Pages
ARQUIVO_ESTADO = "ultima_data.txt"

MTGO_HISTORICO_URL = (
    "https://script.google.com/macros/s/"
    "AKfycbzCeEZTg8jpjTbQizZBLOYWBUozx6IQFECZfJcti0hJ9WmOu5Ibo9wgowBxTTDUfNO4/exec"
)
LANTERN_HISTORICO_URL = (
    "https://docs.google.com/spreadsheets/d/"
    "1k4dfiVoN2EGlCm1iKL1GOOjjT-0QyZOLry_s7j4lwtY/edit#gid=2026121801"
)
ARQUIVO_ESTADO_MTGO = "ultima_varredura_mtgo.txt"


def enviar_ntfy(titulo, mensagem, click_url=SITE_URL, tags=None, priority=4):
    if not NTFY_TOPICO:
        raise RuntimeError("Secret NTFY_TOPICO não configurado no GitHub Actions.")
    dados = {
        "topic": NTFY_TOPICO.strip(),
        "title": titulo,
        "message": mensagem,
        "priority": priority,
        "tags": tags if tags is not None else ["trophy", "sparkles"],
    }
    if click_url and click_url.startswith("http"):
        dados["click"] = click_url

    req = urllib.request.Request(
        "https://ntfy.sh",
        data=json.dumps(dados).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        print("Status ntfy:", resp.status, resp.read().decode("utf-8", errors="ignore"))


def ler_planilha():
    url = (
        f"https://docs.google.com/spreadsheets/d/{SPREADSHEET_ID}/gviz/tq"
        f"?tqx=out:csv&sheet={ABA}"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        texto = resp.read().decode("utf-8")
    return list(csv.reader(io.StringIO(texto)))


def verificar_ranking_modern():
    linhas = ler_planilha()
    if len(linhas) < 2 or len(linhas[0]) < 3:
        print("[Ranking Modern] Planilha vazia ou formato inesperado.")
        return

    cabecalho = linhas[0]
    ultima_data = ""
    for i in range(len(cabecalho) - 1, 1, -1):
        val = cabecalho[i].strip()
        if val:
            ultima_data = val
            break

    if not ultima_data:
        print("[Ranking Modern] Nenhuma data encontrada.")
        return

    data_salva = ""
    if os.path.exists(ARQUIVO_ESTADO):
        with open(ARQUIVO_ESTADO, "r", encoding="utf-8") as f:
            data_salva = f.read().strip()

    if not data_salva:
        with open(ARQUIVO_ESTADO, "w", encoding="utf-8") as f:
            f.write(ultima_data)
        print("[Ranking Modern] Primeira execução: memorizada a data atual:", ultima_data)
        return

    if ultima_data == data_salva:
        print("[Ranking Modern] Nenhuma novidade. Última data continua sendo:", ultima_data)
        return

    enviar_ntfy(
        f"Novo Torneio Modern ({ultima_data})",
        f"Um novo torneio ({ultima_data}) foi inserido na planilha.",
        click_url=SITE_URL,
        tags=["trophy", "sparkles"],
        priority=4,
    )

    with open(ARQUIVO_ESTADO, "w", encoding="utf-8") as f:
        f.write(ultima_data)


def verificar_mtgo():
    req = urllib.request.Request(
        MTGO_HISTORICO_URL, headers={"User-Agent": "Mozilla/5.0"}
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        info = json.loads(resp.read().decode("utf-8"))

    ultima_varredura = str(info.get("data", "")).strip()
    if not ultima_varredura:
        print("[MTGO] Nenhuma varredura encontrada no Histórico.")
        return

    salva = ""
    if os.path.exists(ARQUIVO_ESTADO_MTGO):
        with open(ARQUIVO_ESTADO_MTGO, "r", encoding="utf-8") as f:
            salva = f.read().strip()

    if ultima_varredura == salva:
        print("[MTGO] Sem nova varredura. Última continua sendo:", ultima_varredura)
        return

    n_l = int(info.get("lantern", 0))
    n_s = int(info.get("scales", 0))
    n_a = int(info.get("affinity", 0))
    n_nov = int(info.get("novidades", 0))
    total_novos = int(info.get("total_novos", n_l + n_s + n_a + n_nov))
    removidos = int(info.get("removidos", 0))
    status = str(info.get("status", "✓ OK")).strip()
    teve_erro = bool(status) and not status.startswith("✓")

    if teve_erro:
        titulo = f"⚠️ MTGO — Falha na Varredura ({ultima_varredura})"
        mensagem = (
            f"Status: {status}\n"
            f"Lantern: {n_l} | Scales: {n_s} | Affinity: {n_a} | Novidades: {n_nov}\n"
            f"Removidos (>60d): {removidos}"
        )
        enviar_ntfy(
            titulo,
            mensagem,
            click_url=LANTERN_HISTORICO_URL,
            tags=["warning", "black_joker"],
            priority=4,
        )
    elif total_novos > 0 or n_nov > 0:
        titulo = f"MTGO — Varredura ({ultima_varredura})"
        mensagem = (
            f"Lantern: {n_l}\n"
            f"Scales: {n_s}\n"
            f"Affinity: {n_a}\n"
            f"Novidades (Mox Opal): {n_nov}\n"
            f"Total novos: {total_novos} | Removidos (>60d): {removidos}"
        )
        enviar_ntfy(
            titulo,
            mensagem,
            click_url=LANTERN_HISTORICO_URL,
            tags=["black_joker", "sparkles"],
            priority=4,
        )
    else:
        print(f"[MTGO] Varredura ({ultima_varredura}) sem decks novos — notificação silenciada.")

    with open(ARQUIVO_ESTADO_MTGO, "w", encoding="utf-8") as f:
        f.write(ultima_varredura)


def main():
    if os.environ.get("MODO_TESTE") == "true":
        enviar_ntfy(
            "Teste Rank Modern",
            "Conexão do GitHub Actions com o ntfy funcionando! Você será avisado quando entrar um novo torneio.",
        )
        return

    try:
        verificar_ranking_modern()
    except Exception as e:
        print("[Ranking Modern] Erro:", e)

    try:
        verificar_mtgo()
    except Exception as e:
        print("[MTGO] Erro:", e)


if __name__ == "__main__":
    main()
