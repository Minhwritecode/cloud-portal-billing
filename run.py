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
    app.config.from_mapping(
        OPENSTACK_MODE=os.getenv('OPENSTACK_MODE', 'mock').lower(),
        OPENSTACK_CLOUD=os.getenv('OPENSTACK_CLOUD', 'portal'),
        DATABASE_URL=os.getenv('DATABASE_URL', 'sqlite:///cloudportal.db'),
        BILLING_INTERVAL_SECONDS=int(os.getenv('BILLING_INTERVAL_SECONDS', '60')),
        SESSION_COOKIE_SAMESITE='Lax',
    )
    app.config.update(config or {})
    if app.config['OPENSTACK_MODE'] not in {'mock', 'real'} or app.config['BILLING_INTERVAL_SECONDS'] < 1:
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
    create_app().run(port=8000)
