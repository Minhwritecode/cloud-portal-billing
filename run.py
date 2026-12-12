import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, send_from_directory

from app.portal import register
from database.storage import init_storage


def create_app(config=None) -> Flask:
    load_dotenv()
    dist = Path(__file__).resolve().parent / 'stratacloud-billing' / 'dist'
    app = Flask(__name__, static_folder=str(dist / 'assets'), static_url_path='/assets')
    try:
        interval = int(os.getenv('BILLING_INTERVAL_SECONDS', '60'))
    except ValueError as exc:
        raise ValueError('Kiểm tra OPENSTACK_MODE và BILLING_INTERVAL_SECONDS.') from exc
    app.config.from_mapping(
        OPENSTACK_MODE=os.getenv('OPENSTACK_MODE', 'mock').lower(),
        OPENSTACK_CLOUD=os.getenv('OPENSTACK_CLOUD', 'portal'),
        DATABASE_URL=os.getenv('DATABASE_URL', 'sqlite:///cloudportal.db'),
        BILLING_INTERVAL_SECONDS=interval,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE='Lax',
        SESSION_COOKIE_SECURE=os.getenv('SESSION_COOKIE_SECURE', '').lower() in {'1', 'true', 'yes'},
    )
    app.config.update(config or {})
    if (
        app.config['OPENSTACK_MODE'] not in {'mock', 'real'}
        or not isinstance(app.config['BILLING_INTERVAL_SECONDS'], int)
        or app.config['BILLING_INTERVAL_SECONDS'] < 1
    ):
        raise ValueError('Kiểm tra OPENSTACK_MODE và BILLING_INTERVAL_SECONDS.')
    init_storage(app)
    register(app)

    @app.get('/')
    def index():
        return send_from_directory(dist, 'index.html')

    @app.get('/health')
    def health():
        return jsonify({'status': 'ok', 'service': 'cloud-portal'})

    return app


if __name__ == '__main__':
    host = os.getenv('HOST', '127.0.0.1')
    port = int(os.getenv('PORT', '8000'))
    create_app().run(host=host, port=port)
