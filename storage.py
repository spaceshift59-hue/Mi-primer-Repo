import json
import os
import threading
from datetime import datetime, timezone

import psycopg


CREATE_ENTRIES_TABLE = """
CREATE TABLE IF NOT EXISTS diary_entries (
    id UUID PRIMARY KEY,
    estres TEXT NOT NULL,
    comida TEXT NOT NULL,
    emocion TEXT NOT NULL,
    ideas TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
"""


class JsonStorage:
    """Almacenamiento de desarrollo y transición; no se usa al definir DATABASE_URL."""

    def __init__(self, file_path):
        self.file_path = file_path
        self.lock = threading.Lock()
        if not os.path.exists(self.file_path):
            with open(self.file_path, 'w', encoding='utf-8') as file:
                json.dump([], file)

    def save_entry(self, entry):
        record = {**entry, 'timestamp': datetime.now().strftime('%Y-%m-%d %H:%M:%S')}
        with self.lock:
            with open(self.file_path, 'r', encoding='utf-8') as file:
                entries = json.load(file)

            existing_index = next(
                (index for index, item in enumerate(entries) if item.get('id') == record['id']),
                None
            )
            if existing_index is None:
                entries.append(record)
            else:
                entries[existing_index] = record

            with open(self.file_path, 'w', encoding='utf-8') as file:
                json.dump(entries, file, indent=4, ensure_ascii=False)
        return record


class PostgresStorage:
    """Persistencia de producción en PostgreSQL, activada por DATABASE_URL."""

    def __init__(self, database_url):
        self.database_url = database_url

    def save_entry(self, entry):
        created_at = parse_iso_datetime(entry['createdAt'])
        with psycopg.connect(self.database_url) as connection:
            with connection.cursor() as cursor:
                cursor.execute(CREATE_ENTRIES_TABLE)
                cursor.execute(
                    """
                    INSERT INTO diary_entries (id, estres, comida, emocion, ideas, created_at)
                    VALUES (%(id)s, %(estres)s, %(comida)s, %(emocion)s, %(ideas)s, %(created_at)s)
                    ON CONFLICT (id) DO UPDATE SET
                        estres = EXCLUDED.estres,
                        comida = EXCLUDED.comida,
                        emocion = EXCLUDED.emocion,
                        ideas = EXCLUDED.ideas,
                        created_at = EXCLUDED.created_at,
                        updated_at = CURRENT_TIMESTAMP
                    """,
                    {**entry, 'created_at': created_at}
                )
            connection.commit()
        return entry


def parse_iso_datetime(value):
    try:
        parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError as error:
        raise ValueError('createdAt debe ser una fecha ISO válida.') from error
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed


def create_storage(json_file_path, database_url):
    return PostgresStorage(database_url) if database_url else JsonStorage(json_file_path)
