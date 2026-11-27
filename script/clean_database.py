import sqlite3
from pathlib import Path

DATABASE_PATH = Path(__file__).resolve().parent.parent / "data" / "retrospective.db"


def clean_database(database_path: Path) -> None:
    if not database_path.is_file():
        raise FileNotFoundError(f"Banco de dados não encontrado: {database_path}")

    connection = sqlite3.connect(database_path)
    try:
        connection.execute("PRAGMA foreign_keys = OFF")

        tables = [
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' "
                "AND name NOT LIKE 'sqlite_%' ORDER BY name"
            )
        ]

        with connection:
            for table in tables:
                quoted_table = '"' + table.replace('"', '""') + '"'
                cursor = connection.execute(f'DELETE FROM {quoted_table}')
                print(f"{table}: {cursor.rowcount} registro(s) removido(s)")

        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("VACUUM")
        print(f"Banco limpo com sucesso: {database_path}")
    finally:
        connection.close()


if __name__ == "__main__":
    clean_database(DATABASE_PATH)
