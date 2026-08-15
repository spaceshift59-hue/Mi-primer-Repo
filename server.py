import os
import uuid
from datetime import datetime, timezone

from flask import Flask, jsonify, request, send_from_directory

from storage import create_storage


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.join(BASE_DIR, 'datos_diarios.json')

app = Flask(__name__, static_folder='static', static_url_path='', template_folder='static')
storage = create_storage(DB_FILE, os.environ.get('DATABASE_URL'))


@app.route('/')
def index():
    return send_from_directory('static', 'index.html')


@app.route('/api/save', methods=['POST'])
def save_entry():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'status': 'error', 'message': 'Se requiere un objeto JSON válido.'}), 400

    try:
        entry = prepare_entry(data)
        saved_entry = storage.save_entry(entry)
        return jsonify({
            'status': 'success',
            'message': 'Registro guardado',
            'id': saved_entry['id']
        }), 201
    except ValueError as error:
        return jsonify({'status': 'error', 'message': str(error)}), 400
    except Exception:
        app.logger.exception('No se pudo guardar el registro.')
        return jsonify({
            'status': 'error',
            'message': 'No se pudo guardar el registro. Inténtalo de nuevo.'
        }), 500


def prepare_entry(data):
    """Normaliza solicitudes nuevas y conserva compatibilidad con clientes antiguos."""
    entry_id = data.get('id') or str(uuid.uuid4())
    try:
        entry_id = str(uuid.UUID(str(entry_id)))
    except (AttributeError, TypeError, ValueError) as error:
        raise ValueError('El id debe ser un UUID válido.') from error

    created_at = data.get('createdAt') or datetime.now(timezone.utc).isoformat()
    if not isinstance(created_at, str):
        raise ValueError('createdAt debe ser una fecha ISO válida.')

    return {
        'id': entry_id,
        'createdAt': created_at,
        'estres': str(data.get('estres', '')),
        'comida': str(data.get('comida', '')),
        'emocion': str(data.get('emocion', '')),
        'ideas': str(data.get('ideas', '')),
    }


if __name__ == '__main__':
    print('🚀 Servidor de diario iniciado en modo desarrollo...')
    app.run(host='0.0.0.0', port=int(os.environ.get('PORT', 5000)), debug=True)
