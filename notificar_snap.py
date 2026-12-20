import json
import os
import urllib.request

NTFY_TOPICO_SNAP = os.environ.get("NTFY_TOPICO_SNAP", "").strip()  # Configurado em GitHub Secrets
SNAP_WEBAPP_URL = (
    "https://script.google.com/macros/s/"
    "AKfycbx6-SXVoMbr4SGtBkJJyGMAh-jELJb2wc7e-TyTcFViDMuXfcun3Qx4Nxdvp-97Sb_D/exec"
)
SNAP_SHEET_URL = (
    "https://docs.google.com/spreadsheets/d/"
    "1TBaEqq_yFfrTJWNkYEAxN3Wc1Jh-4RP4Abhzimp6BDs/edit"
)
ARQUIVO_ESTADO_SNAP = "ultima_varredura_snap.txt"


def enviar_ntfy(titulo, mensagem, click_url=SNAP_SHEET_URL, tags=None, priority=4):
    if not NTFY_TOPICO_SNAP:
        raise RuntimeError("Secret NTFY_TOPICO_SNAP não configurado no GitHub Actions.")
    dados = {
        "topic": NTFY_TOPICO_SNAP.strip(),
        "title": titulo,
        "message": mensagem,
        "priority": priority,
        "tags": tags if tags is not None else ["zap", "sparkles"],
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
        print("Status ntfy (Snap):", resp.status, resp.read().decode("utf-8", errors="ignore"))


def verificar_snap():
    req = urllib.request.Request(
        SNAP_WEBAPP_URL, headers={"User-Agent": "Mozilla/5.0"}
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        info = json.loads(resp.read().decode("utf-8"))

    ultima_varredura = str(info.get("data", "")).strip()
    if not ultima_varredura:
        print("[MTGO Snap] Nenhuma varredura finalizada ainda.")
        return

    salva = ""
    if os.path.exists(ARQUIVO_ESTADO_SNAP):
        with open(ARQUIVO_ESTADO_SNAP, "r", encoding="utf-8") as f:
            salva = f.read().strip()

    if ultima_varredura == salva:
        print("[MTGO Snap] Sem nova varredura. Última continua sendo:", ultima_varredura)
        return

    novos = int(info.get("novos", 0))
    total_ativos = int(info.get("total_ativos", 0))
    removidos = int(info.get("removidos", 0))
    status = str(info.get("status", "✓ OK")).strip()
    teve_erro = bool(status) and not status.startswith("✓")

    if teve_erro:
        titulo = f"⚠️ MTGO Snapcaster — Falha ({ultima_varredura})"
        mensagem = (
            f"Status: {status}\n"
            f"Decks novos: {novos} | Ativos (30d): {total_ativos}\n"
            f"Removidos (>30d): {removidos}"
        )
        enviar_ntfy(
            titulo,
            mensagem,
            click_url=SNAP_SHEET_URL,
            tags=["warning", "zap"],
            priority=4,
        )
    elif novos > 0:
        titulo = f"MTGO Snapcaster — {novos} novo(s) ({ultima_varredura})"
        mensagem = (
            f"Novos decks (2+ Snapcaster Mage): {novos}\n"
            f"Total ativos (30d): {total_ativos} | Removidos (>30d): {removidos}"
        )
        enviar_ntfy(
            titulo,
            mensagem,
            click_url=SNAP_SHEET_URL,
            tags=["zap", "sparkles"],
            priority=4,
        )
    else:
        print(f"[MTGO Snap] Varredura ({ultima_varredura}) sem decks novos — notificação silenciada.")

    with open(ARQUIVO_ESTADO_SNAP, "w", encoding="utf-8") as f:
        f.write(ultima_varredura)


def main():
    if os.environ.get("MODO_TESTE") == "true":
        enviar_ntfy(
            "Teste MTGO Snapcaster",
            "Conexão do GitHub Actions com o novo tópico ntfy de decks de Snap funcionando!",
            click_url=SNAP_SHEET_URL,
            tags=["zap", "white_check_mark"],
            priority=3,
        )
        return

    verificar_snap()


if __name__ == "__main__":
    main()
