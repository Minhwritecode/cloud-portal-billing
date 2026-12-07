import sqlite3

import click
from flask import Blueprint, abort, current_app, g, jsonify, request, session
from keystoneauth1 import exceptions as auth_errors
from openstack import exceptions as sdk_errors
from requests.exceptions import RequestException, Timeout
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

from database.storage import db
from openstack_client.portal import RATES, get_backend
from openstack_client.connection import get_connection

api = Blueprint('portal', __name__, url_prefix='/api')


def body():
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400, 'Yêu cầu phải là một đối tượng JSON.')
    return data


@api.before_request
def identify():
    if request.method != 'GET' and request.headers.get('X-Portal-Request') != '1':
        abort(403, 'Thiếu header X-Portal-Request.')
    if request.endpoint == 'portal.login':
        return
    g.project = db().execute(
        """SELECT p.* FROM projects p JOIN accounts a USING(scope)
           WHERE username=? AND mode=?""", (session.get('username'), current_app.config['OPENSTACK_MODE'])
    ).fetchone()
    if g.project is None:
        abort(401, 'Vui lòng đăng nhập.')


def session_info():
    return jsonify(username=session['username'], project=g.project['project_id'], mode=g.project['mode'])


@api.post('/login')
def login():
    data = body()
    username, password = data.get('username'), data.get('password')
    if not isinstance(username, str) or not isinstance(password, str):
        abort(400, 'Cần tên đăng nhập và mật khẩu.')
    account = db().execute('SELECT * FROM accounts JOIN projects USING(scope) WHERE username=? AND mode=?',
                           (username, current_app.config['OPENSTACK_MODE'])).fetchone()
    if not account or not check_password_hash(account['password_hash'], password):
        abort(401, 'Sai tài khoản hoặc mật khẩu.')
    session.clear()
    session['username'] = username
    g.project = account
    return session_info()


api.get('/session')(session_info)


@api.post('/logout')
def logout():
    session.clear()
    return '', 204


@api.get('/catalog')
def catalog():
    data = get_backend(g.project).catalog()
    return jsonify({**data, 'flavors': [{**f, 'hourlyRateVnd': RATES.get(f['name'])} for f in data['flavors']]})


@api.get('/vms')
def vms():
    return jsonify(get_backend(g.project).list())


@api.post('/vms')
def create_vm():
    data = body()
    keys = ('name', 'imageId', 'flavorId', 'networkId')
    if any(not isinstance(data.get(k), str) or not data[k].strip() for k in keys):
        abort(400, 'Cần tên VM, imageId, flavorId và networkId.')
    name = data['name'].strip()
    if len(name) > 128:
        abort(400, 'Tên VM dài tối đa 128 ký tự.')
    backend = get_backend(g.project)
    resources = backend.catalog()
    for key, group in zip(keys[1:], ('images', 'flavors', 'networks')):
        item = next((r for r in resources[group] if r['id'] == data[key]), None)
        if item is None:
            abort(400, f'{key} không có trong danh mục project.')
        if group == 'flavors' and item['name'] not in RATES:
            abort(400, 'Flavor chưa có giá demo.')
    return jsonify(backend.create(name, data['imageId'], data['flavorId'], data['networkId'])), 201


@api.get('/vms/<uuid:vm_id>')
def detail(vm_id):
    return jsonify(get_backend(g.project).get(str(vm_id)))


@api.get('/vms/<uuid:vm_id>/console')
def console(vm_id):
    return jsonify(output=get_backend(g.project).console(str(vm_id)))


@api.post('/vms/<uuid:vm_id>/actions')
def action(vm_id):
    value = body().get('action')
    if value not in ('start', 'stop', 'delete'):
        abort(400, 'Thao tác không hợp lệ.')
    get_backend(g.project).action(str(vm_id), value)
    return '', 202


@api.get('/billing')
def history():
    rows = db().execute('SELECT * FROM ledger WHERE scope=? ORDER BY period DESC, vm_id', (g.project['scope'],))
    entries = [dict(cycleWindow=r['period'], instanceId=r['vm_id'], instanceName=r['name'], flavorName=r['flavor'],
                    vmStatus=r['status'], computeVnd=r['compute'], storageVnd=r['storage'], networkVnd=r['network'],
                    totalVnd=r['compute'] + r['storage'] + r['network']) for r in rows]
    return jsonify(entries=entries, totalVnd=sum(e['totalVnd'] for e in entries))


def register(app):
    app.register_blueprint(api)

    @app.after_request
    def private_response(response):
        if request.path.startswith('/api/'):
            response.cache_control.no_store = True
        return response

    @app.errorhandler(HTTPException)
    def http_error(exc):
        return jsonify(message=exc.description), exc.code

    def cloud_error(exc):
        status = getattr(exc, 'status_code', None) or getattr(exc, 'http_status', None)
        if isinstance(exc, (Timeout, sdk_errors.ResourceTimeout, auth_errors.ConnectTimeout)):
            return jsonify(message='OpenStack hết thời gian chờ. Kiểm tra lại danh sách VM.'), 504
        messages = {400: 'OpenStack từ chối dữ liệu đầu vào.', 401: 'Thông tin xác thực cloud hết hiệu lực.',
                    403: 'OpenStack từ chối quyền thao tác.', 404: 'Không tìm thấy tài nguyên trong project.',
                    409: 'Trạng thái tài nguyên hoặc quota chưa cho phép thao tác.'}
        return jsonify(message=messages.get(status, 'Không thể hoàn tất yêu cầu qua OpenStack.')), (
            status if status in (400, 403, 404, 409) else 502)
    for cls in (auth_errors.ClientException, sdk_errors.SDKException, RequestException):
        app.register_error_handler(cls, cloud_error)

    @app.teardown_appcontext
    def close_clouds(error):
        for conn in g.pop('cloud_connections', {}).values():
            conn.close()

    @app.cli.command('add-user')
    @click.argument('username')
    @click.option('--project', help='Mã project mô phỏng.')
    @click.option('--cloud', help='Named cloud cho đúng project DevStack.')
    @click.password_option()
    def add_user(username, project, cloud, password):
        mode = app.config['OPENSTACK_MODE']
        if mode == 'real':
            if project:
                raise click.UsageError('Chế độ real lấy project ID từ Keystone.')
            cloud = cloud or app.config['OPENSTACK_CLOUD']
            with get_connection(cloud) as conn:
                project = conn.current_project_id
        elif cloud:
            raise click.UsageError('Chế độ mock dùng --project.')
        if not project:
            raise click.UsageError('Cần một project có ID.')
        scope = f'{mode}:{project}'
        try:
            with db():
                db().execute('INSERT OR IGNORE INTO projects VALUES (?, ?, ?, ?)', (scope, mode, project, cloud))
                stored_cloud = db().execute('SELECT cloud FROM projects WHERE scope=?', (scope,)).fetchone()[0]
                if stored_cloud != cloud:
                    raise click.ClickException('Project đã gắn với một named cloud khác.')
                db().execute('INSERT INTO accounts VALUES (?, ?, ?)', (username, generate_password_hash(password), scope))
        except sqlite3.IntegrityError as exc:
            raise click.ClickException('Tên tài khoản đã tồn tại.') from exc
        click.echo(f'{username} → {scope}')
