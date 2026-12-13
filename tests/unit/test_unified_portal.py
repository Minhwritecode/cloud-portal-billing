from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest

from billing.pricing import utc_hour
from billing.worker import run_once
from run import create_app

HEADERS = {'X-Portal-Request': '1'}


@pytest.fixture
def portal(tmp_path):
    return create_app(dict(TESTING=True, OPENSTACK_MODE='mock', DATABASE_URL=f'sqlite:///{tmp_path}/test.db'))


def register(app, name):
    client = app.test_client()
    res = client.post('/api/register', json=dict(username=name, password='pass-for-tests',
                                                 pricingAdmin=True, project='someone-else'), headers=HEADERS)
    assert res.status_code == 201
    assert not res.json['pricingAdmin']
    return client


def test_meter_and_invoice_allocation(portal):
    alice, bob = register(portal, 'alice'), register(portal, 'bobby')
    vm = alice.post('/api/vms', json=dict(name='web', flavorId='m1.tiny', imageId='cirros',
                                         networkId='private'), headers=HEADERS).json
    start = datetime(2026, 1, 31, 23, tzinfo=timezone.utc)
    with portal.app_context():
        assert run_once(start) == 1
        for seconds in (60, 60, 600):
            assert run_once(start + timedelta(seconds=seconds)) == 0
    alice.post('/api/vms/' + vm['id'] + '/actions', json={'action': 'stop'}, headers=HEADERS)
    with portal.app_context():
        assert run_once(start + timedelta(hours=1)) == 1
        assert run_once(start + timedelta(hours=1, seconds=60)) == 0
    meter = alice.get('/api/usage').json[0]
    assert (meter['activeSeconds'], meter['shutoffSeconds']) == (60, 60)
    assert bob.get('/api/usage').json == []
    invoice = dict(tenantName='Demo', taxCode='LAB', periodLabel='2026-01')
    def generate(_):
        with portal.test_client() as client:
            with client.session_transaction() as sess:
                sess['username'] = 'alice'
            return client.post('/api/invoices/generate', json=invoice, headers=HEADERS)
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(generate, range(2)))
    assert sorted(result.status_code for result in results) == [200, 409]
    result = next(result.json for result in results if result.status_code == 200)
    assert result['subtotalVnd'] == 1200 and result['totalVnd'] == 1296
    assert vm['id'] in result['items'][0]['description']
    assert bob.post('/api/invoices/generate', json=invoice, headers=HEADERS).status_code == 409
    url = '/api/invoices/' + result['id'] + '/pay'
    assert bob.post(url, json={'provider': 'credit_balance'}, headers=HEADERS).status_code == 404
    assert alice.post(url, json={'provider': 'credit_balance'}, headers=HEADERS).status_code == 409
    assert alice.post('/api/wallet/topup', json={'amountVnd': 2000}, headers=HEADERS).status_code == 200
    assert alice.post(url, json={'provider': 'credit_balance'}, headers=HEADERS).status_code == 200
    assert alice.post(url, json={'provider': 'credit_balance'}, headers=HEADERS).status_code == 409
    assert alice.get('/api/dashboard').json['walletBalanceVnd'] == 704
    assert alice.post('/api/invoices/generate', json={**invoice, 'periodLabel':'2026-02'}, headers=HEADERS).json['subtotalVnd'] == 240


def test_rate_changes_and_registration(portal):
    client = register(portal, 'alice')
    t = utc_hour() + timedelta(hours=2)
    change = dict(flavor='m1.tiny', hourlyVnd=2000, effectiveAt=t.strftime('%Y-%m-%dT%H:00'))
    assert client.post('/api/pricing', json=change, headers=HEADERS).status_code == 403
    assert portal.test_cli_runner().invoke(args=['grant-pricing-admin','alice']).exit_code == 0
    assert client.post('/api/pricing', json=change, headers=HEADERS).status_code == 201
    assert client.post('/api/pricing', json=change, headers=HEADERS).status_code == 409
    assert client.get('/api/pricing').json['rates'][0]['active'] == 1200
    client.post('/api/vms', json=dict(name='test', flavorId='m1.tiny', imageId='cirros', networkId='private'), headers=HEADERS)
    with portal.app_context():
        run_once(t - timedelta(hours=1))
        run_once(t)
    assert [r['computeVnd'] for r in client.get('/api/billing').json['entries']] == [2000, 1200]
    portal.config['OPENSTACK_MODE'] = 'real'
    assert not client.get('/api/access').json['canRegister']
    assert client.post('/api/register', json={}, headers=HEADERS).status_code == 403


def test_guardrail_evaluation_and_input_validation(portal):
    client = register(portal, 'alice')
    vm = client.post(
        '/api/vms',
        json=dict(name='api-node', flavorId='m1.small', imageId='cirros', networkId='private'),
        headers=HEADERS,
    ).json
    dash1 = client.get('/api/dashboard').json
    inst1 = next(i for i in dash1['instances'] if i['id'] == vm['id'])
    assert inst1['networkId'] == 'private'
    assert client.get('/api/dashboard').json['instances'][0]['createdAt'] == inst1['createdAt']

    # Guardrail evaluate contract matches frontend expectations
    eval_nominal = client.post('/api/automation/guardrail/evaluate', json={'forceBreachTest': False}, headers=HEADERS)
    assert eval_nominal.status_code == 200
    assert eval_nominal.json['evaluation']['status'] == 'nominal'
    assert eval_nominal.json['evaluation']['spendPct'] == 0.0

    eval_breach = client.post('/api/automation/guardrail/evaluate', json={'forceBreachTest': True}, headers=HEADERS)
    assert eval_breach.status_code == 200
    assert eval_breach.json['evaluation']['status'] == 'breached'
    assert eval_breach.json['event'] is not None

    # Reject invalid / NaN / Infinity / wrong-type feature_action inputs
    assert client.post('/api/inventory/sku-seed/consume', json={'quantity': 'abc'}, headers=HEADERS).status_code == 400
    assert client.post('/api/inventory/sku-seed/restock', json={'quantity': float('inf')}, headers=HEADERS).status_code == 400
    assert client.patch('/api/automation/guardrail', json={'targetEnvironments': 'dev'}, headers=HEADERS).status_code == 400

    # Schedule ID immutability on PATCH
    sched = client.post(
        '/api/reports/schedules',
        json={'name': 'FinOps', 'type': 'weekly_finops', 'frequency': 'weekly', 'format': 'csv', 'recipients': 'a@b.vn'},
        headers=HEADERS,
    ).json
    patched = client.patch(
        f"/api/reports/schedules/{sched['id']}",
        json={'id': 'tampered-id', 'enabled': False},
        headers=HEADERS,
    ).json
    assert patched['id'] == sched['id'] and patched['enabled'] is False
