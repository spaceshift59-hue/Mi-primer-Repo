# Preparación para Render y PostgreSQL

Este repositorio usa JSON en desarrollo local y PostgreSQL cuando `DATABASE_URL` está definida. No migra automáticamente `datos_diarios.json`.

## Render

- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `gunicorn server:app`

Render proporciona `PORT` automáticamente a Gunicorn. En desarrollo, `python3 server.py` escucha en `0.0.0.0` y usa `PORT` o el puerto 5000 por defecto.
El archivo `gunicorn.conf.py` hace que `gunicorn server:app` escuche en `0.0.0.0:$PORT` (puerto 8000 si no se define).

## Variables de entorno

En Render, cuando PostgreSQL de Supabase esté listo, define:

```text
DATABASE_URL=postgresql://USUARIO:CONTRASENA@HOST:PUERTO/BASE_DE_DATOS?sslmode=require
```

No copies esa URL en archivos del repositorio. Con `DATABASE_URL`, la app usa PostgreSQL y crea `diary_entries` si no existe. Sin ella, continúa usando `datos_diarios.json` localmente.

## Tabla

El esquema está en `schema.sql`. `id` es una clave primaria UUID y el UPSERT por `id` evita crear una segunda fila si el frontend reintenta el mismo registro.
