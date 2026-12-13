from calendar import monthrange
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import json
import math
import re
import sqlite3
import time
from uuid import uuid4

import click
from flask import Blueprint, abort, current_app, g, jsonify, request, session
from keystoneauth1 import exceptions as auth_errors
from openstack import exceptions as sdk_errors
from requests.exceptions import RequestException, Timeout
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

from billing.invoices import invoice_unbilled
from billing.pricing import FLOATING_IP_RATE, SHUTOFF_RATIO, STORAGE_RATE, compute_price, effective_rates, utc_hour
from database.storage import db
from openstack_client.connection import get_connection
from openstack_client.portal import get_backend

api = Blueprint('portal', __name__, url_prefix='/api')

_AUTH_ATTEMPTS: dict[str, list[float]] = defaultdict(list)
_AUTH_WINDOW_SECONDS = 60.0
_AUTH_MAX_ATTEMPTS = 25

VALID_INVENTORY_CATEGORIES = {
    'compute_pool',
    'storage_pool',
    'network_pool',
    'license_sku',
    'hardware_node',
}
VALID_ENVIRONMENTS = {'dev', 'staging', 'production'}
VALID_REPORT_TYPES = {'daily_burn', 'weekly_finops', 'monthly_vat', 'inventory_alert'}
VALID_REPORT_FREQS = {'daily', 'weekly', 'monthly'}
VALID_REPORT_FORMATS = {'csv', 'json'}
VALID_PROVIDERS = {'vnpay', 'momo', 'stripe', 'vietqr', 'credit_balance'}
HHMM_RE = re.compile(r'^(?:[01]\d|2[0-3]):[0-5]\d$')


def _throttle_auth():
    if current_app.testing:
        return
    ip = request.remote_addr or 'local'
    now = time.monotonic()
    recent = [ts for ts in _AUTH_ATTEMPTS[ip] if now - ts < _AUTH_WINDOW_SECONDS]
    if len(recent) >= _AUTH_MAX_ATTEMPTS:
        _AUTH_ATTEMPTS[ip] = recent
        abort(429, 'Quá nhiều lần thử xác thực. Vui lòng đợi ít phút.')
    recent.append(now)
    _AUTH_ATTEMPTS[ip] = recent


def _clean_str(value, label: str, *, max_len: int = 160, allow_empty: bool = False) -> str:
    if not isinstance(value, str):
        abort(400, f'Trường {label} không hợp lệ.')
    cleaned = value.strip()
    if not allow_empty and not cleaned:
        abort(400, f'Trường {label} không được để trống.')
    if len(cleaned) > max_len:
        abort(400, f'Trường {label} vượt quá {max_len} ký tự.')
    return cleaned


def _clean_num(
    value,
    label: str,
    *,
    minimum: float = 0.0,
    maximum: float = 1_000_000_000.0,
    integer: bool = False,
):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        abort(400, f'Giá trị {label} phải là số hợp lệ.')
    fval = float(value)
    if math.isnan(fval) or math.isinf(fval) or not (minimum <= fval <= maximum):
        abort(400, f'Giá trị {label} nằm ngoài phạm vi cho phép.')
    if integer:
        if isinstance(value, float) and not value.is_integer():
            abort(400, f'Giá trị {label} phải là số nguyên.')
        return int(value)
    return fval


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
           WHERE username=? AND mode=?""",
        (session.get('username'), current_app.config['OPENSTACK_MODE']),
    ).fetchone()
    if g.project is None:
        abort(401, 'Vui lòng đăng nhập.')


def is_pricing_admin():
    return db().execute('SELECT 1 FROM pricing_admins WHERE username=?', (session['username'],)).fetchone() is not None


def session_info():
    return jsonify(
        pricingAdmin=is_pricing_admin(),
        username=session['username'],
        project=g.project['project_id'],
        mode=g.project['mode'],
    )


@api.get('/access')
def access_options():
    return jsonify(canRegister=current_app.config['OPENSTACK_MODE'] == 'mock')


@api.post('/register')
def signup():
    if current_app.config['OPENSTACK_MODE'] != 'mock':
        abort(403, 'Quản trị viên cấp tài khoản gắn với project OpenStack.')
    _throttle_auth()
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
            db().execute(
                'INSERT INTO projects(scope, mode, project_id, cloud) VALUES (?, ?, ?, NULL)',
                (scope, 'mock', project),
            )
            db().execute(
                'INSERT INTO accounts(username, password_hash, scope) VALUES (?, ?, ?)',
                (username, hashed, scope),
            )
    except sqlite3.IntegrityError:
        abort(409, 'Tên đăng nhập đã được sử dụng.')
    session.clear()
    session['username'] = username
    g.project = db().execute('SELECT * FROM projects WHERE scope=?', (scope,)).fetchone()
    return session_info(), 201


@api.post('/login')
def login():
    _throttle_auth()
    data = body()
    username, password = data.get('username'), data.get('password')
    if not isinstance(username, str) or not isinstance(password, str):
        abort(400, 'Cần tên đăng nhập và mật khẩu.')
    account = db().execute(
        'SELECT * FROM accounts JOIN projects USING(scope) WHERE username=? AND mode=?',
        (username.strip(), current_app.config['OPENSTACK_MODE']),
    ).fetchone()
    if not account or not check_password_hash(account['password_hash'], password):
        abort(401, 'Sai tài khoản hoặc mật khẩu.')
    session.clear()
    session['username'] = account['username']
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
        (g.project['mode'], utc_hour().isoformat()),
    )
    return jsonify(
        rates=[
            dict(flavor=name, active=price, shutoff=compute_price(price, 'SHUTOFF'))
            for name, price in sorted(rates.items(), key=lambda pair: pair[1])
        ],
        scheduled=[dict(row) for row in scheduled],
        volume=STORAGE_RATE,
        floatingIp=FLOATING_IP_RATE,
    )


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
            db().execute(
                'INSERT INTO flavor_rates(mode, flavor, effective_hour, hourly_vnd) VALUES (?, ?, ?, ?)',
                (g.project['mode'], flavor, at.isoformat(), price),
            )
    except sqlite3.IntegrityError:
        abort(409, 'Flavor đã có đơn giá tại thời điểm này.')
    return jsonify(flavor=flavor, hourlyVnd=price, effectiveAt=at.isoformat()), 201


@api.get('/usage')
def usage():
    rows = db().execute(
        'SELECT vm_id AS id, name, status, active_seconds AS activeSeconds, '
        'shutoff_seconds AS shutoffSeconds, observed FROM meter_samples '
        'WHERE scope=? ORDER BY observed DESC, name',
        (g.project['scope'],),
    )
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
    entries = [
        dict(
            cycleWindow=r['period'],
            instanceId=r['vm_id'],
            instanceName=r['name'],
            flavorName=r['flavor'],
            vmStatus=r['status'],
            computeVnd=r['compute'],
            storageVnd=r['storage'],
            networkVnd=r['network'],
            totalVnd=r['compute'] + r['storage'] + r['network'],
        )
        for r in rows
    ]
    return jsonify(entries=entries, totalVnd=sum(e['totalVnd'] for e in entries))


def _feature_state():
    row = db().execute('SELECT payload FROM portal_state WHERE scope=?', (g.project['scope'],)).fetchone()
    if row:
        return json.loads(row['payload'])
    now = datetime.now(timezone.utc).isoformat()
    state = {
        'policy': {
            'shutoffRateRatio': float(SHUTOFF_RATIO),
            'cinderGbHourlyVnd': STORAGE_RATE,
            'floatingIpHourlyVnd': FLOATING_IP_RATE,
            'vatRate': 0.08,
            'currency': 'VND',
            'usdExchangeRate': 25000,
            'autoInvoiceDay': 1,
            'monthlyBudgetVnd': 5000000,
        },
        'walletBalanceVnd': 0,
        'invoices': [],
        'payments': [],
        'inventory': [
            {
                'id': 'sku-seed',
                'sku': 'COMPUTE-S',
                'name': 'Compute capacity',
                'category': 'compute_pool',
                'unit': 'vCPU',
                'currentStock': 64,
                'reservedStock': 12,
                'minThreshold': 8,
                'maxCapacity': 96,
                'dailyBurnRate': 2,
                'unitCostVnd': 1200,
                'supplier': 'Internal pool',
                'linkedOpenStackResource': 'nova:compute',
                'autoReorderEnabled': False,
                'lastRestockedAt': now,
            }
        ],
        'movements': [],
        'reportSchedules': [],
        'generatedReports': [],
        'spendSeries': [],
        'budgetGuardrail': {
            'enabled': False,
            'warningThresholdPct': 80,
            'autoStopThresholdPct': 100,
            'targetEnvironments': ['dev', 'staging'],
            'notifyEmails': '',
            'lastEvaluatedAt': now,
            'currentStatus': 'nominal',
        },
        'guardrailEvents': [],
        'computeSchedules': [],
    }
    in_transaction = db().in_transaction
    db().execute(
        'INSERT OR IGNORE INTO portal_state(scope, payload) VALUES (?, ?)',
        (g.project['scope'], json.dumps(state)),
    )
    if not in_transaction:
        db().commit()
    return json.loads(db().execute('SELECT payload FROM portal_state WHERE scope=?', (g.project['scope'],)).fetchone()[0])


def _save_feature_state(state):
    db().execute(
        'UPDATE portal_state SET payload=? WHERE scope=?',
        (json.dumps(state), g.project['scope']),
    )


def daily_spend(ledger, monthly_budget):
    today = datetime.now(timezone.utc).date()
    days = {}
    for offset in range(13, -1, -1):
        day = today - timedelta(days=offset)
        days[day.isoformat()] = dict(
            label=day.strftime('%d/%m'),
            computeVnd=0,
            storageVnd=0,
            networkVnd=0,
            inventoryVnd=0,
            totalVnd=0,
            budgetTargetVnd=round(monthly_budget / monthrange(day.year, day.month)[1]),
        )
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
    catalog_data = backend.catalog()
    vms_list = backend.list()
    ledger = [
        dict(
            id=f"{r['vm_id']}:{r['period']}",
            idempotencyKey=f"{r['period']}:{r['vm_id']}",
            cycleWindow=r['period'],
            instanceId=r['vm_id'],
            instanceName=r['name'],
            projectName=g.project['project_id'],
            flavorName=r['flavor'],
            vmStatus=r['status'],
            computeVnd=r['compute'],
            storageVnd=r['storage'],
            networkVnd=r['network'],
            totalVnd=r['compute'] + r['storage'] + r['network'],
            appliedRatio=float(SHUTOFF_RATIO) if r['status'] == 'SHUTOFF' else 1,
            createdAt=r['period'],
        )
        for r in db().execute('SELECT * FROM ledger WHERE scope=? ORDER BY period DESC', (g.project['scope'],))
    ]
    rates = effective_rates()
    flavor_rows = catalog_data.get('flavors', [])
    network_rows = catalog_data.get('networks', [])
    flavors = [
        {
            'id': f['id'],
            'name': f['name'],
            'vcpus': f.get('vcpus', 1),
            'ramMb': f.get('ramMb', 1024),
            'diskGb': f.get('diskGb', 10),
            'hourlyRateVnd': rates.get(f['name'], 0),
        }
        for f in flavor_rows
    ]
    images = [
        {'id': i['id'], 'name': i['name'], 'status': 'active', 'minDiskGb': 0, 'sizeMb': 0, 'osDistro': 'Linux'}
        for i in catalog_data.get('images', [])
    ]
    networks = [
        {'id': n['id'], 'name': n['name'], 'status': 'ACTIVE', 'cidr': '', 'shared': False, 'external': False}
        for n in network_rows
    ]
    instances = [
        {
            'id': v['id'],
            'name': v['name'],
            'projectId': g.project['project_id'],
            'projectName': g.project['project_id'],
            'environment': 'dev',
            'flavorId': next((f['id'] for f in flavor_rows if f['name'] == v.get('flavor')), ''),
            'imageId': v.get('image', ''),
            'networkId': next(
                (n['id'] for n in network_rows if n['id'] == v.get('networkId') or n['name'] == v.get('networkId')),
                v.get('networkId', ''),
            ),
            'status': v['status'],
            'privateIp': (v.get('addresses') or [''])[0],
            'floatingIp': v.get('floatingIpAddress'),
            'attachedVolumeGb': v.get('attachedVolumeGb', 0),
            'createdAt': v.get('createdAt') or datetime.now(timezone.utc).isoformat(),
            'uptimeHours': 0,
            'hostNode': 'OpenStack',
        }
        for v in vms_list
    ]
    state.update(
        connection={
            'mode': g.project['mode'],
            'cloudName': '',
            'authUrl': '',
            'regionName': 'RegionOne',
            'projectName': g.project['project_id'],
            'username': session['username'],
            'lastVerifiedAt': datetime.now(timezone.utc).isoformat(),
            'keystoneStatus': 'connected' if g.project['mode'] == 'real' else 'simulated',
            'services': {k: 'UP' for k in ('keystone', 'nova', 'neutron', 'glance', 'cinder')},
        },
        flavors=flavors,
        images=images,
        networks=networks,
        instances=instances,
        ledger=ledger,
        spendSeries=daily_spend(ledger, state['policy']['monthlyBudgetVnd']),
    )
    return jsonify(state)


def _evaluate_guardrail(state: dict, now: str, force_breach: bool) -> dict:
    month = now[:7]
    row = db().execute(
        'SELECT COALESCE(SUM(compute + storage + network), 0) FROM ledger WHERE scope=? AND substr(period, 1, 7)=?',
        (g.project['scope'], month),
    ).fetchone()
    current_spend = int(row[0] or 0)
    monthly_budget = max(1, int(state['policy'].get('monthlyBudgetVnd', 5000000)))
    guardrail = state['budgetGuardrail']
    warn_pct = float(guardrail.get('warningThresholdPct', 80))
    stop_pct = float(guardrail.get('autoStopThresholdPct', 100))
    target_envs = set(guardrail.get('targetEnvironments') or ['dev', 'staging'])

    spend_pct = round((current_spend / monthly_budget) * 100, 1)
    if force_breach:
        spend_pct = round(max(spend_pct, stop_pct + 4.5), 1)

    if spend_pct >= stop_pct:
        status = 'breached'
    elif spend_pct >= warn_pct:
        status = 'warning'
    else:
        status = 'nominal'

    rates = effective_rates()
    eligible_names: list[str] = []
    hourly_savings = 0
    if 'dev' in target_envs:
        try:
            for vm in get_backend(g.project).list():
                if vm.get('status') == 'ACTIVE':
                    eligible_names.append(vm['name'])
                    rate = rates.get(vm.get('flavor'), 0)
                    hourly_savings += max(0, rate - compute_price(rate, 'SHUTOFF'))
        except (auth_errors.ClientException, sdk_errors.SDKException, RequestException):
            pass

    guardrail['lastEvaluatedAt'] = now
    guardrail['currentStatus'] = status

    evaluation = {
        'spendPct': spend_pct,
        'status': status,
        'eligibleCount': len(eligible_names),
        'hourlySavingsVnd': hourly_savings,
    }
    event = None
    if status in ('warning', 'breached'):
        action_taken = 'auto_shutoff' if status == 'breached' else 'warning_alert'
        threshold = stop_pct if status == 'breached' else warn_pct
        prefix = '[Mô phỏng vượt ngưỡng] ' if force_breach else ''
        msg = (
            f'{prefix}Chi tiêu đạt {spend_pct}% ngân sách (ngưỡng {threshold:g}%). '
            f'Số VM đủ điều kiện tối ưu: {len(eligible_names)} (tiết kiệm ước tính {hourly_savings:,} ₫/giờ).'
        )
        event = {
            'id': str(uuid4()),
            'timestamp': now,
            'spendPct': spend_pct,
            'thresholdPct': threshold,
            'actionTaken': action_taken,
            'stoppedInstanceNames': eligible_names if status == 'breached' else [],
            'hourlySavingsVnd': hourly_savings,
            'message': msg,
        }
        state.setdefault('guardrailEvents', []).insert(0, event)
        state['guardrailEvents'] = state['guardrailEvents'][:25]

    return {
        'status': status,
        'evaluatedAt': now,
        'simulation': True,
        'evaluation': evaluation,
        'event': event,
    }


@api.route('/<path:feature_path>', methods=['POST', 'PATCH'])
def feature_action(feature_path):
    """Persist the non-cloud prototype modules inside the signed-in project scope."""
    data = request.get_json(silent=True)
    if data is None:
        data = {}
    if not isinstance(data, dict):
        abort(400, 'Dữ liệu không hợp lệ.')

    now = datetime.now(timezone.utc).isoformat()
    parts = feature_path.strip('/').split('/')

    with db():
        db().execute('BEGIN IMMEDIATE')
        state = _feature_state()
        result: dict = {'ok': True}

        if parts == ['invoices', 'generate']:
            result = invoice_unbilled(g.project, data, state['policy']['vatRate'])
            state['invoices'].append(result)

        elif parts[0] == 'invoices' and len(parts) == 3 and parts[2] == 'pay':
            inv = next((i for i in state['invoices'] if i['id'] == parts[1]), None)
            if inv is None:
                abort(404, 'Không tìm thấy hóa đơn trong project.')
            if inv['status'] == 'paid':
                abort(409, 'Hóa đơn đã được thanh toán.')
            provider = data.get('provider', 'vietqr')
            if provider not in VALID_PROVIDERS:
                abort(400, 'Phương thức thanh toán không hợp lệ.')
            payer_account = _clean_str(data.get('payerAccount', ''), 'payerAccount', max_len=120, allow_empty=True)
            if provider == 'credit_balance':
                if state['walletBalanceVnd'] < inv['totalVnd']:
                    abort(409, 'INSUFFICIENT_BALANCE')
                state['walletBalanceVnd'] -= inv['totalVnd']
            inv.update(status='paid', paidAt=now, paymentMethod=provider)
            tx = {
                'id': str(uuid4()),
                'transactionRef': f'SIM-{uuid4().hex[:8]}',
                'invoiceId': inv['id'],
                'invoiceNumber': inv['invoiceNumber'],
                'provider': provider,
                'amountVnd': inv['totalVnd'],
                'status': 'succeeded',
                'createdAt': now,
                'settlementTimeMs': 0,
                'payerAccount': payer_account,
            }
            state['payments'].append(tx)
            result = tx

        elif parts[0] == 'wallet' and parts[1:] == ['topup']:
            amount = data.get('amountVnd')
            if type(amount) is not int or not 1 <= amount <= 1_000_000_000:
                abort(400, 'Số tiền nạp phải là số nguyên từ 1 đến một tỷ đồng.')
            provider = data.get('provider', 'vietqr')
            if provider not in VALID_PROVIDERS:
                abort(400, 'Phương thức nạp ví không hợp lệ.')
            payer_account = _clean_str(data.get('payerAccount', ''), 'payerAccount', max_len=120, allow_empty=True)
            state['walletBalanceVnd'] += amount
            tx = {
                'id': str(uuid4()),
                'transactionRef': f'SIM-TOPUP-{uuid4().hex[:6]}',
                'invoiceId': '',
                'invoiceNumber': 'TOPUP',
                'provider': provider,
                'amountVnd': amount,
                'status': 'succeeded',
                'createdAt': now,
                'settlementTimeMs': 0,
                'payerAccount': payer_account,
            }
            state['payments'].append(tx)
            result = tx

        elif parts[0] == 'inventory' and len(parts) == 1:
            category = data.get('category', 'hardware_node')
            if category not in VALID_INVENTORY_CATEGORIES:
                abort(400, 'Nhóm kho tài nguyên không hợp lệ.')
            item = {
                'id': str(uuid4()),
                'sku': _clean_str(data.get('sku'), 'sku', max_len=64),
                'name': _clean_str(data.get('name'), 'name', max_len=140),
                'category': category,
                'unit': _clean_str(data.get('unit', 'unit'), 'unit', max_len=32),
                'currentStock': _clean_num(data.get('currentStock', 0), 'currentStock', minimum=0, maximum=1_000_000),
                'reservedStock': _clean_num(data.get('reservedStock', 0), 'reservedStock', minimum=0, maximum=1_000_000),
                'minThreshold': _clean_num(data.get('minThreshold', 0), 'minThreshold', minimum=0, maximum=1_000_000),
                'maxCapacity': _clean_num(data.get('maxCapacity', 1), 'maxCapacity', minimum=1, maximum=1_000_000),
                'dailyBurnRate': _clean_num(data.get('dailyBurnRate', 1), 'dailyBurnRate', minimum=0, maximum=1_000_000),
                'unitCostVnd': _clean_num(data.get('unitCostVnd', 0), 'unitCostVnd', minimum=0, maximum=1_000_000_000, integer=True),
                'supplier': _clean_str(data.get('supplier', 'Internal pool'), 'supplier', max_len=120),
                'linkedOpenStackResource': _clean_str(
                    data.get('linkedOpenStackResource', 'nova:compute'),
                    'linkedOpenStackResource',
                    max_len=120,
                ),
                'autoReorderEnabled': bool(data.get('autoReorderEnabled', False)),
                'lastRestockedAt': now,
            }
            state['inventory'].append(item)
            result = item

        elif parts[0] == 'inventory' and len(parts) == 3 and parts[2] in ('restock', 'consume'):
            item = next((i for i in state['inventory'] if i['id'] == parts[1]), None)
            if item is None:
                abort(404, 'Không tìm thấy mục kho trong project.')
            quantity = _clean_num(data.get('quantity', 0), 'quantity', minimum=0.0001, maximum=1_000_000)
            reason = _clean_str(data.get('reason', ''), 'reason', max_len=200, allow_empty=True)
            delta = quantity if parts[2] == 'restock' else -quantity
            if item['currentStock'] + delta < 0:
                abort(409, 'Tồn kho không đủ.')
            item['currentStock'] += delta
            if delta > 0:
                item['lastRestockedAt'] = now
            state['movements'].append(
                {
                    'id': str(uuid4()),
                    'itemId': item['id'],
                    'sku': item['sku'],
                    'itemName': item['name'],
                    'type': 'restock' if delta > 0 else 'allocation',
                    'delta': delta,
                    'reason': reason,
                    'operator': session['username'],
                    'createdAt': now,
                }
            )
            result = item

        elif parts[0] == 'automation' and parts[1:] == ['guardrail']:
            guardrail = state['budgetGuardrail']
            if 'enabled' in data:
                if not isinstance(data['enabled'], bool):
                    abort(400, 'Trạng thái enabled phải là boolean.')
                guardrail['enabled'] = data['enabled']
            if 'warningThresholdPct' in data:
                guardrail['warningThresholdPct'] = _clean_num(
                    data['warningThresholdPct'], 'warningThresholdPct', minimum=1, maximum=150
                )
            if 'autoStopThresholdPct' in data:
                guardrail['autoStopThresholdPct'] = _clean_num(
                    data['autoStopThresholdPct'], 'autoStopThresholdPct', minimum=1, maximum=200
                )
            if 'notifyEmails' in data:
                guardrail['notifyEmails'] = _clean_str(
                    data['notifyEmails'], 'notifyEmails', max_len=240, allow_empty=True
                )
            if 'targetEnvironments' in data:
                envs = data['targetEnvironments']
                if not isinstance(envs, list) or any(e not in VALID_ENVIRONMENTS for e in envs):
                    abort(400, 'Danh sách môi trường áp dụng không hợp lệ.')
                guardrail['targetEnvironments'] = list(dict.fromkeys(envs))
            result = guardrail

        elif parts[0] == 'automation' and parts[1:] == ['guardrail', 'evaluate']:
            result = _evaluate_guardrail(state, now, bool(data.get('forceBreachTest')))

        elif parts[0] == 'automation' and parts[1:] == ['schedules']:
            start_time = _clean_str(data.get('startTime', '07:30'), 'startTime', max_len=5)
            stop_time = _clean_str(data.get('stopTime', '20:00'), 'stopTime', max_len=5)
            if not HHMM_RE.match(start_time) or not HHMM_RE.match(stop_time):
                abort(400, 'Thời gian lịch chạy phải theo định dạng HH:MM.')
            days_of_week = data.get('daysOfWeek', 'Mon–Fri')
            if days_of_week not in ('Mon–Fri', 'Daily'):
                abort(400, 'Chu kỳ ngày trong tuần không hợp lệ.')
            targets = data.get('targetInstanceIds')
            if not isinstance(targets, list) or not targets or any(not isinstance(t, str) or not t.strip() for t in targets):
                abort(400, 'Chọn ít nhất một máy ảo hợp lệ.')
            item = {
                'id': str(uuid4()),
                'name': _clean_str(data.get('name'), 'name', max_len=120),
                'enabled': True,
                'startTime': start_time,
                'stopTime': stop_time,
                'daysOfWeek': days_of_week,
                'targetInstanceIds': [t.strip() for t in targets[:50]],
            }
            state['computeSchedules'].append(item)
            result = item

        elif parts[0] == 'automation' and len(parts) >= 2 and parts[1] == 'schedules':
            if len(parts) < 3:
                abort(404, 'Chức năng API không tồn tại.')
            item = next((i for i in state['computeSchedules'] if i['id'] == parts[2]), None)
            if item is None:
                abort(404, 'Không tìm thấy lịch trong project.')
            if len(parts) == 3:
                if 'enabled' in data:
                    if not isinstance(data['enabled'], bool):
                        abort(400, 'Trạng thái enabled phải là boolean.')
                    item['enabled'] = data['enabled']
                if 'name' in data:
                    item['name'] = _clean_str(data['name'], 'name', max_len=120)
                result = item
            elif len(parts) == 4 and parts[3] == 'execute':
                act = data.get('action')
                if act not in ('start', 'stop'):
                    abort(400, 'Thao tác lịch chạy không hợp lệ.')
                item.update(lastAction=act, lastExecutedAt=now)
                result = {'schedule': item, 'simulation': True}
            else:
                abort(404, 'Chức năng API không tồn tại.')

        elif parts[0] == 'automation' and len(parts) >= 2 and parts[1] != 'guardrail':
            item = next((i for i in state['computeSchedules'] if i['id'] == parts[1]), None)
            if item is None:
                abort(404, 'Không tìm thấy lịch trong project.')
            if len(parts) == 2:
                if 'enabled' in data:
                    if not isinstance(data['enabled'], bool):
                        abort(400, 'Trạng thái enabled phải là boolean.')
                    item['enabled'] = data['enabled']
                result = item
            elif len(parts) == 3 and parts[2] == 'execute':
                act = data.get('action')
                if act not in ('start', 'stop'):
                    abort(400, 'Thao tác lịch chạy không hợp lệ.')
                item.update(lastAction=act, lastExecutedAt=now)
                result = {'schedule': item, 'simulation': True}
            else:
                abort(404, 'Chức năng API không tồn tại.')

        elif parts[0] == 'reports' and parts[1:] == ['schedules']:
            rep_type = data.get('type', 'weekly_finops')
            rep_freq = data.get('frequency', 'weekly')
            rep_fmt = data.get('format', 'csv')
            if rep_type not in VALID_REPORT_TYPES or rep_freq not in VALID_REPORT_FREQS or rep_fmt not in VALID_REPORT_FORMATS:
                abort(400, 'Cấu hình lịch báo cáo không hợp lệ.')
            item = {
                'id': str(uuid4()),
                'name': _clean_str(data.get('name'), 'name', max_len=140),
                'type': rep_type,
                'frequency': rep_freq,
                'format': rep_fmt,
                'recipients': _clean_str(data.get('recipients'), 'recipients', max_len=240),
                'enabled': True,
                'nextRunAt': now,
            }
            state['reportSchedules'].append(item)
            result = item

        elif parts[0] == 'reports' and len(parts) == 3 and parts[1] == 'schedules':
            item = next((i for i in state['reportSchedules'] if i['id'] == parts[2]), None)
            if item is None:
                abort(404, 'Không tìm thấy lịch báo cáo trong project.')
            if 'enabled' in data:
                if not isinstance(data['enabled'], bool):
                    abort(400, 'Trạng thái enabled phải là boolean.')
                item['enabled'] = data['enabled']
            if 'name' in data:
                item['name'] = _clean_str(data['name'], 'name', max_len=140)
            if 'recipients' in data:
                item['recipients'] = _clean_str(data['recipients'], 'recipients', max_len=240)
            result = item

        elif parts[0] == 'reports' and len(parts) == 3 and parts[1] == 'run':
            schedule = next((i for i in state['reportSchedules'] if i['id'] == parts[2]), None)
            if schedule is None:
                abort(404, 'Không tìm thấy lịch báo cáo trong project.')
            schedule['lastRunAt'] = now
            ledger_sum = db().execute(
                'SELECT COALESCE(SUM(compute + storage + network), 0), COUNT(*) FROM ledger WHERE scope=?',
                (g.project['scope'],),
            ).fetchone()
            total_ledger_vnd = int(ledger_sum[0] or 0)
            ledger_count = int(ledger_sum[1] or 0)
            report = {
                'id': str(uuid4()),
                'scheduleId': schedule['id'],
                'title': schedule['name'],
                'type': schedule['type'],
                'format': schedule['format'],
                'generatedAt': now,
                'rowCount': max(len(state['inventory']), ledger_count),
                'totalAmountVnd': total_ledger_vnd,
                'summaryText': 'Báo cáo demo được tạo từ dữ liệu project.',
                'csvContent': f"type,project,ledger_entries,total_vnd,generated_at\n{schedule['type']},{g.project['project_id']},{ledger_count},{total_ledger_vnd},{now}",
            }
            state['generatedReports'].append(report)
            result = report

        else:
            abort(404, 'Chức năng API không tồn tại.')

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
        messages = {
            400: 'OpenStack từ chối dữ liệu đầu vào.',
            401: 'Thông tin xác thực cloud hết hiệu lực.',
            403: 'OpenStack từ chối quyền thao tác.',
            404: 'Không tìm thấy tài nguyên trong project.',
            409: 'Trạng thái tài nguyên hoặc quota chưa cho phép thao tác.',
        }
        return jsonify(message=messages.get(status, 'Không thể hoàn tất yêu cầu qua OpenStack.')), (
            status if status in (400, 403, 404, 409) else 502
        )

    for cls in (auth_errors.ClientException, sdk_errors.SDKException, RequestException):
        app.register_error_handler(cls, cloud_error)

    @app.teardown_appcontext
    def close_clouds(error):
        for conn in g.pop('cloud_connections', {}).values():
            conn.close()

    @app.cli.command('grant-pricing-admin')
    @click.argument('username')
    def grant_pricing_admin(username):
        username = username.strip()
        account = db().execute('SELECT 1 FROM accounts WHERE username=?', (username,)).fetchone()
        if not account:
            raise click.ClickException('Tài khoản chưa tồn tại.')
        with db():
            db().execute('INSERT OR IGNORE INTO pricing_admins(username) VALUES (?)', (username,))
        click.echo(f'Đã cấp quyền quản lý bảng giá cho {username}.')

    @app.cli.command('add-user')
    @click.argument('username')
    @click.option('--project', help='Mã project mô phỏng.')
    @click.option('--cloud', help='Named cloud cho đúng project DevStack.')
    @click.password_option()
    def add_user(username, project, cloud, password):
        username = username.strip()
        if not 1 <= len(username) <= 80:
            raise click.UsageError('Tên tài khoản cần từ 1 đến 80 ký tự.')
        if not password or not password.strip():
            raise click.UsageError('Mật khẩu không được để trống.')
        mode = app.config['OPENSTACK_MODE']
        if mode == 'real':
            if project:
                raise click.UsageError('Chế độ real lấy project ID từ Keystone.')
            cloud = cloud or app.config['OPENSTACK_CLOUD']
            with get_connection(cloud) as conn:
                project = conn.current_project_id
        elif cloud:
            raise click.UsageError('Chế độ mock dùng --project.')
        if project:
            project = project.strip()
        if not project:
            raise click.UsageError('Cần một project có ID.')
        scope = f'{mode}:{project}'
        try:
            with db():
                db().execute(
                    'INSERT OR IGNORE INTO projects(scope, mode, project_id, cloud) VALUES (?, ?, ?, ?)',
                    (scope, mode, project, cloud),
                )
                stored_cloud = db().execute('SELECT cloud FROM projects WHERE scope=?', (scope,)).fetchone()[0]
                if stored_cloud != cloud:
                    raise click.ClickException('Project đã gắn với một named cloud khác.')
                db().execute(
                    'INSERT INTO accounts(username, password_hash, scope) VALUES (?, ?, ?)',
                    (username, generate_password_hash(password), scope),
                )
        except sqlite3.IntegrityError as exc:
            raise click.ClickException('Tên tài khoản đã tồn tại.') from exc
        click.echo(f'{username} → {scope}')
