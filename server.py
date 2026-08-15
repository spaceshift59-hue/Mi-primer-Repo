from flask import Flask, request, jsonify, send_from_directory
import json
import os
from datetime import datetime

app = Flask(
    __name__,
    static_folder='static',
    static_url_path='',
    template_folder='static'
)

DB_FILE = 'datos_diarios.json'

# Inicializar el archivo JSON si no existe
if not os.path.exists(DB_FILE):
    with open(DB_FILE, 'w', encoding='utf-8') as f:
        json.dump([], f)

@app.route('/')
def index():
    return send_from_directory('static', 'index.html')

@app.route('/api/save', methods=['POST'])
def save_entry():
    try:
        data = request.json
        data['timestamp'] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        # Leer datos existentes
        with open(DB_FILE, 'r', encoding='utf-8') as f:
            entries = json.load(f)

        # Añadir nueva entrada
        entries.append(data)

        # Guardar todo
        with open(DB_FILE, 'w', encoding='utf-8') as f:
            json.dump(entries, f, indent=4, ensure_ascii=False)

        return jsonify({"status": "success", "message": "Registro guardado"}), 201

    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

if __name__ == '__main__':
    # Escucha en 0.0.0.0 para acceso en red local
    print("🚀 Servidor de diario iniciado...")
    app.run(host='0.0.0.0', port=5000, debug=True)
