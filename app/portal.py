import sqlite3
from calendar import monthrange
import json
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import click
from flask import Blueprint, abort, current_app, g, jsonify, request, session
from keystoneauth1 import exceptions as auth_errors
from openstack import exceptions as sdk_errors
from requests.exceptions import RequestException, Timeout
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

from database.storage import db
from billing.invoices import invoice_unbilled
from billing.pricing import FLOATING_IP_RATE, SHUTOFF_RATIO, STORAGE_RATE, compute_price, effective_rates, utc_hour
from openstack_client.portal import get_backend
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
    if request.endpoint in {'portal.login', 'portal.access_options', 'portal.signup'}:
        return
    g.project = db().execute(
        """SELECT p.* FROM projects p JOIN accounts a USING(scope)
           WHERE username=? AND mode=?""", (session.get('username'), current_app.config['OPENSTACK_MODE'])
    ).fetchone()
    if g.project is None:
        abort(401, 'Vui lòng đăng nhập.')


def is_pricing_admin():
    return db().execute('SELECT 1 FROM pricing_admins WHERE username=?', (session['username'],)).fetchone() is not None


def session_info():
    return jsonify(pricingAdmin=is_pricing_admin(), username=session['username'], project=g.project['project_id'], mode=g.project['mode'])


@api.get('/access')
def access_options():
    return jsonify(canRegister=current_app.config['OPENSTACK_MODE'] == 'mock')


@api.post('/register')
def signup():
    if current_app.config['OPENSTACK_MODE'] != 'mock':
        abort(403, 'Quản trị viên cấp tài khoản gắn với project OpenStack.')
    data = body()
    username, password = data.get('username'), data.get('password')
    if not isinstance(username, str) or not 3 <= len(username.strip()) <= 80:
        abort(400, 'Tên đăng nhập cần từ 3 đến 80 ký tự.')
    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        abort(400, 'Mật khẩu cần từ 8 đến 128 ký tự.')
    username = username.strip()
    project = 'lab-' + uuid4().hex
    scope = 'mock:' + project
    hashed = generate_password_hash(password)
    try:
        with db():
            db().execute('INSERT INTO projects VALUES (?, ?, ?, NULL)', (scope, 'mock', project))
            db().execute('INSERT INTO accounts VALUES (?, ?, ?)', (username, hashed, scope))
    except sqlite3.IntegrityError:
        abort(409, 'Tên đăng nhập đã được sử dụng.')
    session.clear()
    session['username'] = username
    g.project = db().execute('SELECT * FROM projects WHERE scope=?', (scope,)).fetchone()
    return session_info(), 201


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
    rates = effective_rates()
    return jsonify({**data, 'flavors': [{**f, 'hourlyRateVnd': rates.get(f['name'])} for f in data['flavors']]})


@api.get('/pricing')
def pricing():
    rates = effective_rates()
    scheduled = db().execute(
        'SELECT flavor, hourly_vnd AS hourlyVnd, effective_hour AS effectiveAt FROM flavor_rates '
        'WHERE mode=? AND effective_hour>? ORDER BY effective_hour, flavor',
        (g.project['mode'], utc_hour().isoformat()))
    return jsonify(rates=[dict(flavor=name, active=price, shutoff=compute_price(price, 'SHUTOFF'))
                          for name, price in sorted(rates.items(), key=lambda pair: pair[1])],
                   scheduled=[dict(row) for row in scheduled],
                   volume=STORAGE_RATE, floatingIp=FLOATING_IP_RATE)


@api.post('/pricing')
def schedule_price():
    if not is_pricing_admin():
        abort(403, 'Chỉ quản trị viên bảng giá được đặt đơn giá.')
    data = body()
    price, flavor = data.get('hourlyVnd'), data.get('flavor')
    if type(price) is not int or not 1 <= price <= 1_000_000_000:
        abort(400, 'Đơn giá phải là số nguyên dương tối đa một tỷ đồng.')
    if flavor not in [item['name'] for item in get_backend(g.project).catalog()['flavors']]:
        abort(400, 'Flavor không có trong danh mục.')
    try:
        at = datetime.strptime(data.get('effectiveAt', ''), '%Y-%m-%dT%H:00').replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        abort(400, 'Chọn thời điểm bắt đầu đúng đầu giờ UTC.')
    if at <= utc_hour():
        abort(400, 'Đơn giá mới phải bắt đầu từ một giờ UTC trong tương lai.')
    try:
        with db():
            db().execute('INSERT INTO flavor_rates VALUES (?, ?, ?, ?)',
                         (g.project['mode'], flavor, at.isoformat(), price))
    except sqlite3.IntegrityError:
        abort(409, 'Flavor đã có đơn giá tại thời điểm này.')
    return jsonify(flavor=flavor, hourlyVnd=price, effectiveAt=at.isoformat()), 201


@api.get('/usage')
def usage():
    rows = db().execute('SELECT vm_id AS id, name, status, active_seconds AS activeSeconds, '
                        'shutoff_seconds AS shutoffSeconds, observed FROM meter_samples '
                        'WHERE scope=? ORDER BY observed DESC, name', (g.project['scope'],))
    return jsonify([dict(row) for row in rows])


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
        if group == 'flavors' and item['name'] not in effective_rates():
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


def _feature_state():
    row = db().execute('SELECT payload FROM portal_state WHERE scope=?', (g.project['scope'],)).fetchone()
    if row:
        return json.loads(row['payload'])
    now = datetime.now(timezone.utc).isoformat()
    state = {
        'policy': {'shutoffRateRatio': float(SHUTOFF_RATIO), 'cinderGbHourlyVnd': STORAGE_RATE, 'floatingIpHourlyVnd': FLOATING_IP_RATE,
                   'vatRate': .08, 'currency': 'VND', 'usdExchangeRate': 25000,
                   'autoInvoiceDay': 1, 'monthlyBudgetVnd': 5000000},
        'walletBalanceVnd': 0, 'invoices': [], 'payments': [],
        'inventory': [{'id':'sku-seed','sku':'COMPUTE-S','name':'Compute capacity','category':'compute_pool',
                       'unit':'vCPU','currentStock':64,'reservedStock':12,'minThreshold':8,'maxCapacity':96,
                       'dailyBurnRate':2,'unitCostVnd':1200,'supplier':'Internal pool',
                       'linkedOpenStackResource':'nova:compute','autoReorderEnabled':False,'lastRestockedAt':now}],
        'movements': [], 'reportSchedules': [], 'generatedReports': [], 'spendSeries': [],
        'budgetGuardrail': {'enabled':False,'warningThresholdPct':80,'autoStopThresholdPct':100,
                            'targetEnvironments':['dev','staging'],'notifyEmails':'','lastEvaluatedAt':now,
                            'currentStatus':'nominal'},
        'guardrailEvents': [], 'computeSchedules': []
    }
    in_transaction = db().in_transaction
    db().execute('INSERT OR IGNORE INTO portal_state(scope,payload) VALUES(?,?)',
                 (g.project['scope'], json.dumps(state)))
    if not in_transaction:
        db().commit()
    return json.loads(db().execute('SELECT payload FROM portal_state WHERE scope=?', (g.project['scope'],)).fetchone()[0])


def _save_feature_state(state):
    db().execute('UPDATE portal_state SET payload=? WHERE scope=?',
                 (json.dumps(state), g.project['scope']))
    db().commit()


def daily_spend(ledger, monthly_budget):
    today = datetime.now(timezone.utc).date()
    days = {}
    for offset in range(13, -1, -1):
        day = today - timedelta(days=offset)
        days[day.isoformat()] = dict(label=day.strftime('%d/%m'), computeVnd=0, storageVnd=0,
                                    networkVnd=0, inventoryVnd=0, totalVnd=0,
                                    budgetTargetVnd=round(monthly_budget / monthrange(day.year, day.month)[1]))
    for entry in ledger:
        day = days.get(entry['cycleWindow'][:10])
        if day is not None:
            for key in ('computeVnd', 'storageVnd', 'networkVnd', 'totalVnd'):
                day[key] += entry[key]
    return list(days.values())


@api.get('/dashboard')
def dashboard():
    state = _feature_state()
    backend = get_backend(g.project)
    catalog = backend.catalog()
    vms = backend.list()
    ledger = [dict(id=f"{r['vm_id']}:{r['period']}", idempotencyKey=f"{r['period']}:{r['vm_id']}",
                   cycleWindow=r['period'], instanceId=r['vm_id'], instanceName=r['name'],
                   projectName=g.project['project_id'], flavorName=r['flavor'], vmStatus=r['status'],
                   computeVnd=r['compute'], storageVnd=r['storage'], networkVnd=r['network'],
                   totalVnd=r['compute']+r['storage']+r['network'], appliedRatio=float(SHUTOFF_RATIO) if r['status']=='SHUTOFF' else 1,
                   createdAt=r['period']) for r in db().execute(
                       'SELECT * FROM ledger WHERE scope=? ORDER BY period DESC', (g.project['scope'],))]
    rates = effective_rates()
    flavor_rows = catalog.get('flavors', [])
    flavors = [{'id':f['id'],'name':f['name'],'vcpus':f.get('vcpus',1),'ramMb':f.get('ramMb',1024),
                'diskGb':f.get('diskGb',10),'hourlyRateVnd':rates.get(f['name'],0)} for f in flavor_rows]
    images = [{'id':i['id'],'name':i['name'],'status':'active','minDiskGb':0,'sizeMb':0,'osDistro':'Linux'}
              for i in catalog.get('images', [])]
    networks = [{'id':n['id'],'name':n['name'],'status':'ACTIVE','cidr':'','shared':False,'external':False}
                for n in catalog.get('networks', [])]
    instances = [{'id':v['id'],'name':v['name'],'projectId':g.project['project_id'],
                  'projectName':g.project['project_id'],'environment':'dev',
                  'flavorId':next((f['id'] for f in flavor_rows if f['name']==v.get('flavor')), ''),
                  'imageId':v.get('image',''),'networkId':v.get('networkId',''),
                  'status':v['status'],'privateIp':(v.get('addresses') or [''])[0],
                  'floatingIp':v.get('floatingIpAddress'), 'attachedVolumeGb':v.get('attachedVolumeGb',0),'createdAt':v.get('createdAt',datetime.now(timezone.utc).isoformat()),
                  'uptimeHours':0,'hostNode':'OpenStack'} for v in vms]
    state.update(connection={'mode':g.project['mode'],'cloudName':'','authUrl':'','regionName':'RegionOne',
                            'projectName':g.project['project_id'],'username':session['username'],
                            'lastVerifiedAt':datetime.now(timezone.utc).isoformat(),
                            'keystoneStatus':'connected' if g.project['mode']=='real' else 'simulated',
                            'services':{k:'UP' for k in ('keystone','nova','neutron','glance','cinder')}},
                 flavors=flavors, images=images, networks=networks, instances=instances, ledger=ledger,
                 spendSeries=daily_spend(ledger, state['policy']['monthlyBudgetVnd']))
    return jsonify(state)


@api.route('/<path:feature_path>', methods=['POST', 'PATCH'])
def feature_action(feature_path):
    """Persist the non-cloud prototype modules inside the signed-in project scope."""
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        abort(400, 'Dữ liệu không hợp lệ.')
    db().execute('BEGIN IMMEDIATE')
    state = _feature_state()
    now = datetime.now(timezone.utc).isoformat()
    parts = feature_path.strip('/').split('/')
    result = {'ok': True}
    if parts == ['invoices', 'generate']:
        result = invoice_unbilled(g.project, data, state['policy']['vatRate'])
        state['invoices'].append(result)
    elif parts[0] == 'invoices' and len(parts) == 3 and parts[2] == 'pay':
        inv=next((i for i in state['invoices'] if i['id']==parts[1]),None)
        if inv is None: abort(404,'Không tìm thấy hóa đơn trong project.')
        if inv['status']=='paid': abort(409,'Hóa đơn đã được thanh toán.')
        if data.get('provider') == 'credit_balance':
            if state['walletBalanceVnd'] < inv['totalVnd']:
                abort(409, 'INSUFFICIENT_BALANCE')
            state['walletBalanceVnd'] -= inv['totalVnd']
        inv.update(status='paid',paidAt=now,paymentMethod=data.get('provider'))
        tx={'id':str(uuid4()),'transactionRef':f"SIM-{uuid4().hex[:8]}",'invoiceId':inv['id'],
            'invoiceNumber':inv['invoiceNumber'],'provider':data.get('provider','vietqr'),
            'amountVnd':inv['totalVnd'],'status':'succeeded','createdAt':now,
            'settlementTimeMs':0,'payerAccount':data.get('payerAccount','')}
        state['payments'].append(tx); result=tx
    elif parts[0] == 'wallet' and parts[1:] == ['topup']:
        amount=data.get('amountVnd')
        if type(amount) is not int or not 1 <= amount <= 1_000_000_000: abort(400,'Số tiền nạp phải là số nguyên từ 1 đến một tỷ đồng.')
        state['walletBalanceVnd']+=amount
        tx={'id':str(uuid4()),'transactionRef':f"SIM-TOPUP-{uuid4().hex[:6]}",
            'invoiceId':'','invoiceNumber':'TOPUP','provider':data.get('provider','vietqr'),
            'amountVnd':amount,'status':'succeeded','createdAt':now,'settlementTimeMs':0,
            'payerAccount':data.get('payerAccount','')}
        state['payments'].append(tx); result=tx
    elif parts[0] == 'inventory' and len(parts)==1:
        item={**data,'id':str(uuid4()),'lastRestockedAt':now}
        state['inventory'].append(item); result=item
    elif parts[0] == 'inventory' and len(parts)==3 and parts[2] in ('restock','consume'):
        item=next((i for i in state['inventory'] if i['id']==parts[1]),None)
        if item is None: abort(404,'Không tìm thấy mục kho trong project.')
        quantity=float(data.get('quantity',0))
        if quantity<=0: abort(400,'Số lượng phải lớn hơn 0.')
        delta=quantity if parts[2]=='restock' else -quantity
        if item['currentStock']+delta<0: abort(409,'Tồn kho không đủ.')
        item['currentStock']+=delta
        if delta>0: item['lastRestockedAt']=now
        state['movements'].append({'id':str(uuid4()),'itemId':item['id'],'sku':item['sku'],
            'itemName':item['name'],'type':'restock' if delta>0 else 'allocation','delta':delta,
            'reason':data.get('reason',''),'operator':session['username'],'createdAt':now})
        result=item
    elif parts[0]=='automation' and parts[1:]==['guardrail']:
        state['budgetGuardrail'].update(data); result=state['budgetGuardrail']
    elif parts[0]=='automation' and parts[1:]==['guardrail','evaluate']:
        state['budgetGuardrail']['lastEvaluatedAt']=now
        result={'status':state['budgetGuardrail']['currentStatus'],'evaluatedAt':now,
                'simulation':True}
    elif parts[0]=='automation' and parts[1:]==['schedules']:
        item={**data,'id':str(uuid4()),'enabled':True}
        state['computeSchedules'].append(item); result=item
    elif parts[0]=='automation' and len(parts)>=2 and parts[1]!='guardrail':
        item=next((i for i in state['computeSchedules'] if i['id']==parts[1]),None)
        if item is None: abort(404,'Không tìm thấy lịch trong project.')
        if len(parts)==2: item.update(data); result=item
        elif len(parts)==3 and parts[2]=='execute':
            item.update(lastAction=data.get('action'),lastExecutedAt=now)
            result={'schedule':item,'simulation':True}
        else: abort(404)
    elif parts[0]=='reports' and parts[1:]==['schedules']:
        item={**data,'id':str(uuid4()),'enabled':True,'nextRunAt':now}
        state['reportSchedules'].append(item); result=item
    elif parts[0]=='reports' and len(parts)>=3 and parts[1]=='schedules':
        item=next((i for i in state['reportSchedules'] if i['id']==parts[2]),None)
        if item is None: abort(404,'Không tìm thấy lịch báo cáo trong project.')
        item.update(data); result=item
    elif parts[0]=='reports' and len(parts)==3 and parts[1]=='run':
        schedule=next((i for i in state['reportSchedules'] if i['id']==parts[2]),None)
        if schedule is None: abort(404,'Không tìm thấy lịch báo cáo trong project.')
        report={'id':str(uuid4()),'scheduleId':schedule['id'],'title':schedule['name'],
                'type':schedule['type'],'format':schedule['format'],'generatedAt':now,
                'rowCount':len(state['inventory']),'totalAmountVnd':0,
                'summaryText':'Báo cáo demo được tạo từ dữ liệu project.','csvContent':'type,generated_at\n'+schedule['type']+','+now}
        state['generatedReports'].append(report); result=report
    else:
        abort(404,'Chức năng API không tồn tại.')
    _save_feature_state(state)
    return jsonify(result)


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

    @app.cli.command('grant-pricing-admin')
    @click.argument('username')
    def grant_pricing_admin(username):
        account = db().execute('SELECT 1 FROM accounts WHERE username=?', (username,)).fetchone()
        if not account:
            raise click.ClickException('Tài khoản chưa tồn tại.')
        with db():
            db().execute('INSERT OR IGNORE INTO pricing_admins VALUES (?)', (username,))
        click.echo(f'Đã cấp quyền quản lý bảng giá cho {username}.')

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
