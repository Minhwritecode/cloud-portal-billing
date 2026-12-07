import sqlite3
import json
from datetime import datetime, timezone
from uuid import uuid4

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


def _feature_state():
    row = db().execute('SELECT payload FROM portal_state WHERE scope=?', (g.project['scope'],)).fetchone()
    if row:
        return json.loads(row['payload'])
    now = datetime.now(timezone.utc).isoformat()
    state = {
        'policy': {'shutoffRateRatio': .2, 'cinderGbHourlyVnd': 25, 'floatingIpHourlyVnd': 350,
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
    db().execute('INSERT INTO portal_state(scope,payload) VALUES(?,?)',
                 (g.project['scope'], json.dumps(state)))
    db().commit()
    return state


def _save_feature_state(state):
    db().execute('UPDATE portal_state SET payload=? WHERE scope=?',
                 (json.dumps(state), g.project['scope']))
    db().commit()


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
                   totalVnd=r['compute']+r['storage']+r['network'], appliedRatio=.2,
                   createdAt=r['period']) for r in db().execute(
                       'SELECT * FROM ledger WHERE scope=? ORDER BY period DESC', (g.project['scope'],))]
    flavor_rows = catalog.get('flavors', [])
    flavors = [{'id':f['id'],'name':f['name'],'vcpus':f.get('vcpus',1),'ramMb':f.get('ramMb',1024),
                'diskGb':f.get('diskGb',10),'hourlyRateVnd':RATES.get(f['name'],0)} for f in flavor_rows]
    images = [{'id':i['id'],'name':i['name'],'status':'active','minDiskGb':0,'sizeMb':0,'osDistro':'Linux'}
              for i in catalog.get('images', [])]
    networks = [{'id':n['id'],'name':n['name'],'status':'ACTIVE','cidr':'','shared':False,'external':False}
                for n in catalog.get('networks', [])]
    instances = [{'id':v['id'],'name':v['name'],'projectId':g.project['project_id'],
                  'projectName':g.project['project_id'],'environment':'dev',
                  'flavorId':next((f['id'] for f in flavor_rows if f['name']==v.get('flavor')), ''),
                  'imageId':v.get('imageId',''),'networkId':v.get('networkId',''),
                  'status':v['status'],'privateIp':(v.get('addresses') or [''])[0],
                  'attachedVolumeGb':v.get('attachedVolumeGb',0),'createdAt':v.get('createdAt',datetime.now(timezone.utc).isoformat()),
                  'uptimeHours':0,'hostNode':'OpenStack'} for v in vms]
    state.update(connection={'mode':g.project['mode'],'cloudName':'','authUrl':'','regionName':'RegionOne',
                            'projectName':g.project['project_id'],'username':session['username'],
                            'lastVerifiedAt':datetime.now(timezone.utc).isoformat(),
                            'keystoneStatus':'connected' if g.project['mode']=='real' else 'simulated',
                            'services':{k:'UP' for k in ('keystone','nova','neutron','glance','cinder')}},
                 flavors=flavors, images=images, networks=networks, instances=instances, ledger=ledger,
                 spendSeries=[{'label':e['cycleWindow'],'computeVnd':e['computeVnd'],'storageVnd':e['storageVnd'],
                               'networkVnd':e['networkVnd'],'inventoryVnd':0,'totalVnd':e['totalVnd'],
                               'budgetTargetVnd':state['policy']['monthlyBudgetVnd']} for e in ledger])
    return jsonify(state)


@api.route('/<path:feature_path>', methods=['POST', 'PATCH'])
def feature_action(feature_path):
    """Persist the non-cloud prototype modules inside the signed-in project scope."""
    data = request.get_json(silent=True) or {}
    state = _feature_state()
    now = datetime.now(timezone.utc).isoformat()
    parts = feature_path.strip('/').split('/')
    result = {'ok': True}
    if parts[:2] == ['invoices', 'generate']:
        entries = [dict(r) for r in db().execute('SELECT * FROM ledger WHERE scope=?', (g.project['scope'],))]
        subtotal = sum(r['compute'] + r['storage'] + r['network'] for r in entries)
        inv = {'id':str(uuid4()),'invoiceNumber':f"SC-{uuid4().hex[:8].upper()}",
               'tenantName':data.get('tenantName','Demo SME'),'taxCode':data.get('taxCode',''),
               'projectName':g.project['project_id'],'periodLabel':data.get('periodLabel','Current period'),
               'issuedAt':now,'dueDate':now,'status':'pending','subtotalVnd':subtotal,
               'vatRate':state['policy']['vatRate'],'vatAmountVnd':round(subtotal*state['policy']['vatRate']),
               'totalVnd':round(subtotal*(1+state['policy']['vatRate'])),'items':[]}
        state['invoices'].append(inv); result=inv
    elif parts[0] == 'invoices' and len(parts) == 3 and parts[2] == 'pay':
        inv=next((i for i in state['invoices'] if i['id']==parts[1]),None)
        if inv is None: abort(404,'Không tìm thấy hóa đơn trong project.')
        if inv['status']=='paid': abort(409,'Hóa đơn đã được thanh toán.')
        inv.update(status='paid',paidAt=now,paymentMethod=data.get('provider'))
        tx={'id':str(uuid4()),'transactionRef':f"SIM-{uuid4().hex[:8]}",'invoiceId':inv['id'],
            'invoiceNumber':inv['invoiceNumber'],'provider':data.get('provider','vietqr'),
            'amountVnd':inv['totalVnd'],'status':'succeeded','createdAt':now,
            'settlementTimeMs':0,'payerAccount':data.get('payerAccount','')}
        state['payments'].append(tx); result=tx
    elif parts[0] == 'wallet' and parts[1:] == ['topup']:
        amount=int(data.get('amountVnd',0))
        if amount<=0: abort(400,'Số tiền nạp phải lớn hơn 0.')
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
