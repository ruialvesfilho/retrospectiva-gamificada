"""Limpeza total do banco SQLite de retrospectivas.

Apaga TODOS os registros de todas as tabelas (salas, participantes, cards,
clusters, votos, plano_acao, roti_votos, kudos, power_ups) e roda VACUUM.

Uso local (desenvolvimento):
    python3 script/clean_database.py --dry-run   # apenas conta, nao altera
    python3 script/clean_database.py             # pede confirmacao digitada
    python3 script/clean_database.py --yes       # pula a confirmacao

Uso em producao: prefira o wrapper deploy/clean-database.sh, que faz backup,
para o servico, limpa e reinicia com health check:
    sudo ./deploy/clean-database.sh --dry-run
    sudo ./deploy/clean-database.sh
"""

from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path

DEFAULT_DATABASE_PATH = (
    Path(__file__).resolve().parent.parent / "data" / "retrospective.db"
)


def list_tables(connection: sqlite3.Connection) -> list[str]:
    return [
        row[0]
        for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' "
            "AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
    ]


def count_rows(connection: sqlite3.Connection, tables: list[str]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for table in tables:
        quoted = '"' + table.replace('"', '""') + '"'
        counts[table] = connection.execute(
            f"SELECT COUNT(*) FROM {quoted}"
        ).fetchone()[0]
    return counts


def clean_database(
    database_path: Path,
    *,
    dry_run: bool = False,
    assume_yes: bool = False,
) -> int:
    if not database_path.is_file():
        raise FileNotFoundError(f"Banco de dados nao encontrado: {database_path}")

    if dry_run:
        connection = sqlite3.connect(f"file:{database_path}?mode=ro", uri=True)
        try:
            counts = count_rows(connection, list_tables(connection))
        finally:
            connection.close()
        total = sum(counts.values())
        print(f"[dry-run] Nenhuma alteracao sera feita em: {database_path}")
        for table, count in counts.items():
            print(f"  {table}: {count}")
        print(f"[dry-run] Total: {total} registro(s) seriam removidos")
        return 0

    if not assume_yes:
        answer = input(
            f"Apagar TODOS os registros de {database_path}? "
            "Digite LIMPAR para confirmar: "
        )
        if answer.strip() != "LIMPAR":
            print("Cancelado. Nenhum registro foi apagado.")
            return 1

    connection = sqlite3.connect(database_path)
    try:
        connection.execute("PRAGMA foreign_keys = OFF")
        tables = list_tables(connection)
        before = count_rows(connection, tables)

        with connection:
            for table in tables:
                quoted = '"' + table.replace('"', '""') + '"'
                connection.execute(f"DELETE FROM {quoted}")

        connection.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        connection.execute("VACUUM")
        connection.execute("PRAGMA foreign_keys = ON")

        after = count_rows(connection, tables)
        integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
    finally:
        connection.close()

    for table in tables:
        print(f"{table}: {before[table]} registro(s) removido(s)")
    remaining = sum(after.values())
    print(f"Total removido: {sum(before.values())} | Restante: {remaining}")
    print(f"integrity_check: {integrity}")

    if remaining != 0 or integrity != "ok":
        print("ERRO: a limpeza nao concluiu como esperado.", file=sys.stderr)
        return 1

    print(f"Banco limpo com sucesso: {database_path}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Apaga todos os registros do banco de retrospectivas."
    )
    parser.add_argument(
        "--db-path",
        type=Path,
        default=DEFAULT_DATABASE_PATH,
        help=f"Caminho do SQLite (padrao: {DEFAULT_DATABASE_PATH})",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Apenas mostra a contagem por tabela; nao altera nada.",
    )
    parser.add_argument(
        "--yes",
        action="store_true",
        help="Nao pede confirmacao digitada (use apenas via wrapper confirmado).",
    )
    args = parser.parse_args(argv)

    try:
        return clean_database(
            args.db_path, dry_run=args.dry_run, assume_yes=args.yes
        )
    except FileNotFoundError as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
